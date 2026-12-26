import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { config } from 'dotenv';
import { Pool } from 'pg';

config({ path: ['.env', '../../.env'], quiet: true });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diset');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const eventId = randomUUID();
const categoryId = randomUUID();
const userId = randomUUID();
const orderId = randomUUID();
const ticketId = randomUUID();

before(async () => {
  await pool.query(
    `INSERT INTO events (id, name, venue, starts_at) VALUES ($1, 'Test', 'Test', now())`,
    [eventId],
  );
  await pool.query(
    `INSERT INTO categories (id, event_id, name, price, quota) VALUES ($1, $2, 'Test', 100000, 100)`,
    [categoryId, eventId],
  );
  await pool.query(
    `INSERT INTO users (id, email, password_hash, role) VALUES ($1, 'scanner@test', 'x', 'petugas')`,
    [userId],
  );
  await pool.query(
    `INSERT INTO orders (id, category_id, qty, total, buyer_name, buyer_email, access_token, expires_at)
     VALUES ($1, $2, 1, 100000, 'Test', 'buyer@test', 'tok-test', now() + interval '10 minutes')`,
    [orderId, categoryId],
  );
  await pool.query(
    `INSERT INTO tickets (id, order_id, seq) VALUES ($1, $2, 1)`,
    [ticketId, orderId],
  );
});

after(async () => {
  await pool.query('DELETE FROM tickets WHERE order_id = $1', [orderId]);
  await pool.query('DELETE FROM orders WHERE id = $1', [orderId]);
  await pool.query('DELETE FROM categories WHERE id = $1', [categoryId]);
  await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
  await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  await pool.end();
});

test('kuota: 500 request serentak untuk kuota 100 menghasilkan tepat 100 stok ditahan', async () => {
  const results = await Promise.all(
    Array.from({ length: 500 }, () =>
      pool.query(
        'UPDATE categories SET taken = taken + 1 WHERE id = $1 AND taken + 1 <= quota',
        [categoryId],
      ),
    ),
  );
  assert.equal(results.filter((r) => r.rowCount === 1).length, 100);
  const { rows } = await pool.query('SELECT taken FROM categories WHERE id = $1', [categoryId]);
  assert.equal(rows[0].taken, 100);
  await pool.query('UPDATE categories SET taken = 0 WHERE id = $1', [categoryId]);
});

test('CHECK: taken tidak bisa melebihi quota atau negatif', async () => {
  await assert.rejects(
    pool.query('UPDATE categories SET taken = quota + 1 WHERE id = $1', [categoryId]),
    { code: '23514' },
  );
  await assert.rejects(
    pool.query('UPDATE categories SET taken = -1 WHERE id = $1', [categoryId]),
    { code: '23514' },
  );
});

test('qty pesanan harus positif', async () => {
  await assert.rejects(
    pool.query(
      `INSERT INTO orders (id, category_id, qty, total, buyer_name, buyer_email, access_token, expires_at)
       VALUES ($1, $2, 0, 0, 'Test', 'bad@test', 'tok-bad', now())`,
      [randomUUID(), categoryId],
    ),
    { code: '23514' },
  );
});

test('scan: dua HP memindai tiket sama bersamaan, tepat satu diterima', async () => {
  const results = await Promise.all(
    Array.from({ length: 2 }, () =>
      pool.query(
        `UPDATE tickets SET used_at = now(), used_gate = 'G1', used_by = $2
         WHERE id = $1 AND used_at IS NULL`,
        [ticketId, userId],
      ),
    ),
  );
  assert.equal(results.filter((r) => r.rowCount === 1).length, 1);
  await pool.query('UPDATE tickets SET used_at = NULL, used_gate = NULL, used_by = NULL WHERE id = $1', [
    ticketId,
  ]);
});

test('tiket: (order_id, seq) unik', async () => {
  await assert.rejects(
    pool.query('INSERT INTO tickets (id, order_id, seq) VALUES ($1, $2, 1)', [randomUUID(), orderId]),
    { code: '23505' },
  );
});
