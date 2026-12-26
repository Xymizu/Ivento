import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';
import { limiter } from '../rateLimit.js';

const router = Router();

type CategoryRow = { id: string; name: string; price: number; quota: number; taken: number };
type EventRow = {
  id: string;
  name: string;
  venue: string;
  startsAt: Date;
  posterUrl: string | null;
  categories: CategoryRow[];
};

function toPublicEvent(event: EventRow) {
  return {
    id: event.id,
    name: event.name,
    venue: event.venue,
    starts_at: event.startsAt.toISOString(),
    poster_url: event.posterUrl,
    categories: event.categories.map((c) => ({
      id: c.id,
      name: c.name,
      price: c.price,
      remaining: c.quota - c.taken,
    })),
  };
}

router.get('/events', limiter(300), async (_req, res) => {
  const events = await prisma.event.findMany({
    where: { published: true },
    include: { categories: true },
    orderBy: { startsAt: 'asc' },
  });
  res.json({ events: events.map(toPublicEvent) });
});

router.get('/events/:id', limiter(300), async (req, res) => {
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  const event = await prisma.event.findFirst({
    where: { id: id.data, published: true },
    include: { categories: true },
  });
  if (!event) throw new AppError(404, 'NOT_FOUND', 'Event tidak ditemukan');
  res.json(toPublicEvent(event));
});

export default router;
