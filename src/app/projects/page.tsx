import type { Metadata } from 'next';
import { desc, eq, inArray } from 'drizzle-orm';
import { io } from 'next/cache';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  ProjectsDirectory,
  type ProjectCardItem,
} from '@/components/projects/ProjectsDirectory';
import { getReadDb } from '@/db';
import { briefItems, clarificationLinks, projects, tasks } from '@/db/schema';
import { hasClerkPublicConfig } from '@/lib/clerk-config';
import {
  decryptBriefItemRow,
  decryptClarificationLinkRow,
  decryptProjectRow,
} from '@/lib/security/project-crypto';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'My Projects',
  robots: { index: false, follow: false },
};

async function ProjectsContent() {
  await io();
  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const db = getReadDb();

  const rawProjects = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, ctx.workspace.id))
    .orderBy(desc(projects.updatedAt), desc(projects.priorityScore));

  const workspaceProjects = rawProjects.map((p) => decryptProjectRow(p));

  const projectIds = workspaceProjects.map((p) => p.id);

  const [rawItems, rawLinks, workspaceTasks] = projectIds.length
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

  const items = rawItems.map((i) => decryptBriefItemRow(i));
  const links = rawLinks.map((l) => decryptClarificationLinkRow(l));

  const cards: ProjectCardItem[] = workspaceProjects.map((project) => {
    const projectItems = items.filter((i) => i.projectId === project.id);
    const projectLinks = links.filter((l) => l.projectId === project.id);
    const activeLink = projectLinks.find((l) => l.status === 'active');
    const hasSubmittedReply = projectLinks.some((l) => l.status === 'submitted');
    const projectTasks = workspaceTasks.filter(
      (t) => t.projectId === project.id,
    );

    return {
      id: project.id,
      title: project.title,
      clientName: project.clientName,
      triageStatus: project.triageStatus,
      riskLevel: project.riskLevel,
      summary: project.summary,
      deadlineText: project.deadlineText,
      budgetText: project.budgetText,
      estimatedHoursMin: project.estimatedHoursMin,
      estimatedHoursMax: project.estimatedHoursMax,
      isCommitted: project.isCommitted,
      confirmedCount: projectItems.filter((i) => i.status === 'confirmed')
        .length,
      unresolvedCount: projectItems.filter((i) => i.status !== 'confirmed')
        .length,
      totalTasks: projectTasks.length,
      readyTasks: projectTasks.filter((t) => t.status === 'ready_to_start')
        .length,
      activeLinkToken: activeLink?.token ?? null,
      hasSubmittedReply,
      updatedAtIso: project.updatedAt.toISOString(),
    };
  });

  const renderedAtIso = new Date().toISOString();

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-3">
          <p className="text-[13px] text-[var(--t-text-secondary)]">
            <strong className="font-semibold text-[var(--t-text-strong)]">
              Demo Mode:
            </strong>{' '}
            Previewing with sample client projects and live tools.
          </p>
          <DemoBannerActions />
        </div>
      )}

      <ProjectsDirectory projects={cards} renderedAtIso={renderedAtIso} />
    </>
  );
}

export default function ProjectsIndexPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="projects-page-shell min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4 sm:gap-5">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="projects" />

        <main className="flex-1 space-y-4 sm:space-y-5">
          <Suspense
            fallback={
              <div className="flex min-h-64 items-center justify-center rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-8">
                <p className="text-[14px] font-medium text-[var(--t-text-muted)]">
                  Loading projects&hellip;
                </p>
              </div>
            }
          >
            <ProjectsContent />
          </Suspense>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
