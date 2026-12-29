import { getSiteUrl } from '@/lib/site-url';
import { TimeoutError } from '@/lib/security/resilience';

export class RequestValidationError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'RequestValidationError';
    this.status = status;
    this.code = code;
  }
}

function getAllowedHosts(request: Request): Set<string> {
  const allowed = new Set<string>();
  const rawHost = request.headers.get('host')?.trim();

  if (rawHost) {
    allowed.add(rawHost.split(',')[0].trim().toLowerCase());
  }

  try {
    const resolvedSiteUrl = getSiteUrl();
    if (
      process.env.NODE_ENV !== 'production' ||
      resolvedSiteUrl !== 'http://localhost:3000'
    ) {
      const siteHost = new URL(resolvedSiteUrl).host.toLowerCase();
      if (siteHost) allowed.add(siteHost);
    }
  } catch {
    // Ignore malformed explicit site URL
  }

  try {
    const reqUrlHost = new URL(request.url).host.toLowerCase();
    if (reqUrlHost) allowed.add(reqUrlHost);
  } catch {
    // Ignore relative URL
  }

  return allowed;
}

/**
 * Verifies Origin / Referer host matches the current host or canonical site host
 * on state-changing requests to defeat cross-origin CSRF attempts.
 */
export function enforceSameOrigin(request: Request): void {
  const allowedHosts = getAllowedHosts(request);
  const originHeader = request.headers.get('origin')?.trim();

  if (originHeader && originHeader !== 'null') {
    let originHost: string;
    try {
      originHost = new URL(originHeader).host.toLowerCase();
    } catch {
      throw new RequestValidationError(
        'Invalid Origin header.',
        403,
        'CROSS_ORIGIN_FORBIDDEN',
      );
    }

    if (!allowedHosts.has(originHost)) {
      throw new RequestValidationError(
        'Cross-origin request forbidden.',
        403,
        'CROSS_ORIGIN_FORBIDDEN',
      );
    }
    return;
  }

  if (originHeader === 'null') {
    throw new RequestValidationError(
      'Null origin is not allowed for this operation.',
      403,
      'CROSS_ORIGIN_FORBIDDEN',
    );
  }

  const refererHeader = request.headers.get('referer')?.trim();
  if (refererHeader) {
    let refererHost: string;
    try {
      refererHost = new URL(refererHeader).host.toLowerCase();
    } catch {
      throw new RequestValidationError(
        'Invalid Referer header.',
        403,
        'CROSS_ORIGIN_FORBIDDEN',
      );
    }

    if (!allowedHosts.has(refererHost)) {
      throw new RequestValidationError(
        'Cross-origin referer forbidden.',
        403,
        'CROSS_ORIGIN_FORBIDDEN',
      );
    }
  }
}

export function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.trim();
  if (vercelIp) {
    const first = vercelIp.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp.slice(0, 64);

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);

  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  return '127.0.0.1';
}

/**
 * Enforces Content-Type: application/json and reads the raw request text up
 * to `maxBytes`, streaming byte-by-byte so oversized bodies abort early without
 * unbounded buffering, and returns exact `rawText` alongside parsed JSON.
 */
export async function readBoundedJsonBody(
  request: Request,
  maxBytes = 64 * 1024,
): Promise<{ rawText: string; parsed: unknown }> {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.includes('application/json')) {
    throw new RequestValidationError(
      'Expected Content-Type: application/json.',
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    );
  }

  const declaredLen = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    throw new RequestValidationError(
      `Request payload exceeds ${maxBytes} byte limit.`,
      413,
      'PAYLOAD_TOO_LARGE',
    );
  }

  let rawText = '';
  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new RequestValidationError(
          `Request payload exceeds ${maxBytes} byte limit.`,
          413,
          'PAYLOAD_TOO_LARGE',
        );
      }
      chunks.push(value);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    rawText = new TextDecoder('utf-8').decode(combined);
  } else {
    rawText = await request.text();
    if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
      throw new RequestValidationError(
        `Request payload exceeds ${maxBytes} byte limit.`,
        413,
        'PAYLOAD_TOO_LARGE',
      );
    }
  }

  if (!rawText.trim()) {
    throw new RequestValidationError(
      'Request body cannot be empty JSON.',
      400,
      'INVALID_JSON',
    );
  }

  try {
    const parsed = JSON.parse(rawText) as unknown;
    return { rawText, parsed };
  } catch {
    throw new RequestValidationError(
      'Malformed JSON request body.',
      400,
      'INVALID_JSON',
    );
  }
}

export function toSecurityErrorResponse(error: unknown): Response {
  if (error instanceof RequestValidationError) {
    return Response.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }

  if (error instanceof TimeoutError) {
    return Response.json(
      { error: error.message, code: error.code, retryable: true },
      { status: error.status },
    );
  }

  console.error('Unhandled API route error:', error);
  return Response.json(
    { error: 'Internal server error.', code: 'INTERNAL_ERROR' },
    { status: 500 },
  );
}
