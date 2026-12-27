import 'dotenv/config';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
const { runExpiryJob, settlePaidOrder } = await import('../src/orders.js');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

let server: Server;
let baseUrl = '';
const userIds: string[] = [];
const eventIds: string[] = [];
const categoryIds: string[] = [];
const orderIds: string[] = [];
let adminToken = '';
let promoterAToken = '';
let promoterBToken = '';
let eventAId = '';
let eventBId = '';
let categoryActive = '';
let categoryClosed = '';
let categoryPlain = '';
let categoryEventB = '';

async function api(
  method: string,
  pathName: string,
  body?: unknown,
  token?: string,
) {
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

async function login(email: string, password: string) {
  const res = await api('POST', '/auth/login', { email, password });
  assert.equal(res.status, 200);
  return res.body.token as string;
}

async function adminCategory(
  eventId: string,
  name: string,
  price: number,
  quota: number,
): Promise<string> {
  const res = await api(
    'POST',
    '/admin/categories',
    { event_id: eventId, name, price, quota },
    adminToken,
  );
  assert.equal(res.status, 201);
  categoryIds.push(res.body.id);
  return res.body.id as string;
}

async function createOrder(
  categoryId: string,
  promoCode?: string,
  qty = 1,
) {
  const res = await api('POST', '/orders', {
    category_id: categoryId,
    qty,
    buyer_name: 'Budi',
    buyer_email: 'budi-promo@test.local',
    ...(promoCode ? { promo_code: promoCode } : {}),
  });
  if (res.status === 201) {
    const order = await prisma.order.findUniqueOrThrow({
      where: { accessToken: res.body.access_token },
      select: { id: true },
    });
    orderIds.push(order.id);
  }
  return res;
}

async function orderIdFor(accessToken: string) {
  const order = await prisma.order.findUniqueOrThrow({
    where: { accessToken },
    select: { id: true },
  });
  if (!orderIds.includes(order.id)) orderIds.push(order.id);
  return order.id;
}

async function createPromo(token: string, input: Record<string, unknown>) {
  return api('POST', '/promotor/promos', input, token);
}

function webhookBody(orderId: string, gross: string) {
  const signature_key = createHash('sha512')
    .update(`${orderId}200${gross}test-signature-key`)
    .digest('hex');
  return {
    order_id: orderId,
    status_code: '200',
    gross_amount: gross,
    signature_key,
    transaction_status: 'settlement',
    fraud_status: 'accept',
  };
}

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const password = 'rahasia-test';
  const passwordHash = await hash(password, 4);
  const emails = {
    admin: `admin-promo-${suffix}@test.local`,
    promoterA: `promoter-a-promo-${suffix}@test.local`,
    promoterB: `promoter-b-promo-${suffix}@test.local`,
  };
  const admin = await prisma.user.create({
    data: { email: emails.admin, passwordHash, role: 'admin', status: 'approved' },
  });
  const promoterA = await prisma.user.create({
    data: { email: emails.promoterA, passwordHash, role: 'promotor', status: 'approved' },
  });
  const promoterB = await prisma.user.create({
    data: { email: emails.promoterB, passwordHash, role: 'promotor', status: 'approved' },
  });
  userIds.push(admin.id, promoterA.id, promoterB.id);
  adminToken = await login(emails.admin, password);
  promoterAToken = await login(emails.promoterA, password);
  promoterBToken = await login(emails.promoterB, password);

  const eventA = await prisma.event.create({
    data: {
      name: 'Event Promo A',
      venue: 'GBK',
      startsAt: new Date('2027-06-01T12:00:00.000Z'),
      promoterId: promoterA.id,
      status: 'approved',
      published: true,
    },
  });
  const eventB = await prisma.event.create({
    data: {
      name: 'Event Promo B',
      venue: 'Aula',
      startsAt: new Date('2027-07-01T12:00:00.000Z'),
      promoterId: promoterB.id,
      status: 'approved',
      published: true,
    },
  });
  eventAId = eventA.id;
  eventBId = eventB.id;
  eventIds.push(eventA.id, eventB.id);

  categoryActive = await adminCategory(eventAId, 'Presale', 100000, 50);
  categoryClosed = await adminCategory(eventAId, 'Belum Jual', 100000, 50);
  categoryPlain = await adminCategory(eventAId, 'Reguler', 100000, 100);
  categoryEventB = await adminCategory(eventBId, 'Reguler B', 100000, 50);

  const now = Date.now();
  const hour = 60 * 60 * 1000;
  for (const [categoryId, name, start, end, price] of [
    [categoryActive, 'Presale', now - hour, now + hour, 80000],
    [categoryActive, 'Reguler', now + 2 * hour, now + 3 * hour, 120000],
    [categoryClosed, 'Nanti', now + 2 * hour, now + 3 * hour, 90000],
  ] as const) {
    const res = await api(
      'POST',
      `/promotor/categories/${categoryId}/sale-windows`,
      {
        name,
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(end).toISOString(),
        price,
      },
      promoterAToken,
    );
    assert.equal(res.status, 201);
  }
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const orders = await prisma.order.findMany({
    where: { OR: [{ id: { in: orderIds } }, { categoryId: { in: categoryIds } }] },
    select: { id: true },
  });
  const allOrderIds = orders.map((o) => o.id);
  await prisma.ticket.deleteMany({ where: { orderId: { in: allOrderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: allOrderIds } } });
  await prisma.promoCode.deleteMany({ where: { promoterId: { in: userIds } } });
  await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: { in: userIds } }, { entityId: { in: eventIds } }] },
  });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

test('jadwal penjualan: CRUD, validasi tumpang tindih, IDOR, harga tahap aktif', async () => {
  const now = Date.now();
  const hour = 60 * 60 * 1000;

  const forbidden = await api(
    'POST',
    `/promotor/categories/${categoryActive}/sale-windows`,
    {
      name: 'IDOR',
      starts_at: new Date(now).toISOString(),
      ends_at: new Date(now + hour).toISOString(),
      price: 1000,
    },
    promoterBToken,
  );
  assert.equal(forbidden.status, 404);

  const overlap = await api(
    'POST',
    `/promotor/categories/${categoryActive}/sale-windows`,
    {
      name: 'Overlap',
      starts_at: new Date(now).toISOString(),
      ends_at: new Date(now + 30 * 60 * 1000).toISOString(),
      price: 50000,
    },
    promoterAToken,
  );
  assert.equal(overlap.status, 400);

  const reversed = await api(
    'POST',
    `/promotor/categories/${categoryPlain}/sale-windows`,
    {
      name: 'Terbalik',
      starts_at: new Date(now + hour).toISOString(),
      ends_at: new Date(now).toISOString(),
      price: 50000,
    },
    promoterAToken,
  );
  assert.equal(reversed.status, 400);

  const added = await api(
    'POST',
    `/promotor/categories/${categoryPlain}/sale-windows`,
    {
      name: 'Gelombang 1',
      starts_at: new Date(now + hour).toISOString(),
      ends_at: new Date(now + 2 * hour).toISOString(),
      price: 110000,
    },
    promoterAToken,
  );
  assert.equal(added.status, 201);

  const list = await api(
    'GET',
    `/promotor/categories/${categoryPlain}/sale-windows`,
    undefined,
    promoterAToken,
  );
  assert.equal(list.status, 200);
  assert.equal(list.body.sale_windows.length, 1);

  const bDelete = await api('DELETE', `/promotor/sale-windows/${added.body.id}`, undefined, promoterBToken);
  assert.equal(bDelete.status, 404);

  const patched = await api(
    'PATCH',
    `/promotor/sale-windows/${added.body.id}`,
    { name: 'Gelombang 1 (ubah)', price: 115000 },
    promoterAToken,
  );
  assert.equal(patched.status, 200);
  assert.equal(patched.body.price, 115000);

  const removed = await api('DELETE', `/promotor/sale-windows/${added.body.id}`, undefined, promoterAToken);
  assert.equal(removed.status, 204);

  const detail = await api('GET', `/events/${eventAId}`);
  const activeCategory = detail.body.categories.find((c: { id: string }) => c.id === categoryActive);
  assert.equal(activeCategory.sale_windows.length, 2);
  assert.equal(activeCategory.sale_windows[0].price, 80000);

  const order = await createOrder(categoryActive, undefined, 2);
  assert.equal(order.status, 201);
  const orderId = await orderIdFor(order.body.access_token);
  const stored = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  assert.equal(stored.unitPrice, 80000);
  assert.equal(stored.total, 160000);
  assert.ok(stored.saleWindowId);
  const orderDetail = await api('GET', `/orders/${order.body.access_token}`);
  assert.equal(orderDetail.body.unit_price, 80000);
  assert.equal(orderDetail.body.total, 160000);

  const closed = await createOrder(categoryClosed);
  assert.equal(closed.status, 409);
  assert.equal(closed.body.error.code, 'SALE_WINDOW_CLOSED');

  const plain = await createOrder(categoryPlain);
  assert.equal(plain.status, 201);
  const plainId = await orderIdFor(plain.body.access_token);
  const plainStored = await prisma.order.findUniqueOrThrow({ where: { id: plainId } });
  assert.equal(plainStored.unitPrice, 100000);
  assert.equal(plainStored.saleWindowId, null);
});

test('promo: CRUD, IDOR, validasi, percent/fixed, invalid/expired, diskon minimal 0', async () => {
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const percent = await createPromo(promoterAToken, {
    code: 'hemat10',
    event_id: eventAId,
    discount_type: 'percent',
    value: 10,
    max_uses: 1,
  });
  assert.equal(percent.status, 201);
  assert.equal(percent.body.code, 'HEMAT10');
  assert.equal(percent.body.used_count, 0);

  const duplicate = await createPromo(promoterAToken, {
    code: 'Hemat10',
    discount_type: 'fixed',
    value: 1000,
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'PROMO_CODE_EXISTS');

  const otherPromoterSameCode = await createPromo(promoterBToken, {
    code: 'HEMAT10',
    event_id: eventBId,
    discount_type: 'fixed',
    value: 5000,
  });
  assert.equal(otherPromoterSameCode.status, 201);

  const badPercent = await createPromo(promoterAToken, {
    code: 'BAD',
    discount_type: 'percent',
    value: 101,
  });
  assert.equal(badPercent.status, 400);

  const foreignEvent = await createPromo(promoterAToken, {
    code: 'FOREIGN',
    event_id: eventBId,
    discount_type: 'fixed',
    value: 1000,
  });
  assert.equal(foreignEvent.status, 404);

  const idorPatch = await api(
    'PATCH',
    `/promotor/promos/${percent.body.id}`,
    { active: false },
    promoterBToken,
  );
  assert.equal(idorPatch.status, 404);
  const idorDelete = await api(
    'DELETE',
    `/promotor/promos/${percent.body.id}`,
    undefined,
    promoterBToken,
  );
  assert.equal(idorDelete.status, 404);

  const fixed = await createPromo(promoterAToken, {
    code: 'KURANG50',
    event_id: eventAId,
    discount_type: 'fixed',
    value: 50000,
  });
  assert.equal(fixed.status, 201);
  const scopedToB = await createPromo(promoterAToken, {
    code: 'KHUSUS',
    event_id: eventBId,
    discount_type: 'fixed',
    value: 1000,
  });
  assert.equal(scopedToB.status, 404);
  const scoped = await createPromo(promoterAToken, {
    code: 'EVENTA',
    event_id: eventAId,
    discount_type: 'fixed',
    value: 10000,
  });
  assert.equal(scoped.status, 201);
  const crossEvent = await createOrder(categoryEventB, 'EVENTA');
  assert.equal(crossEvent.status, 400);
  assert.equal(crossEvent.body.error.code, 'PROMO_INVALID');

  const expired = await createPromo(promoterAToken, {
    code: 'EXPIRED',
    discount_type: 'percent',
    value: 50,
    starts_at: new Date(now - 2 * hour).toISOString(),
    expires_at: new Date(now - hour).toISOString(),
  });
  assert.equal(expired.status, 201);
  const future = await createPromo(promoterAToken, {
    code: 'NANTI',
    discount_type: 'percent',
    value: 50,
    starts_at: new Date(now + hour).toISOString(),
  });
  assert.equal(future.status, 201);

  const applied = await createOrder(categoryPlain, 'hemat10', 2);
  assert.equal(applied.status, 201);
  const appliedId = await orderIdFor(applied.body.access_token);
  const storedApplied = await prisma.order.findUniqueOrThrow({ where: { id: appliedId } });
  assert.equal(storedApplied.unitPrice, 100000);
  assert.equal(storedApplied.discount, 20000);
  assert.equal(storedApplied.total, 180000);
  assert.equal(storedApplied.promoCodeId, percent.body.id);
  const detail = await api('GET', `/orders/${applied.body.access_token}`);
  assert.equal(detail.body.unit_price, 100000);
  assert.equal(detail.body.discount, 20000);
  assert.equal(detail.body.promo_code, 'HEMAT10');

  const exhausted = await createOrder(categoryPlain, 'HEMAT10');
  assert.equal(exhausted.status, 409);
  assert.equal(exhausted.body.error.code, 'PROMO_EXHAUSTED');

  const invalid = await createOrder(categoryPlain, 'TIDAKADA');
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'PROMO_INVALID');
  assert.equal((await createOrder(categoryPlain, 'EXPIRED')).body.error.code, 'PROMO_INVALID');
  assert.equal((await createOrder(categoryPlain, 'NANTI')).body.error.code, 'PROMO_INVALID');

  const fixedOrder = await createOrder(categoryPlain, 'KURANG50', 1);
  assert.equal(fixedOrder.status, 201);
  const fixedStored = await prisma.order.findUniqueOrThrow({
    where: { id: await orderIdFor(fixedOrder.body.access_token) },
  });
  assert.equal(fixedStored.total, 50000);
  assert.equal(fixedStored.discount, 50000);

  const huge = await createPromo(promoterAToken, {
    code: 'GRATIS',
    discount_type: 'fixed',
    value: 999999,
  });
  assert.equal(huge.status, 201);
  const freeOrder = await createOrder(categoryPlain, 'GRATIS');
  assert.equal(freeOrder.status, 201);
  const freeStored = await prisma.order.findUniqueOrThrow({
    where: { id: await orderIdFor(freeOrder.body.access_token) },
  });
  assert.equal(freeStored.total, 0);
  assert.equal(freeStored.discount, 100000);
});

test('promo: dua checkout bersamaan dengan max_uses 1, tepat satu berhasil', async () => {
  const race = await createPromo(promoterAToken, {
    code: 'RACE',
    discount_type: 'percent',
    value: 20,
    max_uses: 1,
  });
  assert.equal(race.status, 201);
  const results = await Promise.all([
    createOrder(categoryPlain, 'RACE', 1),
    createOrder(categoryPlain, 'RACE', 1),
  ]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409]);
  const failed = results.find((r) => r.status === 409);
  assert.equal(failed?.body.error.code, 'PROMO_EXHAUSTED');
  const stored = await prisma.promoCode.findUniqueOrThrow({ where: { id: race.body.id } });
  assert.equal(stored.usedCount, 1);
});

test('promo: kedaluwarsa mengembalikan kuota, pembayaran terlambat tidak melebihi max_uses', async () => {
  const promo = await createPromo(promoterAToken, {
    code: 'LEPAS',
    discount_type: 'fixed',
    value: 10000,
    max_uses: 1,
  });
  assert.equal(promo.status, 201);

  const first = await createOrder(categoryPlain, 'LEPAS');
  assert.equal(first.status, 201);
  const firstId = await orderIdFor(first.body.access_token);
  const beforeExpiry = await prisma.promoCode.findUniqueOrThrow({ where: { id: promo.body.id } });
  assert.equal(beforeExpiry.usedCount, 1);

  await prisma.order.update({
    where: { id: firstId },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  await runExpiryJob();
  const afterExpiry = await prisma.promoCode.findUniqueOrThrow({ where: { id: promo.body.id } });
  assert.equal(afterExpiry.usedCount, 0);
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: firstId } })).status, 'expired');

  const second = await createOrder(categoryPlain, 'LEPAS');
  assert.equal(second.status, 201);
  const secondId = await orderIdFor(second.body.access_token);
  const usedAgain = await prisma.promoCode.findUniqueOrThrow({ where: { id: promo.body.id } });
  assert.equal(usedAgain.usedCount, 1);

  const takenBefore = (await prisma.category.findUniqueOrThrow({ where: { id: categoryPlain } })).taken;
  await settlePaidOrder(firstId);
  const lateOrder = await prisma.order.findUniqueOrThrow({ where: { id: firstId } });
  assert.equal(lateOrder.status, 'needs_review');
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: secondId } })).status, 'pending');
  assert.equal(
    (await prisma.promoCode.findUniqueOrThrow({ where: { id: promo.body.id } })).usedCount,
    1,
  );
  assert.equal(
    (await prisma.category.findUniqueOrThrow({ where: { id: categoryPlain } })).taken,
    takenBefore,
  );
});

test('webhook memakai total setelah diskon', async () => {
  const promo = await createPromo(promoterAToken, {
    code: 'HOOK',
    discount_type: 'percent',
    value: 25,
  });
  assert.equal(promo.status, 201);
  const order = await createOrder(categoryPlain, 'HOOK', 1);
  assert.equal(order.status, 201);
  const orderId = await orderIdFor(order.body.access_token);

  const mismatch = await api('POST', '/webhooks/midtrans', webhookBody(orderId, '100000'));
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.body.error.code, 'AMOUNT_MISMATCH');

  const ok = await api('POST', '/webhooks/midtrans', webhookBody(orderId, '75000'));
  assert.equal(ok.status, 200);
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status, 'paid');
});

test('promo: hapus yang sudah dipakai ditolak, nonaktif lalu hapus berhasil', async () => {
  const used = await createPromo(promoterAToken, {
    code: 'TERPAKAI',
    discount_type: 'fixed',
    value: 1000,
  });
  assert.equal(used.status, 201);
  const order = await createOrder(categoryPlain, 'TERPAKAI');
  assert.equal(order.status, 201);
  const removeUsed = await api('DELETE', `/promotor/promos/${used.body.id}`, undefined, promoterAToken);
  assert.equal(removeUsed.status, 409);
  assert.equal(removeUsed.body.error.code, 'PROMO_HAS_ORDERS');

  const unused = await createPromo(promoterAToken, {
    code: 'HAPUS',
    discount_type: 'fixed',
    value: 1000,
  });
  assert.equal(unused.status, 201);
  const off = await api(
    'PATCH',
    `/promotor/promos/${unused.body.id}`,
    { active: false },
    promoterAToken,
  );
  assert.equal(off.status, 200);
  assert.equal(off.body.active, false);
  const removeUnused = await api(
    'DELETE',
    `/promotor/promos/${unused.body.id}`,
    undefined,
    promoterAToken,
  );
  assert.equal(removeUnused.status, 204);
  assert.equal(
    (await prisma.promoCode.findFirst({ where: { id: unused.body.id } })) === null,
    true,
  );
});
