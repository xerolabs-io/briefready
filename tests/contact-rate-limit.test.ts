import assert from 'node:assert/strict';
import test from 'node:test';

test('contact_submit rate-limit pool exists with conservative public burst and steady refill', async () => {
  const { RATE_LIMIT_POOLS, buildRateLimitKey, computeTokenBucketStep } =
    await import('../src/lib/security/rate-limit');

  const cfg = RATE_LIMIT_POOLS.contact_submit;
  assert.ok(cfg);
  assert.equal(cfg.maxTokens, 4);
  assert.ok(cfg.refillPerSec > 0 && cfg.refillPerSec < 0.02);

  const key1 = buildRateLimitKey('contact_submit', '203.0.113.10', true);
  const key2 = buildRateLimitKey('contact_submit', '203.0.113.11', true);
  assert.ok(key1.startsWith('contact_submit:ip:'));
  assert.notEqual(key1, 'contact_submit:ip:203.0.113.10');
  assert.notEqual(key1, key2);

  const now = 1_700_000_000_000;
  let state: { millitokens: number; lastRefillMs: number } | null = null;

  for (let i = 0; i < 4; i++) {
    const step = computeTokenBucketStep(state, cfg, now, 1);
    assert.equal(step.allowed, true);
    state = {
      millitokens: step.nextMillitokens,
      lastRefillMs: step.nextLastRefillMs,
    };
  }

  const fifth = computeTokenBucketStep(state, cfg, now, 1);
  assert.equal(fifth.allowed, false);
  assert.ok(fifth.retryAfterSeconds >= 170);

  const afterRefill = computeTokenBucketStep(state, cfg, now + 185_000, 1);
  assert.equal(afterRefill.allowed, true);
});

test('contactSubmissionSchema enforces trimmed bounds, valid email, allowed source, and empty honeypot', async () => {
  const { contactSubmissionSchema } = await import('../src/lib/contact/schema');

  const valid = contactSubmissionSchema.safeParse({
    name: '  Alex Rivera  ',
    email: '  alex@example.com  ',
    subject: '  Privacy inquiry ',
    message: '  Hello team, I had a quick question about data deletion.  ',
    source: 'privacy_policy',
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.name, 'Alex Rivera');
    assert.equal(valid.data.email, 'alex@example.com');
    assert.equal(valid.data.subject, 'Privacy inquiry');
    assert.equal(valid.data.source, 'privacy_policy');
  }

  const invalidEmail = contactSubmissionSchema.safeParse({
    name: 'Alex',
    email: 'not-an-email',
    message: 'Valid length message content here.',
  });
  assert.equal(invalidEmail.success, false);

  const tooShortMessage = contactSubmissionSchema.safeParse({
    name: 'Alex',
    email: 'alex@example.com',
    message: 'Hi',
  });
  assert.equal(tooShortMessage.success, false);

  const botHoneypot = contactSubmissionSchema.safeParse({
    name: 'Spam Bot',
    email: 'bot@spam.example',
    message: 'Check out my spam link right now please!',
    website: 'https://spam.example',
  });
  assert.equal(botHoneypot.success, false);
});
