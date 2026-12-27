import { Router } from 'express';
import { requireAuth, requireRole } from '../auth.js';
import { prisma } from '../db.js';
import { signTicketQr } from '../tickets.js';

const router = Router();

router.get('/buyer/orders', requireAuth, requireRole('buyer'), async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { buyerId: req.user!.id, status: 'paid' },
    orderBy: { paidAt: 'desc' },
    include: {
      category: { include: { event: true } },
      tickets: { orderBy: { seq: 'asc' } },
    },
  });
  res.json({
    orders: orders.map((order) => ({
      id: order.id,
      access_token: order.accessToken,
      qty: order.qty,
      total: order.total,
      discount: order.discount,
      paid_at: order.paidAt?.toISOString() ?? null,
      event: {
        id: order.category.event.id,
        name: order.category.event.name,
        venue: order.category.event.venue,
        starts_at: order.category.event.startsAt.toISOString(),
      },
      category: { id: order.category.id, name: order.category.name },
      tickets: order.tickets.map((t) => ({
        id: t.id,
        seq: t.seq,
        qr: signTicketQr(t.id, order.category.event.id),
      })),
    })),
  });
});

export default router;
