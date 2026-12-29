import { PrismaPg } from '@prisma/adapter-pg';
import { env } from './env.js';
import { PrismaClient } from '../generated/prisma/client.js';

export const prisma = new PrismaClient({
  // Prisma mengirim DateTime sebagai wall-clock UTC; paksa sesi DB UTC agar timestamptz
  // dan now() di SQL tidak bergeser mengikuti timezone server database.
  adapter: new PrismaPg({
    connectionString: env.DATABASE_URL,
    options: '-c timezone=UTC',
    max: env.DB_POOL_MAX,
    idleTimeoutMillis: env.DB_POOL_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: env.DB_CONNECTION_TIMEOUT_MS,
    statement_timeout: env.DB_STATEMENT_TIMEOUT_MS,
  }),
});
