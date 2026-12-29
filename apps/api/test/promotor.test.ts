import 'dotenv/config';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
process.env.JWT_SECRET = 'test-secret-yang-panjang-sekali';
process.env.TICKET_SIGNING_PRIVATE_KEY = (
  await import('node:crypto')
).generateKeyPairSync('ed25519').privateKey
  .export({ type: 'pkcs8', format: 'der' })
  .toString('base64');
process.env.PAYMENT_MODE = 'mock';
process.env.MIDTRANS_SERVER_KEY = 'test-server-key';
process.env.MIDTRANS_SIGNATURE_KEY = 'test-signature-key';
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.APP_BASE_URL = 'http://localhost:3000';
process.env.NODE_ENV = 'test';
process.env.STORAGE_DRIVER = 'local';
process.env.UPLOAD_DIR = path.join(tmpdir(), `ivento-uploads-${suffix}`);

const { hash } = await import('bcryptjs');
const { app } = await import('../src/app.js');
const { prisma } = await import('../src/db.js');
const { uploadDir } = await import('../src/uploads.js');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

let server: Server;
let baseUrl = '';
const userIds: string[] = [];
const eventIds: string[] = [];
let adminId = '';
let adminToken = '';
let promoterAId = '';
let promoterAToken = '';
let promoterBToken = '';
let petugas1Id = '';
let petugas2Id = '';
let petugas1Token = '';
let petugas2Token = '';
let eventId = '';
let event2Id = '';

async function api(method: string, pathName: string, body?: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${pathName}`, {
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

async function upload(
  token: string,
  data: Buffer,
  contentType: string,
  pathName = '/promotor/upload/poster',
) {
  const res = await fetch(`${baseUrl}${pathName}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType },
    body: new Uint8Array(data),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function login(email: string, password: string) {
  const res = await api('POST', '/auth/login', { email, password });
  assert.equal(res.status, 200);
  return res.body.token as string;
}

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const password = 'rahasia-test';
  const passwordHash = await hash(password, 4);
  const accounts = [
    ['admin', `admin-${suffix}@test.local`],
    ['promotor', `promotor-a-${suffix}@test.local`],
    ['promotor', `promotor-b-${suffix}@test.local`],
    ['petugas', `petugas-1-${suffix}@test.local`],
    ['petugas', `petugas-2-${suffix}@test.local`],
  ] as const;
  const ids: string[] = [];
  for (const [role, email] of accounts) {
    const user = await prisma.user.create({
      data: { email, passwordHash, role, status: 'approved', name: role },
    });
    ids.push(user.id);
    userIds.push(user.id);
  }
  [adminId, promoterAId, , petugas1Id, petugas2Id] = ids;

  adminToken = await login(accounts[0][1], password);
  promoterAToken = await login(accounts[1][1], password);
  promoterBToken = await login(accounts[2][1], password);
  petugas1Token = await login(accounts[3][1], password);
  petugas2Token = await login(accounts[4][1], password);
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.auditLog.deleteMany({
    where: {
      OR: [{ actorUserId: { in: userIds } }, { entityId: { in: eventIds } }],
    },
  });
  await prisma.mediaAsset.deleteMany({ where: { uploadedBy: { in: userIds } } });
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
  rmSync(uploadDir, { recursive: true, force: true });
});

test('promotor: draft tidak tayang, IDOR 404, validasi upload poster', async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const uploaded = await upload(promoterAToken, png, 'image/png');
  assert.equal(uploaded.status, 201);
  assert.match(uploaded.body.url, /^\/uploads\/[a-f0-9-]+\.png$/);
  const file = await fetch(`${baseUrl}${uploaded.body.url}`);
  assert.equal(file.status, 200);

  const created = await api(
    'POST',
    '/promotor/events',
    {
      name: 'Konser Promotor A',
      venue: 'GBK',
      starts_at: '2026-12-31T12:00:00.000Z',
      poster_url: uploaded.body.url,
    },
    promoterAToken,
  );
  assert.equal(created.status, 201);
  assert.equal(created.body.status, 'draft');
  assert.equal(created.body.published, false);
  assert.equal(created.body.poster_url, uploaded.body.url);
  eventId = created.body.id;
  eventIds.push(eventId);

  const otherList = await api('GET', '/promotor/events', undefined, promoterBToken);
  assert.ok(!otherList.body.events.some((e: { id: string }) => e.id === eventId));
  assert.equal(
    (await api('PATCH', `/promotor/events/${eventId}`, { name: 'Bajak' }, promoterBToken)).status,
    404,
  );
  assert.equal((await api('POST', `/promotor/events/${eventId}/submit`, undefined, promoterBToken)).status, 404);
  assert.equal((await api('GET', `/promotor/events/${eventId}/staff`, undefined, promoterBToken)).status, 404);
  assert.equal(
    (await api('PUT', `/promotor/events/${eventId}/staff`, { user_ids: [] }, promoterBToken)).status,
    404,
  );

  const publicList = await api('GET', '/events');
  assert.ok(!publicList.body.events.some((e: { id: string }) => e.id === eventId));
  assert.equal((await api('GET', `/events/${eventId}`)).status, 404);

  const fakeImage = await upload(promoterAToken, Buffer.from('bukan gambar'), 'image/png');
  assert.equal(fakeImage.status, 400);
  assert.equal(fakeImage.body.error.code, 'INVALID_IMAGE');
  const wrongType = await upload(promoterAToken, Buffer.from('teks'), 'text/plain');
  assert.equal(wrongType.status, 400);
  const oversized = Buffer.alloc(2 * 1024 * 1024 + 1);
  png.copy(oversized);
  const tooLarge = await upload(promoterAToken, oversized, 'image/png');
  assert.equal(tooLarge.status, 413);
  assert.equal(tooLarge.body.error.code, 'PAYLOAD_TOO_LARGE');

  const adminUploaded = await upload(adminToken, png, 'image/png', '/admin/upload/poster');
  assert.equal(adminUploaded.status, 201);
  assert.match(adminUploaded.body.url, /^\/uploads\/[a-f0-9-]+\.png$/);
  assert.equal((await fetch(`${baseUrl}${adminUploaded.body.url}`)).status, 200);
  const promoterToAdmin = await upload(promoterAToken, png, 'image/png', '/admin/upload/poster');
  assert.equal(promoterToAdmin.status, 403);
  const adminFake = await upload(adminToken, Buffer.from('bukan gambar'), 'image/png', '/admin/upload/poster');
  assert.equal(adminFake.status, 400);
  assert.equal(adminFake.body.error.code, 'INVALID_IMAGE');
});

test('promotor: submit, approval/reject admin, event approved tampil publik, audit log', async () => {
  const submitted = await api('POST', `/promotor/events/${eventId}/submit`, undefined, promoterAToken);
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.status, 'pending_review');
  assert.equal(submitted.body.published, false);

  const locked = await api('PATCH', `/promotor/events/${eventId}`, { name: 'Ubah' }, promoterAToken);
  assert.equal(locked.status, 409);
  assert.equal(locked.body.error.code, 'EVENT_LOCKED');
  const resubmit = await api('POST', `/promotor/events/${eventId}/submit`, undefined, promoterAToken);
  assert.equal(resubmit.status, 409);

  const queue = await api('GET', '/admin/events?status=pending_review', undefined, adminToken);
  assert.equal(queue.status, 200);
  const queued = queue.body.events.find((e: { id: string }) => e.id === eventId);
  assert.ok(queued);
  assert.equal(queued.promoter.id, promoterAId);

  const approved = await api('POST', `/admin/events/${eventId}/approve`, undefined, adminToken);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.status, 'approved');
  assert.equal(approved.body.published, true);
  assert.ok(approved.body.published_at);
  assert.equal((await api('GET', `/events/${eventId}`)).status, 200);
  assert.equal((await api('POST', `/admin/events/${eventId}/approve`, undefined, adminToken)).status, 409);

  const audit = await prisma.auditLog.findFirst({
    where: { action: 'event_approve', entityId: eventId, actorUserId: adminId },
  });
  assert.ok(audit);

  const second = await api(
    'POST',
    '/promotor/events',
    { name: 'Konser Ditolak', venue: 'A', starts_at: '2026-12-31T12:00:00.000Z' },
    promoterAToken,
  );
  assert.equal(second.status, 201);
  event2Id = second.body.id;
  eventIds.push(event2Id);
  await api('POST', `/promotor/events/${event2Id}/submit`, undefined, promoterAToken);
  const rejected = await api(
    'POST',
    `/admin/events/${event2Id}/reject`,
    { reason: 'Poster belum ada' },
    adminToken,
  );
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.status, 'rejected');
  assert.equal(rejected.body.rejection_reason, 'Poster belum ada');
  assert.equal((await api('GET', `/events/${event2Id}`)).status, 404);
  assert.ok(await prisma.auditLog.findFirst({ where: { action: 'event_reject', entityId: event2Id } }));

  const edit = await api('PATCH', `/promotor/events/${event2Id}`, { name: 'Konser Diperbaiki' }, promoterAToken);
  assert.equal(edit.status, 200);
  const resubmitted = await api('POST', `/promotor/events/${event2Id}/submit`, undefined, promoterAToken);
  assert.equal(resubmitted.status, 200);
  assert.equal(resubmitted.body.status, 'pending_review');
  assert.equal((await api('POST', `/admin/events/${event2Id}/approve`, undefined, adminToken)).status, 200);
});

test('staff per event: validasi, ganti daftar, otorisasi scanner, audit log', async () => {
  const options = await api('GET', '/promotor/petugas', undefined, promoterAToken);
  assert.equal(options.status, 200);
  const optionIds = options.body.petugas.map((p: { id: string }) => p.id);
  assert.ok(optionIds.includes(petugas1Id));
  assert.ok(optionIds.includes(petugas2Id));
  assert.ok(!optionIds.includes(adminId));
  assert.ok(!optionIds.includes(promoterAId));

  const assigned = await api(
    'PUT',
    `/promotor/events/${eventId}/staff`,
    { user_ids: [petugas1Id, petugas1Id] },
    promoterAToken,
  );
  assert.equal(assigned.status, 200);
  assert.deepEqual(assigned.body.staff.map((s: { id: string }) => s.id), [petugas1Id]);

  const invalid = await api(
    'PUT',
    `/promotor/events/${eventId}/staff`,
    { user_ids: [adminId] },
    promoterAToken,
  );
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'INVALID_STAFF');
  const missing = await api(
    'PUT',
    `/promotor/events/${eventId}/staff`,
    { user_ids: ['00000000-0000-0000-0000-000000000000'] },
    promoterAToken,
  );
  assert.equal(missing.status, 400);

  assert.ok(
    await prisma.auditLog.findFirst({
      where: { action: 'event_staff_update', entityId: eventId, actorUserId: promoterAId },
    }),
  );

  assert.equal((await api('GET', '/scan/events')).status, 401);
  assert.equal((await api('GET', '/scan/events', undefined, promoterAToken)).status, 403);

  const petugas1Events = await api('GET', '/scan/events', undefined, petugas1Token);
  assert.ok(petugas1Events.body.events.some((e: { id: string }) => e.id === eventId));
  const petugas2Events = await api('GET', '/scan/events', undefined, petugas2Token);
  assert.ok(!petugas2Events.body.events.some((e: { id: string }) => e.id === eventId));
  const adminEvents = await api('GET', '/scan/events', undefined, adminToken);
  assert.ok(adminEvents.body.events.some((e: { id: string }) => e.id === eventId));

  const denied = await api(
    'POST',
    '/scan',
    { qr: 'invalid', event_id: eventId, gate: 'G1' },
    petugas2Token,
  );
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, 'FORBIDDEN');
  const allowed = await api(
    'POST',
    '/scan',
    { qr: 'invalid', event_id: eventId, gate: 'G1' },
    petugas1Token,
  );
  assert.equal(allowed.status, 200);
  assert.deepEqual(allowed.body, { result: 'invalid' });
  const adminScan = await api(
    'POST',
    '/scan',
    { qr: 'invalid', event_id: eventId, gate: 'G1' },
    adminToken,
  );
  assert.equal(adminScan.status, 200);
  assert.deepEqual(adminScan.body, { result: 'invalid' });

  const adminAssign = await api(
    'PUT',
    `/admin/events/${eventId}/staff`,
    { user_ids: [petugas2Id] },
    adminToken,
  );
  assert.equal(adminAssign.status, 200);
  assert.deepEqual(adminAssign.body.staff.map((s: { id: string }) => s.id), [petugas2Id]);
  const adminStaff = await api('GET', `/admin/events/${eventId}/staff`, undefined, adminToken);
  assert.deepEqual(adminStaff.body.staff.map((s: { id: string }) => s.id), [petugas2Id]);
  assert.ok(
    await prisma.auditLog.findFirst({
      where: { action: 'event_staff_update', entityId: eventId, actorUserId: adminId },
    }),
  );

  const after1 = await api('GET', '/scan/events', undefined, petugas1Token);
  assert.ok(!after1.body.events.some((e: { id: string }) => e.id === eventId));
  const after2 = await api('GET', '/scan/events', undefined, petugas2Token);
  assert.ok(after2.body.events.some((e: { id: string }) => e.id === eventId));
});
