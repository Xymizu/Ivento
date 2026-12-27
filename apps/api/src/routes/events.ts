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
  categories: CategoryRow[];
} & Parameters<typeof toDetailFields>[0];

function toPublicEvent(event: EventRow) {
  return {
    id: event.id,
    name: event.name,
    venue: event.venue,
    starts_at: event.startsAt.toISOString(),
    poster_url: event.posterUrl,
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
  const [events, meta] = await Promise.all([
    prisma.event.findMany({
      where,
      include: { categories: { include: { saleWindows: { orderBy: { startsAt: 'asc' } } } } },
      orderBy: { startsAt: 'asc' },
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
  });
});

router.get('/events/:id', limiter(1200), async (req, res) => {
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const event = await prisma.event.findFirst({
    where: { id: id.data, ...publicWhere },
    include: { categories: { include: { saleWindows: { orderBy: { startsAt: 'asc' } } } } },
  });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  res.json({ ...toPublicEvent(event), server_time: new Date().toISOString() });
});

export default router;
