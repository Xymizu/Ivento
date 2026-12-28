import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { bearer, magicLink } from 'better-auth/plugins';
import { compare, hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { prisma } from './db.js';
import { sendEmail } from './email.js';
import { env } from './env.js';

const pendingDevLinks = new Map<string, string>();

export function takeDevMagicLink(requestId: string): string | undefined {
  const link = pendingDevLinks.get(requestId);
  pendingDevLinks.delete(requestId);
  return link;
}

export const auth = betterAuth({
  baseURL: env.APP_BASE_URL,
  basePath: '/api/auth',
  secret: env.JWT_SECRET,
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  session: { expiresIn: 60 * 60 * 8 },
  rateLimit: { enabled: false },
  emailAndPassword: {
    enabled: true,
    password: {
      hash: (password) => hash(password, 10),
      verify: ({ hash: stored, password }) => compare(password, stored),
    },
  },
  trustedOrigins: [
    env.APP_BASE_URL,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ],
  advanced: {
    database: {
      generateId: () => randomUUID(),
    },
  },
  plugins: [
    bearer(),
    magicLink({
      expiresIn: 15 * 60,
      storeToken: 'hashed',
      sendMagicLink: async ({ email, token, metadata }) => {
        const link = `${env.APP_BASE_URL}/buyer/verify?token=${encodeURIComponent(token)}`;
        const requestId = metadata?.requestId;
        if (typeof requestId === 'string') pendingDevLinks.set(requestId, link);
        await sendEmail({
          to: email,
          subject: 'Masuk ke Ivento',
          body: `Buka tautan ini untuk masuk (berlaku 15 menit):\n${link}`,
        });
      },
    }),
  ],
});
