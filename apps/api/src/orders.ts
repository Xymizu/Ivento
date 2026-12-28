import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from './db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { processEmailOutbox, queueTicketEmail } from './email.js';
import { AppError } from './errors.js';
import { paymentUrlFor } from './payments.js';

export const ORDER_TTL_MS = 10 * 60 * 1000;

type StockRow = { category_id: string; qty: number; promo_code_id: string | null };

async function issueTickets(tx: Prisma.TransactionClient, orderId: string, qty: number) {
  await tx.ticket.createMany({
    data: Array.from({ length: qty }, (_, i) => ({
      id: randomUUID(),
      orderId,
      seq: i + 1,
    })),
  });
}

/** pending -> expired dan kembalikan stok + kuota promo, bersyarat (hanya sekali). */
export async function expirePendingOrder(orderId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<StockRow[]>`
      UPDATE orders SET status = 'expired'
      WHERE id = ${orderId}::uuid AND status = 'pending'
      RETURNING category_id, qty, promo_code_id`;
    if (rows.length === 0) return false;
    await tx.$executeRaw`
      UPDATE categories SET taken = taken - ${rows[0].qty}
      WHERE id = ${rows[0].category_id}::uuid`;
    if (rows[0].promo_code_id) {
      await tx.$executeRaw`
        UPDATE promo_codes SET used_count = used_count - 1
        WHERE id = ${rows[0].promo_code_id}::uuid AND used_count > 0`;
    }
    return true;
  });
}

/** Job kedaluwarsa: pending yang lewat expires_at -> expired, kembalikan stok + kuota promo. */
export async function runExpiryJob(): Promise<void> {
  await prisma.$queryRaw`
    WITH expired AS (
      UPDATE orders SET status = 'expired'
      WHERE status = 'pending' AND expires_at <= now()
      RETURNING category_id, qty, promo_code_id
    ), released AS (
      SELECT category_id, SUM(qty)::int AS qty FROM expired GROUP BY category_id
    ), released_promo AS (
      SELECT promo_code_id, COUNT(*)::int AS uses
      FROM expired WHERE promo_code_id IS NOT NULL GROUP BY promo_code_id
    ), updated_categories AS (
      UPDATE categories c SET taken = c.taken - r.qty
      FROM released r WHERE c.id = r.category_id
      RETURNING c.id
    ), updated_promos AS (
      UPDATE promo_codes p SET used_count = GREATEST(p.used_count - r.uses, 0)
      FROM released_promo r WHERE p.id = r.promo_code_id
      RETURNING p.id
    )
    SELECT count(*)::int AS expired FROM expired`;
}

/** Pembayaran sah: pending -> paid + terbitkan tiket, atau expired -> coba tahan ulang stok & promo. */
export async function settlePaidOrder(orderId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const pending = await tx.$queryRaw<StockRow[]>`
      UPDATE orders o
      SET status = 'paid', paid_at = now(),
          platform_fee = (o.total * COALESCE(u.commission_bps, 0)) / 10000,
          promoter_net = o.total - (o.total * COALESCE(u.commission_bps, 0)) / 10000
      FROM categories c
      JOIN events e ON e.id = c.event_id
      LEFT JOIN users u ON u.id = e.promoter_id
      WHERE o.id = ${orderId}::uuid AND o.status = 'pending' AND c.id = o.category_id
      RETURNING o.category_id, o.qty, o.promo_code_id`;
    if (pending.length > 0) {
      await issueTickets(tx, orderId, pending[0].qty);
      await queueTicketEmail(tx, orderId);
      return;
    }

    const current = await tx.order.findUnique({
      where: { id: orderId },
      select: { status: true, categoryId: true, qty: true, promoCodeId: true },
    });
    if (!current || current.status !== 'expired') return;

    const held = await tx.$executeRaw`
      UPDATE categories SET taken = taken + ${current.qty}
      WHERE id = ${current.categoryId}::uuid AND taken + ${current.qty} <= quota`;
    if (held === 0) {
      await tx.$executeRaw`
        UPDATE orders SET status = 'needs_review', paid_at = COALESCE(paid_at, now())
        WHERE id = ${orderId}::uuid AND status = 'expired'`;
      return;
    }

    let promoReheld = false;
    if (current.promoCodeId) {
      const claimed = await tx.$executeRaw`
        UPDATE promo_codes SET used_count = used_count + 1
        WHERE id = ${current.promoCodeId}::uuid
          AND active = true
          AND (max_uses IS NULL OR used_count < max_uses)
          AND (starts_at IS NULL OR starts_at <= now())
          AND (expires_at IS NULL OR expires_at > now())`;
      if (claimed === 0) {
        await tx.$executeRaw`
          UPDATE categories SET taken = taken - ${current.qty}
          WHERE id = ${current.categoryId}::uuid`;
        await tx.$executeRaw`
          UPDATE orders SET status = 'needs_review', paid_at = COALESCE(paid_at, now())
          WHERE id = ${orderId}::uuid AND status = 'expired'`;
        return;
      }
      promoReheld = true;
    }

    const moved = await tx.$executeRaw`
      UPDATE orders o
      SET status = 'paid', paid_at = now(),
          platform_fee = (o.total * COALESCE(u.commission_bps, 0)) / 10000,
          promoter_net = o.total - (o.total * COALESCE(u.commission_bps, 0)) / 10000
      FROM categories c
      JOIN events e ON e.id = c.event_id
      LEFT JOIN users u ON u.id = e.promoter_id
      WHERE o.id = ${orderId}::uuid AND o.status = 'expired' AND c.id = o.category_id`;
    if (moved === 0) {
      await tx.$executeRaw`
        UPDATE categories SET taken = taken - ${current.qty}
        WHERE id = ${current.categoryId}::uuid`;
      if (promoReheld && current.promoCodeId) {
        await tx.$executeRaw`
          UPDATE promo_codes SET used_count = GREATEST(used_count - 1, 0)
          WHERE id = ${current.promoCodeId}::uuid`;
      }
      return;
    }
    await issueTickets(tx, orderId, current.qty);
    await queueTicketEmail(tx, orderId);
  });
  // Pengiriman di luar transaksi; gagal kirim tidak membatalkan tiket.
  try {
    await processEmailOutbox(undefined, { orderId });
  } catch (err) {
    console.error('Gagal memproses email e-tiket:', err);
  }
}

export async function resolveNeedsReview(
  orderId: string,
  action: 'mark_paid' | 'cancel',
): Promise<'paid' | 'expired'> {
  if (action === 'cancel') {
    const updated = await prisma.order.updateMany({
      where: { id: orderId, status: 'needs_review' },
      data: { status: 'expired' },
    });
    if (updated.count === 0) {
      const exists = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true } });
      if (!exists) throw new AppError(404, 'NOT_FOUND', 'Order tidak ditemukan');
      throw new AppError(409, 'INVALID_ORDER_STATE', 'Order tidak sedang needs_review');
    }
    return 'expired';
  }

  await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<StockRow[]>`
      UPDATE orders o
      SET status = 'paid', paid_at = COALESCE(o.paid_at, now()),
          platform_fee = (o.total * COALESCE(u.commission_bps, 0)) / 10000,
          promoter_net = o.total - (o.total * COALESCE(u.commission_bps, 0)) / 10000
      FROM categories c
      JOIN events e ON e.id = c.event_id
      LEFT JOIN users u ON u.id = e.promoter_id
      WHERE o.id = ${orderId}::uuid AND o.status = 'needs_review' AND c.id = o.category_id
      RETURNING o.category_id, o.qty, o.promo_code_id`;
    if (rows.length === 0) {
      const exists = await tx.order.findUnique({ where: { id: orderId }, select: { id: true } });
      if (!exists) throw new AppError(404, 'NOT_FOUND', 'Order tidak ditemukan');
      throw new AppError(409, 'INVALID_ORDER_STATE', 'Order tidak sedang needs_review');
    }
    const row = rows[0];
    const held = await tx.$executeRaw`
      UPDATE categories SET taken = taken + ${row.qty}
      WHERE id = ${row.category_id}::uuid AND taken + ${row.qty} <= quota`;
    if (held === 0) {
      throw new AppError(409, 'STOCK_UNAVAILABLE', 'Stok tidak cukup untuk menerbitkan tiket');
    }
    if (row.promo_code_id) {
      const claimed = await tx.$executeRaw`
        UPDATE promo_codes SET used_count = used_count + 1
        WHERE id = ${row.promo_code_id}::uuid
          AND active = true
          AND (max_uses IS NULL OR used_count < max_uses)
          AND (starts_at IS NULL OR starts_at <= now())
          AND (expires_at IS NULL OR expires_at > now())`;
      if (claimed === 0) {
        throw new AppError(409, 'PROMO_UNAVAILABLE', 'Kuota atau masa berlaku promo sudah tidak tersedia');
      }
    }
    await issueTickets(tx, orderId, row.qty);
    await queueTicketEmail(tx, orderId);
  });
  try {
    await processEmailOutbox(undefined, { orderId });
  } catch (err) {
    console.error('Gagal memproses email e-tiket:', err);
  }
  return 'paid';
}

export interface CreateOrderInput {
  categoryId: string;
  qty: number;
  buyerName: string;
  buyerEmail: string;
  promoCode?: string;
  buyerId?: string;
}

export async function createOrder(input: CreateOrderInput) {
  const orderId = randomUUID();
  const accessToken = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ORDER_TTL_MS);
  const promoCode = input.promoCode?.trim().toUpperCase() || null;

  const total = await prisma.$transaction(async (tx) => {
    const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    const category = await tx.category.findUnique({
      where: { id: input.categoryId },
      select: {
        id: true,
        eventId: true,
        price: true,
        event: { select: { promoterId: true, published: true, status: true } },
        saleWindows: true,
      },
    });
    if (!category) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Kategori tidak ditemukan');
    if (!category.event.published || category.event.status !== 'approved') {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Kategori tidak ditemukan');
    }

    let unitPrice = category.price;
    let saleWindowId: string | null = null;
    if (category.saleWindows.length > 0) {
      const active = category.saleWindows.find((w) => w.startsAt <= now && w.endsAt > now);
      if (!active) {
        throw new AppError(
          409,
          'SALE_WINDOW_CLOSED',
          'Tiket tidak dijual pada tahap penjualan saat ini',
        );
      }
      unitPrice = active.price;
      saleWindowId = active.id;
    }

    const held = await tx.$queryRaw<{ id: string }[]>`
      UPDATE categories SET taken = taken + ${input.qty}
      WHERE id = ${input.categoryId}::uuid AND taken + ${input.qty} <= quota
      RETURNING id`;
    if (held.length === 0) throw new AppError(409, 'TICKET_SOLD_OUT', 'Tiket habis');

    let promoCodeId: string | null = null;
    let discount = 0;
    if (promoCode) {
      const promoterId = category.event.promoterId;
      if (!promoterId) throw new AppError(400, 'PROMO_INVALID', 'Kode promo tidak valid');
      const promo = await tx.promoCode.findUnique({
        where: { promoterId_code: { promoterId, code: promoCode } },
      });
      const valid =
        promo &&
        promo.active &&
        (!promo.eventId || promo.eventId === category.eventId) &&
        (!promo.startsAt || promo.startsAt <= now) &&
        (!promo.expiresAt || promo.expiresAt > now);
      if (!promo || !valid) {
        throw new AppError(400, 'PROMO_INVALID', 'Kode promo tidak valid atau sudah kedaluwarsa');
      }
      const claimed = await tx.$executeRaw`
        UPDATE promo_codes SET used_count = used_count + 1
        WHERE id = ${promo.id}::uuid
          AND active = true
          AND (event_id IS NULL OR event_id = ${category.eventId}::uuid)
          AND (max_uses IS NULL OR used_count < max_uses)
          AND (starts_at IS NULL OR starts_at <= now())
          AND (expires_at IS NULL OR expires_at > now())`;
      if (claimed === 0) {
        throw new AppError(409, 'PROMO_EXHAUSTED', 'Kuota kode promo sudah habis');
      }
      promoCodeId = promo.id;
      const subtotal = unitPrice * input.qty;
      const rawDiscount =
        promo.discountType === 'percent'
          ? Math.floor((subtotal * promo.value) / 100)
          : promo.value;
      discount = Math.min(subtotal, Math.max(0, rawDiscount));
    }

    let buyerId: string | null = null;
    if (input.buyerId) {
      const buyer = await tx.user.findUnique({
        where: { id: input.buyerId },
        select: { id: true, email: true, role: true },
      });
      if (buyer && buyer.role === 'buyer' && buyer.email === input.buyerEmail) buyerId = buyer.id;
    }

    const total = unitPrice * input.qty - discount;
    await tx.order.create({
      data: {
        id: orderId,
        categoryId: input.categoryId,
        qty: input.qty,
        unitPrice,
        discount,
        promoCodeId,
        saleWindowId,
        buyerId,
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
