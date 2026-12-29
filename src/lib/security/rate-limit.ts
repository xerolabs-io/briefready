import { eq, lt } from 'drizzle-orm';
import { getDb, isDatabaseConfigured } from '@/db';
import { rateLimitBuckets } from '@/db/schema';
import { computeIpHash } from '@/lib/security/integrity';

export type RateLimitPoolName =
  | 'demo_start'
  | 'ai_intake'
  | 'ai_chat'
  | 'portal_read'
  | 'portal_submit'
  | 'workspace_write'
  | 'billing_write'
  | 'key_enroll'
  | 'contact_submit';

export interface TokenBucketConfig {
  maxTokens: number;
  refillPerSec: number;
}

export const RATE_LIMIT_POOLS: Record<RateLimitPoolName, TokenBucketConfig> = {
  demo_start: { maxTokens: 5, refillPerSec: 1 / 180 },
  ai_intake: { maxTokens: 15, refillPerSec: 1 / 15 },
  ai_chat: { maxTokens: 20, refillPerSec: 1 / 6 },
  portal_read: { maxTokens: 60, refillPerSec: 2 },
  portal_submit: { maxTokens: 10, refillPerSec: 1 / 30 },
  workspace_write: { maxTokens: 60, refillPerSec: 2 },
  billing_write: { maxTokens: 10, refillPerSec: 1 / 12 },
  key_enroll: { maxTokens: 10, refillPerSec: 1 / 60 },
  contact_submit: { maxTokens: 4, refillPerSec: 1 / 180 },
};

export const PORTAL_TOKEN_POOL: TokenBucketConfig = {
  maxTokens: 5,
  refillPerSec: 1 / 60,
};

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtEpochSeconds: number;
  retryAfterSeconds: number;
}

export function computeTokenBucketStep(
  state: { millitokens: number; lastRefillMs: number } | null,
  cfg: TokenBucketConfig,
  nowMs: number,
  cost: number,
): {
  allowed: boolean;
  nextMillitokens: number;
  nextLastRefillMs: number;
  remainingTokens: number;
  retryAfterSeconds: number;
  resetAtEpochSeconds: number;
} {
  const maxMillitokens = Math.max(1, Math.round(cfg.maxTokens * 1000));
  const costMillitokens = Math.max(1, Math.round(cost * 1000));

  let currentMillitokens = maxMillitokens;
  let nextLastRefillMs = nowMs;

  if (state) {
    const elapsedMs = Math.max(0, nowMs - state.lastRefillMs);
    const refillMillitokens = Math.floor(elapsedMs * cfg.refillPerSec);
    const uncappedMillitokens = Math.max(0, state.millitokens) + refillMillitokens;
    currentMillitokens = Math.min(maxMillitokens, uncappedMillitokens);

    if (uncappedMillitokens >= maxMillitokens) {
      nextLastRefillMs = nowMs;
    } else if (refillMillitokens === 0) {
      nextLastRefillMs = state.lastRefillMs;
    } else {
      const creditedMs = Math.floor(
        refillMillitokens / Math.max(0.000001, cfg.refillPerSec),
      );
      nextLastRefillMs = Math.min(nowMs, state.lastRefillMs + creditedMs);
    }
  }

  const allowed =
    costMillitokens <= maxMillitokens && currentMillitokens >= costMillitokens;
  const nextMillitokens = allowed
    ? currentMillitokens - costMillitokens
    : currentMillitokens;
  const remainingTokens = Math.floor(nextMillitokens / 1000);

  const missingToFull = Math.max(0, maxMillitokens - nextMillitokens);
  const secondsToFull = Math.ceil(
    missingToFull / (Math.max(0.0001, cfg.refillPerSec) * 1000),
  );
  const resetAtEpochSeconds = Math.ceil(nowMs / 1000) + secondsToFull;

  let retryAfterSeconds = 0;
  if (!allowed) {
    const deficitMillitokens = Math.max(
      1,
      costMillitokens - currentMillitokens,
    );
    retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        deficitMillitokens / (Math.max(0.0001, cfg.refillPerSec) * 1000),
      ),
    );
  }

  return {
    allowed,
    nextMillitokens,
    nextLastRefillMs,
    remainingTokens,
    retryAfterSeconds,
    resetAtEpochSeconds,
  };
}

export function buildRateLimitKey(
  pool: RateLimitPoolName,
  scopeId: string,
  isIp = false,
): string {
  const normalized = isIp ? computeIpHash(scopeId) : scopeId.trim();
  return `${pool}:${isIp ? 'ip' : 'scope'}:${normalized}`;
}

async function consumeBucketRow(
  bucketKey: string,
  cfg: TokenBucketConfig,
  cost: number,
): Promise<RateLimitDecision> {
  if (!isDatabaseConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('DATABASE_URL is required for rate limiting.');
    }
    return {
      allowed: true,
      limit: cfg.maxTokens,
      remaining: Math.max(0, cfg.maxTokens - cost),
      resetAtEpochSeconds: Math.ceil(Date.now() / 1000),
      retryAfterSeconds: 0,
    };
  }

  const db = getDb();
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const ttlSeconds = Math.max(
    3600,
    Math.ceil(cfg.maxTokens / Math.max(0.0001, cfg.refillPerSec)) * 2,
  );
  const nextExpiresAt = new Date(nowMs + ttlSeconds * 1000);
  const maxMillitokens = Math.round(cfg.maxTokens * 1000);
  const refillPerSecMt = Math.max(1, Math.round(cfg.refillPerSec * 1000));

  const decision = await db.transaction(async (tx) => {
    await tx
      .insert(rateLimitBuckets)
      .values({
        bucketKey,
        millitokens: maxMillitokens,
        maxMillitokens,
        refillPerSecMt,
        lastRefillAt: now,
        expiresAt: nextExpiresAt,
      })
      .onConflictDoNothing({ target: rateLimitBuckets.bucketKey });

    const [row] = await tx
      .select()
      .from(rateLimitBuckets)
      .where(eq(rateLimitBuckets.bucketKey, bucketKey))
      .for('update')
      .limit(1);

    const activeState =
      row && row.expiresAt.getTime() > nowMs
        ? {
            millitokens: row.millitokens,
            lastRefillMs: row.lastRefillAt.getTime(),
          }
        : null;

    const step = computeTokenBucketStep(activeState, cfg, nowMs, cost);

    await tx
      .update(rateLimitBuckets)
      .set({
        millitokens: step.nextMillitokens,
        maxMillitokens,
        refillPerSecMt,
        lastRefillAt: new Date(step.nextLastRefillMs),
        expiresAt: nextExpiresAt,
      })
      .where(eq(rateLimitBuckets.bucketKey, bucketKey));

    return {
      allowed: step.allowed,
      limit: cfg.maxTokens,
      remaining: step.remainingTokens,
      resetAtEpochSeconds: step.resetAtEpochSeconds,
      retryAfterSeconds: step.retryAfterSeconds,
    };
  });

  // Opportunistic expired bucket cleanup (~2% of calls)
  if (Math.random() < 0.02) {
    db.delete(rateLimitBuckets)
      .where(lt(rateLimitBuckets.expiresAt, now))
      .catch(() => undefined);
  }

  return decision;
}

export async function checkRateLimit(
  pool: RateLimitPoolName,
  scopeId: string,
  opts?: { cost?: number; isIp?: boolean; customConfig?: TokenBucketConfig },
): Promise<RateLimitDecision> {
  const cfg = opts?.customConfig ?? RATE_LIMIT_POOLS[pool];
  const cost = Math.max(1, Math.round(opts?.cost ?? 1));
  const key = buildRateLimitKey(pool, scopeId, opts?.isIp ?? false);
  return consumeBucketRow(key, cfg, cost);
}

export function buildRateLimitHeaders(
  decision: RateLimitDecision,
): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(decision.limit),
    'X-RateLimit-Remaining': String(decision.remaining),
    'X-RateLimit-Reset': String(decision.resetAtEpochSeconds),
  };
}

export function withRateLimitHeaders(
  response: Response,
  decision: RateLimitDecision,
): Response {
  const headers = new Headers(response.headers);
  const rlHeaders = buildRateLimitHeaders(decision);
  for (const [k, v] of Object.entries(rlHeaders)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function rateLimitExceededResponse(
  decision: RateLimitDecision,
  message = 'Rate limit exceeded. Please wait before trying again.',
): Response {
  return Response.json(
    {
      error: message,
      code: 'RATE_LIMITED',
      retryAfterSeconds: decision.retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        ...buildRateLimitHeaders(decision),
        'Retry-After': String(Math.max(1, decision.retryAfterSeconds)),
      },
    },
  );
}
