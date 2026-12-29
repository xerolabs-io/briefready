import { eq, isNull } from 'drizzle-orm';
import { getDb, type DbClient } from '@/db';
import {
  briefVersions,
  clarificationLinks,
  projectDocuments,
} from '@/db/schema';
import {
  computeSignatureDigest,
  signBriefVersion,
  signClarificationLink,
  signProjectDocument,
} from '@/lib/security/integrity';
import {
  decryptBriefVersionFields,
  decryptClarificationLinkFields,
  decryptProjectDocumentFields,
} from '@/lib/security/project-crypto';

export async function backfillRecordIntegritySeals(
  executor?: DbClient,
): Promise<{ versions: number; documents: number; links: number }> {
  const db = executor ?? getDb();

  const [unsealedVersions, unsealedDocs, unsealedLinks] = await Promise.all([
    db
      .select()
      .from(briefVersions)
      .where(isNull(briefVersions.integritySig)),
    db
      .select()
      .from(projectDocuments)
      .where(isNull(projectDocuments.integritySig)),
    db
      .select()
      .from(clarificationLinks)
      .where(isNull(clarificationLinks.integritySig)),
  ]);

  for (const row of unsealedVersions) {
    const plain = decryptBriefVersionFields({
      id: row.id,
      projectId: row.projectId,
      snapshotJson: row.snapshotJson,
      diffJson: row.diffJson,
    });
    const sig = signBriefVersion({
      projectId: row.projectId,
      versionNumber: row.versionNumber,
      sourceType: row.sourceType,
      snapshotJson: plain.snapshotJson,
      diffJson: plain.diffJson,
    });
    await db
      .update(briefVersions)
      .set({ integritySig: sig })
      .where(eq(briefVersions.id, row.id));
  }

  for (const row of unsealedDocs) {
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
    const sig = signProjectDocument({
      workspaceId: row.workspaceId,
      projectId: row.projectId,
      docType: row.docType,
      title: plain.title,
      subtitle: plain.subtitle,
      sectionsJson: plain.sectionsJson,
      deliverablesJson: Array.isArray(plain.deliverablesJson)
        ? plain.deliverablesJson
        : [],
      milestonesJson: Array.isArray(plain.milestonesJson)
        ? plain.milestonesJson
        : [],
      disclaimer: plain.disclaimer,
      signedByName: plain.signedByName ?? null,
      signedByRole: plain.signedByRole ?? null,
      signedAtIso,
      signatureHash: signedAtIso
        ? computeSignatureDigest(plain.signatureDataUrl)
        : null,
      clientSignedByName: plain.clientSignedByName ?? null,
      clientSignedAtIso,
      clientSignatureHash: clientSignedAtIso
        ? computeSignatureDigest(plain.clientSignatureDataUrl)
        : null,
      isScopeLocked: Boolean(row.isScopeLocked),
    });
    await db
      .update(projectDocuments)
      .set({ integritySig: sig })
      .where(eq(projectDocuments.id, row.id));
  }

  for (const row of unsealedLinks) {
    const plain = decryptClarificationLinkFields({
      id: row.id,
      projectId: row.projectId,
      introMessage: row.introMessage,
      clientNote: row.clientNote,
    });
    const sig = signClarificationLink({
      id: row.id,
      projectId: row.projectId,
      token: row.token,
      roundNumber: row.roundNumber,
      introMessage: plain.introMessage,
    });
    await db
      .update(clarificationLinks)
      .set({ integritySig: sig })
      .where(eq(clarificationLinks.id, row.id));
  }

  return {
    versions: unsealedVersions.length,
    documents: unsealedDocs.length,
    links: unsealedLinks.length,
  };
}
