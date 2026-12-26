import {
  clearLocalSigningKey,
  getOrCreateDeviceKeyRecord,
  SigningEnrollmentError,
} from '@/lib/security/browser-signer';

export const SECURITY_EVENT_NAME = 'briefready:security-state';

export type SecurityStateEventDetail =
  | { type: 'key_enrolled'; keyId: string; fingerprint: string }
  | { type: 'reauth_required'; code: string; message: string };

function emitSecurityEvent(detail: SecurityStateEventDetail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SECURITY_EVENT_NAME, { detail }));
}

function resolveUrlString(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function extractRawBodyString(init?: RequestInit): string {
  if (!init?.body) return '';
  if (typeof init.body === 'string') return init.body;
  return String(init.body);
}

/**
 * Drop-in `fetch()` replacement for authenticated workspace requests.
 * Signs canonical requests with a non-extractable browser ECDSA P-256 key,
 * re-enrolls seamlessly if IndexedDB was reset on an active non-revoked account,
 * and broadcasts `reauth_required` without retrying if the key was revoked.
 */
export async function signedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  if (typeof window === 'undefined') {
    return fetch(input, init);
  }

  const url = resolveUrlString(input);
  const method = (init?.method ?? 'GET').toUpperCase();
  const rawBody = extractRawBodyString(init);

  async function sendOnce(): Promise<Response> {
    const signer = await getOrCreateDeviceKeyRecord();
    const sigHeaders = await signer.signHeaders(method, url, rawBody);
    const mergedHeaders = new Headers(init?.headers);
    for (const [key, val] of Object.entries(sigHeaders)) {
      mergedHeaders.set(key, val);
    }

    return fetch(input, {
      ...init,
      headers: mergedHeaders,
    });
  }

  let response: Response;
  try {
    response = await sendOnce();
  } catch (error) {
    if (
      error instanceof SigningEnrollmentError &&
      (error.code === 'REAUTH_REQUIRED' || error.code === 'SIGNING_KEY_REVOKED')
    ) {
      emitSecurityEvent({
        type: 'reauth_required',
        code: error.code,
        message: error.message,
      });
      return Response.json(
        { error: error.message, code: error.code },
        { status: 401 },
      );
    }
    throw error;
  }

  if (response.status !== 401) {
    return response;
  }

  const cloned = response.clone();
  const payload = (await cloned.json().catch(() => ({}))) as {
    code?: string;
    error?: string;
  };

  if (payload.code === 'REAUTH_REQUIRED' || payload.code === 'SIGNING_KEY_REVOKED') {
    await clearLocalSigningKey();
    emitSecurityEvent({
      type: 'reauth_required',
      code: payload.code,
      message:
        payload.error ||
        'Session signing key was revoked. Please sign in again to issue a fresh session key.',
    });
    return response;
  }

  if (
    payload.code === 'SIGNING_KEY_UNKNOWN' ||
    payload.code === 'SIGNING_KEY_REQUIRED' ||
    payload.code === 'SIGNATURE_EXPIRED'
  ) {
    await clearLocalSigningKey();
    try {
      const retryResponse = await sendOnce();
      if (retryResponse.status === 401) {
        const retryBody = (await retryResponse
          .clone()
          .json()
          .catch(() => ({}))) as { code?: string; error?: string };
        if (
          retryBody.code === 'REAUTH_REQUIRED' ||
          retryBody.code === 'SIGNING_KEY_REVOKED'
        ) {
          emitSecurityEvent({
            type: 'reauth_required',
            code: retryBody.code,
            message:
              retryBody.error ||
              'Session signing key revoked. Sign in again to continue.',
          });
        }
      }
      return retryResponse;
    } catch (retryError) {
      if (
        retryError instanceof SigningEnrollmentError &&
        (retryError.code === 'REAUTH_REQUIRED' ||
          retryError.code === 'SIGNING_KEY_REVOKED')
      ) {
        emitSecurityEvent({
          type: 'reauth_required',
          code: retryError.code,
          message: retryError.message,
        });
        return Response.json(
          { error: retryError.message, code: retryError.code },
          { status: 401 },
        );
      }
      throw retryError;
    }
  }

  return response;
}
