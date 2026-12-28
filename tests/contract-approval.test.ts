import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDefaultDeliverablesFromBrief,
  buildDefaultMilestonesFromProject,
} from '../src/lib/contracts/contract-helpers';
import {
  computeSignatureDigest,
  signProjectDocument,
  verifyProjectDocument,
} from '../src/lib/security/integrity';

test('buildDefaultDeliverablesFromBrief and buildDefaultMilestonesFromProject generate structured contract items', () => {
  const deliverables = buildDefaultDeliverablesFromBrief(
    [
      {
        id: 'item-1',
        category: 'deliverable',
        label: 'Checkout Page',
        value: 'Mobile LCP under 2.2s',
        status: 'confirmed',
      },
      {
        id: 'item-2',
        category: 'budget',
        label: 'Budget',
        value: '$1,200',
        status: 'confirmed',
      },
    ],
    'Kuro Gear Store',
  );

  assert.equal(deliverables.length, 1);
  assert.equal(deliverables[0]?.included, true);
  assert.match(deliverables[0]?.title ?? '', /Checkout Page/);

  const milestones = buildDefaultMilestonesFromProject({
    budgetText: '$1,200 fixed',
    deadlineText: 'Jan 12',
  });
  assert.equal(milestones.length, 2);
  assert.equal(milestones[0]?.amountLabel, '$600');
  assert.equal(milestones[1]?.amountLabel, '$600');
  assert.match(milestones[1]?.dueTrigger ?? '', /Jan 12/);
});

test('signProjectDocument seals deliverables, milestones, dual signatures, and lock state against tampering', () => {
  const deliverablesJson = [
    { id: 'd1', title: 'Landing page build', included: true },
  ];
  const milestonesJson = [
    { id: 'm1', title: 'Deposit', dueTrigger: 'On sign-off', amountLabel: '$500' },
  ];
  const clientSig = 'data:image/png;base64,CLIENTMOCK';
  const freelancerSig = 'data:image/png;base64,FREELANCERMOCK';
  const sig = signProjectDocument({
    workspaceId: 'ws-1',
    projectId: 'proj-1',
    docType: 'agreement',
    title: 'Scope Contract',
    subtitle: 'Fixed fee',
    sectionsJson: [{ heading: 'Scope', body: 'Details' }],
    deliverablesJson,
    milestonesJson,
    disclaimer: null,
    signedByName: 'Prince',
    signedByRole: 'Freelancer',
    signedAtIso: '2026-12-28T10:00:00.000Z',
    signatureHash: computeSignatureDigest(freelancerSig),
    clientSignedByName: 'Marcus Chen',
    clientSignedAtIso: '2026-12-28T12:00:00.000Z',
    clientSignatureHash: computeSignatureDigest(clientSig),
    isScopeLocked: true,
  });

  assert.equal(
    verifyProjectDocument({
      workspaceId: 'ws-1',
      projectId: 'proj-1',
      docType: 'agreement',
      title: 'Scope Contract',
      subtitle: 'Fixed fee',
      sectionsJson: [{ heading: 'Scope', body: 'Details' }],
      deliverablesJson,
      milestonesJson,
      disclaimer: null,
      signedByName: 'Prince',
      signedByRole: 'Freelancer',
      signedAtIso: '2026-12-28T10:00:00.000Z',
      signatureHash: computeSignatureDigest(freelancerSig),
      clientSignedByName: 'Marcus Chen',
      clientSignedAtIso: '2026-12-28T12:00:00.000Z',
      clientSignatureHash: computeSignatureDigest(clientSig),
      isScopeLocked: true,
      integritySig: sig,
    }),
    'verified',
  );

  // Tampering a milestone amount invalidates the contract seal
  assert.equal(
    verifyProjectDocument({
      workspaceId: 'ws-1',
      projectId: 'proj-1',
      docType: 'agreement',
      title: 'Scope Contract',
      subtitle: 'Fixed fee',
      sectionsJson: [{ heading: 'Scope', body: 'Details' }],
      deliverablesJson,
      milestonesJson: [
        { id: 'm1', title: 'Deposit', dueTrigger: 'On sign-off', amountLabel: '$900' },
      ],
      disclaimer: null,
      signedByName: 'Prince',
      signedByRole: 'Freelancer',
      signedAtIso: '2026-12-28T10:00:00.000Z',
      signatureHash: computeSignatureDigest(freelancerSig),
      clientSignedByName: 'Marcus Chen',
      clientSignedAtIso: '2026-12-28T12:00:00.000Z',
      clientSignatureHash: computeSignatureDigest(clientSig),
      isScopeLocked: true,
      integritySig: sig,
    }),
    'tampered',
  );
});
