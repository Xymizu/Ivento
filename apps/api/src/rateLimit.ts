import { rateLimit } from 'express-rate-limit';
import { env } from './env.js';

export function limiter(limitPerMinute: number) {
  return rateLimit({
    windowMs: 60_000,
    limit: limitPerMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.RATE_LIMIT_DISABLED,
    handler: (_req, res) => {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Terlalu banyak permintaan, coba lagi nanti' },
      });
    },
  });
}
