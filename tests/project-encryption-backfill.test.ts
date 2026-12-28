import assert from "node:assert/strict";
import test from "node:test";

process.env.DATA_ENCRYPTION_KEY ??=
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.INTEGRITY_SECRET ??=
  "test-integrity-secret-for-backfill-unit-tests-only-1234567890";

import {
  processLegacySealedDocumentForBackfill,
  processLegacySealedLinkForBackfill,
  processLegacySealedVersionForBackfill,
} from "../src/lib/security/backfill-encryption";
import {
  signBriefVersion,
  signClarificationLink,
  signProjectDocument,
  verifyBriefVersion,
  verifyClarificationLink,
  verifyProjectDocument,
} from "../src/lib/security/integrity";
import {
  ProjectCryptoError,
  decryptBriefVersionFields,
  decryptClarificationLinkFields,
  decryptJsonField,
  decryptProjectDocumentFields,
  encryptBriefVersionFields,
  encryptClarificationLinkFields,
  encryptProjectDocumentFields,
  isEncryptedJsonEnvelope,
  isEncryptedString,
} from "../src/lib/security/project-crypto";

const now = new Date("2026-12-27T12:00:00.000Z");

test("processLegacySealedVersionForBackfill seals unsealed plaintext, skips encrypted, and preserves failing integritySig", () => {
  const snapshot = {
    summary: "MVP portal build",
    deadlineText: "Jan 20",
    budgetText: "$5,000",
    estimatedHoursMin: 20,
    estimatedHoursMax: 30,
    items: [],
  };
  const diff = {
    flippedToConfirmed: [],
    added: [],
    changed: [],
    dropped: [],
  };

  // 1. Unsealed legacy plaintext row -> seal on plaintext + encrypt fields
  const unsealedPlan = processLegacySealedVersionForBackfill({
    id: "ver-unsealed",
    projectId: "proj-1",
    versionNumber: 1,
    sourceType: "initial_analysis",
    snapshotJson: snapshot,
    diffJson: diff,
    integritySig: null,
    createdAt: now,
  });

  assert.ok(unsealedPlan.updates !== null);
  assert.equal(unsealedPlan.sealedMissing, true);
  assert.equal(unsealedPlan.tampered, false);
  assert.ok(typeof unsealedPlan.updates.integritySig === "string");
  assert.equal(isEncryptedJsonEnvelope(unsealedPlan.updates.snapshotJson), true);
  assert.equal(isEncryptedJsonEnvelope(unsealedPlan.updates.diffJson), true);

  const decryptedUnsealed = decryptBriefVersionFields({
    id: "ver-unsealed",
    projectId: "proj-1",
    snapshotJson: unsealedPlan.updates.snapshotJson!,
    diffJson: unsealedPlan.updates.diffJson!,
  });
  assert.equal(
    verifyBriefVersion({
      projectId: "proj-1",
      versionNumber: 1,
      sourceType: "initial_analysis",
      snapshotJson: decryptedUnsealed.snapshotJson,
      diffJson: decryptedUnsealed.diffJson,
      integritySig: unsealedPlan.updates.integritySig!,
    }),
    "verified",
  );

  // 2. Valid sealed legacy plaintext row -> encrypt while preserving seal
  const validSig = signBriefVersion({
    projectId: "proj-1",
    versionNumber: 2,
    sourceType: "client_link_reply",
    snapshotJson: snapshot,
    diffJson: diff,
  });
  const sealedPlan = processLegacySealedVersionForBackfill({
    id: "ver-valid",
    projectId: "proj-1",
    versionNumber: 2,
    sourceType: "client_link_reply",
    snapshotJson: snapshot,
    diffJson: diff,
    integritySig: validSig,
    createdAt: now,
  });
  assert.ok(sealedPlan.updates !== null);
  assert.equal(sealedPlan.sealedMissing, false);
  assert.equal(sealedPlan.tampered, false);
  assert.equal(sealedPlan.updates.integritySig, validSig);

  // 3. Tampered legacy plaintext row -> encrypt fields but DO NOT overwrite integritySig
  const tamperedSig = "deadbeef".repeat(8);
  const tamperedPlan = processLegacySealedVersionForBackfill({
    id: "ver-tampered",
    projectId: "proj-1",
    versionNumber: 3,
    sourceType: "manual_edit",
    snapshotJson: snapshot,
    diffJson: diff,
    integritySig: tamperedSig,
    createdAt: now,
  });
  assert.ok(tamperedPlan.updates !== null);
  assert.equal(tamperedPlan.sealedMissing, false);
  assert.equal(tamperedPlan.tampered, true);
  assert.equal(tamperedPlan.updates.integritySig, tamperedSig);
  assert.equal(isEncryptedJsonEnvelope(tamperedPlan.updates.snapshotJson), true);

  // 4. Already-encrypted row -> idempotent skip
  const encrypted = encryptBriefVersionFields("ver-done", "proj-1", {
    snapshotJson: snapshot,
    diffJson: diff,
  });
  const skippedPlan = processLegacySealedVersionForBackfill({
    id: "ver-done",
    projectId: "proj-1",
    versionNumber: 4,
    sourceType: "manual_edit",
    snapshotJson: encrypted.snapshotJson as typeof snapshot,
    diffJson: encrypted.diffJson as typeof diff,
    integritySig: validSig,
    createdAt: now,
  });
  assert.equal(skippedPlan.updates, null);
  assert.equal(skippedPlan.sealedMissing, false);
  assert.equal(skippedPlan.tampered, false);

  // 5. Already-encrypted v1 row with diffJson === null -> idempotent skip
  const v1Encrypted = encryptBriefVersionFields("ver-v1-done", "proj-1", {
    snapshotJson: snapshot,
    diffJson: null,
  });
  const skippedNullDiffPlan = processLegacySealedVersionForBackfill({
    id: "ver-v1-done",
    projectId: "proj-1",
    versionNumber: 1,
    sourceType: "initial_analysis",
    snapshotJson: v1Encrypted.snapshotJson as typeof snapshot,
    diffJson: null,
    integritySig: validSig,
    createdAt: now,
  });
  assert.equal(skippedNullDiffPlan.updates, null);
  assert.equal(skippedNullDiffPlan.sealedMissing, false);
  assert.equal(skippedNullDiffPlan.tampered, false);

  // 6. Malformed __br_enc envelope with non-string v fails closed
  assert.throws(
    () =>
      decryptJsonField(
        { __br_enc: "v1", v: null } as unknown as Record<string, unknown>,
        "briefready:aad:v1|brief_versions|snapshot_json|ver-bad|proj-1",
      ),
    (err) => err instanceof ProjectCryptoError && err.code === "PROJECT_DECRYPTION_FAILED",
  );
});

test("processLegacySealedLinkForBackfill seals unsealed, preserves tampered sig, and skips encrypted links", () => {
  // 1. Unsealed plaintext link
  const unsealed = processLegacySealedLinkForBackfill({
    id: "link-1",
    projectId: "proj-1",
    token: "tok-backfill-001",
    roundNumber: 1,
    status: "active",
    introMessage: "Please clarify hosting requirements.",
    clientNote: "AWS preferred",
    submittedAt: null,
    activatedAt: null,
    lastRemindedAt: null,
    reminderCount: 0,
    linkType: "clarification",
    documentId: null,
    expiresAt: now,
    integritySig: null,
    createdAt: now,
  });
  assert.ok(unsealed.updates !== null);
  assert.equal(unsealed.sealedMissing, true);
  assert.equal(unsealed.tampered, false);
  assert.equal(isEncryptedString(unsealed.updates.introMessage), true);
  assert.equal(isEncryptedString(unsealed.updates.clientNote), true);

  const dec = decryptClarificationLinkFields({
    id: "link-1",
    projectId: "proj-1",
    introMessage: unsealed.updates.introMessage!,
    clientNote: unsealed.updates.clientNote!,
  });
  assert.equal(
    verifyClarificationLink({
      id: "link-1",
      projectId: "proj-1",
      token: "tok-backfill-001",
      roundNumber: 1,
      introMessage: dec.introMessage,
      integritySig: unsealed.updates.integritySig!,
    }),
    "verified",
  );

  // 2. Tampered plaintext link -> encrypts intro/note without repairing signature
  const tamperedSig = "12345678".repeat(8);
  const tampered = processLegacySealedLinkForBackfill({
    id: "link-2",
    projectId: "proj-1",
    token: "tok-backfill-002",
    roundNumber: 1,
    status: "active",
    introMessage: "Tampered intro",
    clientNote: null,
    submittedAt: null,
    activatedAt: null,
    lastRemindedAt: null,
    reminderCount: 0,
    linkType: "clarification",
    documentId: null,
    expiresAt: now,
    integritySig: tamperedSig,
    createdAt: now,
  });
  assert.ok(tampered.updates !== null);
  assert.equal(tampered.tampered, true);
  assert.equal(tampered.updates.integritySig, tamperedSig);
  assert.equal(isEncryptedString(tampered.updates.introMessage), true);

  // 3. Already-encrypted link -> skip
  const encLink = encryptClarificationLinkFields("link-3", "proj-1", {
    introMessage: "Encrypted intro",
    clientNote: null,
  });
  const skipped = processLegacySealedLinkForBackfill({
    id: "link-3",
    projectId: "proj-1",
    token: "tok-backfill-003",
    roundNumber: 1,
    status: "active",
    introMessage: encLink.introMessage,
    clientNote: encLink.clientNote,
    submittedAt: null,
    activatedAt: null,
    lastRemindedAt: null,
    reminderCount: 0,
    linkType: "clarification",
    documentId: null,
    expiresAt: now,
    integritySig: signClarificationLink({
      id: "link-3",
      projectId: "proj-1",
      token: "tok-backfill-003",
      roundNumber: 1,
      introMessage: "Encrypted intro",
    }),
    createdAt: now,
  });
  assert.equal(skipped.updates, null);
});

test("processLegacySealedDocumentForBackfill seals unsealed, preserves tampered sig, and skips encrypted docs", () => {
  const sections = [
    {
      heading: "Scope",
      body: "Initial deliverable scope baseline.",
      bullets: ["Build API"],
    },
  ];

  const unsealed = processLegacySealedDocumentForBackfill({
    id: "doc-1",
    projectId: "proj-1",
    workspaceId: "ws-1",
    docType: "agreement",
    title: "Master Services Agreement",
    subtitle: "Fixed milestone",
    sectionsJson: sections,
    deliverablesJson: [],
    milestonesJson: [],
    disclaimer: "Review with legal counsel.",
    signatureDataUrl: null,
    signedByName: null,
    signedByRole: null,
    signedAt: null,
    clientSignatureDataUrl: null,
    clientSignedByName: null,
    clientSignedAt: null,
    clientApprovalToken: null,
    isScopeLocked: false,
    integritySig: null,
    createdAt: now,
    updatedAt: now,
  });
  assert.ok(unsealed.updates !== null);
  assert.equal(unsealed.sealedMissing, true);
  assert.equal(unsealed.tampered, false);
  assert.equal(isEncryptedString(unsealed.updates.title), true);
  assert.equal(isEncryptedJsonEnvelope(unsealed.updates.sectionsJson), true);

  const decDoc = decryptProjectDocumentFields({
    id: "doc-1",
    projectId: "proj-1",
    title: unsealed.updates.title!,
    subtitle: unsealed.updates.subtitle!,
    sectionsJson: unsealed.updates.sectionsJson!,
    disclaimer: unsealed.updates.disclaimer!,
  });
  assert.equal(
    verifyProjectDocument({
      workspaceId: "ws-1",
      projectId: "proj-1",
      docType: "agreement",
      title: decDoc.title,
      subtitle: decDoc.subtitle,
      sectionsJson: decDoc.sectionsJson,
      disclaimer: decDoc.disclaimer,
      integritySig: unsealed.updates.integritySig!,
    }),
    "verified",
  );

  // Tampered doc -> still encrypted, sig kept
  const tamperedSig = "abcdef01".repeat(8);
  const tampered = processLegacySealedDocumentForBackfill({
    id: "doc-2",
    projectId: "proj-1",
    workspaceId: "ws-1",
    docType: "proposal",
    title: "Tampered Proposal",
    subtitle: "Sub",
    sectionsJson: sections,
    deliverablesJson: [],
    milestonesJson: [],
    disclaimer: "Disclaimer",
    signatureDataUrl: null,
    signedByName: null,
    signedByRole: null,
    signedAt: null,
    clientSignatureDataUrl: null,
    clientSignedByName: null,
    clientSignedAt: null,
    clientApprovalToken: null,
    isScopeLocked: false,
    integritySig: tamperedSig,
    createdAt: now,
    updatedAt: now,
  });
  assert.ok(tampered.updates !== null);
  assert.equal(tampered.tampered, true);
  assert.equal(tampered.updates.integritySig, tamperedSig);
  assert.equal(isEncryptedString(tampered.updates.title), true);

  // Already encrypted -> skipped
  const encDoc = encryptProjectDocumentFields("doc-3", "proj-1", {
    title: "Locked Proposal",
    subtitle: "Sub",
    sectionsJson: sections,
    disclaimer: "Disclaimer",
  });
  const skipped = processLegacySealedDocumentForBackfill({
    id: "doc-3",
    projectId: "proj-1",
    workspaceId: "ws-1",
    docType: "proposal",
    title: encDoc.title,
    subtitle: encDoc.subtitle,
    sectionsJson: encDoc.sectionsJson as typeof sections,
    deliverablesJson: [],
    milestonesJson: [],
    disclaimer: encDoc.disclaimer,
    signatureDataUrl: null,
    signedByName: null,
    signedByRole: null,
    signedAt: null,
    clientSignatureDataUrl: null,
    clientSignedByName: null,
    clientSignedAt: null,
    clientApprovalToken: null,
    isScopeLocked: false,
    integritySig: signProjectDocument({
      workspaceId: "ws-1",
      projectId: "proj-1",
      docType: "proposal",
      title: "Locked Proposal",
      subtitle: "Sub",
      sectionsJson: sections,
      disclaimer: "Disclaimer",
    }),
    createdAt: now,
    updatedAt: now,
  });
  assert.equal(skipped.updates, null);
});
