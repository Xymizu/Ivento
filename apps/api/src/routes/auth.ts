import { Router } from 'express';
import { compare, hash } from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { requireAuth, signToken } from '../auth.js';
import { logAudit } from '../audit.js';
import { prisma } from '../db.js';
import { sendEmail } from '../email.js';
import { env } from '../env.js';
import { AppError, parse } from '../errors.js';
import { localizeMessage } from '../messages.js';
import { byEmail, limiter } from '../rateLimit.js';

const router = Router();

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});
const registerPromotorSchema = z.object({
  name: z.string().trim().min(1),
  organization: z.string().trim().min(1),
  email: emailSchema,
  password: z.string().min(8),
});
const magicRequestSchema = z.object({ email: emailSchema });
const magicVerifySchema = z.object({ token: z.string().min(1) });

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const isDev = () => process.env.NODE_ENV !== 'production';

router.post('/auth/login', limiter(10, byEmail), async (req, res) => {
  const body = parse(loginSchema, req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !(await compare(body.password, user.passwordHash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah');
  }
  if (user.status === 'pending') {
    throw new AppError(403, 'ACCOUNT_PENDING', 'Akun menunggu persetujuan admin');
  }
  if (user.status === 'rejected') {
    throw new AppError(403, 'ACCOUNT_REJECTED', 'Pendaftaran akun ditolak admin');
  }
  if (user.role === 'admin') {
    await logAudit({
      actorUserId: user.id,
      actorRole: 'admin',
      action: 'admin_login',
      entityType: 'user',
      entityId: user.id,
    });
  }
  res.json({ token: await signToken(user.id, user.role), role: user.role });
});

router.post('/auth/register/promotor', limiter(10, byEmail), async (req, res) => {
  const body = parse(registerPromotorSchema, req.body);
  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) throw new AppError(409, 'EMAIL_TAKEN', 'Email sudah terdaftar');

  const user = await prisma.user.create({
    data: {
      email: body.email,
      passwordHash: await hash(body.password, 10),
      role: 'promotor',
      name: body.name,
      organization: body.organization,
      status: 'pending',
    },
  });
  await logAudit({
    actorUserId: user.id,
    actorRole: 'promotor',
    action: 'promotor_register',
    entityType: 'user',
    entityId: user.id,
  });
  res.status(201).json({ status: user.status });
});

router.post('/auth/magic-link/request', limiter(5, byEmail), async (req, res) => {
  const body = parse(magicRequestSchema, req.body);
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await prisma.magicLinkToken.create({
    data: { email: body.email, tokenHash: hashToken(token), expiresAt },
  });
  const link = `${env.APP_BASE_URL}/buyer/verify?token=${encodeURIComponent(token)}`;
  await sendEmail({
    to: body.email,
    subject: 'Masuk ke Ivento',
    body: `Buka tautan ini untuk masuk (berlaku 15 menit):\n${link}`,
  });
  res.status(202).json({
    message: localizeMessage(
      'Kalau email valid, tautan masuk sudah dikirim.',
      req.headers['accept-language'],
    ),
    ...(isDev() ? { dev_link: link } : {}),
  });
});

router.post('/auth/magic-link/verify', limiter(20), async (req, res) => {
  const body = parse(magicVerifySchema, req.body);
  const tokenHash = hashToken(body.token);
  const now = new Date();
  const claimed = await prisma.magicLinkToken.updateMany({
    where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (claimed.count === 0) {
    throw new AppError(400, 'INVALID_MAGIC_LINK', 'Tautan masuk tidak valid atau kedaluwarsa');
  }
  const record = await prisma.magicLinkToken.findUniqueOrThrow({ where: { tokenHash } });
  const buyer = await prisma.buyer.upsert({
    where: { email: record.email },
    update: {},
    create: { email: record.email },
  });
  // Email sudah terbukti lewat magic link: klaim order guest dengan email yang sama.
  await prisma.order.updateMany({
    where: { buyerEmail: { equals: buyer.email, mode: 'insensitive' }, buyerId: null },
    data: { buyerId: buyer.id },
  });
  res.json({
    token: await signToken(buyer.id, 'buyer'),
    buyer: { id: buyer.id, email: buyer.email },
  });
});

router.get('/auth/me', requireAuth, async (req, res) => {
  const user = req.user!;
  if (user.role === 'buyer') {
    const buyer = await prisma.buyer.findUnique({ where: { id: user.id } });
    if (!buyer) throw new AppError(404, 'NOT_FOUND', 'Akun tidak ditemukan');
    res.json({ role: 'buyer', id: buyer.id, email: buyer.email, name: buyer.name });
    return;
  }
  const account = await prisma.user.findUnique({ where: { id: user.id } });
  if (!account) throw new AppError(404, 'NOT_FOUND', 'Akun tidak ditemukan');
  res.json({
    role: account.role,
    id: account.id,
    email: account.email,
    name: account.name,
    organization: account.organization,
    status: account.status,
  });
});

export default router;
