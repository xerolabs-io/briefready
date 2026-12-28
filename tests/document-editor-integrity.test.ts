import assert from 'node:assert/strict';
import test from 'node:test';

test('signProjectDocument seals signed e-sign fields and detects signature tampering', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  const {
    computeSignatureDigest,
    signProjectDocument,
    verifyProjectDocument,
  } = await import('../src/lib/security/integrity');

  const unsignedInput = {
    workspaceId: '01944000-0000-7000-8000-000000000010',
    projectId: '01944000-0000-7000-8000-000000000020',
    docType: 'agreement',
    title: 'Scope Agreement',
    subtitle: 'Web App',
    sectionsJson: [{ heading: 'Deliverables', body: 'Landing page + portal.' }],
    disclaimer: 'Draft',
  };

  const unsignedSig = signProjectDocument(unsignedInput);
  assert.equal(
    verifyProjectDocument({ ...unsignedInput, integritySig: unsignedSig }),
    'verified',
  );

  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const signedInput = {
    ...unsignedInput,
    signedByName: 'Aarav Mehta',
    signedByRole: 'Lead Freelancer',
    signedAtIso: '2026-12-28T12:00:00.000Z',
    signatureHash: computeSignatureDigest(dataUrl),
  };

  const signedSig = signProjectDocument(signedInput);
  assert.notEqual(signedSig, unsignedSig);
  assert.equal(
    verifyProjectDocument({ ...signedInput, integritySig: signedSig }),
    'verified',
  );
  assert.equal(
    verifyProjectDocument({
      ...signedInput,
      signedByName: 'Spoofed Name',
      integritySig: signedSig,
    }),
    'tampered',
  );
  assert.equal(
    verifyProjectDocument({
      ...signedInput,
      signatureHash: computeSignatureDigest('data:image/png;base64,AAAA'),
      integritySig: signedSig,
    }),
    'tampered',
  );
});

test('encryptProjectDocumentFields encrypts signatureDataUrl, signedByName, and signedByRole', async () => {
  process.env.DATA_ENCRYPTION_KEY =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const {
    decryptProjectDocumentRow,
    encryptProjectDocumentFields,
    isEncryptedString,
  } = await import('../src/lib/security/project-crypto');

  const docId = '01944000-0000-7000-8000-000000000401';
  const projectId = '01944000-0000-7000-8000-000000000402';
  const samplePng = 'data:image/png;base64,iVBORw0KGgo=';

  const encrypted = encryptProjectDocumentFields(docId, projectId, {
    title: 'Scope Agreement',
    subtitle: 'Web App',
    sectionsJson: [{ heading: 'Scope', body: 'Build MVP' }],
    disclaimer: 'Draft',
    signatureDataUrl: samplePng,
    signedByName: 'Aarav Mehta',
    signedByRole: 'Principal Designer',
  });

  assert.equal(isEncryptedString(encrypted.signatureDataUrl), true);
  assert.equal(isEncryptedString(encrypted.signedByName), true);
  assert.equal(isEncryptedString(encrypted.signedByRole), true);

  const decrypted = decryptProjectDocumentRow({
    id: docId,
    projectId,
    ...encrypted,
  });

  assert.equal(decrypted.signatureDataUrl, samplePng);
  assert.equal(decrypted.signedByName, 'Aarav Mehta');
  assert.equal(decrypted.signedByRole, 'Principal Designer');
});
