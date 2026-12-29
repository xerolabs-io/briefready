import {
  clearLocalSigningKey,
  getOrCreateDeviceKeyRecord,
  SigningEnrollmentError,
} from '@/lib/security/browser-signer';
import { markWorkspaceMutated } from '@/lib/client-cache';

export const SECURITY_EVENT_NAME = 'briefready:security-state';

export type SignedFetch401Action =
  | 'reauth'
  | 'refresh_key_and_retry'
  | 'retry_same_key'
  | 'none';

export function decideSignedFetch401Action(code?: string): SignedFetch401Action {
  if (code === 'REAUTH_REQUIRED' || code === 'SIGNING_KEY_REVOKED') {
    return 'reauth';
  }
  if (code === 'SIGNING_KEY_UNKNOWN' || code === 'SIGNING_KEY_REQUIRED') {
    return 'refresh_key_and_retry';
  }
  if (code === 'SIGNATURE_EXPIRED') {
    return 'retry_same_key';
  }
  return 'none';
}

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

async function extractBodyDetails(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<{
  method: string;
  rawBody: string;
  bodyToSend: BodyInit | null | undefined;
  headers: Headers;
}> {
  if (input instanceof Request) {
    const method = (init?.method ?? input.method ?? 'GET').toUpperCase();
    const headers = new Headers(input.headers);
    if (init?.headers) {
      new Headers(init.headers).forEach((val, key) => headers.set(key, val));
    }
    if (init?.body !== undefined) {
      const { rawText, serialized } = serializeBodyInit(init.body);
      return { method, rawBody: rawText, bodyToSend: serialized, headers };
    }
    if (method === 'GET' || method === 'HEAD') {
      return { method, rawBody: '', bodyToSend: undefined, headers };
    }
    const clonedText = await input.clone().text().catch(() => '');
    return {
      method,
      rawBody: clonedText,
      bodyToSend: clonedText || undefined,
      headers,
    };
  }

  const method = (init?.method ?? 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  const { rawText, serialized } = serializeBodyInit(init?.body);
  return { method, rawBody: rawText, bodyToSend: serialized, headers };
}

function serializeBodyInit(body: BodyInit | null | undefined): {
  rawText: string;
  serialized: BodyInit | null | undefined;
} {
  if (body === null || body === undefined) {
    return { rawText: '', serialized: body };
  }
  if (typeof body === 'string') {
    return { rawText: body, serialized: body };
  }
  if (body instanceof URLSearchParams) {
    const str = body.toString();
    return { rawText: str, serialized: str };
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    const copy =
      body instanceof ArrayBuffer
        ? new Uint8Array(body).slice()
        : new Uint8Array(body.buffer, body.byteOffset, body.byteLength).slice();
    const decoded = new TextDecoder('utf-8').decode(copy);
    return { rawText: decoded, serialized: copy };
  }
  const str = String(body);
  return { rawText: str, serialized: str };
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
  const { method, rawBody, bodyToSend, headers: baseHeaders } =
    await extractBodyDetails(input, init);

  async function sendOnce(): Promise<{ response: Response; keyId: string }> {
    const signer = await getOrCreateDeviceKeyRecord();
    const sigHeaders = await signer.signHeaders(method, url, rawBody);
    const mergedHeaders = new Headers(baseHeaders);
    for (const [key, val] of Object.entries(sigHeaders)) {
      mergedHeaders.set(key, val);
    }

    const res = await fetch(url, {
      ...init,
      method,
      body: method === 'GET' || method === 'HEAD' ? undefined : bodyToSend,
      headers: mergedHeaders,
    });
    if (res.ok && method !== 'GET' && method !== 'HEAD') {
      markWorkspaceMutated();
    }
    return { response: res, keyId: signer.keyId };
  }

  let sent: { response: Response; keyId: string };
  try {
    sent = await sendOnce();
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

  const { response, keyId: failedKeyId } = sent;
  if (response.status !== 401) {
    return response;
  }

  const cloned = response.clone();
  const payload = (await cloned.json().catch(() => ({}))) as {
    code?: string;
    error?: string;
  };

  const action = decideSignedFetch401Action(payload.code);

  if (action === 'reauth') {
    await clearLocalSigningKey(failedKeyId);
    emitSecurityEvent({
      type: 'reauth_required',
      code: payload.code!,
      message:
        payload.error ||
        'Session signing key was revoked. Please sign in again to issue a fresh session key.',
    });
    return response;
  }

  if (action === 'refresh_key_and_retry' || action === 'retry_same_key') {
    if (action === 'refresh_key_and_retry') {
      await clearLocalSigningKey(failedKeyId);
    }
    try {
      const { response: retryResponse, keyId: retryKeyId } = await sendOnce();
      if (retryResponse.status === 401) {
        const retryBody = (await retryResponse
          .clone()
          .json()
          .catch(() => ({}))) as { code?: string; error?: string };
        if (decideSignedFetch401Action(retryBody.code) === 'reauth') {
          await clearLocalSigningKey(retryKeyId);
          emitSecurityEvent({
            type: 'reauth_required',
            code: retryBody.code!,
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
