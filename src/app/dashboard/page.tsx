import type { Metadata } from 'next';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  DashboardOverview,
  type DashboardActivityItem,
  type DashboardProjectSummary,
  type DashboardTaskItem,
} from '@/components/dashboard/DashboardOverview';
import { getDb } from '@/db';
import {
  activityEvents,
  briefItems,
  clarificationLinks,
  clarificationQuestions,
  projects,
  tasks,
} from '@/db/schema';
import { hasClerkPublicConfig } from '@/lib/clerk-config';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'Workspace Dashboard',
  robots: { index: false, follow: false },
};

async function DashboardContent() {
  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const db = getDb();

  const [workspaceProjects, workspaceTasks, recentEvents] = await Promise.all([
    db
      .select()
      .from(projects)
      .where(eq(projects.workspaceId, ctx.workspace.id))
      .orderBy(desc(projects.priorityScore), desc(projects.createdAt)),
    db
      .select()
      .from(tasks)
      .where(eq(tasks.workspaceId, ctx.workspace.id))
      .orderBy(asc(tasks.position), asc(tasks.createdAt)),
    db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.workspaceId, ctx.workspace.id))
      .orderBy(desc(activityEvents.createdAt))
      .limit(12),
  ]);

  const projectIds = workspaceProjects.map((p) => p.id);

  const [items, links] = projectIds.length
    ? await Promise.all([
        db
          .select()
          .from(briefItems)
          .where(inArray(briefItems.projectId, projectIds)),
        db
          .select()
          .from(clarificationLinks)
          .where(inArray(clarificationLinks.projectId, projectIds)),
      ])
    : [[], []];

  const activeLinkIds = links
    .filter((l) => l.status === 'active')
    .map((l) => l.id);

  const linkQuestions = activeLinkIds.length
    ? await db
        .select({
          id: clarificationQuestions.id,
          linkId: clarificationQuestions.linkId,
        })
        .from(clarificationQuestions)
        .where(inArray(clarificationQuestions.linkId, activeLinkIds))
    : [];

  const committedHours = workspaceProjects
    .filter(
      (p) =>
        p.isCommitted &&
        p.triageStatus !== 'completed' &&
        p.triageStatus !== 'archived',
    )
    .reduce(
      (sum, p) => sum + (p.estimatedHoursMax ?? p.estimatedHoursMin ?? 0),
      0,
    );

  const projectTitleById = new Map(
    workspaceProjects.map((p) => [p.id, p.title]),
  );

  const projectSummaries: DashboardProjectSummary[] = workspaceProjects.map(
    (project) => {
      const projectItems = items.filter((i) => i.projectId === project.id);
      const activeLink = links.find(
        (l) => l.projectId === project.id && l.status === 'active',
      );
      const activeQuestionCount = activeLink
        ? linkQuestions.filter((q) => q.linkId === activeLink.id).length
        : 0;

      return {
        id: project.id,
        title: project.title,
        clientName: project.clientName,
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
        confirmedCount: projectItems.filter((i) => i.status === 'confirmed')
          .length,
        unresolvedCount: projectItems.filter((i) => i.status !== 'confirmed')
          .length,
        contradictionCount: projectItems.filter(
          (i) => i.category === 'contradiction',
        ).length,
        activeLinkToken: activeLink?.token ?? null,
        activeLinkQuestionCount: activeQuestionCount,
        updatedAtIso: project.updatedAt.toISOString(),
      };
    },
  );

  const taskItems: DashboardTaskItem[] = workspaceTasks.map((t) => ({
    id: t.id,
    projectId: t.projectId,
    projectTitle: projectTitleById.get(t.projectId) ?? 'Client Project',
    title: t.title,
    status: t.status as DashboardTaskItem['status'],
    estimatedHours: t.estimatedHours,
    dueDateIso: t.dueDate ? t.dueDate.toISOString() : null,
  }));

  const activities: DashboardActivityItem[] =
    recentEvents.length > 0
      ? recentEvents.map((e) => ({
          id: e.id,
          projectId: e.projectId,
          eventType: e.eventType,
          title: e.title,
          detail: e.detail,
          createdAtIso: e.createdAt.toISOString(),
        }))
      : workspaceProjects.slice(0, 5).map((p) => ({
          id: `fallback-${p.id}`,
          projectId: p.id,
          eventType:
            p.triageStatus === 'needs_reply' ? 'gaps_flagged' : 'project_created',
          title: `${p.title} (${p.clientName})`,
          detail: `${p.riskLevel.toUpperCase()} risk · Score ${p.priorityScore}/100`,
          createdAtIso: p.updatedAt.toISOString(),
        }));

  const renderedAtIso = new Date().toISOString();

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="bento-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] border-amber-500/30 bg-amber-500/10 px-5 py-3">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
            <strong>Sandbox Demo Active:</strong> Isolated Neon workspace
            pre-loaded with 3 sample client projects and live AI intake.
          </p>
          <DemoBannerActions />
        </div>
      )}

      <div className="dash-grid-bg relative overflow-hidden rounded-[30px] border border-[var(--border-subtle)] bg-[var(--bg-card)]/60 p-4 sm:p-6 lg:p-8">
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 bottom-10 h-96 w-96 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative z-10">
          <DashboardOverview
            workspaceName={ctx.workspace.displayName}
            weeklyCapacityHours={ctx.workspace.weeklyCapacityHours}
            committedHours={committedHours}
            projects={projectSummaries}
            activities={activities}
            tasks={taskItems}
            renderedAtIso={renderedAtIso}
          />
        </div>
      </div>
    </>
  );
}

export default function DashboardPage() {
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
                  Loading workspace from Neon DB&hellip;
                </p>
              </div>
            }
          >
            <DashboardContent />
          </Suspense>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}
