import { AlertTriangle, CheckCircle2, Clock, Link2 } from 'lucide-react';
import type { Metadata } from 'next';
import { desc, eq, inArray } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { SpotlightCard } from '@/components/SpotlightCard';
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

  const capacityPct = Math.min(
    100,
    Math.round((committedHours / ctx.workspace.weeklyCapacityHours) * 100),
  );

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="bento-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] border-amber-500/30 bg-amber-500/10 px-5 py-3">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
            <strong>Judge Demo Mode:</strong> Isolated Neon DB session with 3
            sample client briefs.
          </p>
          <DemoBannerActions />
        </div>
      )}

      <div className="dash-grid-bg relative overflow-hidden rounded-[30px] border border-[var(--border-subtle)] bg-[var(--bg-card)]/60 p-4 sm:p-6 lg:p-8">
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 bottom-10 h-96 w-96 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
                Workspace Command Deck
              </span>
              <h1 className="mt-0.5 text-[26px] font-semibold tracking-tight sm:text-[32px]">
                {ctx.workspace.displayName}
              </h1>
              <p className="mt-1 text-sm text-muted">
                Live Neon DB triage queue, clarity-linked tasks, and weekly
                capacity guardrail.
              </p>
            </div>

            <section
              aria-label="Weekly capacity"
              className="glass-card min-w-64 rounded-[22px] px-4 py-3 shadow-sm"
            >
              <div className="flex items-center justify-between font-mono text-xs font-semibold">
                <span className="text-muted">Weekly Capacity</span>
                <span>
                  {committedHours}/{ctx.workspace.weeklyCapacityHours} hrs (
                  {capacityPct}%)
                </span>
              </div>
              <div className="bg-subtle mt-2 h-2 w-full overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-500 transition-all"
                  style={{ width: `${capacityPct}%` }}
                />
              </div>
            </section>
          </div>

          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
              <p className="font-mono text-xs font-semibold uppercase tracking-wide text-muted">
                Active Briefs
              </p>
              <p className="mt-2 text-3xl font-semibold tracking-tight">
                {workspaceProjects.length}
              </p>
            </SpotlightCard>
            <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
              <p className="font-mono text-xs font-semibold uppercase tracking-wide text-muted">
                Ready to Start Tasks
              </p>
              <p className="mt-2 text-3xl font-semibold tracking-tight text-emerald-500">
                {
                  workspaceTasks.filter((t) => t.status === 'ready_to_start')
                    .length
                }
              </p>
            </SpotlightCard>
            <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
              <p className="font-mono text-xs font-semibold uppercase tracking-wide text-muted">
                Blocked on Client
              </p>
              <p className="mt-2 text-3xl font-semibold tracking-tight text-amber-500">
                {
                  workspaceTasks.filter(
                    (t) => t.status === 'blocked_waiting_on_client',
                  ).length
                }
              </p>
            </SpotlightCard>
          </section>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold tracking-tight">
              Client Requests (Highest Risk First)
            </h2>

            {workspaceProjects.length === 0 ? (
              <div className="bento-card rounded-[24px] border-dashed p-8 text-center">
                <p className="text-sm font-medium">
                  No briefs in this workspace yet.
                </p>
                <p className="mt-1 text-xs text-muted">
                  Part 2 will attach the AI Intake &amp; Quote-Verification
                  pipeline here.
                </p>
              </div>
            ) : (
              <ul className="space-y-3.5">
                {workspaceProjects.map((project) => {
                  const projectItems = items.filter(
                    (i) => i.projectId === project.id,
                  );
                  const confirmedCount = projectItems.filter(
                    (i) => i.status === 'confirmed',
                  ).length;
                  const unresolvedCount = projectItems.filter(
                    (i) => i.status !== 'confirmed',
                  ).length;
                  const activeLink = links.find(
                    (l) => l.projectId === project.id && l.status === 'active',
                  );

                  return (
                    <li key={project.id}>
                      <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
                        <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-semibold">
                                {project.title}
                              </h3>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                                  project.riskLevel === 'high'
                                    ? 'bg-rose-500/15 text-rose-500'
                                    : project.riskLevel === 'medium'
                                      ? 'bg-amber-500/15 text-amber-500'
                                      : 'bg-emerald-500/15 text-emerald-500'
                                }`}
                              >
                                {project.riskLevel === 'high' && (
                                  <AlertTriangle
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                )}
                                {project.riskLevel === 'medium' && (
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                )}
                                {project.riskLevel === 'low' && (
                                  <CheckCircle2
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                )}
                                {project.riskLevel.toUpperCase()} RISK &middot;{' '}
                                {project.priorityScore}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-xs text-muted">
                              {project.clientName} &bull; Deadline:{' '}
                              {project.deadlineText} &bull; Budget:{' '}
                              {project.budgetText}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 font-mono text-xs">
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-600 dark:text-emerald-400">
                              {confirmedCount} Confirmed
                            </span>
                            <span className="rounded-full bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-600 dark:text-amber-400">
                              {unresolvedCount} Unresolved
                            </span>
                          </div>
                        </div>

                        {project.summary && (
                          <p className="relative z-10 mt-3 text-sm text-muted">
                            {project.summary}
                          </p>
                        )}

                        {activeLink && (
                          <p className="relative z-10 mt-3 inline-flex items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 font-mono text-xs font-medium text-indigo-600 dark:text-indigo-300">
                            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              Active Link: <code>/q/{activeLink.token}</code>
                            </span>
                          </p>
                        )}
                      </SpotlightCard>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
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
