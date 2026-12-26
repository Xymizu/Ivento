import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { AppError, parse } from '../errors.js';
import { createOrder } from '../orders.js';
import { payments } from '../payments.js';
import { limiter } from '../rateLimit.js';
import { signTicketQr } from '../tickets.js';

const router = Router();

const createOrderSchema = z.object({
  category_id: z.uuid(),
  qty: z.number().int().min(1).max(4),
  buyer_name: z.string().trim().min(1),
  buyer_email: z.email(),
});

router.post('/orders', limiter(60), async (req, res) => {
  const body = parse(createOrderSchema, req.body);
  const created = await createOrder({
    categoryId: body.category_id,
    qty: body.qty,
    buyerName: body.buyer_name,
    buyerEmail: body.buyer_email,
  });
  res.status(201).json(created);
});

router.get('/orders/:accessToken', limiter(120), async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { accessToken: String(req.params.accessToken) },
    include: {
      category: { include: { event: true } },
      tickets: { orderBy: { seq: 'asc' } },
    },
  });
  if (!order) throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');

  let paymentUrl: string | null = null;
  if (order.status === 'pending') {
    try {
      paymentUrl = (await payments.createPayment({ orderId: order.id, total: order.total })).paymentUrl;
    } catch {
      paymentUrl = null;
    }
  }

  const paid = order.status === 'paid';
  res.json({
    status: order.status,
    qty: order.qty,
    total: order.total,
    expires_at: order.expiresAt.toISOString(),
    payment_url: paymentUrl,
    event: {
      id: order.category.event.id,
      name: order.category.event.name,
      venue: order.category.event.venue,
      starts_at: order.category.event.startsAt.toISOString(),
    },
    category: {
      id: order.category.id,
      name: order.category.name,
      price: order.category.price,
    },
    tickets: paid
      ? order.tickets.map((t) => ({
          id: t.id,
          seq: t.seq,
          qr: signTicketQr(t.id, order.category.event.id),
        }))
      : [],
  });
});

export default router;
