import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { ProjectWorkbench } from '@/components/project/ProjectWorkbench';
import { getDb } from '@/db';
import {
  briefItems,
  briefVersions,
  clarificationLinks,
  clarificationQuestions,
  projects,
  tasks,
} from '@/db/schema';
import { hasClerkPublicConfig } from '@/lib/clerk-config';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'Brief Workbench',
  robots: { index: false, follow: false },
};

const uuidSchema = z.string().uuid();

async function ProjectDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const { id } = await paramsPromise;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const db = getDb();
  const [project] = await db
    .select()
    .from(projects)
    .where(
      and(eq(projects.id, id), eq(projects.workspaceId, ctx.workspace.id)),
    )
    .limit(1);

  if (!project) {
    notFound();
  }

  const [items, versions, links, projectTasks, allWorkspaceProjects] =
    await Promise.all([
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

  const linkIds = links.map((l) => l.id);
  const questions = linkIds.length
    ? await db
        .select()
        .from(clarificationQuestions)
        .where(inArray(clarificationQuestions.linkId, linkIds))
        .orderBy(asc(clarificationQuestions.priorityOrder))
    : [];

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

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="bento-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] border-amber-500/30 bg-amber-500/10 px-5 py-3">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
            <strong>Judge Demo Mode:</strong> Changes save directly to your
            isolated Neon DB demo workspace.
          </p>
          <DemoBannerActions />
        </div>
      )}

      <ProjectWorkbench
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
          resolvedInVersion: i.resolvedInVersion,
        }))}
        initialLinks={links.map((l) => ({
          id: l.id,
          token: l.token,
          roundNumber: l.roundNumber,
          status: l.status,
          introMessage: l.introMessage,
          questions: questions
            .filter((q) => q.linkId === l.id)
            .map((q) => ({
              id: q.id,
              priorityOrder: q.priorityOrder,
              questionText: q.questionText,
              whyItMatters: q.whyItMatters,
              answerText: q.answerText,
              answerClarity: q.answerClarity,
            })),
        }))}
        initialVersions={versions.map((v) => ({
          id: v.id,
          versionNumber: v.versionNumber,
          sourceType: v.sourceType,
          snapshotJson: v.snapshotJson,
          diffJson: v.diffJson,
          createdAt: v.createdAt.toISOString(),
        }))}
        initialTasks={projectTasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          estimatedHours: t.estimatedHours,
        }))}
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
    <div className="min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto max-w-[1440px] space-y-3 sm:space-y-4">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="dashboard" />
        <main className="space-y-3 sm:space-y-4">
          <Suspense
            fallback={
              <div className="bento-card flex min-h-64 items-center justify-center rounded-[28px] p-8">
                <p className="text-sm font-medium text-muted">
                  Loading brief workbench&hellip;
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
