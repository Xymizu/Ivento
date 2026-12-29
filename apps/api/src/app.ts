import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import express from 'express';
import type { RequestHandler } from 'express';
import { prisma } from './db.js';
import { env } from './env.js';
import { AppError, errorHandler } from './errors.js';
import { getPoster, uploadDir } from './uploads.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import buyerRoutes from './routes/buyer.js';
import eventsRoutes from './routes/events.js';
import mockRoutes from './routes/mock.js';
import ordersRoutes from './routes/orders.js';
import promotorRoutes from './routes/promotor.js';
import scanRoutes from './routes/scan.js';
import webhooksRoutes from './routes/webhooks.js';

export const app = express();

if (env.TRUST_PROXY) app.set('trust proxy', 1);

const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  next();
};
app.use(securityHeaders);

const requestLogger: RequestHandler = (req, res, next) => {
  const incoming = req.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && /^[\w.-]{1,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  if (process.env.NODE_ENV === 'test') return next();
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    if (req.path === '/healthz' || req.path === '/readyz') return;
    // Path pola route tidak memuat token; fallback menyamarkan segmen panjang.
    const path = req.route?.path ?? req.path.replace(/[^/]{24,}/g, ':id');
    console.log(
      JSON.stringify({
        level: 'info',
        requestId,
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
      }),
    );
  });
  next();
};
app.use(requestLogger);

app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/readyz', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

app.use(express.json({ limit: '256kb' }));
app.use('/uploads', express.static(uploadDir, { index: false, dotfiles: 'deny' }));
app.get('/media/posters/:filename', async (req, res) => {
  const filename = String(req.params.filename);
  if (!/^[A-Za-z0-9._-]+$/.test(filename) || filename.includes('..')) {
    throw new AppError(404, 'NOT_FOUND', 'Poster tidak ditemukan');
  }
  const object = await getPoster(filename);
  if (!object?.Body) throw new AppError(404, 'NOT_FOUND', 'Poster tidak ditemukan');
  res.setHeader('Content-Type', object.ContentType ?? 'application/octet-stream');
  if (object.ContentLength !== undefined) res.setHeader('Content-Length', String(object.ContentLength));
  if (object.ETag) res.setHeader('ETag', object.ETag);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  await pipeline(object.Body as NodeJS.ReadableStream, res);
});
app.use(authRoutes);
app.use(eventsRoutes);
app.use(adminRoutes);
app.use(promotorRoutes);
app.use(ordersRoutes);
app.use(buyerRoutes);
app.use(mockRoutes);
app.use(webhooksRoutes);
app.use(scanRoutes);

app.use((_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan'));
});
app.use(errorHandler);
