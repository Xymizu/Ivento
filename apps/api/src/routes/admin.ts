import express, { Router } from 'express';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { logAudit } from '../audit.js';
import { AppError, parse } from '../errors.js';
import { detailData, eventDetailFields, toDetailFields } from '../eventDetails.js';
import { getEventStaff, listPetugas, replaceEventStaff } from '../staff.js';
import { MAX_POSTER_BYTES, posterUrlSchema, storePosterUpload } from '../uploads.js';
import { resolveNeedsReview } from '../orders.js';

const router = Router();
router.use('/admin', requireAuth, requireRole('admin'));

function parseId(value: string, notFoundMessage: string): string {
  const id = z.uuid().safeParse(value);
  if (!id.success) throw new AppError(404, 'NOT_FOUND', notFoundMessage);
  return id.data;
}

type CategoryRow = {
  id: string;
  eventId: string;
  name: string;
  price: number;
  quota: number;
  taken: number;
};
type EventRow = {
  id: string;
  name: string;
  venue: string;
  startsAt: Date;
  posterUrl: string | null;
  published: boolean;
  featured: boolean;
  status: string;
  publishedAt: Date | null;
  rejectionReason: string | null;
  promoter: { id: string; email: string; name: string | null; organization: string | null } | null;
  categories: CategoryRow[];
} & Parameters<typeof toDetailFields>[0];
const eventInclude = {
  categories: { include: { saleWindows: { orderBy: { startsAt: 'asc' as const } } } },
  promoter: { select: { id: true, email: true, name: true, organization: true } },
} as const;

function isForeignKeyError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && 'code' in err && err.code === 'P2003');
}

function toAdminCategory(category: CategoryRow) {
  return {
    id: category.id,
    event_id: category.eventId,
    name: category.name,
    price: category.price,
    quota: category.quota,
    taken: category.taken,
  };
}

function toAdminEvent(event: EventRow) {
  return {
    id: event.id,
    name: event.name,
    venue: event.venue,
    starts_at: event.startsAt.toISOString(),
    poster_url: event.posterUrl,
    published: event.published,
    featured: event.featured,
    status: event.status,
    published_at: event.publishedAt?.toISOString() ?? null,
    rejection_reason: event.rejectionReason,
    promoter: event.promoter,
    ...toDetailFields(event),
    categories: event.categories.map(toAdminCategory),
  };
}

const eventFields = {
  name: z.string().trim().min(1),
  venue: z.string().trim().min(1),
  starts_at: z.string().datetime({ offset: true }),
  poster_url: posterUrlSchema,
  published: z.boolean(),
  featured: z.boolean(),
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
  published: eventFields.published.optional(),
  featured: eventFields.featured.optional(),
  ...optionalDetail,
});
const patchEventSchema = z.object({ ...eventFields, ...optionalDetail }).partial();

const eventStatusSchema = z.enum(['draft', 'pending_review', 'approved', 'rejected']);

router.post(
  '/admin/upload/poster',
  express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: MAX_POSTER_BYTES }),
  async (req, res) => {
    const saved = await storePosterUpload(req.body, req.headers['content-type'], req.user!.id);
    res.status(201).json(saved);
  },
);

router.get('/admin/events', async (req, res) => {
  let status: z.infer<typeof eventStatusSchema> | undefined;
  if (req.query.status !== undefined) {
    const parsed = eventStatusSchema.safeParse(req.query.status);
    if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Status event tidak dikenal');
    status = parsed.data;
  }
  const events = await prisma.event.findMany({
    where: status ? { status } : undefined,
    include: eventInclude,
    orderBy: { startsAt: 'asc' },
  });
  res.json({ events: events.map(toAdminEvent) });
});

router.post('/admin/events', async (req, res) => {
  const body = parse(createEventSchema, req.body);
  const published = body.published ?? false;
  const event = await prisma.event.create({
    data: {
      name: body.name,
      venue: body.venue,
      startsAt: new Date(body.starts_at),
      posterUrl: body.poster_url ?? null,
      published,
      featured: body.featured ?? false,
      status: published ? 'approved' : 'draft',
      publishedAt: published ? new Date() : null,
      ...detailData(body),
    },
    include: eventInclude,
  });
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'event_create',
    entityType: 'event',
    entityId: event.id,
    metadata: { name: event.name, published: event.published, featured: event.featured },
  });
  res.status(201).json(toAdminEvent(event));
});

router.patch('/admin/events/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Event tidak ditemukan');
  const body = parse(patchEventSchema, req.body);
  const existing = await prisma.event.findUnique({
    where: { id },
    select: { id: true, published: true },
  });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const event = await prisma.event.update({
    where: { id },
    data: {
      name: body.name,
      venue: body.venue,
      startsAt: body.starts_at ? new Date(body.starts_at) : undefined,
      posterUrl: body.poster_url,
      published: body.published,
      featured: body.featured,
      ...detailData(body),
      ...(body.published !== undefined
        ? {
            status: body.published ? ('approved' as const) : ('draft' as const),
            publishedAt: body.published ? (existing.published ? undefined : new Date()) : null,
            rejectionReason: body.published ? null : undefined,
          }
        : {}),
    },
    include: eventInclude,
  });
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'event_update',
    entityType: 'event',
    entityId: id,
    metadata: { fields: Object.keys(body) },
  });
  res.json(toAdminEvent(event));
});

router.get('/admin/events/:id/staff', async (req, res) => {
  const id = parseId(req.params.id, 'Event tidak ditemukan');
  const existing = await prisma.event.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const rows = await getEventStaff(id);
  res.json({ staff: rows.map((r) => r.user) });
});

const adminStaffSchema = z.object({ user_ids: z.array(z.uuid()).max(100) });

router.put('/admin/events/:id/staff', async (req, res) => {
  const id = parseId(req.params.id, 'Event tidak ditemukan');
  const body = parse(adminStaffSchema, req.body);
  const existing = await prisma.event.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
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

router.get('/admin/petugas', async (_req, res) => {
  res.json({ petugas: await listPetugas() });
});

const rejectEventSchema = z.object({ reason: z.string().trim().min(1) });

router.post('/admin/events/:id/approve', async (req, res) => {
  const id = parseId(req.params.id, 'Event tidak ditemukan');
  const updated = await prisma.event.updateMany({
    where: { id, status: 'pending_review' },
    data: { status: 'approved', published: true, publishedAt: new Date(), rejectionReason: null },
  });
  if (updated.count === 0) {
    const existing = await prisma.event.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
    throw new AppError(409, 'INVALID_EVENT_STATE', 'Hanya event pending_review yang bisa disetujui');
  }
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'event_approve',
    entityType: 'event',
    entityId: id,
  });
  const event = await prisma.event.findUniqueOrThrow({ where: { id }, include: eventInclude });
  res.json(toAdminEvent(event));
});

router.post('/admin/events/:id/reject', async (req, res) => {
  const id = parseId(req.params.id, 'Event tidak ditemukan');
  const body = parse(rejectEventSchema, req.body);
  const updated = await prisma.event.updateMany({
    where: { id, status: 'pending_review' },
    data: { status: 'rejected', published: false, publishedAt: null, rejectionReason: body.reason },
  });
  if (updated.count === 0) {
    const existing = await prisma.event.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
    throw new AppError(409, 'INVALID_EVENT_STATE', 'Hanya event pending_review yang bisa ditolak');
  }
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'event_reject',
    entityType: 'event',
    entityId: id,
    metadata: { reason: body.reason },
  });
  const event = await prisma.event.findUniqueOrThrow({ where: { id }, include: eventInclude });
  res.json(toAdminEvent(event));
});

router.delete('/admin/events/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Event tidak ditemukan');
  const existing = await prisma.event.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const orders = await prisma.order.count({ where: { category: { eventId: id } } });
  if (orders > 0) {
    throw new AppError(
      409,
      'EVENT_HAS_ORDERS',
      'Event yang sudah punya pesanan tidak bisa dihapus, sembunyikan lewat published=false',
    );
  }
  try {
    await prisma.$transaction([
      prisma.category.deleteMany({ where: { eventId: id } }),
      prisma.event.delete({ where: { id } }),
    ]);
  } catch (err) {
    if (isForeignKeyError(err)) {
      throw new AppError(
        409,
        'EVENT_HAS_ORDERS',
        'Event yang sudah punya pesanan tidak bisa dihapus, sembunyikan lewat published=false',
      );
    }
    throw err;
  }
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'event_delete',
    entityType: 'event',
    entityId: id,
    metadata: { name: existing.name },
  });
  res.status(204).end();
});

const createCategorySchema = z.object({
  event_id: z.uuid(),
  name: z.string().trim().min(1),
  price: z.number().int().min(0),
  quota: z.number().int().min(0),
});
const patchCategorySchema = z
  .object({
    name: z.string().trim().min(1),
    price: z.number().int().min(0),
    quota: z.number().int().min(0),
  })
  .partial();

router.post('/admin/categories', async (req, res) => {
  const body = parse(createCategorySchema, req.body);
  const event = await prisma.event.findUnique({ where: { id: body.event_id }, select: { id: true } });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const category = await prisma.category.create({
    data: {
      eventId: body.event_id,
      name: body.name,
      price: body.price,
      quota: body.quota,
    },
  });
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'category_create',
    entityType: 'category',
    entityId: category.id,
    metadata: { event_id: body.event_id, name: body.name, price: body.price, quota: body.quota },
  });
  res.status(201).json(toAdminCategory(category));
});

router.patch('/admin/categories/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Kategori tidak ditemukan');
  const body = parse(patchCategorySchema, req.body);
  const updated = await prisma.category.updateMany({
    where: {
      id,
      ...(body.quota !== undefined ? { taken: { lte: body.quota } } : {}),
    },
    data: { name: body.name, price: body.price, quota: body.quota },
  });
  if (updated.count === 0) {
    const exists = await prisma.category.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
    throw new AppError(409, 'QUOTA_BELOW_TAKEN', 'Kuota tidak bisa di bawah jumlah terjual dan ditahan');
  }
  const category = await prisma.category.findUniqueOrThrow({ where: { id } });
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'category_update',
    entityType: 'category',
    entityId: id,
    metadata: { ...body },
  });
  res.json(toAdminCategory(category));
});

router.delete('/admin/categories/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Kategori tidak ditemukan');
  const existing = await prisma.category.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
  const orders = await prisma.order.count({ where: { categoryId: id } });
  if (orders > 0) {
    throw new AppError(409, 'CATEGORY_HAS_ORDERS', 'Kategori yang sudah punya pesanan tidak bisa dihapus');
  }
  try {
    await prisma.category.delete({ where: { id } });
  } catch (err) {
    if (isForeignKeyError(err)) {
      throw new AppError(409, 'CATEGORY_HAS_ORDERS', 'Kategori yang sudah punya pesanan tidak bisa dihapus');
    }
    throw err;
  }
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'category_delete',
    entityType: 'category',
    entityId: id,
  });
  res.status(204).end();
});

type AdminPromoterRow = {
  id: string;
  email: string;
  name: string | null;
  organization: string | null;
  status: string;
  rejection_reason: string | null;
  commission_bps: number;
  gross_revenue: number;
  platform_fee: number;
  net_revenue: number;
  paid_out: number;
};

function promoterRows(id: string | null) {
  return prisma.$queryRaw<AdminPromoterRow[]>`
    SELECT
      u.id, u.email, u.name, u.organization, u.status::text AS status, u.rejection_reason,
      u.commission_bps,
      COALESCE((
        SELECT SUM(o.total)
        FROM orders o
        JOIN categories c ON c.id = o.category_id
        JOIN events e ON e.id = c.event_id
        WHERE o.status = 'paid' AND e.promoter_id = u.id
      ), 0)::int AS gross_revenue,
      COALESCE((
        SELECT SUM(o.platform_fee)
        FROM orders o
        JOIN categories c ON c.id = o.category_id
        JOIN events e ON e.id = c.event_id
        WHERE o.status = 'paid' AND e.promoter_id = u.id
      ), 0)::int AS platform_fee,
      COALESCE((
        SELECT SUM(o.promoter_net)
        FROM orders o
        JOIN categories c ON c.id = o.category_id
        JOIN events e ON e.id = c.event_id
        WHERE o.status = 'paid' AND e.promoter_id = u.id
      ), 0)::int AS net_revenue,
      COALESCE((
        SELECT SUM(p.amount) FROM promoter_payouts p WHERE p.promoter_id = u.id
      ), 0)::int AS paid_out
    FROM users u
    WHERE u.role = 'promotor' AND (${id}::uuid IS NULL OR u.id = ${id}::uuid)
    ORDER BY u.status ASC, u.email ASC`;
}

function toPromoter(user: AdminPromoterRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    organization: user.organization,
    status: user.status,
    rejection_reason: user.rejection_reason,
    commission_percent: user.commission_bps / 100,
    gross_revenue: user.gross_revenue,
    platform_fee: user.platform_fee,
    net_revenue: user.net_revenue,
    paid_out: user.paid_out,
    balance: user.net_revenue - user.paid_out,
  };
}

async function promoterWithStats(id: string) {
  const [promoter] = await promoterRows(id);
  if (!promoter) throw new AppError(404, 'NOT_FOUND', 'Promotor tidak ditemukan');
  return toPromoter(promoter);
}

const rejectPromoterSchema = z.object({ reason: z.string().trim().min(1) });
const commissionSchema = z.object({
  commission_percent: z.number().min(0).max(100),
});
const payoutSchema = z.object({
  amount: z.number().int().positive().max(2_147_483_647),
  note: z.string().trim().max(500).optional(),
});

router.get('/admin/promoters', async (_req, res) => {
  const promoters = await promoterRows(null);
  res.json({ promoters: promoters.map(toPromoter) });
});

router.post('/admin/promoters/:id/approve', async (req, res) => {
  const id = parseId(req.params.id, 'Promotor tidak ditemukan');
  const updated = await prisma.user.updateMany({
    where: { id, role: 'promotor' },
    data: { status: 'approved', rejectionReason: null },
  });
  if (updated.count === 0) throw new AppError(404, 'NOT_FOUND', 'Promotor tidak ditemukan');
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'promotor_approve',
    entityType: 'user',
    entityId: id,
  });
  res.json(await promoterWithStats(id));
});

router.post('/admin/promoters/:id/reject', async (req, res) => {
  const id = parseId(req.params.id, 'Promotor tidak ditemukan');
  const body = parse(rejectPromoterSchema, req.body);
  const updated = await prisma.user.updateMany({
    where: { id, role: 'promotor' },
    data: { status: 'rejected', rejectionReason: body.reason },
  });
  if (updated.count === 0) throw new AppError(404, 'NOT_FOUND', 'Promotor tidak ditemukan');
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'promotor_reject',
    entityType: 'user',
    entityId: id,
    metadata: { reason: body.reason },
  });
  res.json(await promoterWithStats(id));
});

router.patch('/admin/promoters/:id/commission', async (req, res) => {
  const id = parseId(req.params.id, 'Promotor tidak ditemukan');
  const body = parse(commissionSchema, req.body);
  const updated = await prisma.user.updateMany({
    where: { id, role: 'promotor' },
    data: { commissionBps: Math.round(body.commission_percent * 100) },
  });
  if (updated.count === 0) throw new AppError(404, 'NOT_FOUND', 'Promotor tidak ditemukan');
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'promotor_commission_update',
    entityType: 'user',
    entityId: id,
    metadata: { commission_percent: body.commission_percent },
  });
  res.json(await promoterWithStats(id));
});

router.post('/admin/promoters/:id/payouts', async (req, res) => {
  const id = parseId(req.params.id, 'Promotor tidak ditemukan');
  const body = parse(payoutSchema, req.body);
  const payout = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${id}::uuid AND role = 'promotor' FOR UPDATE`;
    if (locked.length === 0) throw new AppError(404, 'NOT_FOUND', 'Promotor tidak ditemukan');
    const [sums] = await tx.$queryRaw<{ net_revenue: number; paid_out: number }[]>`
      SELECT
        COALESCE((
          SELECT SUM(o.promoter_net)
          FROM orders o
          JOIN categories c ON c.id = o.category_id
          JOIN events e ON e.id = c.event_id
          WHERE o.status = 'paid' AND e.promoter_id = ${id}::uuid
        ), 0)::int AS net_revenue,
        COALESCE((
          SELECT SUM(p.amount) FROM promoter_payouts p WHERE p.promoter_id = ${id}::uuid
        ), 0)::int AS paid_out`;
    if (body.amount > sums.net_revenue - sums.paid_out) {
      throw new AppError(409, 'INSUFFICIENT_BALANCE', 'Saldo promotor tidak cukup');
    }
    return tx.promoterPayout.create({
      data: {
        promoterId: id,
        amount: body.amount,
        note: body.note || null,
        createdById: req.user!.id,
      },
    });
  });
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'promotor_payout_create',
    entityType: 'user',
    entityId: id,
    metadata: { amount: body.amount, note: body.note || null },
  });
  res.status(201).json({
    payout: {
      id: payout.id,
      amount: payout.amount,
      note: payout.note,
      created_at: payout.createdAt.toISOString(),
    },
    promoter: await promoterWithStats(id),
  });
});

router.get('/admin/promoters/:id/payouts', async (req, res) => {
  const id = parseId(req.params.id, 'Promotor tidak ditemukan');
  await promoterWithStats(id);
  const payouts = await prisma.$queryRaw<
    { id: string; amount: number; note: string | null; created_at: Date; created_by_email: string }[]
  >`
    SELECT p.id, p.amount, p.note, p.created_at, u.email AS created_by_email
    FROM promoter_payouts p
    JOIN users u ON u.id = p.created_by_id
    WHERE p.promoter_id = ${id}::uuid
    ORDER BY p.created_at DESC`;
  res.json({
    payouts: payouts.map((payout) => ({
      id: payout.id,
      amount: payout.amount,
      note: payout.note,
      created_at: payout.created_at.toISOString(),
      created_by_email: payout.created_by_email,
    })),
  });
});


const adminUserSelect = {
  id: true,
  email: true,
  name: true,
  organization: true,
  role: true,
  status: true,
  rejectionReason: true,
} as const;

type AdminUserRow = {
  id: string;
  email: string;
  name: string | null;
  organization: string | null;
  role: string;
  status: string;
  rejectionReason: string | null;
};

function toAdminUser(user: AdminUserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    organization: user.organization,
    role: user.role,
    status: user.status,
    rejection_reason: user.rejectionReason,
  };
}

const createUserSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8),
  role: z.enum(['admin', 'petugas', 'promotor']),
  name: z.string().trim().min(1).optional(),
  organization: z.string().trim().min(1).optional(),
});
const rejectUserSchema = z.object({ reason: z.string().trim().min(1).max(500) });

router.get('/admin/users', async (_req, res) => {
  const users = await prisma.user.findMany({
    where: { role: { not: 'buyer' } },
    orderBy: [{ role: 'asc' }, { email: 'asc' }],
    select: adminUserSelect,
  });
  res.json({ users: users.map(toAdminUser) });
});

router.post('/admin/users', async (req, res) => {
  const body = parse(createUserSchema, req.body);
  const existing = await prisma.user.findUnique({
    where: { email: body.email },
    select: { id: true },
  });
  if (existing) throw new AppError(409, 'EMAIL_TAKEN', 'Email sudah terdaftar');
  const userId = randomUUID();
  const user = await prisma.user.create({
    data: {
      id: userId,
      email: body.email,
      role: body.role,
      name: body.name ?? null,
      organization: body.organization ?? null,
      status: 'approved',
      emailVerified: true,
      accounts: {
        create: {
          id: randomUUID(),
          accountId: userId,
          providerId: 'credential',
          password: await hash(body.password, 10),
        },
      },
    },
    select: adminUserSelect,
  });
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'user_create',
    entityType: 'user',
    entityId: user.id,
    metadata: { email: user.email, role: user.role },
  });
  res.status(201).json(toAdminUser(user));
});

router.post('/admin/users/:id/approve', async (req, res) => {
  const id = parseId(req.params.id, 'Pengguna tidak ditemukan');
  const updated = await prisma.user.updateMany({
    where: { id },
    data: { status: 'approved', rejectionReason: null },
  });
  if (updated.count === 0) throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'user_approve',
    entityType: 'user',
    entityId: id,
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { id }, select: adminUserSelect });
  res.json(toAdminUser(user));
});

router.post('/admin/users/:id/reject', async (req, res) => {
  const id = parseId(req.params.id, 'Pengguna tidak ditemukan');
  if (id === req.user!.id) {
    throw new AppError(409, 'CANNOT_MODIFY_SELF', 'Akun sendiri tidak bisa ditolak');
  }
  const body = parse(rejectUserSchema, req.body);
  const updated = await prisma.user.updateMany({
    where: { id },
    data: { status: 'rejected', rejectionReason: body.reason },
  });
  if (updated.count === 0) throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'user_reject',
    entityType: 'user',
    entityId: id,
    metadata: { reason: body.reason },
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { id }, select: adminUserSelect });
  res.json(toAdminUser(user));
});

const resolveOrderSchema = z.object({
  action: z.enum(['mark_paid', 'cancel']),
  reason: z.string().trim().min(1).max(500),
});

router.get('/admin/needs-review', async (_req, res) => {
  const orders = await prisma.order.findMany({
    where: { status: 'needs_review' },
    include: {
      category: { select: { id: true, name: true, event: { select: { id: true, name: true } } } },
      promoCode: { select: { code: true } },
    },
    orderBy: { expiresAt: 'desc' },
  });
  res.json({
    orders: orders.map((order) => ({
      id: order.id,
      qty: order.qty,
      total: order.total,
      discount: order.discount,
      buyer_name: order.buyerName,
      buyer_email: order.buyerEmail,
      paid_at: order.paidAt?.toISOString() ?? null,
      expires_at: order.expiresAt.toISOString(),
      event: order.category.event,
      category: { id: order.category.id, name: order.category.name },
      promo_code: order.promoCode?.code ?? null,
    })),
  });
});

router.post('/admin/orders/:id/resolve', async (req, res) => {
  const id = parseId(req.params.id, 'Order tidak ditemukan');
  const body = parse(resolveOrderSchema, req.body);
  const status = await resolveNeedsReview(id, body.action);
  await logAudit({
    actorUserId: req.user!.id,
    actorRole: req.user!.role,
    action: 'order_resolve',
    entityType: 'order',
    entityId: id,
    metadata: { resolution: body.action, reason: body.reason },
  });
  res.json({ id, status, resolution: body.action, reason: body.reason });
});

const auditQuerySchema = z.object({
  actor: z.string().trim().min(1).optional(),
  action: z.string().trim().min(1).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

router.get('/admin/audit-logs', async (req, res) => {
  const query = parse(auditQuerySchema, req.query);
  const from = query.from ? new Date(query.from) : undefined;
  const to = query.to ? new Date(query.to) : undefined;
  if (from && to && from > to) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Tanggal from harus sebelum atau sama dengan to');
  }
  let actorUserId: string | undefined;
  if (query.actor) {
    const asUuid = z.uuid().safeParse(query.actor);
    if (asUuid.success) {
      actorUserId = asUuid.data;
    } else {
      const user = await prisma.user.findUnique({
        where: { email: query.actor.toLowerCase() },
        select: { id: true },
      });
      if (!user) {
        res.json({ logs: [], total: 0 });
        return;
      }
      actorUserId = user.id;
    }
  }
  const where = {
    ...(actorUserId ? { actorUserId } : {}),
    ...(query.action ? { action: query.action } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
  };
  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit,
      skip: query.offset,
    }),
    prisma.auditLog.count({ where }),
  ]);
  const actorIds = [...new Set(logs.map((l) => l.actorUserId).filter((v): v is string => Boolean(v)))];
  const users = actorIds.length
    ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, email: true } })
    : [];
  const emailById = new Map(users.map((u) => [u.id, u.email]));
  res.json({
    logs: logs.map((log) => ({
      id: log.id,
      actor_user_id: log.actorUserId,
      actor_role: log.actorRole,
      actor_email: log.actorUserId ? (emailById.get(log.actorUserId) ?? null) : null,
      action: log.action,
      entity_type: log.entityType,
      entity_id: log.entityId,
      metadata: log.metadata,
      created_at: log.createdAt.toISOString(),
    })),
    total,
  });
});

export default router;

