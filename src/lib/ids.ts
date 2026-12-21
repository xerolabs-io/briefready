import { randomBytes } from 'node:crypto';

/**
 * Generates an RFC 9562 time-ordered UUIDv7 so Postgres B-tree indexes stay
 * append-friendly while keeping resource IDs non-enumerable in URLs.
 */
export function newId(): string {
  const bytes = randomBytes(16);
  const ts = Date.now();

  bytes[0] = Math.floor(ts / 0x10000000000) & 0xff;
  bytes[1] = Math.floor(ts / 0x100000000) & 0xff;
  bytes[2] = (ts >>> 24) & 0xff;
  bytes[3] = (ts >>> 16) & 0xff;
  bytes[4] = (ts >>> 8) & 0xff;
  bytes[5] = ts & 0xff;

  // Version 7 (0111) + RFC 4122/9562 variant (10xx)
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Generates a 256-bit URL-safe token for no-login client clarification links (/q/<token>).
 */
export function newClarificationToken(): string {
  return randomBytes(32).toString('base64url');
}
