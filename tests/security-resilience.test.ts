import assert from 'node:assert/strict';
import test from 'node:test';

test('withTimeout throws TimeoutError and aborts signal when deadline expires', async () => {
  const { TimeoutError, withTimeout } = await import(
    '../src/lib/security/resilience'
  );

  let aborted = false;
  await assert.rejects(
    () =>
      withTimeout(
        (signal) =>
          new Promise<string>((resolve) => {
            signal.addEventListener('abort', () => {
              aborted = true;
            });
            setTimeout(() => resolve('late'), 250);
          }),
        25,
        'ai_completion',
      ),
    (err: unknown) => {
      assert.ok(err instanceof TimeoutError);
      assert.equal(err.code, 'PROCESS_TIMEOUT');
      assert.equal(err.status, 504);
      assert.equal(err.retryable, true);
      return true;
    },
  );

  assert.equal(aborted, true);
});

test('withTimeout resolves normally when operation finishes before deadline', async () => {
  const { withTimeout } = await import('../src/lib/security/resilience');
  const result = await withTimeout(async () => 'fast-ok', 200, 'fast_op');
  assert.equal(result, 'fast-ok');
});

test('withRetry retries transient errors and TimeoutError up to maxAttempts', async () => {
  const { TimeoutError, withRetry } = await import(
    '../src/lib/security/resilience'
  );

  let calls = 0;
  const result = await withRetry(
    async () => {
      calls += 1;
      if (calls === 1) throw new TimeoutError('upstream', 50);
      if (calls === 2) throw Object.assign(new Error('Service Unavailable'), { status: 503 });
      return 'recovered';
    },
    { maxAttempts: 3, baseDelayMs: 5, maxDelayMs: 20 },
  );

  assert.equal(result, 'recovered');
  assert.equal(calls, 3);
});

test('withRetry fails immediately on non-transient errors without extra attempts', async () => {
  const { withRetry } = await import('../src/lib/security/resilience');

  let calls = 0;
  await assert.rejects(
    () =>
      withRetry(
        async () => {
          calls += 1;
          throw Object.assign(new Error('Bad Request'), { status: 400 });
        },
        { maxAttempts: 3, baseDelayMs: 5, maxDelayMs: 20 },
      ),
    /Bad Request/,
  );

  assert.equal(calls, 1);
});
