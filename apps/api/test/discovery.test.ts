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
const userIds: string[] = [];
const eventIds: string[] = [];
const categoryIds: string[] = [];
const orderIds: string[] = [];
let adminToken = '';
let promotorToken = '';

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

async function createEvent(
  token: string,
  pathName: string,
  data: Record<string, unknown>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await api('POST', pathName, data, token);
  if (res.status === 201) eventIds.push(res.body.id as string);
  return res;
}

async function login(email: string, password: string) {
  const res = await api('POST', '/auth/login', { email, password });
  assert.equal(res.status, 200);
  return res.body.token as string;
}

let jakartaId = '';
let bandungCategory = '';

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const password = 'rahasia-test';
  const passwordHash = await hash(password, 4);
  const adminEmail = `admin-discovery-${suffix}@test.local`;
  const promotorEmail = `promotor-discovery-${suffix}@test.local`;
  const users = await Promise.all([
    prisma.user.create({
      data: { email: adminEmail, passwordHash, role: 'admin', status: 'approved' },
    }),
    prisma.user.create({
      data: { email: promotorEmail, passwordHash, role: 'promotor', status: 'approved' },
    }),
  ]);
  userIds.push(...users.map((u) => u.id));
  adminToken = await login(adminEmail, password);
  promotorToken = await login(promotorEmail, password);

  const jakarta = await createEvent(adminToken, '/admin/events', {
    name: 'Konser Jakarta Malam',
    venue: 'GBK',
    starts_at: '2027-01-10T12:00:00.000Z',
    published: true,
    description: 'Konser musik tahunan',
    city: 'Jakarta',
    category_label: 'Musik',
    venue_address: 'Jl. Pintu Satu Senayan',
    map_url: 'https://maps.example.com/gbk',
    lineup: 'Band A, Band B',
    schedule: '18:00 Gerbang, 19:00 Mulai',
    faq: [{ question: 'Ada parkir?', answer: 'Ada' }],
  });
  assert.equal(jakarta.status, 201);
  jakartaId = jakarta.body.id as string;

  const bandung = await createEvent(adminToken, '/admin/events', {
    name: 'Festival Bandung',
    venue: 'Gedung Sate',
    starts_at: '2027-02-10T12:00:00.000Z',
    published: true,
    city: 'Bandung',
    category_label: 'Festival',
    lineup: 'Penyanyi C',
  });
  assert.equal(bandung.status, 201);
  assert.equal((bandung.body.faq as unknown[]).length, 0);

  const draft = await createEvent(adminToken, '/admin/events', {
    name: 'Konser Jakarta Draft',
    venue: 'GBK',
    starts_at: '2027-01-11T12:00:00.000Z',
    published: false,
    city: 'Jakarta',
    category_label: 'Musik',
  });
  assert.equal(draft.status, 201);

  for (const [eventId, name] of [
    [jakartaId, 'VIP'],
    [bandung.body.id as string, 'Reguler'],
  ] as const) {
    const res = await api(
      'POST',
      '/admin/categories',
      { event_id: eventId, name, price: 100000, quota: 5 },
      adminToken,
    );
    assert.equal(res.status, 201);
    categoryIds.push(res.body.id as string);
    if (eventId === jakartaId) bandungCategory = res.body.id as string;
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
  await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.auditLog.deleteMany({ where: { entityId: { in: eventIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

test('filter event: q, kota, kategori, tanggal, case-insensitive, meta opsi', async () => {
  const byCity = await api('GET', '/events?city=jakarta');
  assert.equal(byCity.status, 200);
  assert.deepEqual(
    byCity.body.events.map((e: { id: string }) => e.id),
    [jakartaId],
  );
  assert.deepEqual(byCity.body.filters.cities, ['Bandung', 'Jakarta']);
  assert.deepEqual(byCity.body.filters.categories, ['Festival', 'Musik']);

  const byCategory = await api('GET', '/events?category=festival');
  assert.deepEqual(
    byCategory.body.events.map((e: { name: string }) => e.name),
    ['Festival Bandung'],
  );

  const byQ = await api('GET', '/events?q=penyanyi%20c');
  assert.deepEqual(
    byQ.body.events.map((e: { name: string }) => e.name),
    ['Festival Bandung'],
  );

  const byDate = await api(
    'GET',
    '/events?date_from=2027-01-01T00:00:00.000Z&date_to=2027-01-31T23:59:59.000Z',
  );
  assert.deepEqual(
    byDate.body.events.map((e: { id: string }) => e.id),
    [jakartaId],
  );

  const byDescription = await api('GET', '/events?q=tahunan');
  assert.deepEqual(
    byDescription.body.events.map((e: { id: string }) => e.id),
    [jakartaId],
  );

  const empty = await api('GET', '/events?city=Jakarta&category=Festival');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.events, []);

  const invalidDate = await api('GET', '/events?date_from=2027-01-01T00:00:00.000Z&date_to=2026-01-01T00:00:00.000Z');
  assert.equal(invalidDate.status, 400);
  assert.equal(invalidDate.body.error.code, 'VALIDATION_ERROR');

  const malformed = await api('GET', '/events?date_from=besok');
  assert.equal(malformed.status, 400);
});

test('detail event: field lengkap, faq, server_time, dan draft tetap 404', async () => {
  const detail = await api('GET', `/events/${jakartaId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.description, 'Konser musik tahunan');
  assert.equal(detail.body.city, 'Jakarta');
  assert.equal(detail.body.category_label, 'Musik');
  assert.equal(detail.body.venue_address, 'Jl. Pintu Satu Senayan');
  assert.equal(detail.body.map_url, 'https://maps.example.com/gbk');
  assert.equal(detail.body.lineup, 'Band A, Band B');
  assert.equal(detail.body.schedule, '18:00 Gerbang, 19:00 Mulai');
  assert.deepEqual(detail.body.faq, [{ question: 'Ada parkir?', answer: 'Ada' }]);
  assert.ok(!Number.isNaN(Date.parse(detail.body.server_time)));

  const list = await api('GET', '/events?city=jakarta');
  const draft = await prisma.event.findFirst({ where: { name: 'Konser Jakarta Draft' } });
  assert.ok(draft);
  assert.ok(!list.body.events.some((e: { id: string }) => e.id === draft.id));
  assert.equal((await api('GET', `/events/${draft.id}`)).status, 404);
});

test('order menyertakan server_time', async () => {
  const res = await api('POST', '/orders', {
    category_id: bandungCategory,
    qty: 1,
    buyer_name: 'Budi',
    buyer_email: 'budi-discovery@test.local',
  });
  assert.equal(res.status, 201);
  const order = await prisma.order.findUniqueOrThrow({
    where: { accessToken: res.body.access_token },
    select: { id: true },
  });
  orderIds.push(order.id);
  const detail = await api('GET', `/orders/${res.body.access_token}`);
  assert.equal(detail.status, 200);
  assert.ok(!Number.isNaN(Date.parse(detail.body.server_time)));
});

test('promotor dapat menyimpan detail event draft dan admin mengedit detail event', async () => {
  const created = await createEvent(promotorToken, '/promotor/events', {
    name: 'Konser Promotor Detail',
    venue: 'Aula',
    starts_at: '2027-03-01T12:00:00.000Z',
    description: 'Deskripsi promotor',
    city: 'Yogyakarta',
    category_label: 'Teater',
    venue_address: 'Jl. Malioboro',
    map_url: 'https://maps.example.com/aula',
    lineup: 'Teater D',
    schedule: '19:00 Mulai',
    faq: [{ question: 'Durasi?', answer: '2 jam' }],
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.description, 'Deskripsi promotor');
  assert.equal((created.body.faq as { question: string }[])[0].question, 'Durasi?');

  const patched = await api(
    'PATCH',
    `/promotor/events/${created.body.id}`,
    {
      description: 'Deskripsi baru',
      faq: null,
      map_url: null,
    },
    promotorToken,
  );
  assert.equal(patched.status, 200);
  assert.equal(patched.body.description, 'Deskripsi baru');
  assert.deepEqual(patched.body.faq, []);
  assert.equal(patched.body.map_url, null);

  await api('POST', `/promotor/events/${created.body.id}/submit`, undefined, promotorToken);
  const approved = await api('POST', `/admin/events/${created.body.id}/approve`, undefined, adminToken);
  assert.equal(approved.status, 200);

  const adminPatch = await api(
    'PATCH',
    `/admin/events/${created.body.id}`,
    { description: 'Diedit admin', faq: [{ question: 'Q', answer: 'A' }] },
    adminToken,
  );
  assert.equal(adminPatch.status, 200);
  const publicDetail = await api('GET', `/events/${created.body.id}`);
  assert.equal(publicDetail.body.description, 'Diedit admin');
  assert.deepEqual(publicDetail.body.faq, [{ question: 'Q', answer: 'A' }]);

  const badMap = await api(
    'PATCH',
    `/admin/events/${created.body.id}`,
    { map_url: 'bukan-url' },
    adminToken,
  );
  assert.equal(badMap.status, 400);
  const scriptMap = await api(
    'PATCH',
    `/admin/events/${created.body.id}`,
    { map_url: 'javascript:alert(1)' },
    adminToken,
  );
  assert.equal(scriptMap.status, 400);
  const scriptPoster = await api(
    'PATCH',
    `/admin/events/${created.body.id}`,
    { poster_url: 'javascript:alert(1)' },
    adminToken,
  );
  assert.equal(scriptPoster.status, 400);
});
