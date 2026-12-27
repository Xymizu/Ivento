import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Request } from 'express';
import { env } from './env.js';
import { localizeMessage } from './messages.js';

export function limiter(limitPerMinute: number, keyGenerator?: (req: Request) => string) {
  return rateLimit({
    windowMs: 60_000,
    limit: limitPerMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.RATE_LIMIT_DISABLED,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: localizeMessage(
            'Terlalu banyak permintaan, coba lagi nanti',
            req.headers['accept-language'],
          ),
        },
      });
    },
  });
}

export function byEmail(req: Request) {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  const key = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return key ? `email:${key}` : `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

export function byBuyerEmail(req: Request) {
  const email = (req.body as { buyer_email?: unknown } | undefined)?.buyer_email;
  const key = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return key ? `buyer:${key}` : `ip:${ipKeyGenerator(req.ip ?? '')}`;
}
