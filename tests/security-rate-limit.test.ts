import assert from 'node:assert/strict';
import test from 'node:test';

test('computeTokenBucketStep refills accurately, deducts cost atomically, and avoids partial deduction on batch overflow', async () => {
  const { computeTokenBucketStep } = await import(
    '../src/lib/security/rate-limit'
  );

  const now = 1_700_000_000_000;
  const cfg = { maxTokens: 15, refillPerSec: 1 / 15 }; // 1 token per 15s

  // Fresh bucket deducts cost cleanly
  const first = computeTokenBucketStep(null, cfg, now, 1);
  assert.equal(first.allowed, true);
  assert.equal(first.nextMillitokens, 14_000);
  assert.equal(first.remainingTokens, 14);
  assert.equal(first.retryAfterSeconds, 0);

  // Batch overflow: 10 tokens remaining, request asks for 12 -> deny with zero partial deduction
  const overflow = computeTokenBucketStep(
    { millitokens: 10_000, lastRefillMs: now },
    cfg,
    now,
    12,
  );
  assert.equal(overflow.allowed, false);
  assert.equal(overflow.nextMillitokens, 10_000);
  assert.equal(overflow.remainingTokens, 10);
  assert.equal(overflow.retryAfterSeconds, 30); // needs 2 tokens * 15s = 30s

  // After 30 seconds elapsed from 0 tokens -> refills 2 tokens and satisfies cost 2
  const refilled = computeTokenBucketStep(
    { millitokens: 0, lastRefillMs: now },
    cfg,
    now + 30_000,
    2,
  );
  assert.equal(refilled.allowed, true);
  assert.equal(refilled.nextMillitokens, 0);
  assert.equal(refilled.remainingTokens, 0);

  // Capped at maxTokens even after a long idle period
  const capped = computeTokenBucketStep(
    { millitokens: 5_000, lastRefillMs: now },
    cfg,
    now + 3_600_000,
    1,
  );
  assert.equal(capped.allowed, true);
  assert.equal(capped.nextMillitokens, 14_000);
  assert.equal(capped.nextLastRefillMs, now + 3_600_000);

  // Sub-millitoken rapid retries preserve uncredited elapsed time instead of starving low-rate buckets
  const slowCfg = { maxTokens: 5, refillPerSec: 1 / 180 }; // 1 millitoken per 180ms
  const subStep1 = computeTokenBucketStep(
    { millitokens: 0, lastRefillMs: now },
    slowCfg,
    now + 100,
    1,
  );
  assert.equal(subStep1.allowed, false);
  assert.equal(subStep1.nextMillitokens, 0);
  assert.equal(subStep1.nextLastRefillMs, now);

  const subStep2 = computeTokenBucketStep(
    { millitokens: subStep1.nextMillitokens, lastRefillMs: subStep1.nextLastRefillMs },
    slowCfg,
    now + 200,
    1,
  );
  assert.equal(subStep2.allowed, false);
  assert.equal(subStep2.nextMillitokens, 1);
  assert.equal(subStep2.nextLastRefillMs, now + 180);
});

test('rateLimitExceededResponse returns HTTP 429 with standard headers and retry body', async () => {
  const { rateLimitExceededResponse, buildRateLimitHeaders } = await import(
    '../src/lib/security/rate-limit'
  );

  const decision = {
    allowed: false,
    limit: 5,
    remaining: 0,
    resetAtEpochSeconds: 1_700_000_200,
    retryAfterSeconds: 45,
  };

  const headers = buildRateLimitHeaders(decision);
  assert.equal(headers['X-RateLimit-Limit'], '5');
  assert.equal(headers['X-RateLimit-Remaining'], '0');
  assert.equal(headers['X-RateLimit-Reset'], '1700000200');

  const res = rateLimitExceededResponse(decision, 'Slow down demo requests.');
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('Retry-After'), '45');
  assert.equal(res.headers.get('X-RateLimit-Limit'), '5');

  const body = (await res.json()) as {
    code: string;
    retryAfterSeconds: number;
    error: string;
  };
  assert.equal(body.code, 'RATE_LIMITED');
  assert.equal(body.retryAfterSeconds, 45);
  assert.equal(body.error, 'Slow down demo requests.');
});
