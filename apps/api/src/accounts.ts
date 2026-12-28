import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { prisma } from './db.js';

export async function setCredentialPassword(userId: string, password: string) {
  const passwordHash = await hash(password, 10);
  const existing = await prisma.account.findFirst({
    where: { userId, providerId: 'credential' },
    select: { id: true },
  });
  if (existing) {
    await prisma.account.update({ where: { id: existing.id }, data: { password: passwordHash } });
  } else {
    await prisma.account.create({
      data: {
        id: randomUUID(),
        accountId: userId,
        providerId: 'credential',
        userId,
        password: passwordHash,
      },
    });
  }
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: null } });
}
