import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from './db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AppError } from './errors.js';
import { paymentUrlFor } from './payments.js';

export const ORDER_TTL_MS = 10 * 60 * 1000;

type StockRow = { category_id: string; qty: number };

async function issueTickets(tx: Prisma.TransactionClient, orderId: string, qty: number) {
  await tx.ticket.createMany({
    data: Array.from({ length: qty }, (_, i) => ({
      id: randomUUID(),
      orderId,
      seq: i + 1,
    })),
  });
}

/** pending -> expired dan kembalikan stok, bersyarat (hanya sekali). */
export async function expirePendingOrder(orderId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<StockRow[]>`
      UPDATE orders SET status = 'expired'
      WHERE id = ${orderId}::uuid AND status = 'pending'
      RETURNING category_id, qty`;
    if (rows.length === 0) return false;
    await tx.$executeRaw`
      UPDATE categories SET taken = taken - ${rows[0].qty}
      WHERE id = ${rows[0].category_id}::uuid`;
    return true;
  });
}

/** Job kedaluwarsa: pending yang lewat expires_at -> expired dan stok kembali, satu statement atomik. */
export async function runExpiryJob(): Promise<void> {
  await prisma.$executeRaw`
    WITH expired AS (
      UPDATE orders SET status = 'expired'
      WHERE status = 'pending' AND expires_at <= now()
      RETURNING category_id, qty
    ), released AS (
      SELECT category_id, SUM(qty)::int AS qty FROM expired GROUP BY category_id
    )
    UPDATE categories c SET taken = c.taken - r.qty
    FROM released r WHERE c.id = r.category_id`;
}

/** Pembayaran sah: pending -> paid + terbitkan tiket, atau expired -> coba tahan ulang stok. */
export async function settlePaidOrder(orderId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const pending = await tx.$queryRaw<StockRow[]>`
      UPDATE orders SET status = 'paid', paid_at = now()
      WHERE id = ${orderId}::uuid AND status = 'pending'
      RETURNING category_id, qty`;
    if (pending.length > 0) {
      await issueTickets(tx, orderId, pending[0].qty);
      return;
    }

    const current = await tx.order.findUnique({
      where: { id: orderId },
      select: { status: true, categoryId: true, qty: true },
    });
    if (!current || current.status !== 'expired') return;

    const held = await tx.$executeRaw`
      UPDATE categories SET taken = taken + ${current.qty}
      WHERE id = ${current.categoryId}::uuid AND taken + ${current.qty} <= quota`;
    if (held === 0) {
      await tx.$executeRaw`
        UPDATE orders SET status = 'needs_review'
        WHERE id = ${orderId}::uuid AND status = 'expired'`;
      return;
    }

    const moved = await tx.$executeRaw`
      UPDATE orders SET status = 'paid', paid_at = now()
      WHERE id = ${orderId}::uuid AND status = 'expired'`;
    if (moved === 0) {
      await tx.$executeRaw`
        UPDATE categories SET taken = taken - ${current.qty}
        WHERE id = ${current.categoryId}::uuid`;
      return;
    }
    await issueTickets(tx, orderId, current.qty);
  });
}

export interface CreateOrderInput {
  categoryId: string;
  qty: number;
  buyerName: string;
  buyerEmail: string;
}

export async function createOrder(input: CreateOrderInput) {
  const orderId = randomUUID();
  const accessToken = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ORDER_TTL_MS);

  const total = await prisma.$transaction(async (tx) => {
    const held = await tx.$queryRaw<{ price: number }[]>`
      UPDATE categories SET taken = taken + ${input.qty}
      WHERE id = ${input.categoryId}::uuid AND taken + ${input.qty} <= quota
      RETURNING price`;
    if (held.length === 0) {
      const category = await tx.category.findUnique({
        where: { id: input.categoryId },
        select: { id: true },
      });
      if (!category) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Kategori tidak ditemukan');
      throw new AppError(409, 'TICKET_SOLD_OUT', 'Tiket habis');
    }
    const total = held[0].price * input.qty;
    await tx.order.create({
      data: {
        id: orderId,
        categoryId: input.categoryId,
        qty: input.qty,
        total,
        buyerName: input.buyerName,
        buyerEmail: input.buyerEmail,
        accessToken,
        expiresAt,
      },
    });
    return total;
  });

  // Panggilan gateway di luar transaksi database.
  try {
    const paymentUrl = await paymentUrlFor({ id: orderId, total, expiresAt, accessToken });
    return {
      access_token: accessToken,
      payment_url: paymentUrl,
      expires_at: expiresAt.toISOString(),
    };
  } catch {
    await expirePendingOrder(orderId);
    throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Gagal membuat URL pembayaran');
  }
}
