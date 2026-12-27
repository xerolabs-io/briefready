import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { io } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { ProjectRoom } from '@/components/project/ProjectRoom';
import { getReadDb } from '@/db';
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
import { hasClerkPublicConfig } from '@/lib/clerk-config';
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
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'Project Workspace',
  robots: { index: false, follow: false },
};

const uuidSchema = z.string().uuid();

async function ProjectDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  await io();
  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const { id } = await paramsPromise;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const db = getReadDb();
  const [rawProject] = await db
    .select()
    .from(projects)
    .where(
      and(eq(projects.id, id), eq(projects.workspaceId, ctx.workspace.id)),
    )
    .limit(1);

  if (!rawProject) {
    notFound();
  }
  const project = decryptProjectRow(rawProject);

  const [
    rawItems,
    rawVersions,
    rawLinks,
    projectTasks,
    rawMessages,
    rawDocuments,
    allWorkspaceProjects,
  ] = await Promise.all([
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
  ]);

  const items = rawItems.map((i) => decryptBriefItemRow(i));
  const versions = rawVersions.map((v) => decryptBriefVersionRow(v));
  const links = rawLinks.map((l) => decryptClarificationLinkRow(l));
  const messages = rawMessages.map((m) => decryptProjectMessageRow(m));
  const documents = rawDocuments.map((d) => decryptProjectDocumentRow(d));

  const linkIds = links.map((l) => l.id);
  const rawQuestions = linkIds.length
    ? await db
        .select()
        .from(clarificationQuestions)
        .where(inArray(clarificationQuestions.linkId, linkIds))
        .orderBy(asc(clarificationQuestions.priorityOrder))
    : [];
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
            disclaimer: annotated.disclaimer,
            integrityStatus: annotated.integrityStatus,
            createdAt: d.createdAt.toISOString(),
          };
        })}
        weeklyCapacityHours={ctx.workspace.weeklyCapacityHours}
        committedHoursElsewhere={committedHoursElsewhere}
      />
    </>
  );
}

export default function ProjectDetailPage({
  params,
}: PageProps<'/projects/[id]'>) {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="project-room-page-shell min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto max-w-[1440px] space-y-4 sm:space-y-5">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="projects" />
        <main className="space-y-4 sm:space-y-5">
          <Suspense
            fallback={
              <div className="flex min-h-64 items-center justify-center rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-8">
                <p className="text-[14px] font-medium text-[var(--t-text-muted)]">
                  Loading project&hellip;
                </p>
              </div>
            }
          >
            <ProjectDetailContent paramsPromise={params} />
          </Suspense>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}
