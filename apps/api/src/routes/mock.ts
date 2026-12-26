import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { AppError } from '../errors.js';
import { settlePaidOrder } from '../orders.js';

const router = Router();

// Pengganti notifikasi Midtrans untuk mode mock (load test dan demo lokal).
router.post('/mock-pay/:orderId', async (req, res) => {
  if (env.PAYMENT_MODE !== 'mock') throw new AppError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan');
  const id = z.uuid().safeParse(req.params.orderId);
  const order = id.success
    ? await prisma.order.findUnique({
        where: { id: id.data },
        select: { id: true, accessToken: true },
      })
    : null;
  if (!order) throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
  await settlePaidOrder(order.id);
  res.json({ access_token: order.accessToken });
});

export default router;
