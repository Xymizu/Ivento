import 'dotenv/config';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'test-secret-yang-panjang-sekali';
const { privateKey } = generateKeyPairSync('ed25519');
process.env.TICKET_SIGNING_PRIVATE_KEY = privateKey
  .export({ type: 'pkcs8', format: 'der' })
  .toString('base64');
process.env.PAYMENT_MODE = 'mock';
process.env.MIDTRANS_SERVER_KEY = 'test-server-key';
process.env.MIDTRANS_SIGNATURE_KEY = 'test-signature-key';
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.APP_BASE_URL = 'http://localhost:3000';
process.env.NODE_ENV = 'test';

const { hash } = await import('bcryptjs');
const { app } = await import('../src/app.js');
const { prisma } = await import('../src/db.js');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

let server: Server;
let baseUrl = '';
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const adminEmail = `admin-${suffix}@test.local`;
const adminPassword = 'admin-test-password';
let adminId = '';
const touchedEmails = new Set<string>();

async function api(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      passwordHash: await hash(adminPassword, 10),
      role: 'admin',
    },
  });
  adminId = admin.id;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const emails = [...touchedEmails];
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  const userIds = users.map((u) => u.id);
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: adminId }, { entityId: { in: userIds } }] },
  });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.magicLinkToken.deleteMany({ where: { email: { in: emails } } });
  await prisma.verification.deleteMany({ where: { value: { in: emails } } });
  await prisma.emailOutbox.deleteMany({ where: { to: { in: emails } } });
  await prisma.buyer.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
});

test('promotor: register pending, approval admin, login, audit log', async () => {
  const login = await api('POST', '/auth/login', { email: adminEmail, password: adminPassword });
  assert.equal(login.status, 200);
  assert.equal(login.body.role, 'admin');
  const adminToken = login.body.token as string;
  const migratedAccount = await prisma.account.findFirst({
    where: { userId: adminId, providerId: 'credential' },
  });
  assert.ok(migratedAccount?.password);
  assert.equal(
    (await prisma.user.findUniqueOrThrow({ where: { id: adminId } })).passwordHash,
    null,
  );

  const email = `promotor-${suffix}@test.local`;
  touchedEmails.add(email);
  const reg = await api('POST', '/auth/register/promotor', {
    name: 'Promotor Satu',
    organization: 'Org Satu',
    contact_wa: '081234567890',
    email,
    password: 'password-promotor',
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.status, 'pending');
  const registered = await prisma.user.findUniqueOrThrow({ where: { email } });
  assert.equal(registered.contactWa, '6281234567890');

  const noContact = await api('POST', '/auth/register/promotor', {
    name: 'Tanpa Kontak',
    organization: 'Org',
    email: `tanpa-kontak-${suffix}@test.local`,
    password: 'password-promotor',
  });
  assert.equal(noContact.status, 400);

  const pendingLogin = await api('POST', '/auth/login', {
    email,
    password: 'password-promotor',
  });
  assert.equal(pendingLogin.status, 403);
  assert.equal(pendingLogin.body.error.code, 'ACCOUNT_PENDING');

  const list = await api('GET', '/admin/promoters', undefined, adminToken);
  assert.equal(list.status, 200);
  const found = list.body.promoters.find((p: { email: string }) => p.email === email);
  assert.ok(found);
  assert.equal(found.status, 'pending');
  const promoterId = found.id as string;

  const approve = await api('POST', `/admin/promoters/${promoterId}/approve`, undefined, adminToken);
  assert.equal(approve.status, 200);
  assert.equal(approve.body.status, 'approved');

  const approvedLogin = await api('POST', '/auth/login', {
    email,
    password: 'password-promotor',
  });
  assert.equal(approvedLogin.status, 200);
  assert.equal(approvedLogin.body.role, 'promotor');
  const me = await api('GET', '/auth/me', undefined, approvedLogin.body.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.role, 'promotor');
  assert.equal(me.body.status, 'approved');

  const audit = await prisma.auditLog.findFirst({
    where: { action: 'promotor_approve', entityId: promoterId, actorUserId: adminId },
  });
  assert.ok(audit);
});

test('promotor: reject menyimpan alasan dan blokir login', async () => {
  const login = await api('POST', '/auth/login', { email: adminEmail, password: adminPassword });
  const adminToken = login.body.token as string;
  const email = `promotor-reject-${suffix}@test.local`;
  touchedEmails.add(email);

  await api('POST', '/auth/register/promotor', {
    name: 'Promotor Dua',
    organization: 'Org Dua',
    contact_wa: '081234567891',
    email,
    password: 'password-promotor',
  });
  const list = await api('GET', '/admin/promoters', undefined, adminToken);
  const found = list.body.promoters.find((p: { email: string }) => p.email === email);
  const reject = await api(
    'POST',
    `/admin/promoters/${found.id}/reject`,
    { reason: 'Data tidak lengkap' },
    adminToken,
  );
  assert.equal(reject.status, 200);
  assert.equal(reject.body.status, 'rejected');
  assert.equal(reject.body.rejection_reason, 'Data tidak lengkap');

  const rejectedLogin = await api('POST', '/auth/login', {
    email,
    password: 'password-promotor',
  });
  assert.equal(rejectedLogin.status, 403);
  assert.equal(rejectedLogin.body.error.code, 'ACCOUNT_REJECTED');

  // Promotor yang sudah login tetap kehilangan akses begitu ditolak admin.
  const email2 = `promotor-live-${suffix}@test.local`;
  touchedEmails.add(email2);
  await api('POST', '/auth/register/promotor', {
    name: 'Promotor Live',
    organization: 'Org Live',
    contact_wa: '081234567892',
    email: email2,
    password: 'password-promotor',
  });
  const live = await prisma.user.findUniqueOrThrow({ where: { email: email2 } });
  assert.equal(
    (await api('POST', `/admin/promoters/${live.id}/approve`, undefined, adminToken)).status,
    200,
  );
  const liveLogin = await api('POST', '/auth/login', {
    email: `  ${email2.toUpperCase()}  `,
    password: 'password-promotor',
  });
  assert.equal(liveLogin.status, 200);
  const liveToken = liveLogin.body.token as string;
  assert.equal(
    (await api('POST', `/admin/promoters/${live.id}/reject`, { reason: 'Dicabut' }, adminToken)).status,
    200,
  );
  assert.equal((await api('GET', '/auth/me', undefined, liveToken)).status, 401);
  assert.equal(
    (await api('POST', '/promotor/events', {
      name: 'Event Dicabut',
      venue: 'X',
      starts_at: '2027-01-01T12:00:00.000Z',
    }, liveToken)).status,
    401,
  );

  const audit = await prisma.auditLog.findFirst({
    where: { action: 'promotor_reject', entityId: found.id },
  });
  assert.ok(audit);
});

test('buyer: magic link sekali pakai, token kedaluwarsa ditolak, admin-only approval', async () => {
  const email = `buyer-${suffix}@test.local`;
  touchedEmails.add(email);

  const request = await api('POST', '/auth/magic-link/request', { email });
  assert.equal(request.status, 202);
  assert.ok(request.body.message);
  assert.ok(request.body.dev_link);
  const link = new URL(request.body.dev_link);
  const token = link.searchParams.get('token');
  assert.ok(token);

  const emailRow = await prisma.emailOutbox.findFirst({ where: { to: email } });
  assert.ok(emailRow);

  const verify = await api('POST', '/auth/magic-link/verify', { token });
  assert.equal(verify.status, 200);
  assert.ok(verify.body.token);
  assert.equal(verify.body.buyer.email, email);

  const me = await api('GET', '/auth/me', undefined, verify.body.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.role, 'buyer');
  assert.equal(me.body.email, email);

  const second = await api('POST', '/auth/magic-link/verify', { token });
  assert.equal(second.status, 400);
  assert.equal(second.body.error.code, 'INVALID_MAGIC_LINK');

  const expiredRequest = await api('POST', '/auth/magic-link/request', { email });
  const rawExpired = new URL(expiredRequest.body.dev_link).searchParams.get('token');
  assert.ok(rawExpired);
  const latestVerification = await prisma.verification.findFirst({
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(latestVerification);
  await prisma.verification.update({
    where: { id: latestVerification.id },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  const expired = await api('POST', '/auth/magic-link/verify', { token: rawExpired });
  assert.equal(expired.status, 400);

  const forbidden = await api('POST', '/admin/promoters/00000000-0000-0000-0000-000000000000/approve', undefined, verify.body.token);
  assert.equal(forbidden.status, 403);
});

test('auth: session cookie dipakai dan logout mencabut session', async () => {
  const login = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.getSetCookie();
  assert.ok(setCookie.some((cookie) => cookie.startsWith('better-auth.session_token=')));
  const cookie = setCookie.map((value) => value.split(';')[0]).join('; ');
  const data = await login.json();

  const meWithCookie = await fetch(`${baseUrl}/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(meWithCookie.status, 200);
  assert.equal((await meWithCookie.json()).role, 'admin');

  const logout = await api('POST', '/auth/logout', undefined, data.token);
  assert.equal(logout.status, 204);
  assert.equal((await api('GET', '/auth/me', undefined, data.token)).status, 401);
  const meAfterCookie = await fetch(`${baseUrl}/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(meAfterCookie.status, 401);
});
