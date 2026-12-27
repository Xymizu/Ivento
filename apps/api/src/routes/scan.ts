import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth.js';
import { prisma } from '../db.js';
import { AppError, parse } from '../errors.js';
import { isAssignedToEvent } from '../staff.js';
import { verifyTicketQr } from '../tickets.js';

const router = Router();

const scanSchema = z.object({
  qr: z.string().min(1),
  event_id: z.uuid(),
  gate: z.string().trim().min(1),
});

router.get('/scan/events', requireAuth, requireRole('petugas', 'admin'), async (req, res) => {
  const user = req.user!;
  const events = await prisma.event.findMany({
    where: {
      published: true,
      status: 'approved',
      ...(user.role === 'admin' ? {} : { staff: { some: { userId: user.id } } }),
    },
    select: { id: true, name: true, venue: true },
    orderBy: { startsAt: 'asc' },
  });
  res.json({ events });
});

router.post('/scan', requireAuth, requireRole('petugas', 'admin'), async (req, res) => {
  const body = parse(scanSchema, req.body);
  if (req.user!.role === 'petugas' && !(await isAssignedToEvent(body.event_id, req.user!.id))) {
    throw new AppError(403, 'FORBIDDEN', 'Kamu tidak ditugaskan ke event ini');
  }
  const decoded = verifyTicketQr(body.qr);
  if (!decoded) {
    res.json({ result: 'invalid' });
    return;
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: decoded.ticketId },
    select: {
      id: true,
      order: { select: { category: { select: { eventId: true } } } },
    },
  });
  if (
    !ticket ||
    decoded.eventId !== body.event_id ||
    ticket.order.category.eventId !== body.event_id
  ) {
    res.json({ result: 'invalid' });
    return;
  }

  const updated = await prisma.$executeRaw`
    UPDATE tickets SET used_at = now(), used_gate = ${body.gate}, used_by = ${req.user!.id}::uuid
    WHERE id = ${ticket.id}::uuid AND used_at IS NULL`;

  if (updated === 1) {
    res.json({ result: 'accepted' });
    return;
  }

  const used = await prisma.ticket.findUnique({
    where: { id: ticket.id },
    select: { usedAt: true, usedGate: true },
  });
  if (!used?.usedAt) {
    res.json({ result: 'invalid' });
    return;
  }
  res.json({
    result: 'used',
    used_at: used.usedAt.toISOString(),
    used_gate: used.usedGate,
  });
});

export default router;
