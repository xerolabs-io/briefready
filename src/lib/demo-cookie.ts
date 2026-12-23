export const DEMO_COOKIE_NAME = 'briefready_demo';
export const DEMO_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 hours

function getSecret(): string {
  const configured = process.env.DEMO_SESSION_SECRET?.trim();
  if (configured) return configured;

  const clerkFallback = process.env.CLERK_SECRET_KEY?.trim();
  if (clerkFallback) {
    return `briefready-demo-signing:${clerkFallback}`;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('DEMO_SESSION_SECRET must be set in production.');
  }

  return 'briefready-local-dev-demo-secret-change-me';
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

export async function createDemoCookieValue(
  demoSessionId: string,
  expiresAtMs: number = Date.now() + DEMO_COOKIE_MAX_AGE_SECONDS * 1000,
): Promise<string> {
  const payload = `${demoSessionId}.${expiresAtMs}`;
  const signature = await signPayload(payload);
  return `${payload}.${signature}`;
}

export async function verifyDemoCookieValue(
  cookieValue: string | undefined | null,
): Promise<{ demoSessionId: string; expiresAtMs: number } | null> {
  if (!cookieValue) return null;

  const parts = cookieValue.split('.');
  if (parts.length !== 3) return null;

  const [demoSessionId, expiresAtStr, signature] = parts;
  if (!demoSessionId || !expiresAtStr || !signature) return null;

  const expiresAtMs = Number(expiresAtStr);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
    return null;
  }

  const expectedSig = await signPayload(`${demoSessionId}.${expiresAtStr}`);
  if (!timingSafeEqual(signature, expectedSig)) {
    return null;
  }

  return { demoSessionId, expiresAtMs };
}
