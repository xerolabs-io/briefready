import assert from 'node:assert/strict';
import test from 'node:test';

test('enforceSameOrigin blocks cross-origin requests and accepts matching host or site URL', async () => {
  const { enforceSameOrigin, RequestValidationError } = await import(
    '../src/lib/security/request-guard'
  );

  // Matching host
  enforceSameOrigin(
    new Request('https://briefready4u.vercel.app/api/projects', {
      method: 'POST',
      headers: {
        host: 'briefready4u.vercel.app',
        origin: 'https://briefready4u.vercel.app',
      },
    }),
  );

  // Mismatched origin rejected with 403
  assert.throws(
    () =>
      enforceSameOrigin(
        new Request('https://briefready4u.vercel.app/api/projects', {
          method: 'POST',
          headers: {
            host: 'briefready4u.vercel.app',
            origin: 'https://evil.example',
          },
        }),
      ),
    (err: unknown) => {
      assert.ok(err instanceof RequestValidationError);
      assert.equal(err.status, 403);
      assert.equal(err.code, 'CROSS_ORIGIN_FORBIDDEN');
      return true;
    },
  );

  // Cross-origin Referer also rejected when Origin header absent
  assert.throws(
    () =>
      enforceSameOrigin(
        new Request('https://briefready4u.vercel.app/api/projects', {
          method: 'POST',
          headers: {
            host: 'briefready4u.vercel.app',
            referer: 'https://attacker.example/csrf.html',
          },
        }),
      ),
    (err: unknown) => err instanceof RequestValidationError && err.status === 403,
  );
});

test('readBoundedJsonBody enforces byte limit, Content-Type, and returns exact rawText', async () => {
  const { readBoundedJsonBody, RequestValidationError } = await import(
    '../src/lib/security/request-guard'
  );

  const oversized = new Request('https://app.test/api/projects', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'a'.repeat(2000) }),
  });

  await assert.rejects(
    () => readBoundedJsonBody(oversized, 1024),
    (err: unknown) =>
      err instanceof RequestValidationError && err.status === 413,
  );

  const wrongType = new Request('https://app.test/api/projects', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: '{"ok":true}',
  });

  await assert.rejects(
    () => readBoundedJsonBody(wrongType, 1024),
    (err: unknown) =>
      err instanceof RequestValidationError && err.status === 415,
  );

  const valid = new Request('https://app.test/api/projects', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: '{"title":"Brief"}',
  });

  const result = await readBoundedJsonBody(valid, 1024);
  assert.equal(result.rawText, '{"title":"Brief"}');
  assert.deepEqual(result.parsed, { title: 'Brief' });
});

test('demo-cookie fails closed in production if DEMO_SESSION_SECRET is missing even when CLERK_SECRET_KEY exists', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevDemoSecret = process.env.DEMO_SESSION_SECRET;
  const prevClerk = process.env.CLERK_SECRET_KEY;
  const envMutable = process.env as Record<string, string | undefined>;
  envMutable.NODE_ENV = 'production';
  delete envMutable.DEMO_SESSION_SECRET;
  envMutable.CLERK_SECRET_KEY = 'sk_live_some_clerk_key_do_not_reuse';

  try {
    const { createDemoCookieValue } = await import('../src/lib/demo-cookie');
    await assert.rejects(
      () => createDemoCookieValue('demo-session-123'),
      /DEMO_SESSION_SECRET/,
    );
  } finally {
    envMutable.NODE_ENV = prevEnv;
    if (prevDemoSecret === undefined) delete envMutable.DEMO_SESSION_SECRET;
    else envMutable.DEMO_SESSION_SECRET = prevDemoSecret;
    if (prevClerk === undefined) delete envMutable.CLERK_SECRET_KEY;
    else envMutable.CLERK_SECRET_KEY = prevClerk;
  }
});
