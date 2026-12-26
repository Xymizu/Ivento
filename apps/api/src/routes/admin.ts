import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { AppError, parse } from '../errors.js';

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
  categories: CategoryRow[];
};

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
    categories: event.categories.map(toAdminCategory),
  };
}

const eventFields = {
  name: z.string().trim().min(1),
  venue: z.string().trim().min(1),
  starts_at: z.string().datetime({ offset: true }),
  poster_url: z.url().nullable(),
  published: z.boolean(),
};
const createEventSchema = z.object({
  name: eventFields.name,
  venue: eventFields.venue,
  starts_at: eventFields.starts_at,
  poster_url: eventFields.poster_url.optional(),
  published: eventFields.published.optional(),
});
const patchEventSchema = z.object(eventFields).partial();

router.get('/admin/events', async (_req, res) => {
  const events = await prisma.event.findMany({
    include: { categories: true },
    orderBy: { startsAt: 'asc' },
  });
  res.json({ events: events.map(toAdminEvent) });
});

router.post('/admin/events', async (req, res) => {
  const body = parse(createEventSchema, req.body);
  const event = await prisma.event.create({
    data: {
      name: body.name,
      venue: body.venue,
      startsAt: new Date(body.starts_at),
      posterUrl: body.poster_url ?? null,
      published: body.published ?? false,
    },
    include: { categories: true },
  });
  res.status(201).json(toAdminEvent(event));
});

router.patch('/admin/events/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Event tidak ditemukan');
  const body = parse(patchEventSchema, req.body);
  const existing = await prisma.event.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const event = await prisma.event.update({
    where: { id },
    data: {
      name: body.name,
      venue: body.venue,
      startsAt: body.starts_at ? new Date(body.starts_at) : undefined,
      posterUrl: body.poster_url,
      published: body.published,
    },
    include: { categories: true },
  });
  res.json(toAdminEvent(event));
});

router.delete('/admin/events/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Event tidak ditemukan');
  const existing = await prisma.event.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const orders = await prisma.order.count({ where: { category: { eventId: id } } });
  if (orders > 0) {
    throw new AppError(
      409,
      'EVENT_HAS_ORDERS',
      'Event yang sudah punya pesanan tidak bisa dihapus, sembunyikan lewat published=false',
    );
  }
  await prisma.$transaction([
    prisma.category.deleteMany({ where: { eventId: id } }),
    prisma.event.delete({ where: { id } }),
  ]);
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
  await prisma.category.delete({ where: { id } });
  res.status(204).end();
});

export default router;
