import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { AppError, parse } from '../errors.js';
import { expirePendingOrder, settlePaidOrder } from '../orders.js';
import { limiter } from '../rateLimit.js';

const router = Router();

const notificationSchema = z
  .object({
    order_id: z.string().min(1),
    status_code: z.string().min(1),
    gross_amount: z.string().min(1),
    signature_key: z.string().min(1),
    transaction_status: z.string().min(1),
    fraud_status: z.string().optional(),
  })
  .passthrough();

function validSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  signatureKey: string,
): boolean {
  const expected = createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${env.MIDTRANS_SIGNATURE_KEY}`)
    .digest();
  const given = Buffer.from(signatureKey, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

router.post('/webhooks/midtrans', limiter(300), async (req, res) => {
  const body = parse(notificationSchema, req.body);
  if (
    !validSignature(body.order_id, body.status_code, body.gross_amount, body.signature_key)
  ) {
    throw new AppError(403, 'INVALID_SIGNATURE', 'Signature webhook salah');
  }

  const orderId = z.uuid().safeParse(body.order_id);
  if (!orderId.success) {
    res.json({ received: true });
    return;
  }
  const order = await prisma.order.findUnique({
    where: { id: orderId.data },
    select: { id: true, total: true },
  });
  if (!order) {
    res.json({ received: true });
    return;
  }
  if (Number(body.gross_amount) !== order.total) {
    throw new AppError(400, 'AMOUNT_MISMATCH', 'Nominal webhook tidak sama dengan total pesanan');
  }

  const isPaid =
    body.transaction_status === 'settlement' ||
    (body.transaction_status === 'capture' && body.fraud_status === 'accept');

  if (isPaid) {
    await settlePaidOrder(order.id);
  } else if (['deny', 'cancel', 'expire'].includes(body.transaction_status)) {
    await expirePendingOrder(order.id);
  }

  res.json({ received: true });
});

export default router;
