import { config } from 'dotenv';
import { z } from 'zod';

// Script bisa jalan dari root repo atau dari apps/api; .env ada di root.
config({ path: ['.env', '../../.env'], quiet: true });

const truthy = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  APP_BASE_URL: z.url().default('http://localhost:3000'),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default('8h'),
  TICKET_SIGNING_PRIVATE_KEY: z.string().min(1),
  PAYMENT_MODE: z.enum(['mock', 'midtrans']).default('mock'),
  MIDTRANS_SERVER_KEY: z.string().min(1),
  MIDTRANS_SIGNATURE_KEY: z.string().min(1).optional(),
  RATE_LIMIT_DISABLED: truthy,
  TRUST_PROXY: truthy,
  EXPIRY_JOB_INTERVAL_MS: z.coerce.number().int().positive().default(30000),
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
