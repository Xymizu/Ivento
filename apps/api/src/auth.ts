import type { RequestHandler } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { env } from './env.js';
import { AppError } from './errors.js';

export type Role = 'admin' | 'petugas';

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

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError(401, 'UNAUTHORIZED', 'Token tidak ada');
  try {
    const { payload } = await jwtVerify(token, secret);
    req.user = { id: String(payload.sub), role: payload.role as Role };
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Token tidak valid atau kedaluwarsa');
  }
  next();
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Token tidak ada');
    if (!roles.includes(req.user.role)) throw new AppError(403, 'FORBIDDEN', 'Role tidak diizinkan');
    next();
  };
}
