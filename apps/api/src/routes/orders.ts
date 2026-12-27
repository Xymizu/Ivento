import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { optionalAuth } from '../auth.js';
import { AppError, parse } from '../errors.js';
import { createOrder } from '../orders.js';
import { paymentUrlFor } from '../payments.js';
import { byBuyerEmail, limiter } from '../rateLimit.js';
import { signTicketQr } from '../tickets.js';

const router = Router();

const createOrderSchema = z.object({
  category_id: z.uuid(),
  qty: z.number().int().min(1).max(4),
  buyer_name: z.string().trim().min(1),
  buyer_email: z.string().trim().toLowerCase().pipe(z.email()),
  promo_code: z.string().trim().min(1).max(40).optional(),
});

router.post('/orders', optionalAuth, limiter(60, byBuyerEmail), async (req, res) => {
  const body = parse(createOrderSchema, req.body);
  const created = await createOrder({
    categoryId: body.category_id,
    qty: body.qty,
    buyerName: body.buyer_name,
    buyerEmail: body.buyer_email,
    promoCode: body.promo_code,
    buyerId: req.user?.role === 'buyer' ? req.user.id : undefined,
  });
  res.status(201).json(created);
});

router.get('/orders/:accessToken', async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { accessToken: String(req.params.accessToken) },
    include: {
      category: { include: { event: true } },
      promoCode: { select: { code: true } },
      emailOutbox: { select: { status: true } },
      tickets: { orderBy: { seq: 'asc' } },
    },
  });
  if (!order) throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');

  let paymentUrl: string | null = null;
  if (order.status === 'pending') {
    try {
      paymentUrl = await paymentUrlFor(order);
    } catch {
      paymentUrl = null;
    }
  }

  const paid = order.status === 'paid';
  res.json({
    status: order.status,
    qty: order.qty,
    total: order.total,
    unit_price: order.unitPrice ?? Math.round((order.total + order.discount) / order.qty),
    discount: order.discount,
    promo_code: order.promoCode?.code ?? null,
    email_status: order.emailOutbox?.status ?? null,
    expires_at: order.expiresAt.toISOString(),
    server_time: new Date().toISOString(),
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
