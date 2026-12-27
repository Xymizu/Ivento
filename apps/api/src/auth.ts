import type { RequestHandler } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { prisma } from './db.js';
import { env } from './env.js';
import { AppError } from './errors.js';

export type Role = 'admin' | 'petugas' | 'promotor' | 'buyer';

declare module 'express-serve-static-core' {
  interface Request {
    user?: { id: string; role: Role };
  }
}

const secret = new TextEncoder().encode(env.JWT_SECRET);

export function signToken(userId: string, role: Role): Promise<string> {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(env.JWT_EXPIRES_IN)
    .sign(secret);
}

async function authenticate(token: string): Promise<{ id: string; role: Role } | null> {
  try {
    const { payload } = await jwtVerify(token, secret);
    const id = String(payload.sub);
    const role = payload.role as Role;
    if (role !== 'buyer') {
      const user = await prisma.user.findUnique({
        where: { id },
        select: { role: true, status: true },
      });
      if (!user || user.role !== role || user.status !== 'approved') return null;
    }
    return { id, role };
  } catch {
    return null;
  }
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError(401, 'UNAUTHORIZED', 'Token tidak ada');
  const user = await authenticate(token);
  if (!user) throw new AppError(401, 'UNAUTHORIZED', 'Token tidak valid atau kedaluwarsa');
  req.user = user;
  next();
};

export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    next();
    return;
  }
  // Checkout guest tetap boleh berjalan dengan token basi.
  req.user = (await authenticate(token)) ?? undefined;
  next();
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Token tidak ada');
    if (!roles.includes(req.user.role)) throw new AppError(403, 'FORBIDDEN', 'Role tidak diizinkan');
    next();
  };
}
