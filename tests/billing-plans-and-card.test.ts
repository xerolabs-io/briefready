import assert from 'node:assert/strict';
import test from 'node:test';

test('PLAN_CATALOG prices match USD monthly and annual totals', async () => {
  const { getPlanPriceCents, formatUsdCents, getPlanDefinition } = await import(
    '../src/lib/billing/plans'
  );

  assert.equal(getPlanPriceCents('starter', 'monthly'), 0);
  assert.equal(getPlanPriceCents('starter', 'annual'), 0);
  assert.equal(getPlanPriceCents('pro', 'monthly'), 199);
  assert.equal(getPlanPriceCents('pro', 'annual'), 1788);
  assert.equal(getPlanPriceCents('studio', 'monthly'), 1200);
  assert.equal(getPlanPriceCents('studio', 'annual'), 12000);

  assert.equal(formatUsdCents(0), '$0.00');
  assert.equal(formatUsdCents(199), '$1.99');
  assert.equal(formatUsdCents(1788), '$17.88');
  assert.equal(getPlanDefinition('pro').featured, true);
});

test('validateTestCardNumber verifies Luhn / test cards and rejects invalid numbers', async () => {
  const { validateTestCardNumber } = await import('../src/lib/billing/card');

  const visa = validateTestCardNumber('4242 4242 4242 4242');
  assert.equal(visa.valid, true);
  assert.equal(visa.brand, 'Visa');
  assert.equal(visa.last4, '4242');

  const mc = validateTestCardNumber('5555-5555-5555-4444');
  assert.equal(mc.valid, true);
  assert.equal(mc.brand, 'Mastercard');
  assert.equal(mc.last4, '4444');

  const amex = validateTestCardNumber('378282246310005');
  assert.equal(amex.valid, true);
  assert.equal(amex.brand, 'Amex');
  assert.equal(amex.last4, '0005');

  assert.equal(validateTestCardNumber('4242 4242 4242 4241').valid, false);
  assert.equal(validateTestCardNumber('1234').valid, false);
  assert.equal(validateTestCardNumber('not-a-card').valid, false);
});

test('parseCardExpiry validates MM/YY against reference date and rejects expired or bad months', async () => {
  const { parseCardExpiry } = await import('../src/lib/billing/card');
  const now = new Date('2026-12-28T00:00:00Z');

  assert.deepEqual(parseCardExpiry('12/26', now), {
    valid: true,
    month: 12,
    year: 2026,
  });
  assert.deepEqual(parseCardExpiry('08/29', now), {
    valid: true,
    month: 8,
    year: 2029,
  });
  assert.equal(parseCardExpiry('11/26', now).valid, false);
  assert.equal(parseCardExpiry('13/29', now).valid, false);
  assert.equal(parseCardExpiry('00/29', now).valid, false);
  assert.equal(parseCardExpiry('2029', now).valid, false);
});

test('validateCvc validates 3-4 digit numeric security codes', async () => {
  const { validateCvc } = await import('../src/lib/billing/card');

  assert.equal(validateCvc('424', 'Visa').valid, true);
  assert.equal(validateCvc('1234', 'Amex').valid, true);
  assert.equal(validateCvc('12', 'Visa').valid, false);
  assert.equal(validateCvc('12a', 'Visa').valid, false);
});

test('sanitizeRelativeRedirectUrl prevents open redirects', async () => {
  const { sanitizeRelativeRedirectUrl } = await import('../src/lib/billing/redirect');

  assert.equal(sanitizeRelativeRedirectUrl('/plans'), '/plans');
  assert.equal(
    sanitizeRelativeRedirectUrl('/plans?plan=pro&interval=annual'),
    '/plans?plan=pro&interval=annual',
  );
  assert.equal(sanitizeRelativeRedirectUrl('https://evil.com/phish'), '/dashboard');
  assert.equal(sanitizeRelativeRedirectUrl('//evil.com/phish'), '/dashboard');
  assert.equal(sanitizeRelativeRedirectUrl('/\\evil.com'), '/dashboard');
  assert.equal(sanitizeRelativeRedirectUrl('/\t/evil.com'), '/dashboard');
  assert.equal(sanitizeRelativeRedirectUrl('/\n//evil.com'), '/dashboard');
  assert.equal(sanitizeRelativeRedirectUrl(undefined, '/plans'), '/plans');
});

test('tryDispatchInvoiceEmail returns in_app_receipt when mail env vars are unset', async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.BRIEFREADY_BILLING_FROM_EMAIL;
  const { tryDispatchInvoiceEmail } = await import(
    '../src/lib/billing/invoice-mailer'
  );

  const result = await tryDispatchInvoiceEmail({
    invoiceNumber: 'INV-20261228-TEST01',
    planTier: 'pro',
    billingInterval: 'monthly',
    amountCents: 199,
    currency: 'USD',
    cardBrand: 'Visa',
    cardLast4: '4242',
    billingName: 'Priya Nair',
    billingEmail: 'priya@example.com',
    status: 'paid',
    createdAt: '2026-12-28T07:00:00.000Z',
  });

  assert.equal(result.deliveryMode, 'in_app_receipt');
  assert.equal(result.dispatched, false);
});
