import 'dotenv/config';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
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
const { runExpiryJob } = await import('../src/orders.js');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

let server: Server;
let baseUrl = '';
const created = { users: [] as string[], events: [] as string[], categories: [] as string[], orders: [] as string[] };
let adminToken = '';
let petugasToken = '';
let petugasId = '';
let eventId = '';
let categoryId = '';

async function api(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(baseUrl + path, {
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

function webhook(orderId: string, gross: string, transactionStatus = 'settlement', fraud = 'accept') {
  const signature_key = createHash('sha512')
    .update(`${orderId}200${gross}test-signature-key`)
    .digest('hex');
  return {
    order_id: orderId,
    status_code: '200',
    gross_amount: gross,
    signature_key,
    transaction_status: transactionStatus,
    fraud_status: fraud,
  };
}

async function createCategory(quota: number, price = 100000, name = 'Reguler') {
  const res = await api(
    'POST',
    '/admin/categories',
    { event_id: eventId, name, price, quota },
    adminToken,
  );
  assert.equal(res.status, 201);
  created.categories.push(res.body.id);
  return res.body.id as string;
}

async function createOrder(category: string, qty = 1) {
  const res = await api('POST', '/orders', {
    category_id: category,
    qty,
    buyer_name: 'Budi',
    buyer_email: 'budi@example.com',
  });
  if (res.status === 201) {
    const order = await prisma.order.findUniqueOrThrow({
      where: { accessToken: res.body.access_token },
      select: { id: true },
    });
    created.orders.push(order.id);
  }
  return res;
}

before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      resolve();
    });
  });
  const passwordHash = await hash('rahasia-test', 4);
  for (const [email, role] of [
    ['admin-test@example.com', 'admin'],
    ['petugas-test@example.com', 'petugas'],
  ] as const) {
    const user = await prisma.user.create({
      data: { email, passwordHash, role },
      select: { id: true },
    });
    created.users.push(user.id);
    if (role === 'petugas') petugasId = user.id;
  }
});

after(async () => {
  const orders = await prisma.order.findMany({
    where: {
      OR: [{ id: { in: created.orders } }, { categoryId: { in: created.categories } }],
    },
    select: { id: true },
  });
  const orderIds = orders.map((o) => o.id);
  await prisma.ticket.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.category.deleteMany({ where: { id: { in: created.categories } } });
  await prisma.event.deleteMany({ where: { id: { in: created.events } } });
  await prisma.user.deleteMany({ where: { id: { in: created.users } } });
  server.closeAllConnections();
  server.close();
  await prisma.$disconnect();
});

test('auth: login, 401 tanpa token, 403 role petugas ke endpoint admin', async () => {
  const bad = await api('POST', '/auth/login', {
    email: 'admin-test@example.com',
    password: 'salah',
  });
  assert.equal(bad.status, 401);
  assert.equal(bad.body.error.code, 'INVALID_CREDENTIALS');

  const admin = await api('POST', '/auth/login', {
    email: 'admin-test@example.com',
    password: 'rahasia-test',
  });
  assert.equal(admin.status, 200);
  adminToken = admin.body.token;

  const petugas = await api('POST', '/auth/login', {
    email: 'petugas-test@example.com',
    password: 'rahasia-test',
  });
  assert.equal(petugas.status, 200);
  petugasToken = petugas.body.token;

  assert.equal((await api('GET', '/admin/events')).status, 401);
  assert.equal((await api('GET', '/admin/events', undefined, petugasToken)).status, 403);
});

test('admin: CRUD event & kategori, event unpublished tidak tampil ke publik', async () => {
  const createdEvent = await api(
    'POST',
    '/admin/events',
    { name: 'Konser Test', venue: 'GBK', starts_at: '2026-12-31T12:00:00.000Z', poster_url: null },
    adminToken,
  );
  assert.equal(createdEvent.status, 201);
  eventId = createdEvent.body.id;
  created.events.push(eventId);
  const assign = await api('PUT', `/admin/events/${eventId}/staff`, { user_ids: [petugasId] }, adminToken);
  assert.equal(assign.status, 200);
  assert.deepEqual(assign.body.staff.map((s: { id: string }) => s.id), [petugasId]);

  const list = await api('GET', '/events');
  assert.ok(!list.body.events.some((e: { id: string }) => e.id === eventId));
  assert.equal((await api('GET', `/events/${eventId}`)).status, 404);

  const published = await api(
    'PATCH',
    `/admin/events/${eventId}`,
    { published: true },
    adminToken,
  );
  assert.equal(published.status, 200);
  assert.equal(published.body.published, true);

  const cat = await api(
    'POST',
    '/admin/categories',
    { event_id: eventId, name: 'Reguler', price: 100000, quota: 100 },
    adminToken,
  );
  assert.equal(cat.status, 201);
  categoryId = cat.body.id;
  created.categories.push(categoryId);

  const detail = await api('GET', `/events/${eventId}`);
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.categories[0], {
    id: categoryId,
    name: 'Reguler',
    price: 100000,
    remaining: 100,
    sale_windows: [],
  });
});

test('checkout: validasi qty, tahan stok, order pending, 409 saat habis', async () => {
  const invalid = await api('POST', '/orders', {
    category_id: categoryId,
    qty: 5,
    buyer_name: 'Budi',
    buyer_email: 'budi@example.com',
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');

  const order = await createOrder(categoryId, 2);
  assert.equal(order.status, 201);
  assert.ok(order.body.access_token);
  assert.ok(order.body.payment_url.includes('/mock-pay/'));
  const category = await prisma.category.findUniqueOrThrow({ where: { id: categoryId } });
  assert.equal(category.taken, 2);

  // expires_at harus 10 menit ke depan dalam skala waktu DB, bukan bergeser timezone.
  const [ttl] = await prisma.$queryRaw<{ diff: number }[]>`
    SELECT EXTRACT(EPOCH FROM (expires_at - now()))::float AS diff
    FROM orders WHERE category_id = ${categoryId}::uuid ORDER BY expires_at DESC LIMIT 1`;
  assert.ok(ttl.diff > 9 * 60 && ttl.diff <= 10 * 60 + 5, `TTL order tidak 10 menit: ${ttl.diff}`);
  await runExpiryJob();
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: created.orders.at(-1)! } })).status,
    'pending',
  );
  assert.equal((await prisma.category.findUniqueOrThrow({ where: { id: categoryId } })).taken, 2);

  const page = await api('GET', `/orders/${order.body.access_token}`);
  assert.equal(page.status, 200);
  assert.equal(page.body.status, 'pending');
  assert.equal(page.body.total, 200000);
  assert.deepEqual(page.body.tickets, []);
  assert.equal((await api('GET', '/orders/token-salah')).status, 404);

  const small = await createCategory(3, 50000, 'Hemat');
  const results = await Promise.all(Array.from({ length: 8 }, () => createOrder(small, 1)));
  assert.equal(results.filter((r) => r.status === 201).length, 3);
  assert.equal(results.filter((r) => r.status === 409).length, 5);
  assert.ok(results.filter((r) => r.status === 409).every((r) => r.body.error.code === 'TICKET_SOLD_OUT'));

  const confined = await prisma.category.findUniqueOrThrow({ where: { id: small } });
  assert.equal(confined.taken, 3);
  const below = await api('PATCH', `/admin/categories/${small}`, { quota: 2 }, adminToken);
  assert.equal(below.status, 409);
  assert.equal(below.body.error.code, 'QUOTA_BELOW_TAKEN');
});

test('webhook + tiket: signature, nominal, idempoten, QR hanya setelah lunas', async () => {
  const order = await createOrder(categoryId, 2);
  const row = await prisma.order.findUniqueOrThrow({
    where: { accessToken: order.body.access_token },
    select: { id: true },
  });

  const badSig = await api('POST', '/webhooks/midtrans', {
    ...webhook(row.id, '200000.00'),
    signature_key: 'abc',
  });
  assert.equal(badSig.status, 403);
  assert.equal(badSig.body.error.code, 'INVALID_SIGNATURE');

  const wrongAmount = await api('POST', '/webhooks/midtrans', webhook(row.id, '199999.00'));
  assert.equal(wrongAmount.status, 400);
  assert.equal(wrongAmount.body.error.code, 'AMOUNT_MISMATCH');

  for (let i = 0; i < 3; i++) {
    const ok = await api('POST', '/webhooks/midtrans', webhook(row.id, '200000.00'));
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body, { received: true });
  }

  const page = await api('GET', `/orders/${order.body.access_token}`);
  assert.equal(page.body.status, 'paid');
  assert.equal(page.body.tickets.length, 2);
  assert.deepEqual(page.body.tickets.map((t: { seq: number }) => t.seq), [1, 2]);
  assert.ok(page.body.tickets[0].qr.includes('.'));
  assert.equal(page.body.payment_url, null);
  const tickets = await prisma.ticket.count({ where: { orderId: row.id } });
  assert.equal(tickets, 2);
});

test('scan: QR diubah/di event lain invalid, scan paralel tepat satu accepted, sisanya used', async () => {
  const order = await createOrder(categoryId, 2);
  const row = await prisma.order.findUniqueOrThrow({
    where: { accessToken: order.body.access_token },
    select: { id: true },
  });
  await api('POST', '/webhooks/midtrans', webhook(row.id, '200000.00'));
  const page = await api('GET', `/orders/${order.body.access_token}`);
  const [qr1, qr2] = page.body.tickets.map((t: { qr: string }) => t.qr);

  assert.equal((await api('POST', '/scan', { qr: qr1, event_id: eventId, gate: 'G1' })).status, 401);

  const tampered = qr1.slice(0, -1) + (qr1.endsWith('A') ? 'B' : 'A');
  const bad = await api('POST', '/scan', { qr: tampered, event_id: eventId, gate: 'G1' }, petugasToken);
  assert.equal(bad.status, 200);
  assert.deepEqual(bad.body, { result: 'invalid' });

  const otherEvent = await api(
    'POST',
    '/admin/events',
    { name: 'Event Lain', venue: 'A', starts_at: '2026-12-31T12:00:00.000Z' },
    adminToken,
  );
  created.events.push(otherEvent.body.id);
  const wrongEvent = await api(
    'POST',
    '/scan',
    { qr: qr1, event_id: otherEvent.body.id, gate: 'G1' },
    petugasToken,
  );
  assert.equal(wrongEvent.status, 403);
  assert.equal(wrongEvent.body.error.code, 'FORBIDDEN');
  const wrongEventAdmin = await api(
    'POST',
    '/scan',
    { qr: qr1, event_id: otherEvent.body.id, gate: 'G1' },
    adminToken,
  );
  assert.deepEqual(wrongEventAdmin.body, { result: 'invalid' });

  const pair = await Promise.all([
    api('POST', '/scan', { qr: qr1, event_id: eventId, gate: 'G1' }, petugasToken),
    api('POST', '/scan', { qr: qr1, event_id: eventId, gate: 'G2' }, adminToken),
  ]);
  const results = pair.map((r) => r.body.result).sort();
  assert.deepEqual(results, ['accepted', 'used']);
  const used = pair.find((r) => r.body.result === 'used')!;
  assert.ok(used.body.used_at);
  assert.ok(used.body.used_gate);

  await api('POST', '/scan', { qr: qr2, event_id: eventId, gate: 'G1' }, petugasToken);
  const stillUnused = await prisma.ticket.findFirstOrThrow({
    where: { orderId: row.id, seq: 2 },
    select: { usedAt: true },
  });
  assert.ok(stillUnused.usedAt);
});

test('kedaluwarsa: job mengembalikan stok sekali, bayar terlambat terbit tiket atau needs_review', async () => {
  const cat = await createCategory(5, 100000, 'Expiry');
  const order = await createOrder(cat, 2);
  const row = await prisma.order.findUniqueOrThrow({
    where: { accessToken: order.body.access_token },
    select: { id: true },
  });
  await prisma.order.update({ where: { id: row.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await Promise.all([runExpiryJob(), runExpiryJob()]);
  assert.equal((await prisma.category.findUniqueOrThrow({ where: { id: cat } })).taken, 0);
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: row.id } })).status,
    'expired',
  );

  // Bayar terlambat saat stok masih ada.
  const late = await api('POST', '/webhooks/midtrans', webhook(row.id, '200000.00'));
  assert.equal(late.status, 200);
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: row.id } })).status, 'paid');
  assert.equal((await prisma.category.findUniqueOrThrow({ where: { id: cat } })).taken, 2);
  assert.equal(await prisma.ticket.count({ where: { orderId: row.id } }), 2);

  // Bayar terlambat saat stok sudah diambil orang lain -> needs_review tanpa tiket.
  const cat2 = await createCategory(1, 100000, 'Habis');
  const order2 = await createOrder(cat2, 1);
  const row2 = await prisma.order.findUniqueOrThrow({
    where: { accessToken: order2.body.access_token },
    select: { id: true },
  });
  await prisma.order.update({ where: { id: row2.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await runExpiryJob();
  const taker = await createOrder(cat2, 1);
  assert.equal(taker.status, 201);
  const late2 = await api('POST', '/webhooks/midtrans', webhook(row2.id, '100000.00'));
  assert.equal(late2.status, 200);
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: row2.id } })).status,
    'needs_review',
  );
  assert.equal(await prisma.ticket.count({ where: { orderId: row2.id } }), 0);
  assert.equal((await prisma.category.findUniqueOrThrow({ where: { id: cat2 } })).taken, 1);
});

test('health: /healthz, /readyz, header keamanan, dan request id', async () => {
  const health = await fetch(`${baseUrl}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('x-frame-options'), 'DENY');
  assert.ok(health.headers.get('x-request-id'));

  const ready = await fetch(`${baseUrl}/readyz`);
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: 'ready' });
});

test('admin: event/kategori yang sudah punya pesanan tidak bisa dihapus', async () => {
  const delEvent = await api('DELETE', `/admin/events/${eventId}`, undefined, adminToken);
  assert.equal(delEvent.status, 409);
  assert.equal(delEvent.body.error.code, 'EVENT_HAS_ORDERS');
  const delCat = await api('DELETE', `/admin/categories/${categoryId}`, undefined, adminToken);
  assert.equal(delCat.status, 409);
  assert.equal(delCat.body.error.code, 'CATEGORY_HAS_ORDERS');

  const order = await createOrder(categoryId, 1);
  assert.equal(order.status, 201);
  const hide = await api('PATCH', `/admin/events/${eventId}`, { published: false }, adminToken);
  assert.equal(hide.status, 200);
  assert.equal((await api('GET', `/events/${eventId}`)).status, 404);
  const hiddenOrder = await api('POST', '/orders', {
    category_id: categoryId,
    qty: 1,
    buyer_name: 'Budi',
    buyer_email: 'budi@example.com',
  });
  assert.equal(hiddenOrder.status, 404);
  await api('PATCH', `/admin/events/${eventId}`, { published: true }, adminToken);
});
