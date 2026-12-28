import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

const { hash } = await import('bcryptjs');
const { app } = await import('../src/app.js');
const { prisma } = await import('../src/db.js');
const { runSaleReminderJob } = await import('../src/email.js');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

let server: Server;
let baseUrl = '';
const userIds: string[] = [];
const eventIds: string[] = [];
const emails: string[] = [];
let adminToken = '';
let eventId = '';
let categoryId = '';
let windowId = '';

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

async function createEvent(name: string) {
  const res = await api(
    'POST',
    '/admin/events',
    {
      name,
      venue: 'GBK',
      starts_at: '2027-03-01T12:00:00.000Z',
      published: true,
    },
    adminToken,
  );
  assert.equal(res.status, 201);
  eventIds.push(res.body.id as string);
  return res.body.id as string;
}

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const password = 'rahasia-test';
  const email = `admin-notify-${suffix}@test.local`;
  const admin = await prisma.user.create({
    data: {
      email,
      passwordHash: await hash(password, 4),
      role: 'admin',
      status: 'approved',
    },
  });
  userIds.push(admin.id);
  const login = await api('POST', '/auth/login', { email, password });
  assert.equal(login.status, 200);
  adminToken = login.body.token as string;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.emailOutbox.deleteMany({ where: { to: { in: emails } } });
  await prisma.eventNotification.deleteMany({ where: { eventId: { in: eventIds } } });
  await prisma.category.deleteMany({ where: { eventId: { in: eventIds } } });
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

test('notifikasi penjualan: daftar idempotent, validasi, tolak on sale, job kirim sekali', async () => {
  eventId = await createEvent(`Event Notify ${suffix}`);
  const category = await api(
    'POST',
    '/admin/categories',
    { event_id: eventId, name: 'Reguler', price: 100000, quota: 10 },
    adminToken,
  );
  assert.equal(category.status, 201);
  categoryId = category.body.id as string;
  const saleWindow = await prisma.saleWindow.create({
    data: {
      categoryId,
      name: 'Presale',
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      price: 90000,
    },
  });
  windowId = saleWindow.id;

  const buyerEmail = `buyer-notify-${suffix}@test.local`;
  emails.push(buyerEmail);
  const first = await api('POST', `/events/${eventId}/notification`, {
    email: `  ${buyerEmail.toUpperCase()}  `,
  });
  assert.equal(first.status, 201);
  const second = await api('POST', `/events/${eventId}/notification`, { email: buyerEmail });
  assert.equal(second.status, 201);
  const saved = await prisma.eventNotification.findMany({ where: { eventId } });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].email, buyerEmail);
  assert.equal(saved[0].notifiedAt, null);

  const invalid = await api('POST', `/events/${eventId}/notification`, { email: 'bukan-email' });
  assert.equal(invalid.status, 400);
  const missing = await api('POST', `/events/${randomUUID()}/notification`, {
    email: buyerEmail,
  });
  assert.equal(missing.status, 404);

  await runSaleReminderJob();
  const beforeStart = await prisma.eventNotification.findUniqueOrThrow({
    where: { id: saved[0].id },
  });
  assert.equal(beforeStart.notifiedAt, null);
  assert.equal(await prisma.emailOutbox.count({ where: { to: buyerEmail } }), 0);

  await prisma.saleWindow.update({
    where: { id: windowId },
    data: {
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  const onSale = await api('POST', `/events/${eventId}/notification`, {
    email: `late-notify-${suffix}@test.local`,
  });
  assert.equal(onSale.status, 409);

  await runSaleReminderJob();
  const afterJob = await prisma.eventNotification.findUniqueOrThrow({
    where: { id: saved[0].id },
  });
  assert.ok(afterJob.notifiedAt);
  const outbox = await prisma.emailOutbox.findMany({ where: { to: buyerEmail } });
  assert.equal(outbox.length, 1);
  assert.match(outbox[0].subject, /sudah dijual/);
  assert.match(outbox[0].body, new RegExp(`/events/${eventId}`));

  await runSaleReminderJob();
  assert.equal(await prisma.emailOutbox.count({ where: { to: buyerEmail } }), 1);

  const noWindowEvent = await createEvent(`Event Tanpa Jadwal ${suffix}`);
  const categoryNoWindow = await api(
    'POST',
    '/admin/categories',
    { event_id: noWindowEvent, name: 'Reguler', price: 100000, quota: 10 },
    adminToken,
  );
  assert.equal(categoryNoWindow.status, 201);
  const rejected = await api('POST', `/events/${noWindowEvent}/notification`, {
    email: buyerEmail,
  });
  assert.equal(rejected.status, 409);
});

test('event publik menyertakan contact_whatsapp promotor', async () => {
  const promoter = await prisma.user.create({
    data: {
      email: `promotor-contact-${suffix}@test.local`,
      passwordHash: 'tidak-dipakai',
      role: 'promotor',
      status: 'approved',
      contactWa: '628111222333',
    },
  });
  userIds.push(promoter.id);
  const event = await prisma.event.create({
    data: {
      name: `Event Kontak ${suffix}`,
      venue: 'GBK',
      startsAt: new Date('2027-04-01T12:00:00.000Z'),
      published: true,
      status: 'approved',
      promoterId: promoter.id,
      categories: { create: { name: 'Reguler', price: 100000, quota: 10 } },
    },
  });
  eventIds.push(event.id);
  const detail = await api('GET', `/events/${event.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.contact_whatsapp, '628111222333');
});
