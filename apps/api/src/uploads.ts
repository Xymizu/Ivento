import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? 'uploads');
mkdirSync(uploadDir, { recursive: true });

const httpUrl = (message: string) =>
  z
    .url()
    .refine((value) => /^https?:\/\//i.test(value), message);

export const MAX_POSTER_BYTES = 2 * 1024 * 1024;

export const posterUrlSchema = z
  .union([httpUrl('URL poster harus http atau https'), z.string().regex(/^\/uploads\/[A-Za-z0-9._-]+$/)])
  .nullable();

type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';

const extensions: Record<ImageMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export function detectImageMime(buffer: Buffer): ImageMime | null {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function savePoster(buffer: Buffer, mime: ImageMime) {
  const filename = `${randomUUID()}.${extensions[mime]}`;
  writeFileSync(path.join(uploadDir, filename), buffer);
  return { filename, url: `/uploads/${filename}` };
}
