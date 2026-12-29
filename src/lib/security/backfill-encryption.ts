import { asc, eq } from 'drizzle-orm';
import { getDb, type DbClient } from '@/db';
import {
  briefItems,
  briefVersions,
  clarificationLinks,
  clarificationQuestions,
  projectDocuments,
  projectMessages,
  projects,
  type BriefDiff,
  type BriefSnapshot,
  type BriefVersion,
  type ClarificationLink,
  type DocumentSection,
  type ProjectDocument,
} from '@/db/schema';
import {
  computeSignatureDigest,
  signBriefVersion,
  signClarificationLink,
  signProjectDocument,
  verifyBriefVersion,
  verifyClarificationLink,
  verifyProjectDocument,
  type IntegrityStatus,
} from '@/lib/security/integrity';
import {
  decryptBriefItemFields,
  decryptBriefVersionFields,
  decryptClarificationLinkFields,
  decryptClarificationQuestionFields,
  decryptProjectDocumentFields,
  decryptProjectFields,
  decryptProjectMessageFields,
  encryptBriefItemFields,
  encryptBriefVersionFields,
  encryptClarificationLinkFields,
  encryptClarificationQuestionFields,
  encryptProjectDocumentFields,
  encryptProjectFields,
  encryptProjectMessageFields,
  isEncryptedJsonEnvelope,
  isEncryptedString,
} from '@/lib/security/project-crypto';

export interface BackfillEncryptionResult {
  encrypted: {
    projects: number;
    briefItems: number;
    briefVersions: number;
    clarificationLinks: number;
    clarificationQuestions: number;
    projectMessages: number;
    projectDocuments: number;
  };
  sealedMissing: number;
  tamperedRecords: Array<{
    table: 'brief_versions' | 'clarification_links' | 'project_documents';
    id: string;
  }>;
}

export interface SealedBackfillPlan<TUpdate> {
  updates: TUpdate | null;
  sealedMissing: boolean;
  tampered: boolean;
}

function allNullableStringsEncrypted(values: Array<string | null | undefined>): boolean {
  return values.every((v) => v === null || v === undefined || isEncryptedString(v));
}

function resolveSealTransition(
  existingSig: string | null,
  signPlaintext: () => string,
  verifyPlaintext: (sig: string) => IntegrityStatus,
): { integritySig: string; sealedMissing: boolean; tampered: boolean } {
  if (!existingSig) {
    return {
      integritySig: signPlaintext(),
      sealedMissing: true,
      tampered: false,
    };
  }

  const status = verifyPlaintext(existingSig);
  if (status === 'verified') {
    return {
      integritySig: existingSig,
      sealedMissing: false,
      tampered: false,
    };
  }

  // Never overwrite or re-sign an existing non-null signature that fails verification.
  return {
    integritySig: existingSig,
    sealedMissing: false,
    tampered: true,
  };
}

export function processLegacySealedVersionForBackfill(
  row: BriefVersion,
): SealedBackfillPlan<Partial<typeof briefVersions.$inferInsert>> {
  const snapshotEncrypted = isEncryptedJsonEnvelope(row.snapshotJson);
  const diffEncrypted =
    row.diffJson === null || isEncryptedJsonEnvelope(row.diffJson);

  if (snapshotEncrypted && diffEncrypted) {
    return { updates: null, sealedMissing: false, tampered: false };
  }

  const plain = decryptBriefVersionFields({
    id: row.id,
    projectId: row.projectId,
    snapshotJson: row.snapshotJson,
    diffJson: row.diffJson,
  });

  const seal = resolveSealTransition(
    row.integritySig,
    () =>
      signBriefVersion({
        projectId: row.projectId,
        versionNumber: row.versionNumber,
        sourceType: row.sourceType,
        snapshotJson: plain.snapshotJson,
        diffJson: plain.diffJson,
      }),
    (sig) =>
      verifyBriefVersion({
        projectId: row.projectId,
        versionNumber: row.versionNumber,
        sourceType: row.sourceType,
        snapshotJson: plain.snapshotJson,
        diffJson: plain.diffJson,
        integritySig: sig,
      }),
  );

  const enc = encryptBriefVersionFields(row.id, row.projectId, {
    snapshotJson: plain.snapshotJson,
    diffJson: plain.diffJson,
  });

  return {
    updates: {
      snapshotJson: enc.snapshotJson as BriefSnapshot,
      diffJson: enc.diffJson as BriefDiff,
      integritySig: seal.integritySig,
    },
    sealedMissing: seal.sealedMissing,
    tampered: seal.tampered,
  };
}

export function processLegacySealedLinkForBackfill(
  row: ClarificationLink,
): SealedBackfillPlan<Partial<typeof clarificationLinks.$inferInsert>> {
  if (allNullableStringsEncrypted([row.introMessage, row.clientNote])) {
    return { updates: null, sealedMissing: false, tampered: false };
  }

  const plain = decryptClarificationLinkFields({
    id: row.id,
    projectId: row.projectId,
    introMessage: row.introMessage,
    clientNote: row.clientNote,
  });

  const seal = resolveSealTransition(
    row.integritySig,
    () =>
      signClarificationLink({
        id: row.id,
        projectId: row.projectId,
        token: row.token,
        roundNumber: row.roundNumber,
        introMessage: plain.introMessage,
      }),
    (sig) =>
      verifyClarificationLink({
        id: row.id,
        projectId: row.projectId,
        token: row.token,
        roundNumber: row.roundNumber,
        introMessage: plain.introMessage,
        integritySig: sig,
      }),
  );

  const enc = encryptClarificationLinkFields(row.id, row.projectId, {
    introMessage: plain.introMessage,
    clientNote: plain.clientNote,
  });

  return {
    updates: {
      introMessage: enc.introMessage,
      clientNote: enc.clientNote,
      integritySig: seal.integritySig,
    },
    sealedMissing: seal.sealedMissing,
    tampered: seal.tampered,
  };
}

export function processLegacySealedDocumentForBackfill(
  row: ProjectDocument,
): SealedBackfillPlan<Partial<typeof projectDocuments.$inferInsert>> {
  const deliverables = Array.isArray(row.deliverablesJson)
    ? row.deliverablesJson
    : [];
  const milestones = Array.isArray(row.milestonesJson)
    ? row.milestonesJson
    : [];
  const deliverablesEncrypted =
    deliverables.length === 0 || isEncryptedJsonEnvelope(row.deliverablesJson);
  const milestonesEncrypted =
    milestones.length === 0 || isEncryptedJsonEnvelope(row.milestonesJson);

  if (
    allNullableStringsEncrypted([
      row.title,
      row.subtitle,
      row.disclaimer,
      row.signatureDataUrl,
      row.signedByName,
      row.signedByRole,
      row.clientSignatureDataUrl,
      row.clientSignedByName,
    ]) &&
    isEncryptedJsonEnvelope(row.sectionsJson) &&
    deliverablesEncrypted &&
    milestonesEncrypted
  ) {
    return { updates: null, sealedMissing: false, tampered: false };
  }

  const plain = decryptProjectDocumentFields({
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    subtitle: row.subtitle,
    sectionsJson: row.sectionsJson,
    deliverablesJson: row.deliverablesJson,
    milestonesJson: row.milestonesJson,
    disclaimer: row.disclaimer,
    signatureDataUrl: row.signatureDataUrl,
    signedByName: row.signedByName,
    signedByRole: row.signedByRole,
    clientSignatureDataUrl: row.clientSignatureDataUrl,
    clientSignedByName: row.clientSignedByName,
  });

  const plainDeliverables = Array.isArray(plain.deliverablesJson)
    ? plain.deliverablesJson
    : [];
  const plainMilestones = Array.isArray(plain.milestonesJson)
    ? plain.milestonesJson
    : [];
  const signedAtIso = row.signedAt
    ? row.signedAt instanceof Date
      ? row.signedAt.toISOString()
      : new Date(row.signedAt).toISOString()
    : null;
  const clientSignedAtIso = row.clientSignedAt
    ? row.clientSignedAt instanceof Date
      ? row.clientSignedAt.toISOString()
      : new Date(row.clientSignedAt).toISOString()
    : null;
  const signatureHash = signedAtIso
    ? computeSignatureDigest(plain.signatureDataUrl)
    : null;
  const clientSignatureHash = clientSignedAtIso
    ? computeSignatureDigest(plain.clientSignatureDataUrl)
    : null;

  const seal = resolveSealTransition(
    row.integritySig,
    () =>
      signProjectDocument({
        workspaceId: row.workspaceId,
        projectId: row.projectId,
        docType: row.docType,
        title: plain.title,
        subtitle: plain.subtitle,
        sectionsJson: plain.sectionsJson,
        deliverablesJson: plainDeliverables,
        milestonesJson: plainMilestones,
        disclaimer: plain.disclaimer,
        signedByName: plain.signedByName ?? null,
        signedByRole: plain.signedByRole ?? null,
        signedAtIso,
        signatureHash,
        clientSignedByName: plain.clientSignedByName ?? null,
        clientSignedAtIso,
        clientSignatureHash,
        isScopeLocked: Boolean(row.isScopeLocked),
      }),
    (sig) =>
      verifyProjectDocument({
        workspaceId: row.workspaceId,
        projectId: row.projectId,
        docType: row.docType,
        title: plain.title,
        subtitle: plain.subtitle,
        sectionsJson: plain.sectionsJson,
        deliverablesJson: plainDeliverables,
        milestonesJson: plainMilestones,
        disclaimer: plain.disclaimer,
        signedByName: plain.signedByName ?? null,
        signedByRole: plain.signedByRole ?? null,
        signedAtIso,
        signatureHash,
        clientSignedByName: plain.clientSignedByName ?? null,
        clientSignedAtIso,
        clientSignatureHash,
        isScopeLocked: Boolean(row.isScopeLocked),
        integritySig: sig,
      }),
  );

  const enc = encryptProjectDocumentFields(row.id, row.projectId, {
    title: plain.title,
    subtitle: plain.subtitle,
    sectionsJson: plain.sectionsJson,
    deliverablesJson: plainDeliverables,
    milestonesJson: plainMilestones,
    disclaimer: plain.disclaimer,
    signatureDataUrl: plain.signatureDataUrl,
    signedByName: plain.signedByName,
    signedByRole: plain.signedByRole,
    clientSignatureDataUrl: plain.clientSignatureDataUrl,
    clientSignedByName: plain.clientSignedByName,
  });

  return {
    updates: {
      title: enc.title,
      subtitle: enc.subtitle,
      sectionsJson: enc.sectionsJson as DocumentSection[],
      deliverablesJson: enc.deliverablesJson as typeof row.deliverablesJson,
      milestonesJson: enc.milestonesJson as typeof row.milestonesJson,
      disclaimer: enc.disclaimer,
      signatureDataUrl: enc.signatureDataUrl,
      signedByName: enc.signedByName,
      signedByRole: enc.signedByRole,
      clientSignatureDataUrl: enc.clientSignatureDataUrl,
      clientSignedByName: enc.clientSignedByName,
      integritySig: seal.integritySig,
    },
    sealedMissing: seal.sealedMissing,
    tampered: seal.tampered,
  };
}

/**
 * Idempotently encrypts any remaining plaintext rows across the 7 project pipeline
 * tables in bounded batches, computing missing HMAC integrity seals before
 * encryption and preserving existing invalid signatures intact for auditing.
 */
export async function backfillProjectEncryption(
  executor?: DbClient,
  opts?: { batchSize?: number },
): Promise<BackfillEncryptionResult> {
  const db = executor ?? getDb();
  const batchSize = Math.max(1, Math.min(500, opts?.batchSize ?? 100));

  const result: BackfillEncryptionResult = {
    encrypted: {
      projects: 0,
      briefItems: 0,
      briefVersions: 0,
      clarificationLinks: 0,
      clarificationQuestions: 0,
      projectMessages: 0,
      projectDocuments: 0,
    },
    sealedMissing: 0,
    tamperedRecords: [],
  };

  async function runPaged<TRow>(
    fetchPage: (offset: number, limit: number) => Promise<TRow[]>,
    processBatch: (rows: TRow[]) => Promise<void>,
  ): Promise<void> {
    let offset = 0;
    while (true) {
      const batch = await fetchPage(offset, batchSize);
      if (batch.length === 0) break;
      await processBatch(batch);
      if (batch.length < batchSize) break;
      offset += batch.length;
    }
  }

  await runPaged(
    (offset, limit) =>
      db.select().from(projects).orderBy(asc(projects.id)).limit(limit).offset(offset),
    async (rows) => {
      await db.transaction(async (tx) => {
        for (const row of rows) {
          if (
            allNullableStringsEncrypted([
              row.title,
              row.clientName,
              row.rawMessage,
              row.summary,
              row.deadlineText,
              row.budgetText,
            ])
          ) {
            continue;
          }
          const plain = decryptProjectFields(row);
          const enc = encryptProjectFields(row.id, row.workspaceId, {
            title: plain.title,
            clientName: plain.clientName,
            rawMessage: plain.rawMessage,
            summary: plain.summary,
            deadlineText: plain.deadlineText,
            budgetText: plain.budgetText,
          });
          await tx
            .update(projects)
            .set({
              title: enc.title,
              clientName: enc.clientName,
              rawMessage: enc.rawMessage,
              summary: enc.summary,
              deadlineText: enc.deadlineText,
              budgetText: enc.budgetText,
            })
            .where(eq(projects.id, row.id));
          result.encrypted.projects += 1;
        }
      });
    },
  );

  await runPaged(
    (offset, limit) =>
      db
        .select()
        .from(briefItems)
        .orderBy(asc(briefItems.id))
        .limit(limit)
        .offset(offset),
    async (rows) => {
      await db.transaction(async (tx) => {
        for (const row of rows) {
          if (
            allNullableStringsEncrypted([row.label, row.value, row.verbatimQuote])
          ) {
            continue;
          }
          const plain = decryptBriefItemFields(row);
          const enc = encryptBriefItemFields(row.id, row.projectId, {
            label: plain.label,
            value: plain.value,
            verbatimQuote: plain.verbatimQuote,
          });
          await tx
            .update(briefItems)
            .set({
              label: enc.label,
              value: enc.value,
              verbatimQuote: enc.verbatimQuote,
            })
            .where(eq(briefItems.id, row.id));
          result.encrypted.briefItems += 1;
        }
      });
    },
  );

  await runPaged(
    (offset, limit) =>
      db
        .select()
        .from(briefVersions)
        .orderBy(asc(briefVersions.id))
        .limit(limit)
        .offset(offset),
    async (rows) => {
      await db.transaction(async (tx) => {
        for (const row of rows) {
          const plan = processLegacySealedVersionForBackfill(row);
          if (!plan.updates) continue;
          if (plan.sealedMissing) result.sealedMissing += 1;
          if (plan.tampered) {
            console.warn(
              `[backfillProjectEncryption] Preserved tampered integritySig on brief_versions:${row.id}`,
            );
            result.tamperedRecords.push({ table: 'brief_versions', id: row.id });
          }
          await tx
            .update(briefVersions)
            .set(plan.updates)
            .where(eq(briefVersions.id, row.id));
          result.encrypted.briefVersions += 1;
        }
      });
    },
  );

  await runPaged(
    (offset, limit) =>
      db
        .select()
        .from(clarificationLinks)
        .orderBy(asc(clarificationLinks.id))
        .limit(limit)
        .offset(offset),
    async (rows) => {
      await db.transaction(async (tx) => {
        for (const row of rows) {
          const plan = processLegacySealedLinkForBackfill(row);
          if (!plan.updates) continue;
          if (plan.sealedMissing) result.sealedMissing += 1;
          if (plan.tampered) {
            console.warn(
              `[backfillProjectEncryption] Preserved tampered integritySig on clarification_links:${row.id}`,
            );
            result.tamperedRecords.push({
              table: 'clarification_links',
              id: row.id,
            });
          }
          await tx
            .update(clarificationLinks)
            .set(plan.updates)
            .where(eq(clarificationLinks.id, row.id));
          result.encrypted.clarificationLinks += 1;
        }
      });
    },
  );

  await runPaged(
    (offset, limit) =>
      db
        .select()
        .from(clarificationQuestions)
        .orderBy(asc(clarificationQuestions.id))
        .limit(limit)
        .offset(offset),
    async (rows) => {
      await db.transaction(async (tx) => {
        for (const row of rows) {
          if (
            allNullableStringsEncrypted([
              row.questionText,
              row.whyItMatters,
              row.answerText,
            ])
          ) {
            continue;
          }
          const plain = decryptClarificationQuestionFields(row);
          const enc = encryptClarificationQuestionFields(row.id, row.linkId, {
            questionText: plain.questionText,
            whyItMatters: plain.whyItMatters,
            answerText: plain.answerText,
          });
          await tx
            .update(clarificationQuestions)
            .set({
              questionText: enc.questionText,
              whyItMatters: enc.whyItMatters,
              answerText: enc.answerText,
            })
            .where(eq(clarificationQuestions.id, row.id));
          result.encrypted.clarificationQuestions += 1;
        }
      });
    },
  );

  await runPaged(
    (offset, limit) =>
      db
        .select()
        .from(projectMessages)
        .orderBy(asc(projectMessages.id))
        .limit(limit)
        .offset(offset),
    async (rows) => {
      await db.transaction(async (tx) => {
        for (const row of rows) {
          const metaEncrypted =
            row.metadataJson === null || isEncryptedJsonEnvelope(row.metadataJson);
          if (isEncryptedString(row.content) && metaEncrypted) {
            continue;
          }
          const plain = decryptProjectMessageFields(row);
          const enc = encryptProjectMessageFields(row.id, row.projectId, {
            content: plain.content,
            metadataJson: plain.metadataJson,
          });
          await tx
            .update(projectMessages)
            .set({
              content: enc.content,
              metadataJson: enc.metadataJson as Record<string, unknown> | null,
            })
            .where(eq(projectMessages.id, row.id));
          result.encrypted.projectMessages += 1;
        }
      });
    },
  );

  await runPaged(
    (offset, limit) =>
      db
        .select()
        .from(projectDocuments)
        .orderBy(asc(projectDocuments.id))
        .limit(limit)
        .offset(offset),
    async (rows) => {
      await db.transaction(async (tx) => {
        for (const row of rows) {
          const plan = processLegacySealedDocumentForBackfill(row);
          if (!plan.updates) continue;
          if (plan.sealedMissing) result.sealedMissing += 1;
          if (plan.tampered) {
            console.warn(
              `[backfillProjectEncryption] Preserved tampered integritySig on project_documents:${row.id}`,
            );
            result.tamperedRecords.push({
              table: 'project_documents',
              id: row.id,
            });
          }
          await tx
            .update(projectDocuments)
            .set(plan.updates)
            .where(eq(projectDocuments.id, row.id));
          result.encrypted.projectDocuments += 1;
        }
      });
    },
  );

  return result;
}
