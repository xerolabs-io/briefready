import type {
  BriefDiff,
  BriefSnapshot,
  ContractDeliverable,
  DocumentSection,
  PaymentMilestone,
} from '@/db/schema';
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
  deliverablesJson?: ContractDeliverable[];
  milestonesJson?: PaymentMilestone[];
  disclaimer: string | null;
  signatureDataUrl?: string | null;
  signedByName?: string | null;
  signedByRole?: string | null;
  signedAt?: Date | string | null;
  clientSignatureDataUrl?: string | null;
  clientSignedByName?: string | null;
  clientSignedAt?: Date | string | null;
  isScopeLocked?: boolean;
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

  const clientSignedAtIso = row.clientSignedAt
    ? row.clientSignedAt instanceof Date
      ? row.clientSignedAt.toISOString()
      : new Date(row.clientSignedAt).toISOString()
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
      deliverablesJson: row.deliverablesJson,
      milestonesJson: row.milestonesJson,
      disclaimer: row.disclaimer,
      signedByName: row.signedByName ?? null,
      signedByRole: row.signedByRole ?? null,
      signedAtIso,
      signatureHash: signedAtIso
        ? computeSignatureDigest(row.signatureDataUrl)
        : null,
      clientSignedByName: row.clientSignedByName ?? null,
      clientSignedAtIso,
      clientSignatureHash: clientSignedAtIso
        ? computeSignatureDigest(row.clientSignatureDataUrl)
        : null,
      isScopeLocked: Boolean(row.isScopeLocked),
      integritySig: row.integritySig,
    }),
  };
}

export function isDocumentExportAllowed(status?: IntegrityStatus): boolean {
  return status === 'verified';
}
