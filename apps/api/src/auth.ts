import { fromNodeHeaders } from 'better-auth/node';
import type { Request, RequestHandler } from 'express';
import { auth } from './betterAuth.js';
import { prisma } from './db.js';
import { AppError } from './errors.js';

export type Role = 'admin' | 'petugas' | 'promotor' | 'buyer';

declare module 'express-serve-static-core' {
  interface Request {
    user?: { id: string; role: Role };
  }
}

async function authenticate(req: Request): Promise<{ id: string; role: Role } | null> {
  let userId: string | null;
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    userId = session?.user?.id ?? null;
  } catch {
    userId = null;
  }
  if (!userId) {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (token) {
      const session = await prisma.session.findUnique({
        where: { token },
        select: { userId: true, expiresAt: true },
      });
      if (session && session.expiresAt > new Date()) userId = session.userId;
    }
  }
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, status: true },
  });
  if (!user) return null;
  if (user.role !== 'buyer' && user.status !== 'approved') return null;
  return { id: user.id, role: user.role };
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const user = await authenticate(req);
  if (!user) throw new AppError(401, 'UNAUTHORIZED', 'Sesi tidak ada atau kedaluwarsa');
  req.user = user;
  next();
};

export const optionalAuth: RequestHandler = async (req, _res, next) => {
  // Checkout guest tetap boleh berjalan dengan sesi basi.
  req.user = (await authenticate(req)) ?? undefined;
  next();
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Sesi tidak ada');
    if (!roles.includes(req.user.role)) throw new AppError(403, 'FORBIDDEN', 'Role tidak diizinkan');
    next();
  };
}
