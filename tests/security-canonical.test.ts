import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

test('canonical request formatting produces identical SHA-256 digests between Node crypto and WebCrypto SubtleCrypto', async () => {
  const {
    buildCanonicalRequestMessage,
    buildEnrollmentPopMessage,
    SIGNATURE_HEADER_NAMES,
  } = await import('../src/lib/security/canonical');

  const body = '{"hello":"world"}';
  const nodeBodyHash = createHash('sha256').update(body, 'utf8').digest('base64url');

  const digestBuf = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(body),
  );
  const subtleBytes = new Uint8Array(digestBuf);
  let bin = '';
  for (let i = 0; i < subtleBytes.length; i += 1) {
    bin += String.fromCharCode(subtleBytes[i]);
  }
  const webBodyHash = btoa(bin)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  assert.equal(webBodyHash, nodeBodyHash);

  const canonical = buildCanonicalRequestMessage({
    method: 'post',
    pathAndQuery: '/api/projects?status=all',
    timestamp: '1700000000000',
    nonce: 'nonce-1234',
    bodySha256: webBodyHash,
  });

  assert.equal(
    canonical,
    `POST\n/api/projects?status=all\n1700000000000\nnonce-1234\n${nodeBodyHash}`,
  );
  assert.equal(SIGNATURE_HEADER_NAMES.keyId, 'x-br-key-id');

  const pop = buildEnrollmentPopMessage({
    fingerprint: 'abcd'.repeat(16),
    timestamp: '1700000000000',
  });
  assert.equal(pop, `ENROLL\n${'abcd'.repeat(16)}\n1700000000000`);
});

test('browser-signer and signed-fetch modules load cleanly without touching browser globals at import time', async () => {
  const signer = await import('../src/lib/security/browser-signer');
  const signed = await import('../src/lib/security/signed-fetch');

  assert.equal(typeof signer.getOrCreateDeviceKeyRecord, 'function');
  assert.equal(typeof signer.clearLocalSigningKey, 'function');
  assert.equal(typeof signed.signedFetch, 'function');
  assert.equal(typeof signed.SECURITY_EVENT_NAME, 'string');
  assert.equal(signed.decideSignedFetch401Action('REAUTH_REQUIRED'), 'reauth');
  assert.equal(signed.decideSignedFetch401Action('SIGNING_KEY_REVOKED'), 'reauth');
  assert.equal(
    signed.decideSignedFetch401Action('SIGNING_KEY_UNKNOWN'),
    'refresh_key_and_retry',
  );
  assert.equal(
    signed.decideSignedFetch401Action('SIGNING_KEY_REQUIRED'),
    'refresh_key_and_retry',
  );
  assert.equal(signed.decideSignedFetch401Action('SIGNATURE_EXPIRED'), 'retry_same_key');
  assert.equal(signed.decideSignedFetch401Action('UNRELATED'), 'none');
  await signer.clearLocalSigningKey('specific-key-id');
});
