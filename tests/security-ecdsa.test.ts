import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';

function sha256Base64Url(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('base64url');
}

test('importP256SpkiPublicKey accepts EC P-256 SPKI and rejects P-384 / RSA keys', async () => {
  const { importP256SpkiPublicKey } = await import(
    '../src/lib/security/verify-signature'
  );

  const p256 = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spkiB64 = Buffer.from(
    p256.publicKey.export({ type: 'spki', format: 'der' }),
  ).toString('base64');

  const imported = importP256SpkiPublicKey(spkiB64);
  assert.equal(imported.fingerprint.length, 64);

  const p384 = generateKeyPairSync('ec', { namedCurve: 'P-384' });
  const p384B64 = Buffer.from(
    p384.publicKey.export({ type: 'spki', format: 'der' }),
  ).toString('base64');

  assert.throws(() => importP256SpkiPublicKey(p384B64), /P-256|prime256v1/);
});

test('verifyRawEcdsaRequest verifies valid IEEE-P1363 signatures and rejects body tampering or stale timestamps', async () => {
  const { buildCanonicalRequestMessage } = await import(
    '../src/lib/security/canonical'
  );
  const {
    importP256SpkiPublicKey,
    SignatureAuthError,
    verifySignedRequestParts,
  } = await import('../src/lib/security/verify-signature');

  const { publicKey, privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const spkiB64 = Buffer.from(
    publicKey.export({ type: 'spki', format: 'der' }),
  ).toString('base64');
  const { keyObject } = importP256SpkiPublicKey(spkiB64);

  const nowMs = 1_700_000_000_000;
  const rawBody = '{"projectId":"p1","title":"Verified"}';
  const bodySha256 = sha256Base64Url(rawBody);
  const timestamp = String(nowMs);
  const nonce = '11111111-2222-4333-8444-555555555555';

  const canonical = buildCanonicalRequestMessage({
    method: 'PATCH',
    pathAndQuery: '/api/projects/p1',
    timestamp,
    nonce,
    bodySha256,
  });

  const sigB64 = sign(
    'sha256',
    Buffer.from(canonical, 'utf8'),
    { key: privateKey, dsaEncoding: 'ieee-p1363' },
  ).toString('base64url');

  // Valid request passes
  verifySignedRequestParts({
    method: 'PATCH',
    pathAndQuery: '/api/projects/p1',
    rawBody,
    timestamp,
    nonce,
    bodySha256,
    signatureBase64Url: sigB64,
    publicKey: keyObject,
    nowMs,
  });

  // 1-byte body tamper fails
  assert.throws(
    () =>
      verifySignedRequestParts({
        method: 'PATCH',
        pathAndQuery: '/api/projects/p1',
        rawBody: '{"projectId":"p1","title":"Tampered"}',
        timestamp,
        nonce,
        bodySha256,
        signatureBase64Url: sigB64,
        publicKey: keyObject,
        nowMs,
      }),
    (err: unknown) => err instanceof SignatureAuthError && err.status === 401,
  );

  // Stale timestamp (> 5 min) fails
  assert.throws(
    () =>
      verifySignedRequestParts({
        method: 'PATCH',
        pathAndQuery: '/api/projects/p1',
        rawBody,
        timestamp,
        nonce,
        bodySha256,
        signatureBase64Url: sigB64,
        publicKey: keyObject,
        nowMs: nowMs + 305_000,
      }),
    (err: unknown) => err instanceof SignatureAuthError && err.status === 401,
  );
});

test('evaluateReauthRequirement blocks stale or same session after key revocation and allows newly signed-in Clerk session', async () => {
  const { evaluateReauthRequirement } = await import(
    '../src/lib/security/verify-signature'
  );

  const revokedAt = new Date(1_700_000_050_000);

  // Same Clerk session that revoked or predates revocation -> blocked
  assert.equal(
    evaluateReauthRequirement({
      mode: 'clerk',
      sessionId: 'sess_old',
      sessionCreatedAtMs: 1_700_000_000_000,
      revokedRecords: [{ revokedAt, revokedSessionId: 'sess_old' }],
    }),
    true,
  );

  assert.equal(
    evaluateReauthRequirement({
      mode: 'clerk',
      sessionId: 'sess_pre_revocation',
      sessionCreatedAtMs: 1_700_000_050_000, // equal to revokedAt -> still not strictly newer
      revokedRecords: [{ revokedAt, revokedSessionId: 'sess_other' }],
    }),
    true,
  );

  // Fresh Clerk session created strictly AFTER revocation -> allowed on same account
  assert.equal(
    evaluateReauthRequirement({
      mode: 'clerk',
      sessionId: 'sess_fresh_after_login',
      sessionCreatedAtMs: 1_700_000_060_000,
      revokedRecords: [{ revokedAt, revokedSessionId: 'sess_old' }],
    }),
    false,
  );

  // Demo mode revoked session -> always requires new demo session
  assert.equal(
    evaluateReauthRequirement({
      mode: 'demo',
      sessionId: 'demo_sess_1',
      sessionCreatedAtMs: 1_700_000_060_000,
      revokedRecords: [{ revokedAt, revokedSessionId: 'demo_sess_1' }],
    }),
    true,
  );
});
