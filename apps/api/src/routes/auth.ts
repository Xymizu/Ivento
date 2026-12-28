import { Router } from 'express';
import type { Response } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAuth } from '../auth.js';
import { auth, takeDevMagicLink } from '../betterAuth.js';
import { logAudit } from '../audit.js';
import { prisma } from '../db.js';
import { AppError, parse } from '../errors.js';
import { localizeMessage } from '../messages.js';
import { byEmail, limiter } from '../rateLimit.js';

const router = Router();

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});
const contactWaSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .refine((value) => /^(\+?62|0)8\d{7,12}$/.test(value), 'Nomor WhatsApp tidak valid')
  .transform((value) => `62${value.replace(/^(\+62|62|0)/, '')}`);
const registerPromotorSchema = z.object({
  name: z.string().trim().min(1),
  organization: z.string().trim().min(1),
  contact_wa: contactWaSchema,
  email: emailSchema,
  password: z.string().min(8),
});
const magicRequestSchema = z.object({ email: emailSchema });
const magicVerifySchema = z.object({ token: z.string().min(1) });

const isDev = () => process.env.NODE_ENV !== 'production';

function forwardSetCookie(res: Response, headers: Headers) {
  for (const cookie of headers.getSetCookie()) res.append('Set-Cookie', cookie);
}

async function moveLegacyPassword(userId: string, passwordHash: string | null) {
  if (!passwordHash) return;
  const existing = await prisma.account.findFirst({
    where: { userId, providerId: 'credential' },
    select: { id: true, password: true },
  });
  if (existing?.password) return;
  if (existing) {
    await prisma.account.update({ where: { id: existing.id }, data: { password: passwordHash } });
  } else {
    await prisma.account.create({
      data: {
        id: randomUUID(),
        accountId: userId,
        providerId: 'credential',
        userId,
        password: passwordHash,
      },
    });
  }
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: null } });
}

async function revokeSessionToken(token: string | undefined) {
  if (token) await prisma.session.deleteMany({ where: { token } });
}

router.post('/auth/login', limiter(10, byEmail), async (req, res) => {
  const body = parse(loginSchema, req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user) throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah');
  await moveLegacyPassword(user.id, user.passwordHash);

  const signed = await auth.api
    .signInEmail({
      body: { email: body.email, password: body.password },
      headers: fromNodeHeaders(req.headers),
      returnHeaders: true,
    })
    .catch(() => null);
  if (!signed) throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah');
  const token = signed.response.token;
  if (user.status === 'pending') {
    await revokeSessionToken(token);
    throw new AppError(403, 'ACCOUNT_PENDING', 'Akun menunggu persetujuan admin');
  }
  if (user.status === 'rejected') {
    await revokeSessionToken(token);
    throw new AppError(403, 'ACCOUNT_REJECTED', 'Pendaftaran akun ditolak admin');
  }
  if (!token) throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah');
  if (user.role === 'admin') {
    await logAudit({
      actorUserId: user.id,
      actorRole: 'admin',
      action: 'admin_login',
      entityType: 'user',
      entityId: user.id,
    });
  }
  forwardSetCookie(res, signed.headers);
  res.json({ token, role: user.role });
});

router.post('/auth/logout', async (req, res) => {
  try {
    const signedOut = await auth.api.signOut({
      headers: fromNodeHeaders(req.headers),
      returnHeaders: true,
    });
    forwardSetCookie(res, signedOut.headers);
  } catch {
    // Session sudah tidak ada: logout tetap dianggap berhasil.
  }
  res.status(204).end();
});

router.post('/auth/register/promotor', limiter(10, byEmail), async (req, res) => {
  const body = parse(registerPromotorSchema, req.body);
  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) throw new AppError(409, 'EMAIL_TAKEN', 'Email sudah terdaftar');

  const userId = randomUUID();
  const user = await prisma.user.create({
    data: {
      id: userId,
      email: body.email,
      role: 'promotor',
      name: body.name,
      organization: body.organization,
      contactWa: body.contact_wa,
      status: 'pending',
      emailVerified: true,
      accounts: {
        create: {
          id: randomUUID(),
          accountId: userId,
          providerId: 'credential',
          password: await hash(body.password, 10),
        },
      },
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
  const message = localizeMessage(
    'Kalau email valid, tautan masuk sudah dikirim.',
    req.headers['accept-language'],
  );
  const existing = await prisma.user.findUnique({
    where: { email: body.email },
    select: { role: true },
  });
  if (existing && existing.role !== 'buyer') {
    res.status(202).json({ message });
    return;
  }

  const requestId = randomUUID();
  try {
    await auth.api.signInMagicLink({
      body: { email: body.email, metadata: { requestId } },
      headers: fromNodeHeaders(req.headers),
    });
  } catch {
    // Respons tetap netral agar tidak membocorkan keberadaan email.
  }
  const devLink = takeDevMagicLink(requestId);
  res.status(202).json({
    message,
    ...(isDev() && devLink ? { dev_link: devLink } : {}),
  });
});

router.post('/auth/magic-link/verify', limiter(20), async (req, res) => {
  const body = parse(magicVerifySchema, req.body);
  const verified = await auth.api
    .magicLinkVerify({
      query: { token: body.token },
      headers: fromNodeHeaders(req.headers),
      returnHeaders: true,
    })
    .catch(() => null);
  if (!verified) {
    throw new AppError(400, 'INVALID_MAGIC_LINK', 'Tautan masuk tidak valid atau kedaluwarsa');
  }
  const payload = verified.response;
  const token = payload.token ?? payload.session?.token;
  const buyer = await prisma.user.findUnique({
    where: { id: payload.user.id },
    select: { id: true, email: true, role: true },
  });
  if (!token || !buyer || buyer.role !== 'buyer') {
    throw new AppError(400, 'INVALID_MAGIC_LINK', 'Tautan masuk tidak valid atau kedaluwarsa');
  }
  // Email sudah terbukti lewat magic link: klaim order guest dengan email yang sama.
  await prisma.order.updateMany({
    where: { buyerEmail: { equals: buyer.email, mode: 'insensitive' }, buyerId: null },
    data: { buyerId: buyer.id },
  });
  forwardSetCookie(res, verified.headers);
  res.json({ token, buyer: { id: buyer.id, email: buyer.email } });
});

router.get('/auth/me', requireAuth, async (req, res) => {
  const user = req.user!;
  const account = await prisma.user.findUnique({ where: { id: user.id } });
  if (!account) throw new AppError(404, 'NOT_FOUND', 'Akun tidak ditemukan');
  if (account.role === 'buyer') {
    res.json({ role: 'buyer', id: account.id, email: account.email, name: account.name });
    return;
  }
  res.json({
    role: account.role,
    id: account.id,
    email: account.email,
    name: account.name,
    organization: account.organization,
    contact_wa: account.contactWa,
    status: account.status,
  });
});

export default router;
