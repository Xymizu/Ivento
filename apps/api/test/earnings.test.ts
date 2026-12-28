import 'dotenv/config';
import assert from 'node:assert/strict';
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
let adminToken = '';
let promoterToken = '';
let promoterId = '';
let adminEmail = '';
let eventId = '';
let categoryId = '';
const emails: string[] = [];
const userIds: string[] = [];
const orderIds: string[] = [];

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

async function paidOrder(qty: number) {
  const email = `buyer-earn-${qty}-${Date.now()}-${suffix}@test.local`;
  emails.push(email);
  const created = await api('POST', '/orders', {
    category_id: categoryId,
    qty,
    buyer_name: 'Pembeli Test',
    buyer_email: email,
  });
  assert.equal(created.status, 201);
  const order = await prisma.order.findUniqueOrThrow({
    where: { accessToken: created.body.access_token as string },
  });
  orderIds.push(order.id);
  return order;
}

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const password = 'rahasia-test';
  const passwordHash = await hash(password, 4);
  adminEmail = `admin-earn-${suffix}@test.local`;
  const promoterEmail = `promotor-earn-${suffix}@test.local`;
  emails.push(adminEmail);
  const admin = await prisma.user.create({
    data: { email: adminEmail, passwordHash, role: 'admin', status: 'approved' },
  });
  const promoter = await prisma.user.create({
    data: { email: promoterEmail, passwordHash, role: 'promotor', status: 'approved' },
  });
  promoterId = promoter.id;
  userIds.push(admin.id, promoter.id);
  assert.equal(promoter.commissionBps, 1000);

  const adminLogin = await api('POST', '/auth/login', { email: adminEmail, password });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token as string;
  const promoterLogin = await api('POST', '/auth/login', { email: promoterEmail, password });
  assert.equal(promoterLogin.status, 200);
  promoterToken = promoterLogin.body.token as string;

  const event = await prisma.event.create({
    data: {
      name: `Event Komisi ${suffix}`,
      venue: 'GBK',
      startsAt: new Date('2027-10-01T12:00:00.000Z'),
      promoterId,
      status: 'approved',
      published: true,
    },
  });
  eventId = event.id;
  const category = await prisma.category.create({
    data: { eventId, name: 'Reguler', price: 100000, quota: 100 },
  });
  categoryId = category.id;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.promoterPayout.deleteMany({ where: { promoterId } });
  await prisma.emailOutbox.deleteMany({
    where: { OR: [{ orderId: { in: orderIds } }, { to: { in: emails } }] },
  });
  await prisma.ticket.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.category.deleteMany({ where: { eventId } });
  await prisma.event.deleteMany({ where: { id: eventId } });
  await prisma.auditLog.deleteMany({
    where: {
      OR: [{ actorUserId: { in: userIds } }, { entityId: { in: [...orderIds, eventId, promoterId] } }],
    },
  });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

test('komisi: snapshot saat lunas, perubahan tarif tidak retro, payout aman, dashboard penghasilan', async () => {
  const first = await paidOrder(2);
  assert.equal(first.total, 200000);
  const paidFirst = await api('POST', `/mock-pay/${first.id}`);
  assert.equal(paidFirst.status, 200);
  let stored = await prisma.order.findUniqueOrThrow({ where: { id: first.id } });
  assert.equal(stored.platformFee, 20000);
  assert.equal(stored.promoterNet, 180000);

  const forbidden = await api(
    'PATCH',
    `/admin/promoters/${promoterId}/commission`,
    { commission_percent: 5 },
    promoterToken,
  );
  assert.equal(forbidden.status, 403);
  const invalid = await api(
    'PATCH',
    `/admin/promoters/${promoterId}/commission`,
    { commission_percent: 101 },
    adminToken,
  );
  assert.equal(invalid.status, 400);
  const updated = await api(
    'PATCH',
    `/admin/promoters/${promoterId}/commission`,
    { commission_percent: 5 },
    adminToken,
  );
  assert.equal(updated.status, 200);
  assert.equal(updated.body.commission_percent, 5);

  const second = await paidOrder(1);
  assert.equal((await api('POST', `/mock-pay/${second.id}`)).status, 200);
  stored = await prisma.order.findUniqueOrThrow({ where: { id: second.id } });
  assert.equal(stored.platformFee, 5000);
  assert.equal(stored.promoterNet, 95000);
  stored = await prisma.order.findUniqueOrThrow({ where: { id: first.id } });
  assert.equal(stored.platformFee, 20000);
  assert.equal(stored.promoterNet, 180000);

  const review = await paidOrder(1);
  await prisma.order.update({ where: { id: review.id }, data: { status: 'needs_review' } });
  const resolved = await api(
    'POST',
    `/admin/orders/${review.id}/resolve`,
    { action: 'mark_paid', reason: 'Uji komisi' },
    adminToken,
  );
  assert.equal(resolved.status, 200);
  stored = await prisma.order.findUniqueOrThrow({ where: { id: review.id } });
  assert.equal(stored.status, 'paid');
  assert.equal(stored.platformFee, 5000);
  assert.equal(stored.promoterNet, 95000);

  const list = await api('GET', '/admin/promoters', undefined, adminToken);
  assert.equal(list.status, 200);
  let me = list.body.promoters.find((p: { id: string }) => p.id === promoterId);
  assert.equal(me.commission_percent, 5);
  assert.equal(me.net_revenue, 370000);
  assert.equal(me.paid_out, 0);
  assert.equal(me.balance, 370000);

  const dashboard = await api('GET', '/promotor/dashboard', undefined, promoterToken);
  assert.equal(dashboard.status, 200);
  assert.deepEqual(dashboard.body.totals, {
    tickets_sold: 4,
    revenue: 400000,
    platform_fee: 30000,
    promoter_net: 370000,
    check_ins: 0,
  });
  assert.deepEqual(dashboard.body.payouts, { paid_out: 0, balance: 370000 });

  const filtered = await api(
    'GET',
    `/promotor/dashboard?event_id=${eventId}`,
    undefined,
    promoterToken,
  );
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.totals.promoter_net, 370000);
  assert.deepEqual(filtered.body.payouts, { paid_out: 0, balance: 370000 });

  const nonAdminPayout = await api(
    'POST',
    `/admin/promoters/${promoterId}/payouts`,
    { amount: 1000 },
    promoterToken,
  );
  assert.equal(nonAdminPayout.status, 403);
  const over = await api(
    'POST',
    `/admin/promoters/${promoterId}/payouts`,
    { amount: 370001 },
    adminToken,
  );
  assert.equal(over.status, 409);
  assert.equal(over.body.error.code, 'INSUFFICIENT_BALANCE');
  const zero = await api(
    'POST',
    `/admin/promoters/${promoterId}/payouts`,
    { amount: 0 },
    adminToken,
  );
  assert.equal(zero.status, 400);

  const [a, b] = await Promise.all([
    api(
      'POST',
      `/admin/promoters/${promoterId}/payouts`,
      { amount: 370000, note: 'Transfer A' },
      adminToken,
    ),
    api(
      'POST',
      `/admin/promoters/${promoterId}/payouts`,
      { amount: 370000, note: 'Transfer B' },
      adminToken,
    ),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  const winner = a.status === 201 ? a : b;
  const loser = a.status === 201 ? b : a;
  assert.equal(loser.body.error.code, 'INSUFFICIENT_BALANCE');
  assert.equal(winner.body.promoter.balance, 0);

  const history = await api(
    'GET',
    `/admin/promoters/${promoterId}/payouts`,
    undefined,
    adminToken,
  );
  assert.equal(history.status, 200);
  assert.equal(history.body.payouts.length, 1);
  assert.equal(history.body.payouts[0].amount, 370000);
  assert.equal(history.body.payouts[0].created_by_email, adminEmail);

  const afterPayout = await api('GET', '/promotor/dashboard', undefined, promoterToken);
  assert.equal(afterPayout.status, 200);
  assert.equal(afterPayout.body.totals.promoter_net, 370000);
  assert.deepEqual(afterPayout.body.payouts, { paid_out: 370000, balance: 0 });

  const listAfter = await api('GET', '/admin/promoters', undefined, adminToken);
  me = listAfter.body.promoters.find((p: { id: string }) => p.id === promoterId);
  assert.equal(me.paid_out, 370000);
  assert.equal(me.balance, 0);
});
