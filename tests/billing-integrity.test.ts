import assert from 'node:assert/strict';
import test from 'node:test';

test('signBillingInvoice and verifyBillingInvoice seal invoice rows and detect tampering', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  const { signBillingInvoice, verifyBillingInvoice } = await import(
    '../src/lib/security/integrity'
  );

  const baseInput = {
    id: '01944000-0000-7000-8000-000000000101',
    workspaceId: '01944000-0000-7000-8000-000000000011',
    invoiceNumber: 'INV-20261228-AB12CD',
    planTier: 'pro',
    billingInterval: 'annual',
    amountCents: 1788,
    currency: 'USD',
    cardBrand: 'Visa',
    cardLast4: '4242',
    billingName: 'Aarav Mehta',
    billingEmail: 'aarav@example.com',
    status: 'paid',
  };

  const sig = signBillingInvoice(baseInput);
  assert.ok(sig.length >= 32);
  assert.equal(verifyBillingInvoice({ ...baseInput, integritySig: sig }), 'verified');
  assert.equal(verifyBillingInvoice({ ...baseInput, integritySig: null }), 'unsealed');
  assert.equal(
    verifyBillingInvoice({
      ...baseInput,
      amountCents: 0,
      integritySig: sig,
    }),
    'tampered',
  );
  assert.equal(
    verifyBillingInvoice({
      ...baseInput,
      planTier: 'studio',
      integritySig: sig,
    }),
    'tampered',
  );
  assert.equal(
    verifyBillingInvoice({
      ...baseInput,
      billingEmail: 'attacker@example.com',
      integritySig: sig,
    }),
    'tampered',
  );
});

test('RATE_LIMIT_POOLS includes billing_write pool config', async () => {
  const { RATE_LIMIT_POOLS } = await import('../src/lib/security/rate-limit');
  assert.ok(RATE_LIMIT_POOLS.billing_write);
  assert.ok(RATE_LIMIT_POOLS.billing_write.maxTokens >= 5);
  assert.ok(RATE_LIMIT_POOLS.billing_write.refillPerSec > 0);
});
