import { asc, desc, eq, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { DemoBannerActions } from '@/components/DemoBannerActions';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { TasksWorkspace } from '@/components/tasks/TasksWorkspace';
import type {
  TaskProjectOption,
  WorkspaceNoteRow,
  WorkspaceTaskRow,
} from '@/components/tasks/types';
import { getReadDb } from '@/db';
import {
  clarificationLinks,
  projects,
  tasks,
  workspaceNotes,
} from '@/db/schema';
import { hasClerkPublicConfig } from '@/lib/clerk-config';
import { decryptProjectRow } from '@/lib/security/project-crypto';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'To-Do & Workspace Notes',
  robots: { index: false, follow: false },
};

async function TasksContent() {
  await connection();

  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect('/sign-in');
  }

  const db = getReadDb();
  const [rawProjects, workspaceTasks, notesRows] = await Promise.all([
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
  ]);

  const workspaceProjects = rawProjects.map((p) => decryptProjectRow(p));

  const projectIds = workspaceProjects.map((p) => p.id);
  const activeLinks = projectIds.length
    ? await db
        .select({
          projectId: clarificationLinks.projectId,
          token: clarificationLinks.token,
          status: clarificationLinks.status,
        })
        .from(clarificationLinks)
        .where(inArray(clarificationLinks.projectId, projectIds))
    : [];

  const activeTokenByProject = new Map<string, string>();
  for (const link of activeLinks) {
    if (link.status === 'active' && !activeTokenByProject.has(link.projectId)) {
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
        weeklyCapacityHours={ctx.workspace.weeklyCapacityHours}
        committedHours={committedHours}
        renderedAtIso={new Date().toISOString()}
      />
    </>
  );
}

export default function TasksPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="tasks-page-shell min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4 sm:gap-5">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="tasks" />

        <main className="flex-1">
          <Suspense
            fallback={
              <div className="flex min-h-72 items-center justify-center rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-8">
                <p className="text-[14px] font-medium text-[var(--t-text-muted)]">
                  Loading tasks and notes&hellip;
                </p>
              </div>
            }
          >
            <TasksContent />
          </Suspense>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
