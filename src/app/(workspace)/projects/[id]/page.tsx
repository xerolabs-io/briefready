import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { ProjectRoom } from '@/components/project/ProjectRoom';
import { ProjectRoomSkeleton } from '@/components/skeletons/PageSkeletons';
import { getReadDb, toSerializableDatabaseError } from '@/db';
import {
  briefItems,
  briefVersions,
  clarificationLinks,
  clarificationQuestions,
  projectDocuments,
  projectMessages,
  projects,
  tasks,
} from '@/db/schema';
import {
  annotateDocumentIntegrity,
  annotateVersionIntegrity,
} from '@/lib/security/integrity-views';
import {
  decryptBriefItemRow,
  decryptBriefVersionRow,
  decryptClarificationLinkRow,
  decryptClarificationQuestionRow,
  decryptProjectDocumentRow,
  decryptProjectMessageRow,
  decryptProjectRow,
} from '@/lib/security/project-crypto';
import { loadActiveTeamMembers } from '@/lib/team/members';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'Project Workspace',
  robots: { index: false, follow: false },
};

const uuidSchema = z.string().uuid();

async function ProjectDetailLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  return <ProjectDetailContent id={id} />;
}

async function ProjectDetailContent({ id }: { id: string }) {
  'use cache: private';
  cacheLife({ stale: 30, revalidate: 60 });

  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const db = getReadDb();
  const projectLinkIdSubquery = db
    .select({ id: clarificationLinks.id })
    .from(clarificationLinks)
    .where(eq(clarificationLinks.projectId, id));

  let rawProjectRows;
  let rawItems;
  let rawVersions;
  let rawLinks;
  let projectTasks;
  let rawMessages;
  let rawDocuments;
  let allWorkspaceProjects;
  let rawQuestions;
  let teamMembers;
  try {
    [
      rawProjectRows,
      rawItems,
      rawVersions,
      rawLinks,
      projectTasks,
      rawMessages,
      rawDocuments,
      allWorkspaceProjects,
      rawQuestions,
      teamMembers,
    ] = await Promise.all([
      db
        .select()
        .from(projects)
        .where(
          and(eq(projects.id, id), eq(projects.workspaceId, ctx.workspace.id)),
        )
        .limit(1),
      db
        .select()
        .from(briefItems)
        .where(eq(briefItems.projectId, id))
        .orderBy(asc(briefItems.sortOrder), asc(briefItems.createdAt)),
      db
        .select()
        .from(briefVersions)
        .where(eq(briefVersions.projectId, id))
        .orderBy(desc(briefVersions.versionNumber)),
      db
        .select()
        .from(clarificationLinks)
        .where(eq(clarificationLinks.projectId, id))
        .orderBy(desc(clarificationLinks.roundNumber)),
      db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, id))
        .orderBy(asc(tasks.position), asc(tasks.createdAt)),
      db
        .select()
        .from(projectMessages)
        .where(eq(projectMessages.projectId, id))
        .orderBy(asc(projectMessages.createdAt)),
      db
        .select()
        .from(projectDocuments)
        .where(eq(projectDocuments.projectId, id))
        .orderBy(desc(projectDocuments.createdAt)),
      db
        .select({
          id: projects.id,
          isCommitted: projects.isCommitted,
          triageStatus: projects.triageStatus,
          estimatedHoursMin: projects.estimatedHoursMin,
          estimatedHoursMax: projects.estimatedHoursMax,
        })
        .from(projects)
        .where(eq(projects.workspaceId, ctx.workspace.id)),
      db
        .select()
        .from(clarificationQuestions)
        .where(inArray(clarificationQuestions.linkId, projectLinkIdSubquery))
        .orderBy(asc(clarificationQuestions.priorityOrder)),
      loadActiveTeamMembers(ctx.workspace.id, { preferReadHttp: true }),
    ]);
  } catch (error) {
    console.error('Project detail database query failed:', error);
    throw toSerializableDatabaseError(error);
  }

  const rawProject = rawProjectRows[0];
  if (!rawProject) {
    notFound();
  }
  const project = decryptProjectRow(rawProject);

  const items = rawItems.map((i) => decryptBriefItemRow(i));
  const versions = rawVersions.map((v) => decryptBriefVersionRow(v));
  const links = rawLinks.map((l) => decryptClarificationLinkRow(l));
  const messages = rawMessages.map((m) => decryptProjectMessageRow(m));
  const documents = rawDocuments.map((d) => decryptProjectDocumentRow(d));
  const questions = rawQuestions.map((q) => decryptClarificationQuestionRow(q));

  const committedHoursElsewhere = allWorkspaceProjects
    .filter(
      (p) =>
        p.id !== id &&
        p.isCommitted &&
        p.triageStatus !== 'completed' &&
        p.triageStatus !== 'archived',
    )
    .reduce(
      (sum, p) => sum + (p.estimatedHoursMax ?? p.estimatedHoursMin ?? 0),
      0,
    );

  const resolvedMessages =
    messages.length > 0
      ? messages.map((m) => ({
          id: m.id,
          role: m.role,
          messageKind: m.messageKind,
          content: m.content,
          metadataJson: m.metadataJson,
          createdAt: m.createdAt.toISOString(),
        }))
      : [
          {
            id: `fallback-intake-${project.id}`,
            role: 'freelancer',
            messageKind: 'intake_note',
            content: project.rawMessage,
            metadataJson: null,
            createdAt: project.createdAt.toISOString(),
          },
          {
            id: `fallback-ai-${project.id}`,
            role: 'assistant',
            messageKind: 'ai_analysis',
            content:
              project.summary ||
              `I reviewed ${project.clientName}'s brief. Ask me to explain any requirement or help refine the clarification questions on the right.`,
            metadataJson: null,
            createdAt: project.createdAt.toISOString(),
          },
        ];

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-3">
          <p className="text-[13px] text-[var(--t-text-secondary)]">
            <strong className="font-semibold text-[var(--t-text-strong)]">
              Demo Mode:
            </strong>{' '}
            Previewing with sample client projects and live assistant tools.
          </p>
          <DemoBannerActions />
        </div>
      )}

      <ProjectRoom
        initialProject={{
          id: project.id,
          title: project.title,
          clientName: project.clientName,
          rawMessage: project.rawMessage,
          triageStatus: project.triageStatus,
          riskLevel: project.riskLevel,
          priorityScore: project.priorityScore,
          summary: project.summary,
          deadlineText: project.deadlineText,
          budgetText: project.budgetText,
          estimatedHoursMin: project.estimatedHoursMin,
          estimatedHoursMax: project.estimatedHoursMax,
          isCommitted: project.isCommitted,
          currentVersion: project.currentVersion,
          leadMemberId: project.leadMemberId ?? null,
        }}
        initialItems={items.map((i) => ({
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
        initialLinks={links.map((l) => ({
          id: l.id,
          linkType:
            l.linkType === 'contract_approval'
              ? 'contract_approval'
              : 'clarification',
          documentId: l.documentId ?? null,
          token: l.token,
          roundNumber: l.roundNumber,
          status: l.status,
          introMessage: l.introMessage,
          clientNote: l.clientNote,
          submittedAt: l.submittedAt ? l.submittedAt.toISOString() : null,
          questions: questions
            .filter((q) => q.linkId === l.id)
            .map((q) => ({
              id: q.id,
              priorityOrder: q.priorityOrder,
              questionText: q.questionText,
              whyItMatters: q.whyItMatters,
              answerText: q.answerText,
              answerClarity: q.answerClarity,
              answeredAt: q.answeredAt ? q.answeredAt.toISOString() : null,
            })),
        }))}
        initialVersions={versions.map((v) => {
          const annotated = annotateVersionIntegrity(v);
          return {
            id: annotated.id,
            versionNumber: annotated.versionNumber,
            sourceType: annotated.sourceType,
            snapshotJson: annotated.snapshotJson,
            diffJson: annotated.diffJson,
            integrityStatus: annotated.integrityStatus,
            createdAt: v.createdAt.toISOString(),
          };
        })}
        initialTasks={projectTasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          estimatedHours: t.estimatedHours,
        }))}
        initialMessages={resolvedMessages}
        initialDocuments={documents.map((d) => {
          const annotated = annotateDocumentIntegrity(d);
          return {
            id: annotated.id,
            docType: annotated.docType as 'agreement' | 'proposal' | 'scope_summary',
            title: annotated.title,
            subtitle: annotated.subtitle,
            sectionsJson: annotated.sectionsJson,
            deliverablesJson: Array.isArray(annotated.deliverablesJson)
              ? annotated.deliverablesJson
              : [],
            milestonesJson: Array.isArray(annotated.milestonesJson)
              ? annotated.milestonesJson
              : [],
            disclaimer: annotated.disclaimer,
            signatureDataUrl: annotated.signatureDataUrl ?? null,
            signedByName: annotated.signedByName ?? null,
            signedByRole: annotated.signedByRole ?? null,
            signedAt: annotated.signedAt ? annotated.signedAt.toISOString() : null,
            clientSignatureDataUrl: annotated.clientSignatureDataUrl ?? null,
            clientSignedByName: annotated.clientSignedByName ?? null,
            clientSignedAt: annotated.clientSignedAt
              ? annotated.clientSignedAt.toISOString()
              : null,
            clientApprovalToken: d.clientApprovalToken ?? null,
            isScopeLocked: Boolean(d.isScopeLocked),
            integrityStatus: annotated.integrityStatus,
            createdAt: d.createdAt.toISOString(),
          };
        })}
        weeklyCapacityHours={ctx.workspace.weeklyCapacityHours}
        committedHoursElsewhere={committedHoursElsewhere}
        teamMembers={teamMembers}
        currentRole={ctx.role}
      />
    </>
  );
}

export default function ProjectDetailPage({
  params,
}: PageProps<'/projects/[id]'>) {
  return (
    <Suspense fallback={<ProjectRoomSkeleton />}>
      <ProjectDetailLoader paramsPromise={params} />
    </Suspense>
  );
}
