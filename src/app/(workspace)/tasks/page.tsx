import { asc, desc, eq, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { TasksWorkspace } from '@/components/tasks/TasksWorkspace';
import { TasksSkeleton } from '@/components/skeletons/PageSkeletons';
import type {
  TaskProjectOption,
  WorkspaceNoteRow,
  WorkspaceTaskRow,
} from '@/components/tasks/types';
import { getReadDb, toSerializableDatabaseError } from '@/db';
import {
  clarificationLinks,
  projects,
  tasks,
  workspaceNotes,
} from '@/db/schema';
import { decryptProjectRow } from '@/lib/security/project-crypto';
import { loadActiveTeamMembers } from '@/lib/team/members';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'To-Do & Workspace Notes',
  robots: { index: false, follow: false },
};

async function TasksContent() {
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
  let workspaceTasks;
  let notesRows;
  let activeLinks;
  let teamMembers;
  try {
    [rawProjects, workspaceTasks, notesRows, activeLinks, teamMembers] =
      await Promise.all([
        db
          .select()
          .from(projects)
          .where(eq(projects.workspaceId, ctx.workspace.id))
          .orderBy(desc(projects.updatedAt)),
        db
          .select()
          .from(tasks)
          .where(eq(tasks.workspaceId, ctx.workspace.id))
          .orderBy(asc(tasks.position), asc(tasks.createdAt)),
        db
          .select()
          .from(workspaceNotes)
          .where(eq(workspaceNotes.workspaceId, ctx.workspace.id))
          .orderBy(desc(workspaceNotes.isPinned), desc(workspaceNotes.updatedAt)),
        db
          .select({
            projectId: clarificationLinks.projectId,
            token: clarificationLinks.token,
            status: clarificationLinks.status,
            linkType: clarificationLinks.linkType,
          })
          .from(clarificationLinks)
          .where(inArray(clarificationLinks.projectId, workspaceProjectIdSubquery)),
        loadActiveTeamMembers(ctx.workspace.id, { preferReadHttp: true }),
      ]);
  } catch (error) {
    console.error('Tasks workspace database query failed:', error);
    throw toSerializableDatabaseError(error);
  }

  const workspaceProjects = rawProjects.map((p) => decryptProjectRow(p));

  const activeTokenByProject = new Map<string, string>();
  for (const link of activeLinks) {
    if (
      link.status === 'active' &&
      link.linkType !== 'contract_approval' &&
      !activeTokenByProject.has(link.projectId)
    ) {
      activeTokenByProject.set(link.projectId, link.token);
    }
  }

  const projectTitleById = new Map(
    workspaceProjects.map((p) => [p.id, p.title]),
  );

  const projectOptions: TaskProjectOption[] = workspaceProjects.map((p) => ({
    id: p.id,
    title: p.title,
    clientName: p.clientName,
    triageStatus: p.triageStatus,
    isCommitted: p.isCommitted,
    estimatedHoursMin: p.estimatedHoursMin,
    estimatedHoursMax: p.estimatedHoursMax,
    leadMemberId: p.leadMemberId ?? null,
    activeLinkToken: activeTokenByProject.get(p.id) ?? null,
  }));

  const serializedTasks: WorkspaceTaskRow[] = workspaceTasks.map((t) => ({
    id: t.id,
    projectId: t.projectId,
    projectTitle: t.projectId
      ? (projectTitleById.get(t.projectId) ?? 'Client Project')
      : 'Personal Workspace',
    briefItemId: t.briefItemId,
    title: t.title,
    status: t.status as WorkspaceTaskRow['status'],
    priority: t.priority as WorkspaceTaskRow['priority'],
    estimatedHours: t.estimatedHours,
    dueDateIso: t.dueDate ? t.dueDate.toISOString() : null,
    notes: t.notes ?? '',
    checklist: Array.isArray(t.checklistJson) ? t.checklistJson : [],
    position: t.position,
    assigneeMemberId: t.assigneeMemberId ?? null,
    createdAtIso: t.createdAt.toISOString(),
    updatedAtIso: t.updatedAt.toISOString(),
  }));

  const serializedNotes: WorkspaceNoteRow[] = notesRows.map((n) => ({
    id: n.id,
    projectId: n.projectId,
    projectTitle: n.projectId
      ? (projectTitleById.get(n.projectId) ?? null)
      : null,
    title: n.title,
    category: n.category as WorkspaceNoteRow['category'],
    content: n.content,
    checklist: Array.isArray(n.checklistJson) ? n.checklistJson : [],
    isPinned: n.isPinned,
    createdAtIso: n.createdAt.toISOString(),
    updatedAtIso: n.updatedAt.toISOString(),
  }));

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

  return (
    <>
      {ctx.mode === 'demo' && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-3">
          <p className="text-[13px] text-[var(--t-text-secondary)]">
            <strong className="font-semibold text-[var(--t-text-strong)]">
              Demo Mode:
            </strong>{' '}
            Previewing with sample tasks, notes, and client projects.
          </p>
          <DemoBannerActions />
        </div>
      )}
      <TasksWorkspace
        initialTasks={serializedTasks}
        initialNotes={serializedNotes}
        projects={projectOptions}
        teamMembers={teamMembers}
        weeklyCapacityHours={ctx.workspace.weeklyCapacityHours}
        committedHours={committedHours}
        renderedAtIso={new Date().toISOString()}
      />
    </>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<TasksSkeleton />}>
      <TasksContent />
    </Suspense>
  );
}
