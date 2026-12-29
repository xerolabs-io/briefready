import type { Metadata } from 'next';
import { desc, eq, inArray } from 'drizzle-orm';
import { cacheLife } from 'next/cache';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import {
  ProjectsDirectory,
  type ProjectCardItem,
} from '@/components/projects/ProjectsDirectory';
import { ProjectsSkeleton } from '@/components/skeletons/PageSkeletons';
import { getReadDb, toSerializableDatabaseError } from '@/db';
import { briefItems, clarificationLinks, projects, tasks } from '@/db/schema';
import {
  decryptBriefItemRow,
  decryptClarificationLinkRow,
  decryptProjectRow,
} from '@/lib/security/project-crypto';
import { computeAgencyCapacity } from '@/lib/team/capacity';
import { loadActiveTeamMembers } from '@/lib/team/members';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'My Projects',
  robots: { index: false, follow: false },
};

async function ProjectsContent() {
  'use cache: private';
  cacheLife({ stale: 45, revalidate: 60 });

  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const db = getReadDb();
  const workspaceProjectIdSubquery = db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.workspaceId, ctx.workspace.id));

  let rawProjects;
  let rawItems;
  let rawLinks;
  let workspaceTasks;
  let teamMembers;
  try {
    [rawProjects, rawItems, rawLinks, workspaceTasks, teamMembers] =
      await Promise.all([
        db
          .select()
          .from(projects)
          .where(eq(projects.workspaceId, ctx.workspace.id))
          .orderBy(desc(projects.updatedAt), desc(projects.priorityScore)),
        db
          .select()
          .from(briefItems)
          .where(inArray(briefItems.projectId, workspaceProjectIdSubquery)),
        db
          .select()
          .from(clarificationLinks)
          .where(inArray(clarificationLinks.projectId, workspaceProjectIdSubquery)),
        db
          .select()
          .from(tasks)
          .where(eq(tasks.workspaceId, ctx.workspace.id)),
        loadActiveTeamMembers(ctx.workspace.id, { preferReadHttp: true }),
      ]);
  } catch (error) {
    console.error('Projects directory database query failed:', error);
    throw toSerializableDatabaseError(error);
  }

  const workspaceProjects = rawProjects.map((p) => decryptProjectRow(p));
  const items = rawItems.map((i) => decryptBriefItemRow(i));
  const links = rawLinks.map((l) => decryptClarificationLinkRow(l));
  const agencyCapacity = computeAgencyCapacity(
    teamMembers,
    workspaceProjects,
    workspaceTasks,
  );

  const cards: ProjectCardItem[] = workspaceProjects.map((project) => {
    const projectItems = items.filter((i) => i.projectId === project.id);
    const projectLinks = links.filter(
      (l) => l.projectId === project.id && l.linkType !== 'contract_approval',
    );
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

      <ProjectsDirectory
        projects={cards}
        renderedAtIso={renderedAtIso}
        teamCapacity={agencyCapacity}
      />
    </>
  );
}

export default function ProjectsIndexPage() {
  return (
    <Suspense fallback={<ProjectsSkeleton />}>
      <ProjectsContent />
    </Suspense>
  );
}
