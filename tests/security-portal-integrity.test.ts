import assert from 'node:assert/strict';
import test from 'node:test';

test('isPublicLinkSealValid enforces fail-closed integrity verification on clarification links', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  const { signClarificationLink } = await import(
    '../src/lib/security/integrity'
  );
  const { isPublicLinkSealValid } = await import(
    '../src/lib/clarification/load-link'
  );

  const row = {
    id: 'link-uuid-1',
    projectId: 'proj-uuid-1',
    token: 'tok_abc1234567890',
    roundNumber: 1,
    introMessage: 'Hi there — please confirm timeline and domain access.',
  };

  const validSig = signClarificationLink(row);
  assert.equal(isPublicLinkSealValid({ ...row, integritySig: validSig }), true);

  // NULL or tampered seal must fail closed
  assert.equal(isPublicLinkSealValid({ ...row, integritySig: null }), false);
  assert.equal(
    isPublicLinkSealValid({
      ...row,
      introMessage: 'Tampered prompt!',
      integritySig: validSig,
    }),
    false,
  );
});

test('annotateProjectIntegrityStatus flags tampered documents & versions cleanly', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  const { signBriefVersion, signProjectDocument } = await import(
    '../src/lib/security/integrity'
  );
  const { annotateVersionIntegrity, annotateDocumentIntegrity, isDocumentExportAllowed } = await import(
    '../src/lib/security/integrity-views'
  );

  const versionRow = {
    id: 'v1',
    projectId: 'p1',
    versionNumber: 1,
    sourceType: 'initial_analysis',
    snapshotJson: {
      summary: 'Scope summary',
      deadlineText: 'April 1, 2027',
      budgetText: '$1,000',
      estimatedHoursMin: 8,
      estimatedHoursMax: 12,
      items: [],
    },
    diffJson: null,
  };
  const validVerSig = signBriefVersion(versionRow);

  assert.equal(
    annotateVersionIntegrity({ ...versionRow, integritySig: validVerSig })
      .integrityStatus,
    'verified',
  );
  assert.equal(
    annotateVersionIntegrity({
      ...versionRow,
      snapshotJson: { ...versionRow.snapshotJson, budgetText: '$100' },
      integritySig: validVerSig,
    }).integrityStatus,
    'tampered',
  );

  const docRow = {
    id: 'd1',
    workspaceId: 'w1',
    projectId: 'p1',
    docType: 'agreement' as const,
    title: 'Scope Agreement',
    subtitle: 'For Client',
    sectionsJson: [{ heading: 'Scope', body: 'Initial build' }],
    disclaimer: null,
  };
  const validDocSig = signProjectDocument(docRow);

  assert.equal(
    annotateDocumentIntegrity({ ...docRow, integritySig: validDocSig })
      .integrityStatus,
    'verified',
  );
  assert.equal(
    annotateDocumentIntegrity({
      ...docRow,
      title: 'Modified Contract Title',
      integritySig: validDocSig,
    }).integrityStatus,
    'tampered',
  );
  assert.equal(
    annotateDocumentIntegrity({
      ...docRow,
      integritySig: null,
    }).integrityStatus,
    'unsealed',
  );
  assert.equal(isDocumentExportAllowed('verified'), true);
  assert.equal(isDocumentExportAllowed('tampered'), false);
  assert.equal(isDocumentExportAllowed('unsealed'), false);
  assert.equal(isDocumentExportAllowed(undefined), false);
});
