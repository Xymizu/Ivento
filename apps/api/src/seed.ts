import { prisma } from './db.js';
import './env.js';
import { setCredentialPassword } from './accounts.js';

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
  const saved = await prisma.user.upsert({
    where: { email: user.email },
    update: {
      role: user.role,
      status: 'approved',
      rejectionReason: null,
      emailVerified: true,
      passwordHash: null,
    },
    create: {
      email: user.email,
      role: user.role,
      status: 'approved',
      emailVerified: true,
    },
  });
  await setCredentialPassword(saved.id, user.password);
  console.log(`Seed ${user.role}: ${user.email}`);
}

await prisma.$disconnect();
