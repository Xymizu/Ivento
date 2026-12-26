import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL;
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD;
const QUOTA = Number(__ENV.QUOTA || 100);
const VUS = Number(__ENV.VUS || 500);

const created = new Counter('orders_created');
const soldOut = new Counter('orders_sold_out');
const unexpected = new Counter('orders_unexpected');
const dialRetries = new Counter('orders_dial_retries');

export const options = {
  scenarios: {
    burst: {
      executor: 'shared-iterations',
      vus: VUS,
      iterations: VUS,
      maxDuration: '60s',
    },
  },
  thresholds: {
    orders_created: [`count==${QUOTA}`],
    orders_sold_out: [`count==${VUS - QUOTA}`],
    orders_unexpected: ['count==0'],
  },
};

function jsonHeaders(token) {
  return {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
}

export function setup() {
  const login = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    jsonHeaders(),
  );
  if (login.status !== 200) throw new Error(`Login admin gagal: HTTP ${login.status}`);
  const token = login.json('token');

  const event = http.post(
    `${BASE_URL}/admin/events`,
    JSON.stringify({
      name: `Load test ${Date.now()}`,
      venue: 'GBK',
      starts_at: '2026-12-31T12:00:00.000Z',
      published: true,
    }),
    jsonHeaders(token),
  );
  if (event.status !== 201) throw new Error(`Buat event gagal: HTTP ${event.status}`);
  const eventId = event.json('id');
  console.log(`LOAD_TEST_EVENT_ID=${eventId}`);

  const category = http.post(
    `${BASE_URL}/admin/categories`,
    JSON.stringify({ event_id: eventId, name: 'Reguler', price: 100000, quota: QUOTA }),
    jsonHeaders(token),
  );
  if (category.status !== 201) throw new Error(`Buat kategori gagal: HTTP ${category.status}`);

  return { token, eventId, categoryId: category.json('id'), quota: QUOTA };
}

export default function (data) {
  const body = JSON.stringify({
    category_id: data.categoryId,
    qty: 1,
    buyer_name: `Load ${__VU}`,
    buyer_email: `load-${__VU}-${__ITER}@example.com`,
  });
  let res;
  for (let attempt = 0; attempt < 10; attempt++) {
    res = http.post(`${BASE_URL}/orders`, body, jsonHeaders());
    // Windows loopback menolak sebagian koneksi saat 500 dial serentak; koneksi yang
    // ditolak belum menyentuh server, jadi aman diulang. Di Linux retry ini biasanya 0.
    if (res.status !== 0 || !/connection refused/i.test(res.error ?? '')) break;
    dialRetries.add(1);
    sleep(0.05 * (attempt + 1));
  }

  if (res.status === 201) created.add(1);
  else if (res.status === 409 && res.json('error.code') === 'TICKET_SOLD_OUT') soldOut.add(1);
  else unexpected.add(1);

  check(res, {
    'status 201 atau 409': (r) => r.status === 201 || r.status === 409,
  });
}

export function teardown(data) {
  const events = http.get(`${BASE_URL}/admin/events`, jsonHeaders(data.token));
  if (events.status !== 200) throw new Error(`Gagal membaca event: HTTP ${events.status}`);
  const event = events.json('events').find((e) => e.id === data.eventId);
  const taken = event.categories.reduce((sum, c) => sum + c.taken, 0);
  console.log(`LOAD_TEST_RESULT taken=${taken} quota=${data.quota}`);
  if (taken > data.quota) throw new Error(`OVERSOLD: taken ${taken} > quota ${data.quota}`);
}
