import express, { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth.js';
import { logAudit } from '../audit.js';
import { prisma } from '../db.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError, parse } from '../errors.js';
import { wantsEnglish } from '../messages.js';
import { detailData, eventDetailFields, toDetailFields } from '../eventDetails.js';
import { getEventStaff, listPetugas, replaceEventStaff } from '../staff.js';
import {
  MAX_POSTER_BYTES,
  detectImageMime,
  posterUrlSchema,
  savePoster,
} from '../uploads.js';

const router = Router();
router.use('/promotor', requireAuth, requireRole('promotor'));

function audit(
  req: express.Request,
  action: string,
  entityType: string,
  entityId: string,
  metadata?: Record<string, unknown>,
) {
  return logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action,
    entityType,
    entityId,
    metadata,
  });
}

function parseId(value: string): string {
  return parseUuid(value, 'Event tidak ditemukan');
}

function parseUuid(value: string, message: string): string {
  const id = z.uuid().safeParse(value);
  if (!id.success) throw new AppError(404, 'NOT_FOUND', message);
  return id.data;
}

type CategoryRow = {
  id: string;
  eventId: string;
  name: string;
  price: number;
  quota: number;
  taken: number;
  saleWindows: { id: string; categoryId: string; name: string; startsAt: Date; endsAt: Date; price: number }[];
};
type EventRow = {
  id: string;
  name: string;
  venue: string;
  startsAt: Date;
  posterUrl: string | null;
  published: boolean;
  status: string;
  publishedAt: Date | null;
  rejectionReason: string | null;
  categories: CategoryRow[];
} & Parameters<typeof toDetailFields>[0];

function toPromotorEvent(event: EventRow) {
  return {
    id: event.id,
    name: event.name,
    venue: event.venue,
    starts_at: event.startsAt.toISOString(),
    poster_url: event.posterUrl,
    published: event.published,
    status: event.status,
    published_at: event.publishedAt?.toISOString() ?? null,
    rejection_reason: event.rejectionReason,
    ...toDetailFields(event),
    categories: event.categories.map((c) => ({
      id: c.id,
      event_id: c.eventId,
      name: c.name,
      price: c.price,
      quota: c.quota,
      taken: c.taken,
      sale_windows: c.saleWindows.map(toSaleWindow),
    })),
  };
}

const eventInclude = {
  categories: { include: { saleWindows: { orderBy: { startsAt: 'asc' as const } } } },
} as const;

async function ownedEvent(id: string, promoterId: string) {
  const event = await prisma.event.findFirst({ where: { id, promoterId } });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  return event;
}

const eventFields = {
  name: z.string().trim().min(1),
  venue: z.string().trim().min(1),
  starts_at: z.string().datetime({ offset: true }),
  poster_url: posterUrlSchema,
};
const optionalDetail = {
  description: eventDetailFields.description.optional(),
  city: eventDetailFields.city.optional(),
  category_label: eventDetailFields.category_label.optional(),
  venue_address: eventDetailFields.venue_address.optional(),
  map_url: eventDetailFields.map_url.optional(),
  lineup: eventDetailFields.lineup.optional(),
  schedule: eventDetailFields.schedule.optional(),
  faq: eventDetailFields.faq.optional(),
};
const createEventSchema = z.object({
  name: eventFields.name,
  venue: eventFields.venue,
  starts_at: eventFields.starts_at,
  poster_url: eventFields.poster_url.optional(),
  ...optionalDetail,
});
const patchEventSchema = z.object({ ...eventFields, ...optionalDetail }).partial();

router.get('/promotor/events', async (req, res) => {
  const events = await prisma.event.findMany({
    where: { promoterId: req.user!.id },
    include: eventInclude,
    orderBy: { startsAt: 'asc' },
  });
  res.json({ events: events.map(toPromotorEvent) });
});

router.post('/promotor/events', async (req, res) => {
  const body = parse(createEventSchema, req.body);
  const event = await prisma.event.create({
    data: {
      name: body.name,
      venue: body.venue,
      startsAt: new Date(body.starts_at),
      posterUrl: body.poster_url ?? null,
      promoterId: req.user!.id,
      status: 'draft',
      published: false,
      ...detailData(body),
    },
    include: eventInclude,
  });
  await audit(req, 'event_create', 'event', event.id, { name: event.name });
  res.status(201).json(toPromotorEvent(event));
});

router.patch('/promotor/events/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const body = parse(patchEventSchema, req.body);
  const existing = await ownedEvent(id, req.user!.id);
  if (existing.status !== 'draft' && existing.status !== 'rejected') {
    throw new AppError(
      409,
      'EVENT_LOCKED',
      'Event yang sedang direview atau sudah disetujui tidak bisa diedit promotor',
    );
  }
  const event = await prisma.event.update({
    where: { id },
    data: {
      name: body.name,
      venue: body.venue,
      startsAt: body.starts_at ? new Date(body.starts_at) : undefined,
      posterUrl: body.poster_url,
      ...detailData(body),
    },
    include: eventInclude,
  });
  await audit(req, 'event_update', 'event', id, { fields: Object.keys(body) });
  res.json(toPromotorEvent(event));
});

router.post('/promotor/events/:id/submit', async (req, res) => {
  const id = parseId(req.params.id);
  await ownedEvent(id, req.user!.id);
  const updated = await prisma.event.updateMany({
    where: { id, promoterId: req.user!.id, status: { in: ['draft', 'rejected'] } },
    data: { status: 'pending_review', published: false, publishedAt: null, rejectionReason: null },
  });
  if (updated.count === 0) {
    throw new AppError(409, 'INVALID_EVENT_STATE', 'Event ini tidak bisa diajukan untuk publish');
  }
  const event = await prisma.event.findUniqueOrThrow({ where: { id }, include: eventInclude });
  await audit(req, 'event_submit', 'event', id);
  res.json(toPromotorEvent(event));
});

router.post(
  '/promotor/upload/poster',
  express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: MAX_POSTER_BYTES }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError(400, 'INVALID_IMAGE', 'File poster harus PNG, JPEG, atau WebP');
    }
    const mime = detectImageMime(req.body);
    const declared = req.headers['content-type']?.split(';')[0]?.trim();
    if (!mime || declared !== mime) {
      throw new AppError(400, 'INVALID_IMAGE', 'Isi file bukan gambar PNG, JPEG, atau WebP yang valid');
    }
    const saved = savePoster(req.body, mime);
    await prisma.mediaAsset.create({
      data: {
        path: saved.url,
        mime,
        size: req.body.length,
        uploadedBy: req.user!.id,
      },
    });
    res.status(201).json({ url: saved.url, mime, size: req.body.length });
  },
);

router.get('/promotor/petugas', async (_req, res) => {
  res.json({ petugas: await listPetugas() });
});

router.get('/promotor/events/:id/staff', async (req, res) => {
  const id = parseId(req.params.id);
  await ownedEvent(id, req.user!.id);
  const rows = await getEventStaff(id);
  res.json({ staff: rows.map((r) => r.user) });
});

const staffSchema = z.object({ user_ids: z.array(z.uuid()).max(100) });

router.put('/promotor/events/:id/staff', async (req, res) => {
  const id = parseId(req.params.id);
  const body = parse(staffSchema, req.body);
  await ownedEvent(id, req.user!.id);
  await replaceEventStaff(id, body.user_ids);
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'event_staff_update',
    entityType: 'event',
    entityId: id,
    metadata: { user_ids: [...new Set(body.user_ids)] },
  });
  const rows = await getEventStaff(id);
  res.json({ staff: rows.map((r) => r.user) });
});


type SaleWindowRow = {
  id: string;
  categoryId: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
  price: number;
};

function toSaleWindow(w: SaleWindowRow) {
  return {
    id: w.id,
    category_id: w.categoryId,
    name: w.name,
    starts_at: w.startsAt.toISOString(),
    ends_at: w.endsAt.toISOString(),
    price: w.price,
  };
}

async function ownedCategory(categoryId: string, promoterId: string) {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, event: { promoterId } },
    select: { id: true },
  });
  if (!category) throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
  return category;
}

const windowFields = {
  name: z.string().trim().min(1).max(80),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }),
  price: z.number().int().min(0),
};
const createWindowSchema = z.object(windowFields);
const patchWindowSchema = z.object(windowFields).partial();

function assertWindowRange(startsAt: Date, endsAt: Date) {
  if (startsAt >= endsAt) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Waktu mulai harus sebelum waktu selesai');
  }
}

async function assertNoWindowOverlap(
  tx: Prisma.TransactionClient,
  categoryId: string,
  startsAt: Date,
  endsAt: Date,
  excludeId?: string,
) {
  const overlap = await tx.saleWindow.findFirst({
    where: {
      categoryId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
    },
    select: { id: true },
  });
  if (overlap) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Jadwal penjualan tumpang tindih dengan jadwal lain');
  }
}

function lockCategory(tx: Prisma.TransactionClient, categoryId: string) {
  return tx.$queryRaw`SELECT id FROM categories WHERE id = ${categoryId}::uuid FOR UPDATE`;
}

router.get('/promotor/categories/:categoryId/sale-windows', async (req, res) => {
  const categoryId = parseUuid(req.params.categoryId, 'Kategori tidak ditemukan');
  await ownedCategory(categoryId, req.user!.id);
  const windows = await prisma.saleWindow.findMany({
    where: { categoryId },
    orderBy: { startsAt: 'asc' },
  });
  res.json({ sale_windows: windows.map(toSaleWindow) });
});

router.post('/promotor/categories/:categoryId/sale-windows', async (req, res) => {
  const categoryId = parseUuid(req.params.categoryId, 'Kategori tidak ditemukan');
  await ownedCategory(categoryId, req.user!.id);
  const body = parse(createWindowSchema, req.body);
  const startsAt = new Date(body.starts_at);
  const endsAt = new Date(body.ends_at);
  assertWindowRange(startsAt, endsAt);
  const window = await prisma.$transaction(async (tx) => {
    await lockCategory(tx, categoryId);
    await assertNoWindowOverlap(tx, categoryId, startsAt, endsAt);
    return tx.saleWindow.create({
      data: { categoryId, name: body.name, startsAt, endsAt, price: body.price },
    });
  });
  await audit(req, 'sale_window_create', 'sale_window', window.id, {
    category_id: categoryId,
    name: window.name,
    price: window.price,
  });
  res.status(201).json(toSaleWindow(window));
});

router.patch('/promotor/sale-windows/:windowId', async (req, res) => {
  const windowId = parseUuid(req.params.windowId, 'Jadwal penjualan tidak ditemukan');
  const existing = await prisma.saleWindow.findFirst({
    where: { id: windowId, category: { event: { promoterId: req.user!.id } } },
  });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Jadwal penjualan tidak ditemukan');
  const body = parse(patchWindowSchema, req.body);
  const startsAt = body.starts_at ? new Date(body.starts_at) : existing.startsAt;
  const endsAt = body.ends_at ? new Date(body.ends_at) : existing.endsAt;
  assertWindowRange(startsAt, endsAt);
  const window = await prisma.$transaction(async (tx) => {
    await lockCategory(tx, existing.categoryId);
    await assertNoWindowOverlap(tx, existing.categoryId, startsAt, endsAt, existing.id);
    return tx.saleWindow.update({
      where: { id: existing.id },
      data: {
        name: body.name,
        startsAt: body.starts_at ? startsAt : undefined,
        endsAt: body.ends_at ? endsAt : undefined,
        price: body.price,
      },
    });
  });
  await audit(req, 'sale_window_update', 'sale_window', window.id, { ...body });
  res.json(toSaleWindow(window));
});

router.delete('/promotor/sale-windows/:windowId', async (req, res) => {
  const windowId = parseUuid(req.params.windowId, 'Jadwal penjualan tidak ditemukan');
  const existing = await prisma.saleWindow.findFirst({
    where: { id: windowId, category: { event: { promoterId: req.user!.id } } },
    select: { id: true },
  });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Jadwal penjualan tidak ditemukan');
  await prisma.saleWindow.delete({ where: { id: existing.id } });
  await audit(req, 'sale_window_delete', 'sale_window', existing.id);
  res.status(204).end();
});

type PromoRow = {
  id: string;
  eventId: string | null;
  code: string;
  discountType: 'percent' | 'fixed';
  value: number;
  maxUses: number | null;
  usedCount: number;
  startsAt: Date | null;
  expiresAt: Date | null;
  active: boolean;
  createdAt: Date;
};

function toPromo(promo: PromoRow) {
  return {
    id: promo.id,
    event_id: promo.eventId,
    code: promo.code,
    discount_type: promo.discountType,
    value: promo.value,
    max_uses: promo.maxUses,
    used_count: promo.usedCount,
    starts_at: promo.startsAt?.toISOString() ?? null,
    expires_at: promo.expiresAt?.toISOString() ?? null,
    active: promo.active,
    created_at: promo.createdAt.toISOString(),
  };
}

const promoFields = {
  code: z.string().trim().min(2).max(40).transform((v) => v.toUpperCase()),
  event_id: z.uuid().nullable(),
  discount_type: z.enum(['percent', 'fixed']),
  value: z.number().int().min(1),
  max_uses: z.number().int().min(1).nullable(),
  starts_at: z.string().datetime({ offset: true }).nullable(),
  expires_at: z.string().datetime({ offset: true }).nullable(),
  active: z.boolean(),
};
const optionalPromo = {
  event_id: promoFields.event_id.optional(),
  max_uses: promoFields.max_uses.optional(),
  starts_at: promoFields.starts_at.optional(),
  expires_at: promoFields.expires_at.optional(),
  active: promoFields.active.optional(),
};
const createPromoSchema = z.object({
  code: promoFields.code,
  discount_type: promoFields.discount_type,
  value: promoFields.value,
  ...optionalPromo,
});
const patchPromoSchema = z.object({ ...promoFields, ...optionalPromo }).partial();

function validatePromo(discountType: string, value: number, startsAt: Date | null, expiresAt: Date | null) {
  if (discountType === 'percent' && value > 100) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Diskon persen harus 1 sampai 100');
  }
  if (startsAt && expiresAt && startsAt >= expiresAt) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Waktu mulai promo harus sebelum waktu selesai');
  }
}

async function assertOwnedEvent(eventId: string, promoterId: string) {
  const event = await prisma.event.findFirst({
    where: { id: eventId, promoterId },
    select: { id: true },
  });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
}

async function assertUniquePromoCode(promoterId: string, code: string, excludeId?: string) {
  const existing = await prisma.promoCode.findFirst({
    where: { promoterId, code, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  if (existing) throw new AppError(409, 'PROMO_CODE_EXISTS', 'Kode promo sudah dipakai');
}

function rethrowPromoUnique(err: unknown): never {
  if (err && typeof err === 'object' && 'code' in err && err.code === 'P2002') {
    throw new AppError(409, 'PROMO_CODE_EXISTS', 'Kode promo sudah dipakai');
  }
  throw err;
}

router.get('/promotor/promos', async (req, res) => {
  const promos = await prisma.promoCode.findMany({
    where: { promoterId: req.user!.id },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ promos: promos.map(toPromo) });
});

router.post('/promotor/promos', async (req, res) => {
  const body = parse(createPromoSchema, req.body);
  const startsAt = body.starts_at ? new Date(body.starts_at) : null;
  const expiresAt = body.expires_at ? new Date(body.expires_at) : null;
  validatePromo(body.discount_type, body.value, startsAt, expiresAt);
  if (body.event_id) await assertOwnedEvent(body.event_id, req.user!.id);
  await assertUniquePromoCode(req.user!.id, body.code);
  try {
    const promo = await prisma.promoCode.create({
      data: {
        promoterId: req.user!.id,
        eventId: body.event_id ?? null,
        code: body.code,
        discountType: body.discount_type,
        value: body.value,
        maxUses: body.max_uses ?? null,
        startsAt,
        expiresAt,
        active: body.active ?? true,
      },
    });
    await audit(req, 'promo_create', 'promo_code', promo.id, { code: promo.code });
    res.status(201).json(toPromo(promo));
  } catch (err) {
    rethrowPromoUnique(err);
  }
});

router.patch('/promotor/promos/:promoId', async (req, res) => {
  const promoId = parseUuid(req.params.promoId, 'Promo tidak ditemukan');
  const existing = await prisma.promoCode.findFirst({
    where: { id: promoId, promoterId: req.user!.id },
  });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Promo tidak ditemukan');
  const body = parse(patchPromoSchema, req.body);
  const discountType = body.discount_type ?? existing.discountType;
  const value = body.value ?? existing.value;
  const startsAt =
    body.starts_at === undefined
      ? existing.startsAt
      : body.starts_at
        ? new Date(body.starts_at)
        : null;
  const expiresAt =
    body.expires_at === undefined
      ? existing.expiresAt
      : body.expires_at
        ? new Date(body.expires_at)
        : null;
  validatePromo(discountType, value, startsAt, expiresAt);
  if (body.event_id) await assertOwnedEvent(body.event_id, req.user!.id);
  if (body.code !== undefined) {
    await assertUniquePromoCode(req.user!.id, body.code, existing.id);
  }
  try {
    const promo = await prisma.promoCode.update({
      where: { id: existing.id },
      data: {
        code: body.code,
        eventId: body.event_id,
        discountType: body.discount_type,
        value: body.value,
        maxUses: body.max_uses,
        startsAt: body.starts_at !== undefined ? startsAt : undefined,
        expiresAt: body.expires_at !== undefined ? expiresAt : undefined,
        active: body.active,
      },
    });
    await audit(req, 'promo_update', 'promo_code', promo.id, { fields: Object.keys(body) });
    res.json(toPromo(promo));
  } catch (err) {
    rethrowPromoUnique(err);
  }
});

router.delete('/promotor/promos/:promoId', async (req, res) => {
  const promoId = parseUuid(req.params.promoId, 'Promo tidak ditemukan');
  const existing = await prisma.promoCode.findFirst({
    where: { id: promoId, promoterId: req.user!.id },
    select: { id: true },
  });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Promo tidak ditemukan');
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM promo_codes WHERE id = ${existing.id}::uuid FOR UPDATE`;
    const used = await tx.order.count({ where: { promoCodeId: existing.id } });
    if (used > 0) {
      throw new AppError(
        409,
        'PROMO_HAS_ORDERS',
        'Promo yang sudah dipakai pesanan tidak bisa dihapus, nonaktifkan saja',
      );
    }
    await tx.promoCode.delete({ where: { id: existing.id } });
  });
  await audit(req, 'promo_delete', 'promo_code', existing.id);
  res.status(204).end();
});


const dashboardQuerySchema = z.object({
  event_id: z.string().trim().optional(),
});

router.get('/promotor/dashboard', async (req, res) => {
  const query = parse(dashboardQuerySchema, req.query);
  const promoterId = req.user!.id;
  let eventId: string | null = null;
  if (query.event_id) {
    const parsed = z.uuid().safeParse(query.event_id);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'event_id tidak valid');
    }
    eventId = parsed.data;
    await ownedEvent(eventId, promoterId);
  }

  const [totals] = await prisma.$queryRaw<
    { tickets_sold: number; revenue: number; platform_fee: number; promoter_net: number }[]
  >`
    SELECT
      COALESCE(SUM(o.qty), 0)::int AS tickets_sold,
      COALESCE(SUM(o.total), 0)::int AS revenue,
      COALESCE(SUM(o.platform_fee), 0)::int AS platform_fee,
      COALESCE(SUM(o.promoter_net), 0)::int AS promoter_net
    FROM orders o
    JOIN categories c ON c.id = o.category_id
    JOIN events e ON e.id = c.event_id
    WHERE o.status = 'paid'
      AND e.promoter_id = ${promoterId}::uuid
      AND (${eventId}::uuid IS NULL OR e.id = ${eventId}::uuid)
  `;
  const [payoutTotals] = await prisma.$queryRaw<{ paid_out: number; overall_net: number }[]>`
    SELECT
      COALESCE((
        SELECT SUM(p.amount) FROM promoter_payouts p WHERE p.promoter_id = ${promoterId}::uuid
      ), 0)::int AS paid_out,
      COALESCE((
        SELECT SUM(o.promoter_net)
        FROM orders o
        JOIN categories c ON c.id = o.category_id
        JOIN events e ON e.id = c.event_id
        WHERE o.status = 'paid' AND e.promoter_id = ${promoterId}::uuid
      ), 0)::int AS overall_net`;
  const [checkIns] = await prisma.$queryRaw<{ check_ins: number }[]>`
    SELECT COUNT(*)::int AS check_ins
    FROM tickets t
    JOIN orders o ON o.id = t.order_id
    JOIN categories c ON c.id = o.category_id
    JOIN events e ON e.id = c.event_id
    WHERE o.status = 'paid'
      AND t.used_at IS NOT NULL
      AND e.promoter_id = ${promoterId}::uuid
      AND (${eventId}::uuid IS NULL OR e.id = ${eventId}::uuid)
  `;
  const promoter = await prisma.user.findUniqueOrThrow({
    where: { id: promoterId },
    select: { commissionBps: true },
  });
  const daily = await prisma.$queryRaw<
    { date: string; tickets_sold: number; revenue: number }[]
  >`
    SELECT
      to_char(o.paid_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS date,
      COALESCE(SUM(o.qty), 0)::int AS tickets_sold,
      COALESCE(SUM(o.total), 0)::int AS revenue
    FROM orders o
    JOIN categories c ON c.id = o.category_id
    JOIN events e ON e.id = c.event_id
    WHERE o.status = 'paid'
      AND o.paid_at IS NOT NULL
      AND e.promoter_id = ${promoterId}::uuid
      AND (${eventId}::uuid IS NULL OR e.id = ${eventId}::uuid)
    GROUP BY 1
    ORDER BY 1 ASC
  `;

  res.json({
    event_id: eventId,
    commission_percent: promoter.commissionBps / 100,
    totals: {
      tickets_sold: totals.tickets_sold,
      revenue: totals.revenue,
      platform_fee: totals.platform_fee,
      promoter_net: totals.promoter_net,
      check_ins: checkIns.check_ins,
    },
    payouts: {
      paid_out: payoutTotals.paid_out,
      balance: payoutTotals.overall_net - payoutTotals.paid_out,
    },
    daily,
  });
});

function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

router.get('/promotor/events/:id/participants.csv', async (req, res) => {
  const eventId = parseId(req.params.id);
  await ownedEvent(eventId, req.user!.id);
  const orders = await prisma.order.findMany({
    where: { status: 'paid', category: { eventId } },
    include: {
      category: { select: { name: true } },
      tickets: { orderBy: { seq: 'asc' } },
    },
    orderBy: { paidAt: 'asc' },
  });
  const english = wantsEnglish(req.headers['accept-language']);
  const header = english
    ? [
        'name',
        'email',
        'category',
        'ticket_no',
        'order_id',
        'total_paid',
        'paid_at',
        'checkin_status',
        'checkin_time',
        'gate',
      ]
    : [
        'nama',
        'email',
        'kategori',
        'tiket_ke',
        'order_id',
        'total_bayar',
        'lunas_pada',
        'status_checkin',
        'waktu_checkin',
        'gate',
      ];
  const lines = [header.join(',')];
  for (const order of orders) {
    for (const ticket of order.tickets) {
      lines.push(
        [
          csvCell(order.buyerName),
          csvCell(order.buyerEmail),
          csvCell(order.category.name),
          csvCell(ticket.seq),
          csvCell(order.id),
          csvCell(order.total),
          csvCell(order.paidAt?.toISOString() ?? ''),
          csvCell(ticket.usedAt ? (english ? 'yes' : 'sudah') : english ? 'no' : 'belum'),
          csvCell(ticket.usedAt?.toISOString() ?? ''),
          csvCell(ticket.usedGate ?? ''),
        ].join(','),
      );
    }
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${english ? 'attendees' : 'peserta'}-${eventId}.csv"`,
  );
  res.send(`${lines.join('\r\n')}\r\n`);
});

export default router;


