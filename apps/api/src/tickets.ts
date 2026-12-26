import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { env } from './env.js';

function loadPrivateKey() {
  try {
    return createPrivateKey({
      key: Buffer.from(env.TICKET_SIGNING_PRIVATE_KEY, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
  } catch {
    throw new Error(
      'TICKET_SIGNING_PRIVATE_KEY tidak valid: harus base64 dari private key Ed25519 PKCS8 DER',
    );
  }
}

const privateKey = loadPrivateKey();
const publicKey = createPublicKey(privateKey);

export function signTicketQr(ticketId: string, eventId: string): string {
  const payload = `${ticketId}.${eventId}`;
  const signature = sign(null, Buffer.from(payload), privateKey);
  return `${Buffer.from(payload).toString('base64url')}.${signature.toString('base64url')}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export function verifyTicketQr(qr: string): { ticketId: string; eventId: string } | null {
  const parts = qr.split('.');
  if (parts.length !== 2 || !BASE64URL.test(parts[0]) || !BASE64URL.test(parts[1])) return null;
  const payload = Buffer.from(parts[0], 'base64url');
  const signature = Buffer.from(parts[1], 'base64url');
  // Tolak base64url non-kanonik supaya perubahan 1 karakter pun selalu ditolak.
  if (
    payload.toString('base64url') !== parts[0] ||
    signature.toString('base64url') !== parts[1] ||
    signature.length !== 64
  ) {
    return null;
  }
  try {
    if (!verify(null, payload, publicKey, signature)) return null;
  } catch {
    return null;
  }
  const [ticketId, eventId, ...rest] = payload.toString('utf8').split('.');
  if (rest.length > 0 || !UUID.test(ticketId) || !UUID.test(eventId)) return null;
  return { ticketId, eventId };
}
