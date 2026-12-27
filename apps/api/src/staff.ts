import { prisma } from './db.js';
import { AppError } from './errors.js';

const staffSelect = { id: true, email: true, name: true } as const;

export function listPetugas() {
  return prisma.user.findMany({
    where: { role: 'petugas', status: 'approved' },
    select: staffSelect,
    orderBy: { email: 'asc' },
  });
}

export function getEventStaff(eventId: string) {
  return prisma.eventStaff.findMany({
    where: { eventId },
    select: { user: { select: staffSelect } },
    orderBy: { user: { email: 'asc' } },
  });
}

export async function replaceEventStaff(eventId: string, userIds: string[]) {
  const unique = [...new Set(userIds)];
  if (unique.length > 0) {
    const eligible = await prisma.user.count({
      where: { id: { in: unique }, role: 'petugas', status: 'approved' },
    });
    if (eligible !== unique.length) {
      throw new AppError(400, 'INVALID_STAFF', 'Hanya petugas approved yang bisa ditugaskan');
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.eventStaff.deleteMany({ where: { eventId } });
    if (unique.length > 0) {
      await tx.eventStaff.createMany({
        data: unique.map((userId) => ({ eventId, userId })),
      });
    }
  });
}

export async function isAssignedToEvent(eventId: string, userId: string) {
  const count = await prisma.eventStaff.count({ where: { eventId, userId } });
  return count > 0;
}
