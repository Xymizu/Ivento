import 'dotenv/config';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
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
const { settlePaidOrder } = await import('../src/orders.js');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

let server: Server;
let baseUrl = '';
const userIds: string[] = [];
const eventIds: string[] = [];
const categoryIds: string[] = [];
const orderIds: string[] = [];
let adminId = '';
let promoterId = '';
let adminEmail = '';
let promoterEmail = '';
let adminToken = '';
let promoterToken = '';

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
  return { status: res.status, text, body: isJson && text ? JSON.parse(text) : null };
}

async function createCategory(eventId: string, quota: number, taken = 0) {
  const category = await prisma.category.create({
    data: { eventId, name: `Kat-${randomUUID().slice(0, 6)}`, price: 100000, quota, taken },
  });
  categoryIds.push(category.id);
  return category;
}

async function createNeedsReviewOrder(input: {
  categoryId: string;
  qty: number;
  promoCodeId?: string;
  total?: number;
  paidAt?: Date | null;
}) {
  const order = await prisma.order.create({
    data: {
      id: randomUUID(),
      categoryId: input.categoryId,
      qty: input.qty,
      total: input.total ?? 100000 * input.qty,
      buyerName: 'Budi Review',
      buyerEmail: `review-${suffix}@test.local`,
      status: 'needs_review',
      accessToken: `tok-${randomUUID()}`,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      paidAt: input.paidAt ?? new Date(),
      promoCodeId: input.promoCodeId ?? null,
    },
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
  adminEmail = `admin-ops-${suffix}@test.local`;
  promoterEmail = `promotor-ops-${suffix}@test.local`;
  const admin = await prisma.user.create({
    data: { email: adminEmail, passwordHash, role: 'admin', status: 'approved' },
  });
  const promoter = await prisma.user.create({
    data: { email: promoterEmail, passwordHash, role: 'promotor', status: 'approved' },
  });
  adminId = admin.id;
  promoterId = promoter.id;
  userIds.push(admin.id, promoter.id);
  const adminLogin = await api('POST', '/auth/login', { email: adminEmail, password });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token;
  const promoterLogin = await api('POST', '/auth/login', { email: promoterEmail, password });
  assert.equal(promoterLogin.status, 200);
  promoterToken = promoterLogin.body.token;

  const event = await prisma.event.create({
    data: {
      name: 'Event Admin Ops',
      venue: 'GBK',
      startsAt: new Date('2027-10-01T12:00:00.000Z'),
      promoterId,
      status: 'approved',
      published: true,
    },
  });
  eventIds.push(event.id);
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.emailOutbox.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.ticket.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.promoCode.deleteMany({ where: { promoterId } });
  await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

test('needs_review: resolve mark_paid sukses, stok/promo/tiket/email/audit; otorisasi & validasi', async () => {
  const category = await createCategory(eventIds[0], 5, 1);
  const promo = await prisma.promoCode.create({
    data: {
      promoterId,
      code: `PROMO-${suffix}`,
      discountType: 'fixed',
      value: 10000,
      maxUses: 2,
      usedCount: 1,
      active: true,
    },
  });
  const order = await createNeedsReviewOrder({
    categoryId: category.id,
    qty: 2,
    promoCodeId: promo.id,
    total: 190000,
    paidAt: new Date('2027-07-01T00:00:00.000Z'),
  });

  const noAuth = await api('GET', '/admin/needs-review');
  assert.equal(noAuth.status, 401);
  const nonAdmin = await api('GET', '/admin/needs-review', undefined, promoterToken);
  assert.equal(nonAdmin.status, 403);
  const resolveNonAdmin = await api(
    'POST',
    `/admin/orders/${order.id}/resolve`,
    { action: 'mark_paid', reason: 'cek' },
    promoterToken,
  );
  assert.equal(resolveNonAdmin.status, 403);

  const list = await api('GET', '/admin/needs-review', undefined, adminToken);
  assert.equal(list.status, 200);
  const listed = list.body.orders.find((o: { id: string }) => o.id === order.id);
  assert.ok(listed);
  assert.equal(listed.qty, 2);
  assert.equal(listed.total, 190000);
  assert.equal(listed.buyer_email, `review-${suffix}@test.local`);
  assert.equal(listed.event.id, eventIds[0]);
  assert.equal(listed.promo_code, promo.code);
  assert.ok(listed.paid_at);

  const badAction = await api(
    'POST',
    `/admin/orders/${order.id}/resolve`,
    { action: 'refund', reason: 'x' },
    adminToken,
  );
  assert.equal(badAction.status, 400);
  assert.equal(badAction.body.error.code, 'VALIDATION_ERROR');
  const emptyReason = await api(
    'POST',
    `/admin/orders/${order.id}/resolve`,
    { action: 'mark_paid', reason: '   ' },
    adminToken,
  );
  assert.equal(emptyReason.status, 400);
  const missing = await api(
    'POST',
    `/admin/orders/${randomUUID()}/resolve`,
    { action: 'mark_paid', reason: 'x' },
    adminToken,
  );
  assert.equal(missing.status, 404);

  const resolved = await api(
    'POST',
    `/admin/orders/${order.id}/resolve`,
    { action: 'mark_paid', reason: 'Dana sudah masuk, stok masih ada' },
    adminToken,
  );
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.status, 'paid');

  const stored = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    include: { tickets: true, emailOutbox: true, category: true, promoCode: true },
  });
  assert.equal(stored.status, 'paid');
  assert.ok(stored.paidAt);
  assert.equal(stored.category.taken, 3);
  assert.equal(stored.promoCode?.usedCount, 2);
  assert.equal(stored.tickets.length, 2);
  assert.equal(stored.emailOutbox?.template, 'eticket');
  assert.equal(stored.emailOutbox?.status, 'sent');

  const audit = await prisma.auditLog.findFirstOrThrow({
    where: { action: 'order_resolve', entityId: order.id },
  });
  assert.equal(audit.actorUserId, adminId);
  assert.equal(audit.actorRole, 'admin');
  assert.deepEqual(audit.metadata, {
    resolution: 'mark_paid',
    reason: 'Dana sudah masuk, stok masih ada',
  });

  const again = await api(
    'POST',
    `/admin/orders/${order.id}/resolve`,
    { action: 'mark_paid', reason: 'ulang' },
    adminToken,
  );
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'INVALID_ORDER_STATE');
  assert.equal(await prisma.ticket.count({ where: { orderId: order.id } }), 2);
  assert.equal(await prisma.emailOutbox.count({ where: { orderId: order.id } }), 1);
});

test('needs_review: mark_paid gagal stok/promo rollback total, cancel tanpa ubah stok', async () => {
  // Gagal stok.
  const fullCategory = await createCategory(eventIds[0], 2, 2);
  const stockOrder = await createNeedsReviewOrder({ categoryId: fullCategory.id, qty: 1 });
  const stockFail = await api(
    'POST',
    `/admin/orders/${stockOrder.id}/resolve`,
    { action: 'mark_paid', reason: 'coba' },
    adminToken,
  );
  assert.equal(stockFail.status, 409);
  assert.equal(stockFail.body.error.code, 'STOCK_UNAVAILABLE');
  const stockAfter = await prisma.order.findUniqueOrThrow({
    where: { id: stockOrder.id },
    include: { category: true, tickets: true, emailOutbox: true },
  });
  assert.equal(stockAfter.status, 'needs_review');
  assert.equal(stockAfter.category.taken, 2);
  assert.equal(stockAfter.tickets.length, 0);
  assert.equal(stockAfter.emailOutbox, null);

  // Gagal promo (kuota penuh) -> stok yang sempat ditahan harus rollback.
  const category = await createCategory(eventIds[0], 10, 0);
  const promo = await prisma.promoCode.create({
    data: {
      promoterId,
      code: `FULL-${suffix}`,
      discountType: 'percent',
      value: 10,
      maxUses: 1,
      usedCount: 1,
      active: true,
    },
  });
  const promoOrder = await createNeedsReviewOrder({
    categoryId: category.id,
    qty: 2,
    promoCodeId: promo.id,
  });
  const promoFail = await api(
    'POST',
    `/admin/orders/${promoOrder.id}/resolve`,
    { action: 'mark_paid', reason: 'coba' },
    adminToken,
  );
  assert.equal(promoFail.status, 409);
  assert.equal(promoFail.body.error.code, 'PROMO_UNAVAILABLE');
  const promoAfter = await prisma.order.findUniqueOrThrow({
    where: { id: promoOrder.id },
    include: { category: true, tickets: true, emailOutbox: true, promoCode: true },
  });
  assert.equal(promoAfter.status, 'needs_review');
  assert.equal(promoAfter.category.taken, 0);
  assert.equal(promoAfter.promoCode?.usedCount, 1);
  assert.equal(promoAfter.tickets.length, 0);
  assert.equal(promoAfter.emailOutbox, null);

  // Cancel: status expired, stok/kuota tidak berubah, alasan tercatat.
  const cancelCategory = await createCategory(eventIds[0], 5, 1);
  const cancelOrder = await createNeedsReviewOrder({ categoryId: cancelCategory.id, qty: 2 });
  const cancelled = await api(
    'POST',
    `/admin/orders/${cancelOrder.id}/resolve`,
    { action: 'cancel', reason: 'Refund manual lewat transfer' },
    adminToken,
  );
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.status, 'expired');
  const cancelStored = await prisma.order.findUniqueOrThrow({
    where: { id: cancelOrder.id },
    include: { category: true, tickets: true, emailOutbox: true },
  });
  assert.equal(cancelStored.status, 'expired');
  assert.equal(cancelStored.category.taken, 1);
  assert.equal(cancelStored.tickets.length, 0);
  assert.equal(cancelStored.emailOutbox, null);
  const cancelAudit = await prisma.auditLog.findFirstOrThrow({
    where: { action: 'order_resolve', entityId: cancelOrder.id },
  });
  assert.deepEqual(cancelAudit.metadata, {
    resolution: 'cancel',
    reason: 'Refund manual lewat transfer',
  });
  const cancelAgain = await api(
    'POST',
    `/admin/orders/${cancelOrder.id}/resolve`,
    { action: 'cancel', reason: 'ulang' },
    adminToken,
  );
  assert.equal(cancelAgain.status, 409);

  // Order non-needs_review tidak bisa di-resolve.
  const paidOrder = await prisma.order.create({
    data: {
      id: randomUUID(),
      categoryId: category.id,
      qty: 1,
      total: 100000,
      buyerName: 'Paid',
      buyerEmail: 'paid@test.local',
      status: 'paid',
      accessToken: `tok-${randomUUID()}`,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  orderIds.push(paidOrder.id);
  const notReview = await api(
    'POST',
    `/admin/orders/${paidOrder.id}/resolve`,
    { action: 'cancel', reason: 'x' },
    adminToken,
  );
  assert.equal(notReview.status, 409);
  assert.equal(notReview.body.error.code, 'INVALID_ORDER_STATE');
});

test('needs_review: transisi bayar terlambat mengisi paid_at dan resolve paralel hanya satu sukses', async () => {
  // Transisi expired -> needs_review saat stok penuh mengisi paid_at.
  const fullCategory = await createCategory(eventIds[0], 1, 1);
  const expiredOrder = await prisma.order.create({
    data: {
      id: randomUUID(),
      categoryId: fullCategory.id,
      qty: 1,
      total: 100000,
      buyerName: 'Terlambat',
      buyerEmail: `late-${suffix}@test.local`,
      status: 'expired',
      accessToken: `tok-${randomUUID()}`,
      expiresAt: new Date(Date.now() - 60_000),
    },
  });
  orderIds.push(expiredOrder.id);
  await settlePaidOrder(expiredOrder.id);
  const review = await prisma.order.findUniqueOrThrow({ where: { id: expiredOrder.id } });
  assert.equal(review.status, 'needs_review');
  assert.ok(review.paidAt);

  // Dua resolve mark_paid paralel: tepat satu berhasil.
  const category = await createCategory(eventIds[0], 10, 0);
  const order = await createNeedsReviewOrder({ categoryId: category.id, qty: 2 });
  const [res1, res2] = await Promise.all([
    api(
      'POST',
      `/admin/orders/${order.id}/resolve`,
      { action: 'mark_paid', reason: 'paralel 1' },
      adminToken,
    ),
    api(
      'POST',
      `/admin/orders/${order.id}/resolve`,
      { action: 'mark_paid', reason: 'paralel 2' },
      adminToken,
    ),
  ]);
  assert.deepEqual([res1.status, res2.status].sort(), [200, 409]);
  const stored = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    include: { category: true, tickets: true, emailOutbox: true },
  });
  assert.equal(stored.status, 'paid');
  assert.equal(stored.category.taken, 2);
  assert.equal(stored.tickets.length, 2);
  assert.equal(stored.emailOutbox?.status, 'sent');
  assert.equal(
    await prisma.auditLog.count({
      where: { action: 'order_resolve', entityId: order.id },
    }),
    1,
  );
});

test('audit log: pencatatan aksi admin/promotor dan filter aktor/aksi/tanggal/paginasi', async () => {
  const noAuth = await api('GET', '/admin/audit-logs');
  assert.equal(noAuth.status, 401);
  const nonAdmin = await api('GET', '/admin/audit-logs', undefined, promoterToken);
  assert.equal(nonAdmin.status, 403);

  const start = Date.now();
  // Aksi admin: login sudah tercatat di before; create/patch/delete event & kategori.
  const createdEvent = await api(
    'POST',
    '/admin/events',
    {
      name: 'Event Audit Baru',
      venue: 'Aula',
      starts_at: '2027-11-01T12:00:00.000Z',
      published: false,
    },
    adminToken,
  );
  assert.equal(createdEvent.status, 201);
  eventIds.push(createdEvent.body.id);
  const patchedEvent = await api(
    'PATCH',
    `/admin/events/${createdEvent.body.id}`,
    { name: 'Event Audit Diubah' },
    adminToken,
  );
  assert.equal(patchedEvent.status, 200);
  const createdCategory = await api(
    'POST',
    '/admin/categories',
    { event_id: createdEvent.body.id, name: 'Kat Audit', price: 50000, quota: 10 },
    adminToken,
  );
  assert.equal(createdCategory.status, 201);
  categoryIds.push(createdCategory.body.id);
  const patchedCategory = await api(
    'PATCH',
    `/admin/categories/${createdCategory.body.id}`,
    { price: 60000 },
    adminToken,
  );
  assert.equal(patchedCategory.status, 200);
  const deletedCategory = await api(
    'DELETE',
    `/admin/categories/${createdCategory.body.id}`,
    undefined,
    adminToken,
  );
  assert.equal(deletedCategory.status, 204);
  const deletedEvent = await api(
    'DELETE',
    `/admin/events/${createdEvent.body.id}`,
    undefined,
    adminToken,
  );
  assert.equal(deletedEvent.status, 204);

  // Aksi promotor: event create/update/submit, jadwal & promo CRUD.
  const promoterEvent = await api(
    'POST',
    '/promotor/events',
    {
      name: 'Event Promotor Audit',
      venue: 'Senayan',
      starts_at: '2027-12-01T12:00:00.000Z',
    },
    promoterToken,
  );
  assert.equal(promoterEvent.status, 201);
  eventIds.push(promoterEvent.body.id);
  const promoterPatch = await api(
    'PATCH',
    `/promotor/events/${promoterEvent.body.id}`,
    { venue: 'Istora' },
    promoterToken,
  );
  assert.equal(promoterPatch.status, 200);
  const promoterSubmit = await api(
    'POST',
    `/promotor/events/${promoterEvent.body.id}/submit`,
    undefined,
    promoterToken,
  );
  assert.equal(promoterSubmit.status, 200);

  const promoterCategory = await createCategory(promoterEvent.body.id, 10);
  const windowRes = await api(
    'POST',
    `/promotor/categories/${promoterCategory.id}/sale-windows`,
    {
      name: 'Presale',
      starts_at: '2027-01-01T00:00:00.000Z',
      ends_at: '2027-01-10T00:00:00.000Z',
      price: 75000,
    },
    promoterToken,
  );
  assert.equal(windowRes.status, 201);
  const windowPatch = await api(
    'PATCH',
    `/promotor/sale-windows/${windowRes.body.id}`,
    { price: 80000 },
    promoterToken,
  );
  assert.equal(windowPatch.status, 200);
  const windowDelete = await api(
    'DELETE',
    `/promotor/sale-windows/${windowRes.body.id}`,
    undefined,
    promoterToken,
  );
  assert.equal(windowDelete.status, 204);

  const promoCode = `AUDIT-${suffix}`.slice(0, 40).toUpperCase();
  const promoRes = await api(
    'POST',
    '/promotor/promos',
    {
      code: promoCode,
      discount_type: 'fixed',
      value: 5000,
    },
    promoterToken,
  );
  assert.equal(promoRes.status, 201);
  const promoPatch = await api(
    'PATCH',
    `/promotor/promos/${promoRes.body.id}`,
    { active: false },
    promoterToken,
  );
  assert.equal(promoPatch.status, 200);
  const promoDelete = await api(
    'DELETE',
    `/promotor/promos/${promoRes.body.id}`,
    undefined,
    promoterToken,
  );
  assert.equal(promoDelete.status, 204);

  const expectedAdminActions = [
    'admin_login',
    'event_create',
    'event_update',
    'category_create',
    'category_update',
    'category_delete',
    'event_delete',
  ];
  for (const action of expectedAdminActions) {
    const rows = await prisma.auditLog.findMany({ where: { actorUserId: adminId, action } });
    assert.ok(rows.length >= 1, `aksi admin ${action} harus tercatat`);
  }
  const expectedPromoterActions = [
    'event_create',
    'event_update',
    'event_submit',
    'sale_window_create',
    'sale_window_update',
    'sale_window_delete',
    'promo_create',
    'promo_update',
    'promo_delete',
  ];
  for (const action of expectedPromoterActions) {
    const rows = await prisma.auditLog.findMany({ where: { actorUserId: promoterId, action } });
    assert.ok(rows.length >= 1, `aksi promotor ${action} harus tercatat`);
  }

  // Filter aktor via UUID & email.
  const byAdminUuid = await api(
    'GET',
    `/admin/audit-logs?actor=${adminId}&action=event_create`,
    undefined,
    adminToken,
  );
  assert.equal(byAdminUuid.status, 200);
  assert.ok(byAdminUuid.body.total >= 1);
  assert.ok(
    byAdminUuid.body.logs.every(
      (l: { actor_user_id: string; action: string }) =>
        l.actor_user_id === adminId && l.action === 'event_create',
    ),
  );
  assert.equal(byAdminUuid.body.logs[0].actor_email, adminEmail);

  const byPromoterEmail = await api(
    'GET',
    `/admin/audit-logs?actor=${encodeURIComponent(promoterEmail)}&action=promo_create`,
    undefined,
    adminToken,
  );
  assert.equal(byPromoterEmail.status, 200);
  assert.equal(byPromoterEmail.body.total, 1);
  assert.equal(byPromoterEmail.body.logs[0].actor_user_id, promoterId);
  assert.equal(byPromoterEmail.body.logs[0].actor_email, promoterEmail);
  assert.equal(byPromoterEmail.body.logs[0].metadata.code, promoCode);

  // Filter tanggal + paginasi + urutan terbaru dulu.
  const fromIso = new Date(start - 1000).toISOString();
  const toIso = new Date(Date.now() + 1000).toISOString();
  const allRecent = await api(
    'GET',
    `/admin/audit-logs?actor=${promoterId}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(
      toIso,
    )}&limit=3&offset=0`,
    undefined,
    adminToken,
  );
  assert.equal(allRecent.status, 200);
  assert.equal(allRecent.body.logs.length, 3);
  assert.ok(allRecent.body.total >= expectedPromoterActions.length);
  const times = allRecent.body.logs.map((l: { created_at: string }) => l.created_at);
  assert.deepEqual(times, [...times].sort().reverse());
  const page2 = await api(
    'GET',
    `/admin/audit-logs?actor=${promoterId}&limit=3&offset=3`,
    undefined,
    adminToken,
  );
  assert.equal(page2.status, 200);
  assert.equal(page2.body.total, allRecent.body.total);
  assert.notEqual(page2.body.logs[0].id, allRecent.body.logs[0].id);

  // Rentang di luar waktu tidak cocok.
  const oldRange = await api(
    'GET',
    '/admin/audit-logs?from=2020-01-01T00:00:00.000Z&to=2020-01-02T00:00:00.000Z',
    undefined,
    adminToken,
  );
  assert.equal(oldRange.status, 200);
  assert.deepEqual(oldRange.body, { logs: [], total: 0 });

  // Aktor tidak dikenal -> kosong; validasi input buruk -> 400.
  const unknownActor = await api(
    'GET',
    '/admin/audit-logs?actor=tidak-ada@test.local',
    undefined,
    adminToken,
  );
  assert.equal(unknownActor.status, 200);
  assert.deepEqual(unknownActor.body, { logs: [], total: 0 });
  const invalidCases = [
    '/admin/audit-logs?action=',
    '/admin/audit-logs?from=kemarin',
    '/admin/audit-logs?limit=0',
    '/admin/audit-logs?offset=-1',
    `/admin/audit-logs?from=${encodeURIComponent(toIso)}&to=${encodeURIComponent(fromIso)}`,
  ];
  for (const pathName of invalidCases) {
    const res = await api('GET', pathName, undefined, adminToken);
    assert.equal(res.status, 400, pathName);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  }
});
