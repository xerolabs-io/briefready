import assert from 'node:assert/strict';
import test from 'node:test';

const TEST_HEX_KEY =
  'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

test('filterDecryptedProjects filters decrypted rows accurately by status and query while raw ciphertext hides keywords', async () => {
  process.env.DATA_ENCRYPTION_KEY = TEST_HEX_KEY;
  const { encryptProjectFields, decryptProjectRow } = await import(
    '../src/lib/security/project-crypto'
  );
  const { filterDecryptedProjects } = await import('../src/lib/projects/search');

  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const rows = [
    {
      id: '22222222-2222-4222-8222-222222222221',
      workspaceId,
      triageStatus: 'needs_reply',
      title: 'Shopify Checkout Optimization',
      clientName: 'Marcus Chen',
      rawMessage: 'Need Core Web Vitals speed tuning before Jan 12.',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      workspaceId,
      triageStatus: 'ready_to_build',
      title: 'SaaS Waitlist Portal',
      clientName: 'Elena Vance',
      rawMessage: 'Build waitlist capture in Next.js with PostHog analytics.',
    },
  ];

  const encryptedRows = rows.map((r) => ({
    ...r,
    ...encryptProjectFields(r.id, r.workspaceId, r),
  }));

  // Searching raw encrypted DB rows directly must NOT match plaintext query
  assert.equal(
    filterDecryptedProjects(encryptedRows, 'all', 'posthog').length,
    0,
  );
  assert.equal(
    filterDecryptedProjects(encryptedRows, 'all', 'marcus').length,
    0,
  );

  // Decrypting rows first restores full title/clientName/rawMessage substring search
  const decryptedRows = encryptedRows.map((r) => decryptProjectRow(r));
  const posthogMatches = filterDecryptedProjects(decryptedRows, 'all', 'posthog');
  assert.equal(posthogMatches.length, 1);
  assert.equal(posthogMatches[0].id, rows[1].id);

  const clientMatches = filterDecryptedProjects(
    decryptedRows,
    'needs_reply',
    'marcus',
  );
  assert.equal(clientMatches.length, 1);
  assert.equal(clientMatches[0].id, rows[0].id);

  assert.equal(
    filterDecryptedProjects(decryptedRows, 'ready_to_build', 'marcus').length,
    0,
  );
});

test('integrity_sig signed on canonical plaintext verifies cleanly after encrypt -> decrypt cycle', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  process.env.DATA_ENCRYPTION_KEY = TEST_HEX_KEY;

  const {
    signBriefVersion,
    signClarificationLink,
    signProjectDocument,
    verifyBriefVersion,
    verifyClarificationLink,
    verifyProjectDocument,
  } = await import('../src/lib/security/integrity');
  const {
    encryptBriefVersionFields,
    decryptBriefVersionRow,
    encryptClarificationLinkFields,
    decryptClarificationLinkRow,
    encryptProjectDocumentFields,
    decryptProjectDocumentRow,
  } = await import('../src/lib/security/project-crypto');

  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const projectId = '22222222-2222-4222-8222-222222222222';
  const linkId = '33333333-3333-4333-8333-333333333333';
  const verId = '44444444-4444-4444-8444-444444444444';
  const docId = '55555555-5555-4555-8555-555555555555';

  // Clarification link: sign plaintext -> encrypt -> decrypt -> verify
  const plainIntro = 'Hi Marcus, please confirm staging access.';
  const validLinkSig = signClarificationLink({
    id: linkId,
    projectId,
    token: 'tok_live123456',
    roundNumber: 1,
    introMessage: plainIntro,
  });
  const storedLink = {
    id: linkId,
    projectId,
    token: 'tok_live123456',
    roundNumber: 1,
    integritySig: validLinkSig,
    ...encryptClarificationLinkFields(linkId, projectId, {
      introMessage: plainIntro,
      clientNote: null,
    }),
  };
  const decryptedLink = decryptClarificationLinkRow(storedLink);
  assert.equal(verifyClarificationLink(decryptedLink), 'verified');
  // Signing ciphertext instead of plaintext fails verification
  assert.equal(verifyClarificationLink(storedLink), 'tampered');

  // Brief version
  const snapshot = {
    summary: 'Locked build',
    deadlineText: 'Jan 12',
    budgetText: '$1,200',
    estimatedHoursMin: 12,
    estimatedHoursMax: 16,
    items: [],
  };
  const verSig = signBriefVersion({
    projectId,
    versionNumber: 1,
    sourceType: 'initial_analysis',
    snapshotJson: snapshot,
    diffJson: null,
  });
  const storedVer = {
    id: verId,
    projectId,
    versionNumber: 1,
    sourceType: 'initial_analysis',
    integritySig: verSig,
    ...encryptBriefVersionFields(verId, projectId, {
      snapshotJson: snapshot,
      diffJson: null,
    }),
  };
  assert.equal(
    verifyBriefVersion(decryptBriefVersionRow(storedVer) as typeof storedVer & { snapshotJson: typeof snapshot; diffJson: null }),
    'verified',
  );

  // Project document
  const sections = [{ heading: 'Scope', body: 'Shopify CWV fix' }];
  const docSig = signProjectDocument({
    workspaceId,
    projectId,
    docType: 'agreement',
    title: 'Scope Agreement',
    subtitle: null,
    sectionsJson: sections,
    disclaimer: 'Draft',
  });
  const storedDoc = {
    id: docId,
    workspaceId,
    projectId,
    docType: 'agreement',
    integritySig: docSig,
    ...encryptProjectDocumentFields(docId, projectId, {
      title: 'Scope Agreement',
      subtitle: null,
      sectionsJson: sections,
      disclaimer: 'Draft',
    }),
  };
  assert.equal(
    verifyProjectDocument(decryptProjectDocumentRow(storedDoc) as typeof storedDoc & { sectionsJson: typeof sections }),
    'verified',
  );
});
