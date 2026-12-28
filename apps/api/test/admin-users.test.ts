import 'dotenv/config';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'test-secret-yang-panjang-sekali';
process.env.TICKET_SIGNING_PRIVATE_KEY = generateKeyPairSync('ed25519').privateKey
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
const adminEmail = `admin-users-${suffix}@test.local`;
const adminPassword = 'admin-users-password';
let adminId = '';
let adminToken = '';
const touchedEmails = new Set<string>([adminEmail]);
const createdUserIds: string[] = [];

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
      name: 'Admin Users',
    },
  });
  adminId = admin.id;
  touchedEmails.add(admin.email);
  const login = await api('POST', '/auth/login', { email: adminEmail, password: adminPassword });
  adminToken = login.body.token as string;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const users = await prisma.user.findMany({
    where: { email: { in: [...touchedEmails] } },
    select: { id: true },
  });
  const ids = [...new Set([adminId, ...createdUserIds, ...users.map((u) => u.id)])];
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: { in: ids } }, { entityId: { in: ids } }] },
  });
  await prisma.user.deleteMany({ where: { email: { in: [...touchedEmails] } } });
  await prisma.$disconnect();
});

test('admin users: list dan kelola akun admin/petugas', async () => {
  const listed = await api('GET', '/admin/users', undefined, adminToken);
  assert.equal(listed.status, 200);
  assert.ok(listed.body.users.some((u: { id: string }) => u.id === adminId));

  const email = `petugas-${suffix}@test.local`;
  touchedEmails.add(email);
  const created = await api(
    'POST',
    '/admin/users',
    { name: 'Petugas Baru', email, password: 'password-petugas', role: 'petugas' },
    adminToken,
  );
  assert.equal(created.status, 201);
  assert.equal(created.body.role, 'petugas');
  assert.equal(created.body.status, 'approved');
  createdUserIds.push(created.body.id);

  const duplicate = await api(
    'POST',
    '/admin/users',
    { email, password: 'password-petugas', role: 'petugas' },
    adminToken,
  );
  assert.equal(duplicate.status, 409);

  const login = await api('POST', '/auth/login', { email, password: 'password-petugas' });
  assert.equal(login.status, 200);
  assert.equal(login.body.role, 'petugas');

  const rejected = await api(
    'POST',
    `/admin/users/${created.body.id}/reject`,
    { reason: 'Data petugas belum lengkap' },
    adminToken,
  );
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.status, 'rejected');
  assert.equal(rejected.body.rejection_reason, 'Data petugas belum lengkap');

  const blocked = await api('POST', '/auth/login', { email, password: 'password-petugas' });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'ACCOUNT_REJECTED');

  const restored = await api(
    'POST',
    `/admin/users/${created.body.id}/approve`,
    undefined,
    adminToken,
  );
  assert.equal(restored.status, 200);
  assert.equal(restored.body.status, 'approved');
  assert.equal(restored.body.rejection_reason, null);

  const auditApprove = await prisma.auditLog.findFirst({
    where: { action: 'user_approve', entityId: created.body.id, actorUserId: adminId },
  });
  assert.ok(auditApprove);
  const auditReject = await prisma.auditLog.findFirst({
    where: { action: 'user_reject', entityId: created.body.id, actorUserId: adminId },
  });
  assert.ok(auditReject);
});

test('admin users: akses ditolak non-admin dan validasi reject', async () => {
  const noToken = await api('GET', '/admin/users');
  assert.equal(noToken.status, 401);

  const email = `promotor-users-${suffix}@test.local`;
  touchedEmails.add(email);
  await api('POST', '/auth/register/promotor', {
    name: 'Promotor Users',
    organization: 'Org Users',
    contact_wa: '081234567893',
    email,
    password: 'password-promotor',
  });
  const promoter = await prisma.user.findUniqueOrThrow({ where: { email } });
  createdUserIds.push(promoter.id);
  const promoterLogin = await api('POST', '/auth/login', {
    email,
    password: 'password-promotor',
  });
  assert.equal(promoterLogin.status, 403);

  const promote = await api('POST', `/admin/users/${promoter.id}/approve`, undefined, adminToken);
  assert.equal(promote.status, 200);
  const promoterApprovedLogin = await api('POST', '/auth/login', {
    email,
    password: 'password-promotor',
  });
  assert.equal(promoterApprovedLogin.status, 200);
  const forbidden = await api('GET', '/admin/users', undefined, promoterApprovedLogin.body.token);
  assert.equal(forbidden.status, 403);

  const emptyReason = await api(
    'POST',
    `/admin/users/${promoter.id}/reject`,
    { reason: '   ' },
    adminToken,
  );
  assert.equal(emptyReason.status, 400);

  const selfReject = await api(
    'POST',
    `/admin/users/${adminId}/reject`,
    { reason: 'Coba tolak diri sendiri' },
    adminToken,
  );
  assert.equal(selfReject.status, 409);
  assert.equal(selfReject.body.error.code, 'CANNOT_MODIFY_SELF');

  const missing = await api(
    'POST',
    '/admin/users/00000000-0000-4000-8000-000000000000/reject',
    { reason: 'Tidak ada' },
    adminToken,
  );
  assert.equal(missing.status, 404);
});
