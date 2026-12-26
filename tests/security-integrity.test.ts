import assert from 'node:assert/strict';
import test from 'node:test';

test('computeIpHash hashes client IPs without leaking raw octets or hex IPv6', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  const { computeIpHash } = await import('../src/lib/security/integrity');

  const h1 = computeIpHash('203.0.113.42');
  const h2 = computeIpHash('203.0.113.42');
  const h3 = computeIpHash('2001:db8::1');

  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.equal(h1.includes('203.0.113.42'), false);
  assert.equal(h3.includes('2001:db8'), false);
  assert.equal(h1.length, 24);
});

test('signBriefVersion and verifyBriefVersion verify canonical content and detect 1-char tamper or NULL seal', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  const { signBriefVersion, verifyBriefVersion } = await import(
    '../src/lib/security/integrity'
  );

  const basePayload = {
    projectId: '01944000-0000-7000-8000-000000000001',
    versionNumber: 2,
    sourceType: 'client_link_reply',
    snapshotJson: {
      summary: 'Updated e-commerce storefront',
      deadlineText: 'March 15, 2027',
      budgetText: '$3,500',
      estimatedHoursMin: 20,
      estimatedHoursMax: 30,
      items: [
        {
          id: 'item-1',
          category: 'deliverable',
          fieldKey: 'pages',
          label: 'Storefront Pages',
          value: '5 pages',
          status: 'confirmed' as const,
          verbatimQuote: '5 pages total',
        },
      ],
    },
    diffJson: null,
  };

  const sig = signBriefVersion(basePayload);
  assert.ok(sig.length >= 32);
  assert.equal(verifyBriefVersion({ ...basePayload, integritySig: sig }), 'verified');
  assert.equal(verifyBriefVersion({ ...basePayload, integritySig: null }), 'unsealed');

  const tamperedSnapshot = {
    ...basePayload.snapshotJson,
    budgetText: '$9,500',
  };
  assert.equal(
    verifyBriefVersion({
      ...basePayload,
      snapshotJson: tamperedSnapshot,
      integritySig: sig,
    }),
    'tampered',
  );
});

test('signProjectDocument and verifyProjectDocument detect section mutations and NULL seals', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  const { signProjectDocument, verifyProjectDocument } = await import(
    '../src/lib/security/integrity'
  );

  const doc = {
    workspaceId: 'ws-1',
    projectId: 'proj-1',
    docType: 'agreement',
    title: 'Scope Agreement',
    subtitle: 'Fixed milestone',
    sectionsJson: [
      {
        heading: 'Deliverables',
        body: 'Build landing + checkout',
        bullets: ['Responsive UI', 'Stripe checkout'],
      },
    ],
    disclaimer: 'Draft generated from verified scope.',
  };

  const sig = signProjectDocument(doc);
  assert.equal(verifyProjectDocument({ ...doc, integritySig: sig }), 'verified');
  assert.equal(verifyProjectDocument({ ...doc, integritySig: null }), 'unsealed');
  assert.equal(
    verifyProjectDocument({
      ...doc,
      sectionsJson: [
        {
          heading: 'Deliverables',
          body: 'Build landing + free mobile app',
          bullets: ['Responsive UI', 'Stripe checkout'],
        },
      ],
      integritySig: sig,
    }),
    'tampered',
  );
});

test('signClarificationLink and verifyClarificationLink detect altered prompts or tokens', async () => {
  process.env.INTEGRITY_SECRET = 'test-integrity-secret-32-chars-minimum!';
  const { signClarificationLink, verifyClarificationLink } = await import(
    '../src/lib/security/integrity'
  );

  const link = {
    id: 'link-1',
    projectId: 'proj-1',
    token: 'abc123tokenvalue',
    roundNumber: 1,
    introMessage: 'Hi client, please confirm your launch window.',
  };

  const sig = signClarificationLink(link);
  assert.equal(verifyClarificationLink({ ...link, integritySig: sig }), 'verified');
  assert.equal(verifyClarificationLink({ ...link, integritySig: null }), 'unsealed');
  assert.equal(
    verifyClarificationLink({
      ...link,
      introMessage: 'Send wire transfer to another bank.',
      integritySig: sig,
    }),
    'tampered',
  );
});

test('signClarificationLink fails closed in production when INTEGRITY_SECRET is absent', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.INTEGRITY_SECRET;
  const envMutable = process.env as Record<string, string | undefined>;
  envMutable.NODE_ENV = 'production';
  delete envMutable.INTEGRITY_SECRET;

  try {
    const { signClarificationLink } = await import(
      '../src/lib/security/integrity'
    );
    assert.throws(
      () =>
        signClarificationLink({
          id: '1',
          projectId: '2',
          token: 'tok',
          roundNumber: 1,
          introMessage: 'Hello',
        }),
      /INTEGRITY_SECRET/,
    );
  } finally {
    envMutable.NODE_ENV = prevEnv;
    if (prevSecret === undefined) {
      delete envMutable.INTEGRITY_SECRET;
    } else {
      envMutable.INTEGRITY_SECRET = prevSecret;
    }
  }
});
