import assert from 'node:assert/strict';
import test from 'node:test';

const TEST_HEX_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('encrypt/decrypt codecs round-trip all 7 project pipeline tables cleanly', async () => {
  process.env.DATA_ENCRYPTION_KEY = TEST_HEX_KEY;
  const cryptoMod = await import('../src/lib/security/project-crypto');

  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const projectId = '22222222-2222-4222-8222-222222222222';
  const linkId = '33333333-3333-4333-8333-333333333333';

  // 1. projects
  const plainProject = {
    id: projectId,
    workspaceId,
    title: 'Multi-Vendor Marketplace Rebuild',
    clientName: 'Aarav Mehta',
    rawMessage: 'Build an Airbnb-style portal ASAP for $400.',
    summary: 'High-risk request missing deadline and clear budget.',
    deadlineText: 'To be confirmed',
    budgetText: '~$400 (conflict)',
  };
  const encProject = cryptoMod.encryptProjectFields(
    projectId,
    workspaceId,
    plainProject,
  );
  assert.ok(cryptoMod.isEncryptedString(encProject.title));
  assert.ok(cryptoMod.isEncryptedString(encProject.clientName));
  assert.ok(cryptoMod.isEncryptedString(encProject.rawMessage));
  assert.ok(!encProject.rawMessage.includes('Airbnb'));
  assert.deepEqual(cryptoMod.decryptProjectRow(encProject), plainProject);

  // Also test nullable summary === null and empty string ""
  const nullSummaryEnc = cryptoMod.encryptProjectFields(projectId, workspaceId, {
    summary: null,
    title: '',
  });
  assert.equal(nullSummaryEnc.summary, null);
  assert.ok(cryptoMod.isEncryptedString(nullSummaryEnc.title));
  assert.deepEqual(
    cryptoMod.decryptProjectFields({ id: projectId, workspaceId, ...nullSummaryEnc }),
    { id: projectId, workspaceId, summary: null, title: '' },
  );

  // 2. brief_items
  const itemId = '44444444-4444-4444-8444-444444444444';
  const plainItem = {
    id: itemId,
    projectId,
    label: 'Payment Gateway',
    value: 'Stripe Connect onboarding',
    verbatimQuote: null,
  };
  const encItem = cryptoMod.encryptBriefItemFields(
    itemId,
    projectId,
    plainItem,
  );
  assert.ok(cryptoMod.isEncryptedString(encItem.label));
  assert.ok(cryptoMod.isEncryptedString(encItem.value));
  assert.equal(encItem.verbatimQuote, null);
  assert.deepEqual(cryptoMod.decryptBriefItemRow(encItem), plainItem);

  // 3. brief_versions (populated diffJson + null diffJson)
  const verId = '55555555-5555-4555-8555-555555555555';
  const snapshot = {
    summary: 'Locked scope',
    deadlineText: 'March 20, 2027',
    budgetText: '$3,500',
    estimatedHoursMin: 20,
    estimatedHoursMax: 28,
    items: [
      {
        id: itemId,
        category: 'deliverable',
        fieldKey: 'payments',
        label: 'Payment Gateway',
        value: 'Stripe',
        status: 'confirmed' as const,
        verbatimQuote: 'use Stripe',
      },
    ],
  };
  const diff = {
    flippedToConfirmed: [
      {
        itemId,
        label: 'Budget',
        previousValue: 'TBD',
        newValue: '$3,500',
      },
    ],
    added: [],
    changed: [],
    dropped: [],
  };
  const encVer = {
    id: verId,
    projectId,
    ...cryptoMod.encryptBriefVersionFields(verId, projectId, {
      snapshotJson: snapshot,
      diffJson: diff,
    }),
  };
  assert.ok(cryptoMod.isEncryptedJsonEnvelope(encVer.snapshotJson));
  assert.ok(cryptoMod.isEncryptedJsonEnvelope(encVer.diffJson));
  assert.deepEqual(cryptoMod.decryptBriefVersionRow(encVer), {
    id: verId,
    projectId,
    snapshotJson: snapshot,
    diffJson: diff,
  });

  const encVerNullDiff = {
    id: verId,
    projectId,
    ...cryptoMod.encryptBriefVersionFields(verId, projectId, {
      snapshotJson: snapshot,
      diffJson: null,
    }),
  };
  assert.equal(encVerNullDiff.diffJson, null);
  assert.deepEqual(cryptoMod.decryptBriefVersionRow(encVerNullDiff).diffJson, null);

  // 4. clarification_links & 5. clarification_questions
  const encLink = {
    id: linkId,
    projectId,
    ...cryptoMod.encryptClarificationLinkFields(linkId, projectId, {
      introMessage: 'Hi Aarav, please confirm deadline.',
      clientNote: 'Confidential launch note',
    }),
  };
  assert.ok(cryptoMod.isEncryptedString(encLink.introMessage));
  assert.ok(cryptoMod.isEncryptedString(encLink.clientNote));
  assert.deepEqual(cryptoMod.decryptClarificationLinkRow(encLink), {
    id: linkId,
    projectId,
    introMessage: 'Hi Aarav, please confirm deadline.',
    clientNote: 'Confidential launch note',
  });

  const qId = '66666666-6666-4666-8666-666666666666';
  const encQ = {
    id: qId,
    linkId,
    ...cryptoMod.encryptClarificationQuestionFields(qId, linkId, {
      questionText: 'What is your firm go-live date?',
      whyItMatters: 'Avoids weekend crunch.',
      answerText: 'March 20, 2027 works cleanly.',
    }),
  };
  assert.ok(cryptoMod.isEncryptedString(encQ.questionText));
  assert.ok(cryptoMod.isEncryptedString(encQ.whyItMatters));
  assert.ok(cryptoMod.isEncryptedString(encQ.answerText));
  assert.deepEqual(cryptoMod.decryptClarificationQuestionRow(encQ), {
    id: qId,
    linkId,
    questionText: 'What is your firm go-live date?',
    whyItMatters: 'Avoids weekend crunch.',
    answerText: 'March 20, 2027 works cleanly.',
  });

  // 6. project_messages & 7. project_documents
  const msgId = '77777777-7777-4777-8777-777777777777';
  const metadata = {
    providerUsed: 'gemini',
    artifact: { type: 'client_message', title: 'Draft', body: 'Hello!' },
  };
  const encMsg = {
    id: msgId,
    projectId,
    ...cryptoMod.encryptProjectMessageFields(msgId, projectId, {
      content: 'Could we ship by next Friday?',
      metadataJson: metadata,
    }),
  };
  assert.ok(cryptoMod.isEncryptedString(encMsg.content));
  assert.ok(cryptoMod.isEncryptedJsonEnvelope(encMsg.metadataJson));
  assert.deepEqual(cryptoMod.decryptProjectMessageRow(encMsg), {
    id: msgId,
    projectId,
    content: 'Could we ship by next Friday?',
    metadataJson: metadata,
  });

  const docId = '88888888-8888-4888-8888-888888888888';
  const sections = [
    { heading: 'Scope', body: 'Full marketplace build', bullets: ['Auth', 'Stripe'] },
  ];
  const encDoc = {
    id: docId,
    projectId,
    ...cryptoMod.encryptProjectDocumentFields(docId, projectId, {
      title: 'Scope Agreement',
      subtitle: 'Prepared for Aarav',
      sectionsJson: sections,
      disclaimer: 'Review before signing.',
    }),
  };
  assert.ok(cryptoMod.isEncryptedString(encDoc.title));
  assert.ok(cryptoMod.isEncryptedJsonEnvelope(encDoc.sectionsJson));
  assert.deepEqual(cryptoMod.decryptProjectDocumentRow(encDoc), {
    id: docId,
    projectId,
    title: 'Scope Agreement',
    subtitle: 'Prepared for Aarav',
    sectionsJson: sections,
    disclaimer: 'Review before signing.',
  });
});

test('AAD binding prevents swapping ciphertext across rows, columns, or parent scopes and catches tampering', async () => {
  process.env.DATA_ENCRYPTION_KEY = TEST_HEX_KEY;
  const {
    ProjectCryptoError,
    encryptProjectFields,
    decryptProjectFields,
    decryptJsonField,
    encryptJsonField,
  } = await import('../src/lib/security/project-crypto');

  const wsA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const wsB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const proj1 = '11111111-1111-4111-8111-111111111111';
  const proj2 = '22222222-2222-4222-8222-222222222222';

  const enc1 = encryptProjectFields(proj1, wsA, {
    title: 'Confidential Client Alpha',
    summary: 'NDA secret summary',
  });

  // Wrong workspaceId
  assert.throws(
    () =>
      decryptProjectFields({
        id: proj1,
        workspaceId: wsB,
        title: enc1.title,
      }),
    (err: unknown) =>
      err instanceof ProjectCryptoError &&
      err.code === 'PROJECT_DECRYPTION_FAILED',
  );

  // Wrong projectId
  assert.throws(
    () =>
      decryptProjectFields({
        id: proj2,
        workspaceId: wsA,
        title: enc1.title,
      }),
    (err: unknown) =>
      err instanceof ProjectCryptoError &&
      err.code === 'PROJECT_DECRYPTION_FAILED',
  );

  // Column swap (summary ciphertext placed into title column)
  assert.throws(
    () =>
      decryptProjectFields({
        id: proj1,
        workspaceId: wsA,
        title: enc1.summary as string,
      }),
    (err: unknown) =>
      err instanceof ProjectCryptoError &&
      err.code === 'PROJECT_DECRYPTION_FAILED',
  );

  // Tampered auth tag & ciphertext first chars
  const tagTampered = enc1.title!.split(':');
  tagTampered[3] = `${tagTampered[3].startsWith('A') ? 'B' : 'A'}${tagTampered[3].slice(1)}`;
  assert.throws(
    () =>
      decryptProjectFields({
        id: proj1,
        workspaceId: wsA,
        title: tagTampered.join(':'),
      }),
    (err: unknown) =>
      err instanceof ProjectCryptoError &&
      err.code === 'PROJECT_DECRYPTION_FAILED',
  );

  const ctTampered = enc1.title!.split(':');
  ctTampered[4] = `${ctTampered[4].startsWith('A') ? 'B' : 'A'}${ctTampered[4].slice(1)}`;
  assert.throws(
    () =>
      decryptProjectFields({
        id: proj1,
        workspaceId: wsA,
        title: ctTampered.join(':'),
      }),
    (err: unknown) =>
      err instanceof ProjectCryptoError &&
      err.code === 'PROJECT_DECRYPTION_FAILED',
  );

  // Invalid JSON envelope payload
  const env = encryptJsonField({ a: 1 }, 'briefready:aad:v1|t|c|r|s');
  assert.deepEqual(decryptJsonField(env, 'briefready:aad:v1|t|c|r|s'), { a: 1 });
  assert.throws(
    () =>
      decryptJsonField(
        { __br_enc: 'v1', v: 'not-encrypted-string' },
        'briefready:aad:v1|t|c|r|s',
      ),
    (err: unknown) =>
      err instanceof ProjectCryptoError &&
      err.code === 'PROJECT_DECRYPTION_FAILED',
  );
});

test('double encryption is rejected cleanly, legacy plaintext passes through, and prod missing/short keys fail closed', async () => {
  process.env.DATA_ENCRYPTION_KEY = TEST_HEX_KEY;
  const {
    ProjectCryptoError,
    encryptProjectFields,
    decryptProjectFields,
    encryptBriefVersionFields,
  } = await import('../src/lib/security/project-crypto');

  const ws = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const id = '11111111-1111-4111-8111-111111111111';

  const enc = encryptProjectFields(id, ws, { title: 'Hello' });
  assert.throws(
    () => encryptProjectFields(id, ws, { title: enc.title }),
    (err: unknown) =>
      err instanceof ProjectCryptoError &&
      err.code === 'PROJECT_ENCRYPTION_INVALID_INPUT',
  );

  const encVer = encryptBriefVersionFields(id, id, {
    diffJson: { flippedToConfirmed: [], added: [], changed: [], dropped: [] },
  });
  assert.throws(
    () =>
      encryptBriefVersionFields(id, id, {
        diffJson: encVer.diffJson,
      }),
    (err: unknown) =>
      err instanceof ProjectCryptoError &&
      err.code === 'PROJECT_ENCRYPTION_INVALID_INPUT',
  );

  // Legacy plaintext & partial projection without optional columns
  const partialDecrypted = decryptProjectFields({
    id,
    workspaceId: ws,
    title: 'Legacy Unencrypted Title',
  });
  assert.deepEqual(partialDecrypted, {
    id,
    workspaceId: ws,
    title: 'Legacy Unencrypted Title',
  });

  // Base64 32-byte key support & production fail-closed checks
  const prevNodeEnv = process.env.NODE_ENV;
  const prevKey = process.env.DATA_ENCRYPTION_KEY;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.DATA_ENCRYPTION_KEY;
    assert.throws(
      () => encryptProjectFields(id, ws, { title: 'Fail closed' }),
      (err: unknown) =>
        err instanceof ProjectCryptoError &&
        err.code === 'DATA_ENCRYPTION_KEY_MISSING',
    );

    process.env.DATA_ENCRYPTION_KEY = 'too-short-secret';
    assert.throws(
      () => encryptProjectFields(id, ws, { title: 'Fail short' }),
      (err: unknown) =>
        err instanceof ProjectCryptoError &&
        err.code === 'DATA_ENCRYPTION_KEY_MISSING',
    );

    // Base64 32-byte key works cleanly
    process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    const b64Enc = encryptProjectFields(id, ws, { title: 'Base64 secret works' });
    assert.equal(
      decryptProjectFields({ id, workspaceId: ws, title: b64Enc.title }).title,
      'Base64 secret works',
    );

    // Arbitrary user text starting with "enc:v1:" is NOT rejected as ciphertext
    const literalPrefixed = encryptProjectFields(id, ws, {
      title: 'enc:v1:user-note-example',
    });
    assert.equal(
      decryptProjectFields({ id, workspaceId: ws, title: literalPrefixed.title })
        .title,
      'enc:v1:user-note-example',
    );
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    process.env.DATA_ENCRYPTION_KEY = prevKey;
  }
});
