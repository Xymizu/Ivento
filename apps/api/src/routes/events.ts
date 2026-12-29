import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { AppError, parse } from '../errors.js';
import { toDetailFields } from '../eventDetails.js';
import { limiter } from '../rateLimit.js';
import type { Prisma } from '../../generated/prisma/client.js';

const router = Router();

type CategoryRow = {
  id: string;
  name: string;
  price: number;
  quota: number;
  taken: number;
  saleWindows: { id: string; name: string; startsAt: Date; endsAt: Date; price: number }[];
};
type EventRow = {
  id: string;
  name: string;
  venue: string;
  startsAt: Date;
  posterUrl: string | null;
  featured: boolean;
  promoter: { contactWa: string | null } | null;
  categories: CategoryRow[];
} & Parameters<typeof toDetailFields>[0];

function toPublicEvent(event: EventRow) {
  return {
    id: event.id,
    name: event.name,
    venue: event.venue,
    starts_at: event.startsAt.toISOString(),
    poster_url: event.posterUrl,
    featured: event.featured,
    contact_whatsapp: event.promoter?.contactWa ?? null,
    ...toDetailFields(event),
    categories: event.categories.map((c) => ({
      id: c.id,
      name: c.name,
      price: c.price,
      remaining: c.quota - c.taken,
      sale_windows: c.saleWindows.map((w) => ({
        id: w.id,
        name: w.name,
        starts_at: w.startsAt.toISOString(),
        ends_at: w.endsAt.toISOString(),
        price: w.price,
      })),
    })),
  };
}

const listQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(200).optional(),
    city: z.string().trim().min(1).max(120).optional(),
    category: z.string().trim().min(1).max(120).optional(),
    date_from: z.string().datetime({ offset: true }).optional(),
    date_to: z.string().datetime({ offset: true }).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(24).optional(),
  })
  .refine(
    (v) => !v.date_from || !v.date_to || new Date(v.date_from) <= new Date(v.date_to),
    { message: 'date_from tidak boleh setelah date_to', path: ['date_from'] },
  );

const publicWhere = { published: true, status: 'approved' } as const;

router.get('/events', limiter(1200), async (req, res) => {
  const query = parse(listQuerySchema, req.query);
  const where: Prisma.EventWhereInput = {
    ...publicWhere,
    ...(query.city ? { city: { equals: query.city, mode: 'insensitive' } } : {}),
    ...(query.category
      ? { categoryLabel: { equals: query.category, mode: 'insensitive' } }
      : {}),
    ...(query.date_from || query.date_to
      ? {
          startsAt: {
            ...(query.date_from ? { gte: new Date(query.date_from) } : {}),
            ...(query.date_to ? { lte: new Date(query.date_to) } : {}),
          },
        }
      : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            { venue: { contains: query.q, mode: 'insensitive' } },
            { city: { contains: query.q, mode: 'insensitive' } },
            { description: { contains: query.q, mode: 'insensitive' } },
            { lineup: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const paginated = query.page !== undefined || query.limit !== undefined;
  const page = query.page ?? 1;
  const limit = query.limit ?? 9;
  const [total, events, meta] = await Promise.all([
    prisma.event.count({ where }),
    prisma.event.findMany({
      where,
      include: {
        promoter: { select: { contactWa: true } },
        categories: { include: { saleWindows: { orderBy: { startsAt: 'asc' } } } },
      },
      orderBy: [{ featured: 'desc' }, { startsAt: 'asc' }],
      ...(paginated ? { skip: (page - 1) * limit, take: limit } : {}),
    }),
    prisma.event.findMany({
      where: publicWhere,
      select: { city: true, categoryLabel: true },
    }),
  ]);
  const cities = [...new Set(meta.flatMap((e) => (e.city ? [e.city] : [])))].sort((a, b) =>
    a.localeCompare(b, 'id'),
  );
  const categories = [
    ...new Set(meta.flatMap((e) => (e.categoryLabel ? [e.categoryLabel] : []))),
  ].sort((a, b) => a.localeCompare(b, 'id'));
  res.json({
    events: events.map(toPublicEvent),
    filters: { cities, categories },
    server_time: new Date().toISOString(),
    page: paginated ? page : 1,
    page_size: paginated ? limit : total,
    total,
    total_pages: paginated ? Math.max(1, Math.ceil(total / limit)) : 1,
  });
});

router.get('/events/:id', limiter(1200), async (req, res) => {
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const event = await prisma.event.findFirst({
    where: { id: id.data, ...publicWhere },
    include: {
      promoter: { select: { contactWa: true } },
      categories: { include: { saleWindows: { orderBy: { startsAt: 'asc' } } } },
    },
  });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  res.json({ ...toPublicEvent(event), server_time: new Date().toISOString() });
});

const notificationSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});

router.post('/events/:id/notification', limiter(30), async (req, res) => {
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const body = parse(notificationSchema, req.body);
  const event = await prisma.event.findFirst({
    where: { id: id.data, ...publicWhere },
    include: { categories: { include: { saleWindows: true } } },
  });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const now = Date.now();
  const windows = event.categories.flatMap((c) => c.saleWindows);
  const onSale = windows.some(
    (w) => w.startsAt.getTime() <= now && now < w.endsAt.getTime(),
  );
  const upcoming = windows.some((w) => w.startsAt.getTime() > now);
  if (onSale || !upcoming) {
    throw new AppError(409, 'NOT_ON_SALE', 'Penjualan event sudah dibuka atau belum dijadwalkan');
  }
  await prisma.eventNotification.upsert({
    where: { eventId_email: { eventId: event.id, email: body.email } },
    update: {},
    create: { eventId: event.id, email: body.email },
  });
  res.status(201).json({ ok: true });
});

export default router;
