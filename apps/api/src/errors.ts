import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';
import { localizeMessage } from './messages.js';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  try {
    return schema.parse(data);
  } catch (err) {
    if (err instanceof ZodError) {
      const detail = err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
      throw new AppError(400, 'VALIDATION_ERROR', `Input tidak valid: ${detail}`);
    }
    throw err;
  }
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const lang = req.headers['accept-language'];
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: { code: err.code, message: localizeMessage(err.message, lang) },
    });
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: localizeMessage('JSON tidak valid', lang) },
    });
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.too.large') {
    const limit = req.is('application/json') ? '256 KB' : '2 MB';
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: localizeMessage(`Ukuran permintaan terlalu besar (maks ${limit})`, lang),
      },
    });
    return;
  }
  const requestId = res.getHeader('X-Request-Id');
  console.error(
    JSON.stringify({
      level: 'error',
      requestId: typeof requestId === 'string' ? requestId : undefined,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    }),
  );
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: localizeMessage('Terjadi kesalahan server', lang) },
  });
}
