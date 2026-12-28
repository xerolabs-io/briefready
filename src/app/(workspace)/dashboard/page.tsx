import type { Metadata } from 'next';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { cacheLife } from 'next/cache';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import {
  DashboardOverview,
  type DashboardActivityItem,
  type DashboardClientReply,
  type DashboardProjectSummary,
  type DashboardTaskItem,
} from '@/components/dashboard/DashboardOverview';
import { DashboardSkeleton } from '@/components/skeletons/PageSkeletons';
import { getReadDb, toSerializableDatabaseError } from '@/db';
import {
  activityEvents,
  briefItems,
  clarificationLinks,
  clarificationQuestions,
  projects,
  tasks,
} from '@/db/schema';
import { decryptProjectRow } from '@/lib/security/project-crypto';
import {
  decryptBriefItemRow,
  decryptClarificationLinkRow,
  decryptClarificationQuestionRow,
} from '@/lib/security/project-crypto';
import { buildOverdueDashboardAlerts } from '@/lib/clarification/stale-links';
import { loadActiveTeamMembers } from '@/lib/team/members';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

function sanitizeActivityText(text: string): string {
  return text
    .replace(/v1\s*(?:→|->)\s*v2/gi, 'brief updated')
    .replace(/updated to v\d+/gi, 'brief updated')
    .replace(/\bon\s+\/q\/[a-z0-9_-]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

async function DashboardContent() {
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
  const workspaceLinkIdSubquery = db
    .select({ id: clarificationLinks.id })
    .from(clarificationLinks)
    .innerJoin(projects, eq(clarificationLinks.projectId, projects.id))
    .where(eq(projects.workspaceId, ctx.workspace.id));

  let rawProjects;
  let workspaceTasks;
  let recentEvents;
  let rawItems;
  let rawLinks;
  let rawLinkQuestions;
  let teamMembers;
  try {
    [
      rawProjects,
      workspaceTasks,
      recentEvents,
      rawItems,
      rawLinks,
      rawLinkQuestions,
      teamMembers,
    ] = await Promise.all([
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
        .limit(100),
      db
        .select()
        .from(briefItems)
        .where(inArray(briefItems.projectId, workspaceProjectIdSubquery)),
      db
        .select()
        .from(clarificationLinks)
        .where(inArray(clarificationLinks.projectId, workspaceProjectIdSubquery))
        .orderBy(
          desc(clarificationLinks.submittedAt),
          desc(clarificationLinks.createdAt),
        ),
      db
        .select()
        .from(clarificationQuestions)
        .where(inArray(clarificationQuestions.linkId, workspaceLinkIdSubquery))
        .orderBy(asc(clarificationQuestions.priorityOrder)),
      loadActiveTeamMembers(ctx.workspace.id, { preferReadHttp: true }),
    ]);
  } catch (error) {
    console.error('Dashboard database query failed:', error);
    throw toSerializableDatabaseError(error);
  }

  const workspaceProjects = rawProjects.map((p) => decryptProjectRow(p));
  const items = rawItems.map((i) => decryptBriefItemRow(i));
  const links = rawLinks.map((l) => decryptClarificationLinkRow(l));
  const linkQuestions = rawLinkQuestions.map((q) =>
    decryptClarificationQuestionRow(q),
  );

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

  const projectById = new Map(workspaceProjects.map((p) => [p.id, p]));

  const projectSummaries: DashboardProjectSummary[] = workspaceProjects.map(
    (project) => {
      const projectItems = items.filter((i) => i.projectId === project.id);
      const activeLink = links.find(
        (l) =>
          l.projectId === project.id &&
          l.status === 'active' &&
          l.linkType !== 'contract_approval',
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
        deadlineText: project.deadlineText,
        budgetText: project.budgetText,
        estimatedHoursMin: project.estimatedHoursMin,
        estimatedHoursMax: project.estimatedHoursMax,
        isCommitted: project.isCommitted,
        leadMemberId: project.leadMemberId ?? null,
        confirmedCount: projectItems.filter((i) => i.status === 'confirmed')
          .length,
        unresolvedCount: projectItems.filter((i) => i.status !== 'confirmed')
          .length,
        activeLinkToken: activeLink?.token ?? null,
        activeLinkQuestionCount: activeQuestionCount,
        updatedAtIso: project.updatedAt.toISOString(),
      };
    },
  );

  const taskItems: DashboardTaskItem[] = workspaceTasks.map((t) => ({
    id: t.id,
    projectId: t.projectId,
    projectTitle: t.projectId
      ? (projectById.get(t.projectId)?.title ?? 'Client Project')
      : 'Personal Workspace',
    title: t.title,
    status: t.status as DashboardTaskItem['status'],
    estimatedHours: t.estimatedHours,
    assigneeMemberId: t.assigneeMemberId ?? null,
    dueDateIso: t.dueDate ? t.dueDate.toISOString() : null,
  }));

  const clientReplies: DashboardClientReply[] = links
    .filter(
      (l) => l.status === 'submitted' && l.linkType !== 'contract_approval',
    )
    .map((l) => {
      const proj = projectById.get(l.projectId);
      const answers = linkQuestions
        .filter((q) => q.linkId === l.id)
        .map((q) => ({
          id: q.id,
          questionText: q.questionText,
          answerText: q.answerText,
          answerClarity: q.answerClarity,
        }));
      return {
        linkId: l.id,
        projectId: l.projectId,
        projectTitle: proj?.title ?? 'Client Project',
        clientName: proj?.clientName ?? 'Client',
        clientNote: l.clientNote,
        submittedAtIso: (l.submittedAt ?? l.createdAt).toISOString(),
        answers,
      };
    });

  const renderedAtDate = new Date();
  const renderedAtIso = renderedAtDate.toISOString();

  const overdueAlerts = buildOverdueDashboardAlerts(
    links.filter((l) => l.linkType !== 'contract_approval'),
    projectById,
    renderedAtDate.getTime(),
  );
  const overdueProjectIds = new Set(
    overdueAlerts
      .map((a) => a.projectId)
      .filter((id): id is string => Boolean(id)),
  );

  const regularActivities: DashboardActivityItem[] =
    recentEvents.length > 0
      ? recentEvents
          .filter(
            (e) =>
              e.eventType !== 'link_overdue' &&
              !(
                e.eventType === 'link_generated' &&
                e.projectId &&
                overdueProjectIds.has(e.projectId)
              ),
          )
          .map((e) => ({
            id: e.id,
            projectId: e.projectId,
            eventType: e.eventType,
            title: sanitizeActivityText(e.title),
            detail: e.detail ? sanitizeActivityText(e.detail) : null,
            createdAtIso: e.createdAt.toISOString(),
          }))
      : workspaceProjects
          .filter((p) => !overdueProjectIds.has(p.id))
          .slice(0, 5)
          .map((p) => ({
            id: `activity-${p.id}`,
            projectId: p.id,
            eventType:
              p.triageStatus === 'needs_reply'
                ? 'gaps_flagged'
                : 'project_created',
            title: `${p.title} (${p.clientName})`,
            detail: null,
            createdAtIso: p.updatedAt.toISOString(),
          }));

  const activities: DashboardActivityItem[] = [
    ...overdueAlerts,
    ...regularActivities,
  ];

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-3">
          <p className="text-[13.5px] text-[var(--t-text-secondary)]">
            <strong className="font-semibold text-[var(--t-text-strong)]">
              Demo Mode:
            </strong>{' '}
            Previewing with sample client projects and live tools.
          </p>
          <DemoBannerActions />
        </div>
      )}

      <DashboardOverview
        workspaceName={
          ctx.mode === 'demo' || ctx.workspace.displayName === 'Judge Demo Workspace'
            ? 'Workspace Overview'
            : ctx.workspace.displayName
        }
        weeklyCapacityHours={ctx.workspace.weeklyCapacityHours}
        committedHours={committedHours}
        projects={projectSummaries}
        activities={activities}
        tasks={taskItems}
        clientReplies={clientReplies}
        renderedAtIso={renderedAtIso}
        currentRole={ctx.role}
        currentMemberId={ctx.memberId}
        availableWorkspaces={ctx.availableWorkspaces}
        teamMembers={teamMembers}
        isDemo={ctx.mode === 'demo'}
      />
    </>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
