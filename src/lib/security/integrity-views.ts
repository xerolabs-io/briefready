import type { BriefDiff, BriefSnapshot, DocumentSection } from '@/db/schema';
import {
  computeSignatureDigest,
  type IntegrityStatus,
  verifyBriefVersion,
  verifyProjectDocument,
} from '@/lib/security/integrity';

export interface AnnotatableVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  sourceType: string;
  snapshotJson: BriefSnapshot;
  diffJson: BriefDiff | null;
  integritySig: string | null;
}

export interface AnnotatableDocument {
  id: string;
  workspaceId: string;
  projectId: string;
  docType: string;
  title: string;
  subtitle: string | null;
  sectionsJson: DocumentSection[];
  disclaimer: string | null;
  signatureDataUrl?: string | null;
  signedByName?: string | null;
  signedByRole?: string | null;
  signedAt?: Date | string | null;
  integritySig: string | null;
}

export function annotateVersionIntegrity<T extends AnnotatableVersion>(
  row: T,
): T & { integrityStatus: IntegrityStatus } {
  return {
    ...row,
    integrityStatus: verifyBriefVersion({
      projectId: row.projectId,
      versionNumber: row.versionNumber,
      sourceType: row.sourceType,
      snapshotJson: row.snapshotJson,
      diffJson: row.diffJson,
      integritySig: row.integritySig,
    }),
  };
}

export function annotateDocumentIntegrity<T extends AnnotatableDocument>(
  row: T,
): T & { integrityStatus: IntegrityStatus } {
  const signedAtIso = row.signedAt
    ? row.signedAt instanceof Date
      ? row.signedAt.toISOString()
      : new Date(row.signedAt).toISOString()
    : null;

  return {
    ...row,
    integrityStatus: verifyProjectDocument({
      workspaceId: row.workspaceId,
      projectId: row.projectId,
      docType: row.docType,
      title: row.title,
      subtitle: row.subtitle,
      sectionsJson: row.sectionsJson,
      disclaimer: row.disclaimer,
      signedByName: row.signedByName ?? null,
      signedByRole: row.signedByRole ?? null,
      signedAtIso,
      signatureHash: signedAtIso
        ? computeSignatureDigest(row.signatureDataUrl)
        : null,
      integritySig: row.integritySig,
    }),
  };
}

export function isDocumentExportAllowed(status?: IntegrityStatus): boolean {
  return status === 'verified';
}
