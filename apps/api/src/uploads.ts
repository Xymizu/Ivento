import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { z } from 'zod';
import { prisma } from './db.js';
import { env } from './env.js';
import { AppError } from './errors.js';

export const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? 'uploads');
mkdirSync(uploadDir, { recursive: true });

const httpUrl = (message: string) =>
  z
    .url()
    .refine((value) => /^https?:\/\//i.test(value), message);

export const MAX_POSTER_BYTES = 2 * 1024 * 1024;

export const posterUrlSchema = z
  .union([
    httpUrl('URL poster harus http atau https'),
    z.string().regex(/^\/(uploads|media\/posters)\/[A-Za-z0-9._-]+$/),
  ])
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

const r2Client =
  env.STORAGE_DRIVER === 'r2'
    ? new S3Client({
        region: 'auto',
        endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: env.R2_ACCESS_KEY_ID!,
          secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
        },
      })
    : null;

export async function savePoster(buffer: Buffer, mime: ImageMime) {
  const filename = `${randomUUID()}.${extensions[mime]}`;
  if (!r2Client) {
    writeFileSync(path.join(uploadDir, filename), buffer);
    return { filename, url: `/uploads/${filename}` };
  }
  try {
    await r2Client.send(
      new PutObjectCommand({
        Bucket: env.R2_BUCKET,
        Key: `posters/${filename}`,
        Body: buffer,
        ContentType: mime,
      }),
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'R2 upload failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    throw new AppError(502, 'STORAGE_UNAVAILABLE', 'Gagal menyimpan poster ke penyimpanan');
  }
  return { filename, url: `/media/posters/${filename}` };
}

export async function getPoster(filename: string) {
  if (!r2Client) return null;
  try {
    return await r2Client.send(
      new GetObjectCommand({
        Bucket: env.R2_BUCKET,
        Key: `posters/${filename}`,
      }),
    );
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === 'NoSuchKey' ||
        (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
    ) {
      return null;
    }
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'R2 get failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    throw new AppError(502, 'STORAGE_UNAVAILABLE', 'Gagal mengambil poster dari penyimpanan');
  }
}

export async function storePosterUpload(
  body: unknown,
  contentType: string | undefined,
  uploadedBy: string,
) {
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new AppError(400, 'INVALID_IMAGE', 'File poster harus PNG, JPEG, atau WebP');
  }
  const mime = detectImageMime(body);
  const declared = contentType?.split(';')[0]?.trim();
  if (!mime || declared !== mime) {
    throw new AppError(400, 'INVALID_IMAGE', 'Isi file bukan gambar PNG, JPEG, atau WebP yang valid');
  }
  const saved = await savePoster(body, mime);
  await prisma.mediaAsset.create({
    data: {
      path: saved.url,
      mime,
      size: body.length,
      uploadedBy,
    },
  });
  return { url: saved.url, mime, size: body.length };
}
