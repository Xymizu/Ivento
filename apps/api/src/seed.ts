import { hash } from 'bcryptjs';
import { prisma } from './db.js';
import './env.js';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} belum diset`);
  return value;
}

const users = [
  {
    email: required('SEED_ADMIN_EMAIL'),
    password: required('SEED_ADMIN_PASSWORD'),
    role: 'admin' as const,
  },
  {
    email: required('SEED_PETUGAS_EMAIL'),
    password: required('SEED_PETUGAS_PASSWORD'),
    role: 'petugas' as const,
  },
];

for (const user of users) {
  const passwordHash = await hash(user.password, 10);
  await prisma.user.upsert({
    where: { email: user.email },
    update: { passwordHash, role: user.role, status: 'approved', rejectionReason: null },
    create: { email: user.email, passwordHash, role: user.role, status: 'approved' },
  });
  console.log(`Seed ${user.role}: ${user.email}`);
}

await prisma.$disconnect();
