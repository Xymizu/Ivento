import { config } from 'dotenv';
import { z } from 'zod';

// Script bisa jalan dari root repo atau dari apps/api; .env ada di root.
config({ path: ['.env', '../../.env'], quiet: true });

const truthy = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

// Nilai kosong di .env (mis. R2_* saat driver masih local) dianggap belum diisi.
const emptyAsUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema);

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  APP_BASE_URL: z.url().default('http://localhost:3000'),
  JWT_SECRET: z.string().min(16),
  TICKET_SIGNING_PRIVATE_KEY: z.string().min(1),
  PAYMENT_MODE: z.enum(['mock', 'midtrans']).default('mock'),
  MIDTRANS_SERVER_KEY: z.string().min(1),
  MIDTRANS_SIGNATURE_KEY: z.string().min(1).optional(),
  RATE_LIMIT_DISABLED: truthy,
  TRUST_PROXY: truthy,
  EXPIRY_JOB_INTERVAL_MS: z.coerce.number().int().positive().default(30000),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  DB_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  STORAGE_DRIVER: z.enum(['local', 'r2']).default('local'),
  R2_ACCOUNT_ID: emptyAsUndefined(z.string().min(1).optional()),
  R2_BUCKET: emptyAsUndefined(z.string().min(1).optional()),
  R2_ACCESS_KEY_ID: emptyAsUndefined(z.string().min(1).optional()),
  R2_SECRET_ACCESS_KEY: emptyAsUndefined(z.string().min(1).optional()),
}).superRefine((data, ctx) => {
  if (data.STORAGE_DRIVER !== 'r2') return;
  for (const field of [
    'R2_ACCOUNT_ID',
    'R2_BUCKET',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
  ] as const) {
    if (!data[field]) {
      ctx.addIssue({ code: 'custom', path: [field], message: 'Wajib diisi saat STORAGE_DRIVER=r2' });
    }
  }
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
  if (fields.includes('TICKET_SIGNING_PRIVATE_KEY')) {
    throw new Error(
      `TICKET_SIGNING_PRIVATE_KEY belum diset/tidak valid: API tidak bisa start tanpa private key tiket. Cek .env (lihat .env.example). Field bermasalah: ${fields}`,
    );
  }
  throw new Error(`Konfigurasi env belum lengkap/tidak valid: ${fields}. Cek .env (lihat .env.example).`);
}

// Key verifikasi webhook bisa berbeda dari server key; kalau belum diisi, pakai server key (perilaku lama).
export const env = {
  ...parsed.data,
  MIDTRANS_SIGNATURE_KEY: parsed.data.MIDTRANS_SIGNATURE_KEY ?? parsed.data.MIDTRANS_SERVER_KEY,
};
