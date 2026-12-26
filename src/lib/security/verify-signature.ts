import {
  createHash,
  createPublicKey,
  verify as cryptoVerify,
  type KeyObject,
} from 'node:crypto';
import { and, eq, lt } from 'drizzle-orm';
import { getDb } from '@/db';
import { signatureNonces, workspaceSigningKeys } from '@/db/schema';
import {
  buildCanonicalRequestMessage,
  buildEnrollmentPopMessage,
  SIGNATURE_HEADER_NAMES,
  SIGNATURE_WINDOW_MS,
} from '@/lib/security/canonical';
import type { WorkspaceContext } from '@/lib/workspace';

export type SignatureErrorCode =
  | 'SIGNING_KEY_REQUIRED'
  | 'SIGNING_KEY_UNKNOWN'
  | 'SIGNING_KEY_REVOKED'
  | 'SIGNATURE_INVALID'
  | 'SIGNATURE_EXPIRED'
  | 'SIGNATURE_REPLAY'
  | 'REAUTH_REQUIRED';

export class SignatureAuthError extends Error {
  readonly status = 401;
  readonly code: SignatureErrorCode;

  constructor(message: string, code: SignatureErrorCode) {
    super(message);
    this.name = 'SignatureAuthError';
    this.code = code;
  }
}

export function sha256Base64Url(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('base64url');
}

export function importP256SpkiPublicKey(spkiBase64: string): {
  keyObject: KeyObject;
  fingerprint: string;
} {
  let der: Buffer;
  try {
    der = Buffer.from(spkiBase64.trim(), 'base64');
  } catch {
    throw new SignatureAuthError(
      'Invalid SPKI public key encoding.',
      'SIGNATURE_INVALID',
    );
  }

  if (der.length < 64 || der.length > 256) {
    throw new SignatureAuthError(
      'Invalid SPKI key length.',
      'SIGNATURE_INVALID',
    );
  }

  let keyObject: KeyObject;
  try {
    keyObject = createPublicKey({
      key: der,
      format: 'der',
      type: 'spki',
    });
  } catch {
    throw new SignatureAuthError(
      'Unable to parse ECDSA SPKI public key.',
      'SIGNATURE_INVALID',
    );
  }

  if (
    keyObject.asymmetricKeyType !== 'ec' ||
    keyObject.asymmetricKeyDetails?.namedCurve !== 'prime256v1'
  ) {
    throw new SignatureAuthError(
      'Public key must use EC P-256 (prime256v1).',
      'SIGNATURE_INVALID',
    );
  }

  const fingerprint = createHash('sha256').update(der).digest('hex');
  return { keyObject, fingerprint };
}

export function verifySignedRequestParts(opts: {
  method: string;
  pathAndQuery: string;
  rawBody: string;
  timestamp: string;
  nonce: string;
  bodySha256: string;
  signatureBase64Url: string;
  publicKey: KeyObject;
  nowMs?: number;
}): void {
  const nowMs = opts.nowMs ?? Date.now();
  const tsMs = Number(opts.timestamp);
  if (!Number.isFinite(tsMs) || Math.abs(nowMs - tsMs) > SIGNATURE_WINDOW_MS) {
    throw new SignatureAuthError(
      'Request signature timestamp expired.',
      'SIGNATURE_EXPIRED',
    );
  }

  if (!opts.nonce || opts.nonce.length < 8 || opts.nonce.length > 128) {
    throw new SignatureAuthError(
      'Invalid request nonce.',
      'SIGNATURE_INVALID',
    );
  }

  const expectedBodyHash = sha256Base64Url(opts.rawBody);
  if (opts.bodySha256 !== expectedBodyHash) {
    throw new SignatureAuthError(
      'Request body digest mismatch.',
      'SIGNATURE_INVALID',
    );
  }

  const canonical = buildCanonicalRequestMessage({
    method: opts.method,
    pathAndQuery: opts.pathAndQuery,
    timestamp: opts.timestamp,
    nonce: opts.nonce,
    bodySha256: opts.bodySha256,
  });

  const sigBytes = Buffer.from(opts.signatureBase64Url.trim(), 'base64url');
  if (sigBytes.length === 0) {
    throw new SignatureAuthError(
      'Missing ECDSA signature bytes.',
      'SIGNATURE_INVALID',
    );
  }

  const valid = cryptoVerify(
    'sha256',
    Buffer.from(canonical, 'utf8'),
    { key: opts.publicKey, dsaEncoding: 'ieee-p1363' },
    sigBytes,
  );

  if (!valid) {
    throw new SignatureAuthError(
      'Invalid ECDSA request signature.',
      'SIGNATURE_INVALID',
    );
  }
}

export function verifyEnrollmentPop(opts: {
  spkiBase64: string;
  timestamp: string;
  popSignatureBase64Url: string;
  nowMs?: number;
}): { keyObject: KeyObject; fingerprint: string } {
  const nowMs = opts.nowMs ?? Date.now();
  const tsMs = Number(opts.timestamp);
  if (!Number.isFinite(tsMs) || Math.abs(nowMs - tsMs) > SIGNATURE_WINDOW_MS) {
    throw new SignatureAuthError(
      'Key enrollment timestamp expired.',
      'SIGNATURE_EXPIRED',
    );
  }

  const { keyObject, fingerprint } = importP256SpkiPublicKey(opts.spkiBase64);
  const popMsg = buildEnrollmentPopMessage({
    fingerprint,
    timestamp: opts.timestamp,
  });
  const sigBytes = Buffer.from(opts.popSignatureBase64Url.trim(), 'base64url');

  const valid = cryptoVerify(
    'sha256',
    Buffer.from(popMsg, 'utf8'),
    { key: keyObject, dsaEncoding: 'ieee-p1363' },
    sigBytes,
  );

  if (!valid) {
    throw new SignatureAuthError(
      'Invalid Proof-of-Possession signature.',
      'SIGNATURE_INVALID',
    );
  }

  return { keyObject, fingerprint };
}

/**
 * Returns true if the current session is blocked from enrolling a new ECDSA key
 * because an actor key was revoked and the user has not established a fresher
 * login session since revocation.
 */
export function evaluateReauthRequirement(opts: {
  mode: 'clerk' | 'demo';
  sessionId: string;
  sessionCreatedAtMs: number | null;
  revokedRecords: Array<{
    revokedAt: Date | null;
    revokedSessionId: string | null;
  }>;
}): boolean {
  if (opts.revokedRecords.length === 0) return false;

  if (opts.mode === 'demo') {
    return true;
  }

  let maxRevokedAtMs = 0;
  for (const rec of opts.revokedRecords) {
    if (rec.revokedSessionId && rec.revokedSessionId === opts.sessionId) {
      return true;
    }
    if (rec.revokedAt) {
      maxRevokedAtMs = Math.max(maxRevokedAtMs, rec.revokedAt.getTime());
    }
  }

  if (maxRevokedAtMs > 0) {
    if (opts.sessionCreatedAtMs === null) {
      return true;
    }
    return opts.sessionCreatedAtMs <= maxRevokedAtMs;
  }

  return false;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function verifyEcdsaSignatureHeaders(opts: {
  method: string;
  url: string;
  rawBody: string;
  headers: Headers;
  ctx: WorkspaceContext;
}): Promise<{ keyId: string; fingerprint: string }> {
  const keyId = opts.headers.get(SIGNATURE_HEADER_NAMES.keyId)?.trim() ?? '';
  const timestamp =
    opts.headers.get(SIGNATURE_HEADER_NAMES.timestamp)?.trim() ?? '';
  const nonce = opts.headers.get(SIGNATURE_HEADER_NAMES.nonce)?.trim() ?? '';
  const bodySha256 =
    opts.headers.get(SIGNATURE_HEADER_NAMES.bodySha256)?.trim() ?? '';
  const signature =
    opts.headers.get(SIGNATURE_HEADER_NAMES.signature)?.trim() ?? '';

  if (!keyId || !timestamp || !nonce || !bodySha256 || !signature) {
    throw new SignatureAuthError(
      'Cryptographic request signature headers are required.',
      'SIGNING_KEY_REQUIRED',
    );
  }

  if (!UUID_REGEX.test(keyId)) {
    throw new SignatureAuthError(
      'Malformed signing key ID.',
      'SIGNING_KEY_UNKNOWN',
    );
  }

  const db = getDb();
  const [keyRow] = await db
    .select()
    .from(workspaceSigningKeys)
    .where(
      and(
        eq(workspaceSigningKeys.id, keyId),
        eq(workspaceSigningKeys.workspaceId, opts.ctx.workspace.id),
        eq(workspaceSigningKeys.actorScope, opts.ctx.actorScope),
      ),
    )
    .limit(1);

  if (!keyRow) {
    throw new SignatureAuthError(
      'Signing key not found for this session.',
      'SIGNING_KEY_UNKNOWN',
    );
  }

  if (keyRow.status === 'revoked') {
    throw new SignatureAuthError(
      'This session signing key has been revoked. Sign in again to issue a new session key.',
      'SIGNING_KEY_REVOKED',
    );
  }

  const parsedUrl = new URL(opts.url);
  const { keyObject } = importP256SpkiPublicKey(keyRow.publicKeySpki);

  verifySignedRequestParts({
    method: opts.method,
    pathAndQuery: `${parsedUrl.pathname}${parsedUrl.search}`,
    rawBody: opts.rawBody,
    timestamp,
    nonce,
    bodySha256,
    signatureBase64Url: signature,
    publicKey: keyObject,
  });

  // Record single-use nonce atomically after signature passes so invalid/spoofed
  // traffic cannot pre-fill nonce rows and verification guarantees authenticity.
  const nonceHash = createHash('sha256')
    .update(`${keyId}:${nonce}`)
    .digest('hex');
  const now = new Date();
  const nonceExpiresAt = new Date(now.getTime() + SIGNATURE_WINDOW_MS * 2);

  const inserted = await db
    .insert(signatureNonces)
    .values({
      nonceHash,
      workspaceId: opts.ctx.workspace.id,
      expiresAt: nonceExpiresAt,
    })
    .onConflictDoNothing({ target: signatureNonces.nonceHash })
    .returning({ nonceHash: signatureNonces.nonceHash });

  if (inserted.length === 0) {
    throw new SignatureAuthError(
      'Duplicate request nonce rejected.',
      'SIGNATURE_REPLAY',
    );
  }

  await db
    .update(workspaceSigningKeys)
    .set({ lastUsedAt: now })
    .where(eq(workspaceSigningKeys.id, keyRow.id));

  if (Math.random() < 0.02) {
    db.delete(signatureNonces)
      .where(lt(signatureNonces.expiresAt, now))
      .catch(() => undefined);
  }

  return { keyId: keyRow.id, fingerprint: keyRow.keyFingerprint };
}
