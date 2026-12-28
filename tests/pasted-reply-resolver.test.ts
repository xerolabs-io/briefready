import assert from 'node:assert/strict';
import test from 'node:test';

test('encryptWorkerJobPayload and decryptWorkerJobPayload bind AAD and detect tampering', async () => {
  process.env.DATA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const { encryptWorkerJobPayload, decryptWorkerJobPayload } = await import(
    '../src/lib/security/project-crypto'
  );

  const jobId = '01944000-0000-7000-8000-000000000201';
  const projectId = '01944000-0000-7000-8000-000000000301';

  const rawPayload = {
    sourceType: 'pasted_reply',
    channel: 'whatsapp',
    pastedReplyText: 'Approved budget is $2,400 fixed and launch target is Feb 20, 2027.',
    markLinkSubmitted: false,
  };

  const encrypted = encryptWorkerJobPayload(jobId, projectId, rawPayload);
  assert.notEqual(JSON.stringify(encrypted).includes('$2,400'), true);
  assert.deepEqual(decryptWorkerJobPayload(jobId, projectId, encrypted), rawPayload);

  // Swapping projectId AAD must reject decryption
  assert.throws(() =>
    decryptWorkerJobPayload(jobId, '01944000-0000-7000-8000-000000000999', encrypted),
  );

  // Legacy plaintext object still passes through cleanly
  assert.deepEqual(
    decryptWorkerJobPayload(jobId, projectId, { roundNumber: 1 }),
    { roundNumber: 1 },
  );
});

test('resolveClientReply in pasted_reply mode confirms concrete deadline/budget and unblocks tasks without AI keys', async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  const { resolveClientReply } = await import('../src/lib/analyzer/resolve-reply');

  const out = await resolveClientReply({
    mode: 'pasted_reply',
    projectTitle: 'Company Website Refresh',
    clientName: 'Rohan Kapoor',
    roundNumber: 1,
    rawMessage: 'Need a modern startup site ASAP, budget tight.',
    currentSummary: 'Company website refresh awaiting timeline and budget.',
    currentDeadlineText: 'To be confirmed',
    currentBudgetText: 'To be confirmed',
    clientNote:
      'Hi! Confirmed launch target is Feb 20, 2027 and approved budget is $2,400 fixed. We will share copy this week.',
    items: [
      {
        id: 'item-deadline',
        category: 'missing_info',
        fieldKey: 'deadline',
        label: 'Target Deadline',
        value: 'To be confirmed',
        status: 'missing',
        isLockedByFreelancer: false,
      },
      {
        id: 'item-budget',
        category: 'constraint',
        fieldKey: 'budget',
        label: 'Project Budget',
        value: 'To be confirmed',
        status: 'missing',
        isLockedByFreelancer: false,
      },
    ],
    questions: [],
    tasks: [
      {
        id: 'task-1',
        briefItemId: 'item-deadline',
        title: 'Finalize milestone schedule',
        status: 'blocked_waiting_on_client',
        estimatedHours: 2,
      },
    ],
  });

  assert.equal(out.providerUsed, 'fallback');
  assert.ok(out.deadlineText && out.deadlineText.includes('Feb 20, 2027'));
  assert.ok(out.budgetText && out.budgetText.includes('$2,400'));
  assert.ok(
    out.itemUpdates.some(
      (u) => u.itemId === 'item-deadline' && u.newStatus === 'confirmed',
    ),
  );
  assert.ok(
    out.itemUpdates.some(
      (u) => u.itemId === 'item-budget' && u.newStatus === 'confirmed',
    ),
  );
  assert.ok(
    out.taskUpdates.some(
      (t) => t.taskId === 'task-1' && t.newStatus === 'ready_to_start',
    ),
  );
});

test('resolveClientReply in pasted_reply mode handles partial batch replies and preserves vague guard', async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  const { resolveClientReply } = await import('../src/lib/analyzer/resolve-reply');

  const partial = await resolveClientReply({
    mode: 'pasted_reply',
    projectTitle: 'Marketplace MVP',
    clientName: 'Maya Lin',
    roundNumber: 1,
    rawMessage: 'Need an app ASAP.',
    currentSummary: 'Marketplace MVP.',
    currentDeadlineText: 'To be confirmed',
    currentBudgetText: 'To be confirmed',
    clientNote: 'On timeline: target launch date is March 15, 2027.',
    items: [
      {
        id: 'item-deadline',
        category: 'missing_info',
        fieldKey: 'deadline',
        label: 'Target Deadline',
        value: 'To be confirmed',
        status: 'missing',
        isLockedByFreelancer: false,
      },
      {
        id: 'item-budget',
        category: 'constraint',
        fieldKey: 'budget',
        label: 'Budget',
        value: 'To be confirmed',
        status: 'missing',
        isLockedByFreelancer: false,
      },
    ],
    questions: [
      {
        id: 'q-deadline',
        briefItemId: 'item-deadline',
        priorityOrder: 1,
        questionText: 'What is your exact launch deadline?',
        whyItMatters: 'Sets sprint plan',
        answerText: '',
      },
      {
        id: 'q-budget',
        briefItemId: 'item-budget',
        priorityOrder: 2,
        questionText: 'What is your approved budget?',
        whyItMatters: 'Confirms scope',
        answerText: '',
      },
    ],
    tasks: [],
  });

  const q1 = partial.questionEvaluations.find((q) => q.questionId === 'q-deadline');
  const q2 = partial.questionEvaluations.find((q) => q.questionId === 'q-budget');
  assert.equal(q1?.answerClarity, 'confirmed');
  assert.ok(q1?.extractedAnswer && q1.extractedAnswer.includes('March 15, 2027'));
  // Unmentioned question stays pending ('not_addressed'), not forced 'still_unclear'
  assert.equal(q2?.answerClarity, 'not_addressed');

  // Vague reply must NOT promote timeline or budget to confirmed
  const vague = await resolveClientReply({
    mode: 'pasted_reply',
    projectTitle: 'Marketplace MVP',
    clientName: 'Maya Lin',
    roundNumber: 1,
    rawMessage: 'Need an app ASAP.',
    currentSummary: 'Marketplace MVP.',
    currentDeadlineText: 'To be confirmed',
    currentBudgetText: 'To be confirmed',
    clientNote: 'Need it ASAP please, budget is flexible TBD.',
    items: [
      {
        id: 'item-deadline',
        category: 'missing_info',
        fieldKey: 'deadline',
        label: 'Target Deadline',
        value: 'To be confirmed',
        status: 'missing',
        isLockedByFreelancer: false,
      },
    ],
    questions: [],
    tasks: [],
  });

  assert.equal(vague.deadlineText, null);
  assert.equal(vague.budgetText, null);
  assert.equal(
    vague.itemUpdates.some((u) => u.newStatus === 'confirmed'),
    false,
  );
});
