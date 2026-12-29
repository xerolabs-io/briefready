export const ACTIVE_WORKSPACE_COOKIE_NAME = 'briefready_active_ws';
export const ACTIVE_WORKSPACE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function getSecret(): string {
  const configured =
    process.env.WORKSPACE_SESSION_SECRET?.trim() ||
    process.env.INTEGRITY_SECRET?.trim() ||
    process.env.DEMO_SESSION_SECRET?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'WORKSPACE_SESSION_SECRET, INTEGRITY_SECRET, or DEMO_SESSION_SECRET must be set in production.',
    );
  }

  return 'briefready-local-dev-workspace-secret-change-me';
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signPayload(payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(getSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return toBase64Url(new Uint8Array(sigBuffer));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export async function createActiveWorkspaceCookieValue(
  workspaceId: string,
  userId: string,
  ttlSeconds = ACTIVE_WORKSPACE_COOKIE_MAX_AGE_SECONDS,
): Promise<string> {
  const expSec = Math.floor(Date.now() / 1000) + Math.max(1, ttlSeconds);
  const payload = `ws:${workspaceId}:${userId}:${expSec}`;
  const sig = await signPayload(payload);
  return `${workspaceId}.${userId}.${expSec}.${sig}`;
}

export async function verifyActiveWorkspaceCookieValue(
  cookieValue: string | undefined | null,
  expectedUserId: string,
): Promise<{ workspaceId: string; userId: string } | null> {
  if (!cookieValue || !expectedUserId) return null;

  const parts = cookieValue.split('.');
  if (parts.length !== 4) return null;

  const [workspaceId, userId, expRaw, signature] = parts;
  if (!workspaceId || !userId || !expRaw || !signature) return null;
  if (!/^\d+$/.test(expRaw)) return null;

  const expSec = Number.parseInt(expRaw, 10);
  if (!Number.isFinite(expSec) || expSec < Math.floor(Date.now() / 1000)) {
    return null;
  }
  if (!timingSafeEqual(userId, expectedUserId)) return null;

  const expectedSig = await signPayload(
    `ws:${workspaceId}:${userId}:${expSec}`,
  );
  if (!timingSafeEqual(signature, expectedSig)) return null;

  return { workspaceId, userId };
}
