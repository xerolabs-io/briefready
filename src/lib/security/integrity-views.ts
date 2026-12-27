import type { BriefDiff, BriefSnapshot, DocumentSection } from '@/db/schema';
import {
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
      integritySig: row.integritySig,
    }),
  };
}

export function isDocumentExportAllowed(status?: IntegrityStatus): boolean {
  return status === 'verified';
}
