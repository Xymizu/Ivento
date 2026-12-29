import assert from 'node:assert/strict';
import test from 'node:test';

process.env.STORAGE_DRIVER = 'r2';
process.env.R2_ACCOUNT_ID = 'acc-test';
process.env.R2_BUCKET = 'poster-test';
process.env.R2_ACCESS_KEY_ID = 'key-test';
process.env.R2_SECRET_ACCESS_KEY = 'secret-test';

const { Readable } = await import('node:stream');
const { S3Client } = await import('@aws-sdk/client-s3');
const { AppError } = await import('../src/errors.js');
const { getPoster, savePoster } = await import('../src/uploads.js');

const originalSend = S3Client.prototype.send;
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test.after(() => {
  S3Client.prototype.send = originalSend;
});

test('r2: poster diunggah ke bucket dan URL lewat API', async () => {
  let sent: { Bucket?: string; Key?: string; ContentType?: string } | undefined;
  S3Client.prototype.send = (async (command: { input: typeof sent }) => {
    sent = command.input;
    return {};
  }) as typeof originalSend;

  const saved = await savePoster(png, 'image/png');
  assert.match(saved.url, /^\/media\/posters\/[a-f0-9-]+\.png$/);
  assert.equal(sent?.Bucket, 'poster-test');
  assert.equal(sent?.Key, `posters/${saved.filename}`);
  assert.equal(sent?.ContentType, 'image/png');
});

test('r2: getPoster mengambil objek dari bucket dan 404 jadi null', async () => {
  let sent: { Bucket?: string; Key?: string } | undefined;
  S3Client.prototype.send = (async (command: { input: typeof sent }) => {
    sent = command.input;
    return {
      ContentType: 'image/png',
      ContentLength: png.length,
      ETag: '"etag"',
      Body: Readable.from(png),
    };
  }) as unknown as typeof originalSend;

  const object = await getPoster('abc.png');
  assert.equal(sent?.Bucket, 'poster-test');
  assert.equal(sent?.Key, 'posters/abc.png');
  assert.equal(object?.ContentType, 'image/png');

  S3Client.prototype.send = (async () => {
    const err = new Error('not found');
    err.name = 'NoSuchKey';
    throw err;
  }) as typeof originalSend;
  assert.equal(await getPoster('missing.png'), null);
});

test('r2: kegagalan upload jadi 502 STORAGE_UNAVAILABLE', async () => {
  S3Client.prototype.send = (async () => {
    throw new Error('network down');
  }) as typeof originalSend;

  await assert.rejects(savePoster(png, 'image/png'), (err: unknown) => {
    assert.ok(err instanceof AppError);
    assert.equal(err.status, 502);
    assert.equal(err.code, 'STORAGE_UNAVAILABLE');
    return true;
  });
});
