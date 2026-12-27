import express from 'express';
import { env } from './env.js';
import { AppError, errorHandler } from './errors.js';
import { uploadDir } from './uploads.js';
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
app.use(express.json({ limit: '256kb' }));
app.use('/uploads', express.static(uploadDir, { index: false, dotfiles: 'deny' }));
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
