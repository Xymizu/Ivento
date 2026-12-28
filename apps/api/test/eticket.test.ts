import 'dotenv/config';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
const { processEmailOutbox, MAX_EMAIL_ATTEMPTS } = await import('../src/email.js');
const { runExpiryJob, settlePaidOrder } = await import('../src/orders.js');
const { verifyTicketQr } = await import('../src/tickets.js');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

let server: Server;
let baseUrl = '';
const userIds: string[] = [];
const eventIds: string[] = [];
const categoryIds: string[] = [];
const orderIds: string[] = [];
const emails: string[] = [];
let adminToken = '';
let categoryId = '';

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

async function createOrder(email: string, qty = 1, token?: string) {
  const res = await api(
    'POST',
    '/orders',
    {
      category_id: categoryId,
      qty,
      buyer_name: 'Budi',
      buyer_email: email,
    },
    token,
  );
  assert.equal(res.status, 201);
  const order = await prisma.order.findUniqueOrThrow({
    where: { accessToken: res.body.access_token },
    select: { id: true },
  });
  orderIds.push(order.id);
  return { accessToken: res.body.access_token as string, orderId: order.id };
}

async function payOrder(orderId: string) {
  const res = await api('POST', `/mock-pay/${orderId}`);
  assert.equal(res.status, 200);
}

async function buyerTokenFor(email: string) {
  const req = await api('POST', '/auth/magic-link/request', { email });
  assert.equal(req.status, 202);
  const token = new URL(req.body.dev_link).searchParams.get('token');
  assert.ok(token);
  const verify = await api('POST', '/auth/magic-link/verify', { token });
  assert.equal(verify.status, 200);
  return verify.body.token as string;
}

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const adminEmail = `admin-eticket-${suffix}@test.local`;
  emails.push(adminEmail);
  const password = 'rahasia-test';
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      passwordHash: await hash(password, 4),
      role: 'admin',
      status: 'approved',
    },
  });
  userIds.push(admin.id);
  const login = await api('POST', '/auth/login', { email: adminEmail, password });
  adminToken = login.body.token;

  const event = await prisma.event.create({
    data: {
      name: 'Konser E-tiket',
      venue: 'GBK',
      startsAt: new Date('2027-08-01T12:00:00.000Z'),
      status: 'approved',
      published: true,
    },
  });
  eventIds.push(event.id);
  const category = await api(
    'POST',
    '/admin/categories',
    { event_id: event.id, name: 'Reguler', price: 100000, quota: 50 },
    adminToken,
  );
  assert.equal(category.status, 201);
  categoryId = category.body.id;
  categoryIds.push(categoryId);
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.emailOutbox.deleteMany({
    where: { OR: [{ orderId: { in: orderIds } }, { to: { in: emails } }] },
  });
  const extraOrders = await prisma.order.findMany({
    where: { categoryId: { in: categoryIds } },
    select: { id: true },
  });
  const allOrderIds = [...new Set([...orderIds, ...extraOrders.map((o) => o.id)])];
  await prisma.ticket.deleteMany({ where: { orderId: { in: allOrderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: allOrderIds } } });
  await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.magicLinkToken.deleteMany({ where: { email: { in: emails } } });
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: { in: userIds } }, { entityId: { in: eventIds } }] },
  });
  await prisma.buyer.deleteMany({ where: { email: { in: emails } } });
  await prisma.verification.deleteMany({ where: { value: { in: emails } } });
  await prisma.user.deleteMany({
    where: { OR: [{ id: { in: userIds } }, { email: { in: emails } }] },
  });
  await prisma.$disconnect();
});

test('e-tiket: order lunas membuat satu email ber-QR, webhook ulang tidak menggandakan', async () => {
  const email = `buyer-mail-${suffix}@test.local`;
  emails.push(email);
  const { accessToken, orderId } = await createOrder(email, 2);

  const pending = await api('GET', `/orders/${accessToken}`);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.email_status, null);
  assert.equal(await prisma.emailOutbox.count({ where: { orderId } }), 0);

  await payOrder(orderId);
  const stored = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { emailOutbox: true, tickets: { orderBy: { seq: 'asc' } } },
  });
  assert.equal(stored.status, 'paid');
  assert.ok(stored.emailOutbox);
  assert.equal(stored.emailOutbox.template, 'eticket');
  assert.equal(stored.emailOutbox.status, 'sent');
  assert.equal(stored.emailOutbox.to, email);
  assert.equal(stored.emailOutbox.attempts, 1);
  assert.match(stored.emailOutbox.html ?? '', /data:image\/png;base64,/);
  assert.ok(stored.emailOutbox.body.includes(accessToken));

  for (const ticket of stored.tickets) {
    const match = stored.emailOutbox.body.match(new RegExp(`Tiket ${ticket.seq}: (\\S+)`));
    assert.ok(match);
    assert.notEqual(match[1], '');
    const token = match[1];
    const verified = verifyTicketQr(token);
    assert.equal(verified?.ticketId, ticket.id);
  }

  const detail = await api('GET', `/orders/${accessToken}`);
  assert.equal(detail.body.email_status, 'sent');
  assert.equal('to' in detail.body, false);

  await payOrder(orderId);
  assert.equal(await prisma.emailOutbox.count({ where: { orderId } }), 1);
});

test('e-tiket: gagal kirim dibatasi retry, order tetap paid dan tiket utuh', async () => {
  const email = `buyer-fail-${suffix}@test.local`;
  emails.push(email);
  const { orderId, accessToken } = await createOrder(email, 1);
  await payOrder(orderId);

  await prisma.emailOutbox.update({
    where: { orderId },
    data: { status: 'queued', attempts: 0, sentAt: null, error: null },
  });
  const failing = async () => {
    throw new Error('SMTP mati');
  };
  for (let i = 0; i < MAX_EMAIL_ATTEMPTS; i += 1) {
    await processEmailOutbox(failing, { orderId });
  }
  const row = await prisma.emailOutbox.findUniqueOrThrow({ where: { orderId } });
  assert.equal(row.status, 'failed');
  assert.equal(row.attempts, MAX_EMAIL_ATTEMPTS);
  assert.equal(row.error, 'SMTP mati');

  await processEmailOutbox(failing, { orderId });
  const afterRetry = await prisma.emailOutbox.findUniqueOrThrow({ where: { orderId } });
  assert.equal(afterRetry.attempts, MAX_EMAIL_ATTEMPTS);

  const order = await api('GET', `/orders/${accessToken}`);
  assert.equal(order.body.status, 'paid');
  assert.equal(order.body.email_status, 'failed');
  assert.equal(order.body.tickets.length, 1);
});

test('e-tiket: pembayaran terlambat yang berhasil tetap mengirim email', async () => {
  const email = `buyer-late-${suffix}@test.local`;
  emails.push(email);
  const { orderId, accessToken } = await createOrder(email, 1);
  await prisma.order.update({
    where: { id: orderId },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  await runExpiryJob();
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status, 'expired');
  assert.equal(await prisma.emailOutbox.count({ where: { orderId } }), 0);

  await settlePaidOrder(orderId);
  const stored = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { emailOutbox: true, tickets: true },
  });
  assert.equal(stored.status, 'paid');
  assert.equal(stored.tickets.length, 1);
  assert.equal(stored.emailOutbox?.status, 'sent');
  const detail = await api('GET', `/orders/${accessToken}`);
  assert.equal(detail.body.email_status, 'sent');
});

test('Tiket Saya: klaim via magic link, otorisasi antar pembeli, guest tetap bisa checkout', async () => {
  const emailA = `buyer-a-${suffix}@test.local`;
  const emailB = `buyer-b-${suffix}@test.local`;
  const emailGuest = `buyer-guest-${suffix}@test.local`;
  emails.push(emailA, emailB, emailGuest);

  const orderA = await createOrder(emailA, 2);
  await payOrder(orderA.orderId);
  const orderB = await createOrder(emailB, 1);
  await payOrder(orderB.orderId);
  const orderMixed = await createOrder(`buyer-mixed-${suffix}@test.local`, 1);
  emails.push(`buyer-mixed-${suffix}@test.local`);
  await payOrder(orderMixed.orderId);

  const unauthorized = await api('GET', '/buyer/orders');
  assert.equal(unauthorized.status, 401);

  const tokenA = await buyerTokenFor(emailA);
  const buyerA = await prisma.user.findUniqueOrThrow({ where: { email: emailA } });
  const listA = await api('GET', '/buyer/orders', undefined, tokenA);
  assert.equal(listA.status, 200);
  assert.equal(listA.body.orders.length, 1);
  const itemA = listA.body.orders[0];
  assert.equal(itemA.access_token, orderA.accessToken);
  assert.equal(itemA.tickets.length, 2);
  assert.equal(verifyTicketQr(itemA.tickets[0].qr)?.ticketId, itemA.tickets[0].id);
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderA.orderId } })).buyerId,
    buyerA.id,
  );
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderB.orderId } })).buyerId,
    null,
  );
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderMixed.orderId } })).buyerId,
    null,
  );

  const tokenB = await buyerTokenFor(emailB);
  const listB = await api('GET', '/buyer/orders', undefined, tokenB);
  assert.equal(listB.status, 200);
  assert.deepEqual(
    listB.body.orders.map((o: { id: string }) => o.id),
    [orderB.orderId],
  );

  // Checkout saat login: email sama (case-insensitive) terhubung, email beda tetap guest.
  const loggedIn = await api(
    'POST',
    '/orders',
    {
      category_id: categoryId,
      qty: 1,
      buyer_name: 'Budi',
      buyer_email: emailA.toUpperCase(),
      promo_code: undefined,
    },
    tokenA,
  );
  assert.equal(loggedIn.status, 201);
  const loggedInOrder = await prisma.order.findUniqueOrThrow({
    where: { accessToken: loggedIn.body.access_token },
    select: { id: true, buyerId: true, buyerEmail: true },
  });
  orderIds.push(loggedInOrder.id);
  assert.equal(loggedInOrder.buyerId, buyerA.id);
  assert.equal(loggedInOrder.buyerEmail, emailA);

  const guestDiff = await api(
    'POST',
    '/orders',
    {
      category_id: categoryId,
      qty: 1,
      buyer_name: 'Budi',
      buyer_email: emailGuest,
    },
    tokenA,
  );
  assert.equal(guestDiff.status, 201);
  const guestDiffOrder = await prisma.order.findUniqueOrThrow({
    where: { accessToken: guestDiff.body.access_token },
    select: { id: true, buyerId: true },
  });
  orderIds.push(guestDiffOrder.id);
  assert.equal(guestDiffOrder.buyerId, null);

  const guestNoToken = await api('POST', '/orders', {
    category_id: categoryId,
    qty: 1,
    buyer_name: 'Tamu',
    buyer_email: emailGuest,
  });
  assert.equal(guestNoToken.status, 201);
  const guestOrder = await prisma.order.findUniqueOrThrow({
    where: { accessToken: guestNoToken.body.access_token },
    select: { id: true, buyerId: true },
  });
  orderIds.push(guestOrder.id);
  assert.equal(guestOrder.buyerId, null);

  // Pembeli tidak bisa memakai endpoint ini untuk membaca order email lain.
  const listAAfterGuest = await api('GET', '/buyer/orders', undefined, tokenA);
  assert.equal(listAAfterGuest.body.orders.length, 1);
});
