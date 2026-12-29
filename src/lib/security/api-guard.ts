import {
  checkRateLimit,
  type RateLimitDecision,
  type RateLimitPoolName,
  rateLimitExceededResponse,
} from '@/lib/security/rate-limit';
import {
  enforceSameOrigin,
  readBoundedJsonBody,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';
import {
  SignatureAuthError,
  verifyEcdsaSignatureHeaders,
} from '@/lib/security/verify-signature';
import { getWorkspaceContext, type WorkspaceContext } from '@/lib/workspace';

export interface SecuredApiOptions {
  rateLimitPool: RateLimitPoolName;
  cost?: number;
  readJsonBody?: boolean;
  maxBodyBytes?: number;
  requireSignature?: boolean;
}

export type SecuredApiResult =
  | {
      ok: true;
      ctx: WorkspaceContext;
      rawText: string;
      parsed: unknown;
      rateLimit: RateLimitDecision;
      signature: { keyId: string; fingerprint: string } | null;
    }
  | {
      ok: false;
      response: Response;
    };

export async function requireSecuredWorkspaceRequest(
  request: Request,
  opts: SecuredApiOptions,
): Promise<SecuredApiResult> {
  try {
    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      enforceSameOrigin(request);
    }

    const ctx = await getWorkspaceContext();
    if (!ctx) {
      return {
        ok: false,
        response: Response.json({ error: 'Unauthorized' }, { status: 401 }),
      };
    }

    let rawText = '';
    let parsed: unknown = null;
    if (opts.readJsonBody) {
      const bounded = await readBoundedJsonBody(
        request,
        opts.maxBodyBytes ?? 64 * 1024,
      );
      rawText = bounded.rawText;
      parsed = bounded.parsed;
    }

    const signature =
      opts.requireSignature === false
        ? null
        : await verifyEcdsaSignatureHeaders({
            method: request.method,
            url: request.url,
            rawBody: rawText,
            headers: request.headers,
            ctx,
          });

    const rateLimit = await checkRateLimit(
      opts.rateLimitPool,
      ctx.workspace.id,
      { cost: opts.cost ?? 1 },
    );
    if (!rateLimit.allowed) {
      return { ok: false, response: rateLimitExceededResponse(rateLimit) };
    }

    return {
      ok: true,
      ctx,
      rawText,
      parsed,
      rateLimit,
      signature,
    };
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'digest' in error &&
      (error as { digest?: unknown }).digest === 'HANGING_PROMISE_REJECTION'
    ) {
      throw error;
    }

    if (error instanceof SignatureAuthError) {
      return {
        ok: false,
        response: Response.json(
          { error: error.message, code: error.code },
          { status: error.status },
        ),
      };
    }

    return {
      ok: false,
      response: toSecurityErrorResponse(error),
    };
  }
}
