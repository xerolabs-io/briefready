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
  type DashboardClientReply,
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
import {
  decryptBriefItemRow,
  decryptClarificationLinkRow,
  decryptClarificationQuestionRow,
  decryptProjectRow,
} from '@/lib/security/project-crypto';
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
  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const db = getDb();

  const [rawProjects, workspaceTasks, recentEvents] = await Promise.all([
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

  const workspaceProjects = rawProjects.map((p) => decryptProjectRow(p));
  const projectIds = workspaceProjects.map((p) => p.id);

  const [rawItems, rawLinks] = projectIds.length
    ? await Promise.all([
        db
          .select()
          .from(briefItems)
          .where(inArray(briefItems.projectId, projectIds)),
        db
          .select()
          .from(clarificationLinks)
          .where(inArray(clarificationLinks.projectId, projectIds))
          .orderBy(desc(clarificationLinks.submittedAt), desc(clarificationLinks.createdAt)),
      ])
    : [[], []];

  const items = rawItems.map((i) => decryptBriefItemRow(i));
  const links = rawLinks.map((l) => decryptClarificationLinkRow(l));

  const allLinkIds = links.map((l) => l.id);
  const rawLinkQuestions = allLinkIds.length
    ? await db
        .select()
        .from(clarificationQuestions)
        .where(inArray(clarificationQuestions.linkId, allLinkIds))
        .orderBy(asc(clarificationQuestions.priorityOrder))
    : [];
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
        deadlineText: project.deadlineText,
        budgetText: project.budgetText,
        estimatedHoursMin: project.estimatedHoursMin,
        estimatedHoursMax: project.estimatedHoursMax,
        isCommitted: project.isCommitted,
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
    dueDateIso: t.dueDate ? t.dueDate.toISOString() : null,
  }));

  const clientReplies: DashboardClientReply[] = links
    .filter((l) => l.status === 'submitted')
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

  const activities: DashboardActivityItem[] =
    recentEvents.length > 0
      ? recentEvents.map((e) => ({
          id: e.id,
          projectId: e.projectId,
          eventType: e.eventType,
          title: sanitizeActivityText(e.title),
          detail: e.detail ? sanitizeActivityText(e.detail) : null,
          createdAtIso: e.createdAt.toISOString(),
        }))
      : workspaceProjects.slice(0, 5).map((p) => ({
          id: `activity-${p.id}`,
          projectId: p.id,
          eventType:
            p.triageStatus === 'needs_reply' ? 'gaps_flagged' : 'project_created',
          title: `${p.title} (${p.clientName})`,
          detail: null,
          createdAtIso: p.updatedAt.toISOString(),
        }));

  const renderedAtIso = new Date().toISOString();

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="bento-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-5 py-3.5">
          <p className="text-[13px] text-muted">
            <strong className="font-semibold text-[var(--text-main)]">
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
      />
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
                <p className="text-[14px] font-medium text-muted">
                  Loading workspace&hellip;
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
