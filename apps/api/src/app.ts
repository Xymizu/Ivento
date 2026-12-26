import express from 'express';
import './env.js';
import { AppError, errorHandler } from './errors.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import eventsRoutes from './routes/events.js';
import mockRoutes from './routes/mock.js';
import ordersRoutes from './routes/orders.js';
import scanRoutes from './routes/scan.js';
import webhooksRoutes from './routes/webhooks.js';

export const app = express();

app.use(express.json());
app.use(authRoutes);
app.use(eventsRoutes);
app.use(adminRoutes);
app.use(ordersRoutes);
app.use(mockRoutes);
app.use(webhooksRoutes);
app.use(scanRoutes);

app.use((_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan'));
});
app.use(errorHandler);
