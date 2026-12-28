import { and, asc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { DocumentStudioClient } from '@/components/project/DocumentStudioClient';
import { ProjectRoomSkeleton } from '@/components/skeletons/PageSkeletons';
import { getReadDb, toSerializableDatabaseError } from '@/db';
import { briefItems, projectDocuments, projects } from '@/db/schema';
import { annotateDocumentIntegrity } from '@/lib/security/integrity-views';
import {
  decryptBriefItemRow,
  decryptProjectDocumentRow,
  decryptProjectRow,
} from '@/lib/security/project-crypto';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'Contract Studio',
  robots: { index: false, follow: false },
};

const uuidSchema = z.string().uuid();

async function DocumentStudioLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string; docId: string }>;
}) {
  const { id, docId } = await paramsPromise;
  if (!uuidSchema.safeParse(id).success || !uuidSchema.safeParse(docId).success) {
    notFound();
  }

  return <DocumentStudioContent id={id} docId={docId} />;
}

async function DocumentStudioContent({
  id,
  docId,
}: {
  id: string;
  docId: string;
}) {
  'use cache: private';
  cacheLife({ stale: 30, revalidate: 60 });

  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const db = getReadDb();
  let rawProjectRows;
  let rawDocRows;
  let rawItems;
  try {
    [rawProjectRows, rawDocRows, rawItems] = await Promise.all([
      db
        .select()
        .from(projects)
        .where(
          and(eq(projects.id, id), eq(projects.workspaceId, ctx.workspace.id)),
        )
        .limit(1),
      db
        .select()
        .from(projectDocuments)
        .where(
          and(
            eq(projectDocuments.id, docId),
            eq(projectDocuments.projectId, id),
            eq(projectDocuments.workspaceId, ctx.workspace.id),
          ),
        )
        .limit(1),
      db
        .select()
        .from(briefItems)
        .where(eq(briefItems.projectId, id))
        .orderBy(asc(briefItems.sortOrder), asc(briefItems.createdAt)),
    ]);
  } catch (error) {
    console.error('Document studio database query failed:', error);
    throw toSerializableDatabaseError(error);
  }

  const rawProject = rawProjectRows[0];
  const rawDoc = rawDocRows[0];
  if (!rawProject || !rawDoc) {
    notFound();
  }

  const project = decryptProjectRow(rawProject);
  const items = rawItems.map((i) => decryptBriefItemRow(i));
  const annotatedDoc = annotateDocumentIntegrity(
    decryptProjectDocumentRow(rawDoc),
  );

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-3">
          <p className="text-[13px] text-[var(--t-text-secondary)]">
            <strong className="font-semibold text-[var(--t-text-strong)]">
              Demo Mode:
            </strong>{' '}
            Editing sample contract in your isolated demo workspace.
          </p>
          <DemoBannerActions />
        </div>
      )}

      <DocumentStudioClient
        project={{
          id: project.id,
          title: project.title,
          clientName: project.clientName,
          budgetText: project.budgetText,
          deadlineText: project.deadlineText,
        }}
        items={items.map((i) => ({
          id: i.id,
          category: i.category,
          fieldKey: i.fieldKey,
          label: i.label,
          value: i.value,
          status: i.status as 'confirmed' | 'unclear' | 'missing',
          verbatimQuote: i.verbatimQuote,
          quoteStart: i.quoteStart,
          quoteEnd: i.quoteEnd,
          isLockedByFreelancer: i.isLockedByFreelancer,
        }))}
        initialDoc={{
          id: annotatedDoc.id,
          docType: annotatedDoc.docType as
            | 'agreement'
            | 'proposal'
            | 'scope_summary',
          title: annotatedDoc.title,
          subtitle: annotatedDoc.subtitle,
          sectionsJson: annotatedDoc.sectionsJson,
          deliverablesJson: Array.isArray(annotatedDoc.deliverablesJson)
            ? annotatedDoc.deliverablesJson
            : [],
          milestonesJson: Array.isArray(annotatedDoc.milestonesJson)
            ? annotatedDoc.milestonesJson
            : [],
          disclaimer: annotatedDoc.disclaimer,
          signatureDataUrl: annotatedDoc.signatureDataUrl ?? null,
          signedByName: annotatedDoc.signedByName ?? null,
          signedByRole: annotatedDoc.signedByRole ?? null,
          signedAt: annotatedDoc.signedAt
            ? annotatedDoc.signedAt.toISOString()
            : null,
          clientSignatureDataUrl: annotatedDoc.clientSignatureDataUrl ?? null,
          clientSignedByName: annotatedDoc.clientSignedByName ?? null,
          clientSignedAt: annotatedDoc.clientSignedAt
            ? annotatedDoc.clientSignedAt.toISOString()
            : null,
          clientApprovalToken: rawDoc.clientApprovalToken ?? null,
          isScopeLocked: Boolean(rawDoc.isScopeLocked),
          integrityStatus: annotatedDoc.integrityStatus,
          createdAt: rawDoc.createdAt.toISOString(),
        }}
      />
    </>
  );
}

export default function ProjectDocumentStudioPage({
  params,
}: PageProps<'/projects/[id]/documents/[docId]'>) {
  return (
    <Suspense fallback={<ProjectRoomSkeleton />}>
      <DocumentStudioLoader paramsPromise={params} />
    </Suspense>
  );
}
