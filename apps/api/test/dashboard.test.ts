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

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

let server: Server;
let baseUrl = '';
const userIds: string[] = [];
const eventIds: string[] = [];
const categoryIds: string[] = [];
const orderIds: string[] = [];
let promoterAToken = '';
let promoterBToken = '';
let adminToken = '';
let eventAId = '';
let eventBId = '';
let categoryAId = '';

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
  const isJson = res.headers.get('content-type')?.includes('application/json');
  return {
    status: res.status,
    headers: res.headers,
    text,
    body: isJson && text ? JSON.parse(text) : null,
  };
}

async function login(email: string, password: string) {
  const res = await api('POST', '/auth/login', { email, password });
  assert.equal(res.status, 200);
  return res.body.token as string;
}

async function createOrderRow(input: {
  categoryId: string;
  status: 'pending' | 'paid' | 'expired' | 'needs_review';
  qty: number;
  total: number;
  buyerName: string;
  buyerEmail: string;
  paidAt?: Date;
}) {
  const order = await prisma.order.create({
    data: {
      id: randomUUID(),
      categoryId: input.categoryId,
      qty: input.qty,
      total: input.total,
      promoterNet: input.total,
      buyerName: input.buyerName,
      buyerEmail: input.buyerEmail,
      status: input.status,
      accessToken: `tok-${randomUUID()}`,
      // Jauh di masa depan agar job kedaluwarsa global dari file test lain tidak menyentuh fixture ini.
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      paidAt: input.paidAt ?? null,
    },
  });
  orderIds.push(order.id);
  return order;
}

async function addTicket(
  orderId: string,
  seq: number,
  checkIn?: { usedAt: Date; gate: string },
) {
  await prisma.ticket.create({
    data: {
      id: randomUUID(),
      orderId,
      seq,
      usedAt: checkIn?.usedAt ?? null,
      usedGate: checkIn?.gate ?? null,
    },
  });
}

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const password = 'rahasia-test';
  const passwordHash = await hash(password, 4);
  const emails = {
    a: `promotor-dash-a-${suffix}@test.local`,
    b: `promotor-dash-b-${suffix}@test.local`,
    admin: `admin-dash-${suffix}@test.local`,
  };
  const promoterA = await prisma.user.create({
    data: { email: emails.a, passwordHash, role: 'promotor', status: 'approved' },
  });
  const promoterB = await prisma.user.create({
    data: { email: emails.b, passwordHash, role: 'promotor', status: 'approved' },
  });
  const admin = await prisma.user.create({
    data: { email: emails.admin, passwordHash, role: 'admin', status: 'approved' },
  });
  userIds.push(promoterA.id, promoterB.id, admin.id);
  promoterAToken = await login(emails.a, password);
  promoterBToken = await login(emails.b, password);
  adminToken = await login(emails.admin, password);

  const eventA = await prisma.event.create({
    data: {
      name: 'Event Dashboard A',
      venue: 'GBK',
      startsAt: new Date('2027-09-01T12:00:00.000Z'),
      promoterId: promoterA.id,
      status: 'approved',
      published: true,
    },
  });
  const eventB = await prisma.event.create({
    data: {
      name: 'Event Dashboard B',
      venue: 'Aula',
      startsAt: new Date('2027-09-02T12:00:00.000Z'),
      promoterId: promoterB.id,
      status: 'approved',
      published: true,
    },
  });
  eventAId = eventA.id;
  eventBId = eventB.id;
  eventIds.push(eventA.id, eventB.id);

  const categoryA = await prisma.category.create({
    data: { eventId: eventAId, name: 'Reguler', price: 100000, quota: 100 },
  });
  const categoryB = await prisma.category.create({
    data: { eventId: eventBId, name: 'Reguler B', price: 100000, quota: 100 },
  });
  categoryAId = categoryA.id;
  categoryIds.push(categoryA.id, categoryB.id);

  const order1 = await createOrderRow({
    categoryId: categoryAId,
    status: 'paid',
    qty: 2,
    total: 180000,
    buyerName: '=HYPERLINK("x")',
    buyerEmail: 'formula@test.local',
    paidAt: new Date('2027-06-01T18:00:00.000Z'),
  });
  await addTicket(order1.id, 1, {
    usedAt: new Date('2027-06-02T10:00:00.000Z'),
    gate: 'GATE-1',
  });
  await addTicket(order1.id, 2);

  const order2 = await createOrderRow({
    categoryId: categoryAId,
    status: 'paid',
    qty: 1,
    total: 100000,
    buyerName: 'Budi, "B"',
    buyerEmail: '+cmd@test.local',
    paidAt: new Date('2027-06-02T01:00:00.000Z'),
  });
  await addTicket(order2.id, 1);

  const order3 = await createOrderRow({
    categoryId: categoryAId,
    status: 'paid',
    qty: 1,
    total: 100000,
    buyerName: 'Citra',
    buyerEmail: 'citra@test.local',
    paidAt: new Date('2027-06-03T05:00:00.000Z'),
  });
  await addTicket(order3.id, 1, {
    usedAt: new Date('2027-06-03T09:00:00.000Z'),
    gate: 'GATE-2',
  });

  await createOrderRow({
    categoryId: categoryAId,
    status: 'pending',
    qty: 3,
    total: 300000,
    buyerName: 'Pending',
    buyerEmail: 'pending@test.local',
  });
  await createOrderRow({
    categoryId: categoryAId,
    status: 'expired',
    qty: 2,
    total: 200000,
    buyerName: 'Expired',
    buyerEmail: 'expired@test.local',
  });
  await createOrderRow({
    categoryId: categoryAId,
    status: 'needs_review',
    qty: 1,
    total: 100000,
    buyerName: 'Review',
    buyerEmail: 'review@test.local',
  });

  const orderB = await createOrderRow({
    categoryId: categoryB.id,
    status: 'paid',
    qty: 5,
    total: 500000,
    buyerName: 'Pembeli B',
    buyerEmail: 'b@test.local',
    paidAt: new Date('2027-06-02T03:00:00.000Z'),
  });
  await addTicket(orderB.id, 1, {
    usedAt: new Date('2027-06-02T08:00:00.000Z'),
    gate: 'GATE-B',
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.ticket.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: { in: userIds } }, { entityId: { in: eventIds } }] },
  });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

test('dashboard: total, harian WIB, filter event, IDOR, dan otorisasi', async () => {
  const noAuth = await api('GET', '/promotor/dashboard');
  assert.equal(noAuth.status, 401);
  const admin = await api('GET', '/promotor/dashboard', undefined, adminToken);
  assert.equal(admin.status, 403);

  const all = await api('GET', '/promotor/dashboard', undefined, promoterAToken);
  assert.equal(all.status, 200);
  assert.equal(all.body.event_id, null);
  assert.deepEqual(all.body.totals, {
    tickets_sold: 4,
    revenue: 380000,
    platform_fee: 0,
    promoter_net: 380000,
    check_ins: 2,
  });
  assert.deepEqual(all.body.payouts, { paid_out: 0, balance: 380000 });
  assert.deepEqual(all.body.daily, [
    { date: '2027-06-02', tickets_sold: 3, revenue: 280000 },
    { date: '2027-06-03', tickets_sold: 1, revenue: 100000 },
  ]);

  const filtered = await api(
    'GET',
    `/promotor/dashboard?event_id=${eventAId}`,
    undefined,
    promoterAToken,
  );
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.event_id, eventAId);
  assert.deepEqual(filtered.body.totals, {
    tickets_sold: 4,
    revenue: 380000,
    platform_fee: 0,
    promoter_net: 380000,
    check_ins: 2,
  });
  assert.deepEqual(filtered.body.payouts, { paid_out: 0, balance: 380000 });

  const emptyParam = await api(
    'GET',
    '/promotor/dashboard?event_id=',
    undefined,
    promoterAToken,
  );
  assert.equal(emptyParam.status, 200);
  assert.equal(emptyParam.body.event_id, null);
  assert.deepEqual(emptyParam.body.totals, {
    tickets_sold: 4,
    revenue: 380000,
    platform_fee: 0,
    promoter_net: 380000,
    check_ins: 2,
  });

  const foreign = await api(
    'GET',
    `/promotor/dashboard?event_id=${eventBId}`,
    undefined,
    promoterAToken,
  );
  assert.equal(foreign.status, 404);
  assert.equal(foreign.body.error.code, 'NOT_FOUND');

  const invalid = await api('GET', '/promotor/dashboard?event_id=bukan-uuid', undefined, promoterAToken);
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');

  const b = await api('GET', '/promotor/dashboard', undefined, promoterBToken);
  assert.equal(b.status, 200);
  assert.deepEqual(b.body.totals, {
    tickets_sold: 5,
    revenue: 500000,
    platform_fee: 0,
    promoter_net: 500000,
    check_ins: 1,
  });
  assert.deepEqual(b.body.payouts, { paid_out: 0, balance: 500000 });
  assert.deepEqual(b.body.daily, [
    { date: '2027-06-02', tickets_sold: 5, revenue: 500000 },
  ]);
});

test('CSV peserta: hanya event sendiri, satu baris per tiket, check-in, escaping formula', async () => {
  const noAuth = await api('GET', `/promotor/events/${eventAId}/participants.csv`);
  assert.equal(noAuth.status, 401);
  const admin = await api(
    'GET',
    `/promotor/events/${eventAId}/participants.csv`,
    undefined,
    adminToken,
  );
  assert.equal(admin.status, 403);

  const foreign = await api(
    'GET',
    `/promotor/events/${eventBId}/participants.csv`,
    undefined,
    promoterAToken,
  );
  assert.equal(foreign.status, 404);

  const res = await api(
    'GET',
    `/promotor/events/${eventAId}/participants.csv`,
    undefined,
    promoterAToken,
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /^text\/csv/);
  assert.match(res.headers.get('content-disposition') ?? '', /attachment; filename="peserta-/);
  const lines = res.text.replace(/\r\n$/, '').split('\r\n');
  assert.equal(lines.length, 5);
  assert.equal(
    lines[0],
    'nama,email,kategori,tiket_ke,order_id,total_bayar,lunas_pada,status_checkin,waktu_checkin,gate',
  );
  assert.ok(lines.some((line) => line.includes(`"'=HYPERLINK(""x"")"`)));
  assert.ok(lines.some((line) => line.includes('"Budi, ""B"""')));
  assert.ok(lines.some((line) => line.includes("'+cmd@test.local")));
  assert.equal(lines.filter((line) => line.includes(',sudah,')).length, 2);
  assert.equal(lines.filter((line) => line.includes(',belum,')).length, 2);
  assert.ok(lines.some((line) => line.includes(',GATE-1')));
  assert.ok(lines.some((line) => line.includes(',GATE-2')));
  assert.ok(lines.every((line) => !line.includes('Pembeli B')));
  assert.ok(lines.every((line) => !line.includes('Pending')));
  assert.ok(lines.some((line) => line.includes('180000')));

  const bCsv = await api(
    'GET',
    `/promotor/events/${eventBId}/participants.csv`,
    undefined,
    promoterBToken,
  );
  assert.equal(bCsv.status, 200);
  const bLines = bCsv.text.replace(/\r\n$/, '').split('\r\n');
  assert.equal(bLines.length, 2);
  assert.ok(bLines[1].includes('Pembeli B'));
  assert.ok(bLines[1].includes('GATE-B'));
});
