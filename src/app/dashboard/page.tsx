import type { Metadata } from 'next';
import { desc, eq, inArray } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  DashboardWorkspace,
  type DashboardProjectRow,
} from '@/components/dashboard/DashboardWorkspace';
import { getDb } from '@/db';
import { briefItems, clarificationLinks, projects, tasks } from '@/db/schema';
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

  const workspaceProjects = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, ctx.workspace.id))
    .orderBy(desc(projects.priorityScore), desc(projects.createdAt));

  const projectIds = workspaceProjects.map((p) => p.id);

  const [items, links, workspaceTasks] = projectIds.length
    ? await Promise.all([
        db
          .select()
          .from(briefItems)
          .where(inArray(briefItems.projectId, projectIds)),
        db
          .select()
          .from(clarificationLinks)
          .where(inArray(clarificationLinks.projectId, projectIds)),
        db
          .select()
          .from(tasks)
          .where(eq(tasks.workspaceId, ctx.workspace.id)),
      ])
    : [[], [], []];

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

  const rows: DashboardProjectRow[] = workspaceProjects.map((project) => {
    const projectItems = items.filter((i) => i.projectId === project.id);
    const activeLink = links.find(
      (l) => l.projectId === project.id && l.status === 'active',
    );
    return {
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
      confirmedCount: projectItems.filter((i) => i.status === 'confirmed').length,
      unresolvedCount: projectItems.filter((i) => i.status !== 'confirmed').length,
      contradictionCount: projectItems.filter(
        (i) => i.category === 'contradiction',
      ).length,
      activeLinkToken: activeLink?.token ?? null,
    };
  });

  const readyTasksCount = workspaceTasks.filter(
    (t) => t.status === 'ready_to_start',
  ).length;
  const blockedTasksCount = workspaceTasks.filter(
    (t) => t.status === 'blocked_waiting_on_client',
  ).length;

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="bento-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] border-amber-500/30 bg-amber-500/10 px-5 py-3">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
            <strong>Judge Demo Mode:</strong> Isolated Neon DB session with
            live AI intake, batch triage, and sample briefs.
          </p>
          <DemoBannerActions />
        </div>
      )}

      <div className="dash-grid-bg relative overflow-hidden rounded-[30px] border border-[var(--border-subtle)] bg-[var(--bg-card)]/60 p-4 sm:p-6 lg:p-8">
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 bottom-10 h-96 w-96 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative z-10 space-y-6">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
              Workspace Command Deck
            </span>
            <h1 className="mt-0.5 text-[26px] font-semibold tracking-tight sm:text-[32px]">
              {ctx.workspace.displayName}
            </h1>
            <p className="mt-1 text-sm text-muted">
              Intake messy client messages, inspect quote-verified risks, and
              manage commitments before building.
            </p>
          </div>

          <DashboardWorkspace
            initialProjects={rows}
            weeklyCapacityHours={ctx.workspace.weeklyCapacityHours}
            committedHours={committedHours}
            readyTasksCount={readyTasksCount}
            blockedTasksCount={blockedTasksCount}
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
