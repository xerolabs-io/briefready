import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { WorkspaceTaskRow } from '@/components/tasks/types';
import { getDb } from '@/db';
import { projects, tasks, workspaceMembers } from '@/db/schema';
import { newId } from '@/lib/ids';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import { decryptProjectFields } from '@/lib/security/project-crypto';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';

const checklistItemSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.string().trim().min(1).max(300),
  done: z.boolean(),
});

const createTaskSchema = z.object({
  title: z.string().trim().min(2, 'Task title must be at least 2 characters').max(200),
  projectId: z.string().uuid().nullable().optional(),
  status: z
    .enum(['ready_to_start', 'blocked_waiting_on_client', 'done'])
    .optional()
    .default('ready_to_start'),
  priority: z
    .enum(['urgent', 'high', 'normal', 'low'])
    .optional()
    .default('normal'),
  estimatedHours: z.coerce.number().int().min(0).max(200).optional().default(2),
  dueDateIso: z.string().datetime({ offset: true }).nullable().optional(),
  assigneeMemberId: z.string().uuid().nullable().optional(),
  notes: z.string().max(12000).nullable().optional(),
  checklist: z.array(checklistItemSchema).max(40).optional().default([]),
});

export async function GET(request: Request) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;
  const { ctx, rateLimit } = guard;

  const db = getDb();
  const [workspaceProjects, workspaceTasks] = await Promise.all([
    db
      .select({
        id: projects.id,
        workspaceId: projects.workspaceId,
        title: projects.title,
        clientName: projects.clientName,
        triageStatus: projects.triageStatus,
        isCommitted: projects.isCommitted,
        estimatedHoursMin: projects.estimatedHoursMin,
        estimatedHoursMax: projects.estimatedHoursMax,
      })
      .from(projects)
      .where(eq(projects.workspaceId, ctx.workspace.id))
      .orderBy(desc(projects.updatedAt)),
    db
      .select()
      .from(tasks)
      .where(eq(tasks.workspaceId, ctx.workspace.id))
      .orderBy(asc(tasks.position), asc(tasks.createdAt)),
  ]);

  const projectMap = new Map(
    workspaceProjects.map((p) => {
      const dec = decryptProjectFields({
        id: p.id,
        workspaceId: p.workspaceId,
        title: p.title,
        clientName: p.clientName,
      });
      return [p.id, dec.title ?? p.title];
    }),
  );

  const serialized: WorkspaceTaskRow[] = workspaceTasks.map((t) => ({
    id: t.id,
    projectId: t.projectId,
    projectTitle: t.projectId
      ? (projectMap.get(t.projectId) ?? 'Client Project')
      : 'Personal Workspace',
    briefItemId: t.briefItemId,
    title: t.title,
    status: t.status as WorkspaceTaskRow['status'],
    priority: t.priority as WorkspaceTaskRow['priority'],
    estimatedHours: t.estimatedHours,
    dueDateIso: t.dueDate ? t.dueDate.toISOString() : null,
    assigneeMemberId: t.assigneeMemberId ?? null,
    notes: t.notes ?? '',
    checklist: Array.isArray(t.checklistJson) ? t.checklistJson : [],
    position: t.position,
    createdAtIso: t.createdAt.toISOString(),
    updatedAtIso: t.updatedAt.toISOString(),
  }));

  return withRateLimitHeaders(Response.json({ tasks: serialized }), rateLimit);
}

export async function POST(request: Request) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
    readJsonBody: true,
    maxBodyBytes: 32 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx, parsed: rawBody, rateLimit } = guard;

  const parsed = createTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid task payload' },
      { status: 400 },
    );
  }

  const db = getDb();
  let linkedProjectTitle = 'Personal Workspace';

  if (parsed.data.projectId) {
    const [proj] = await db
      .select({
        id: projects.id,
        workspaceId: projects.workspaceId,
        title: projects.title,
      })
      .from(projects)
      .where(
        and(
          eq(projects.id, parsed.data.projectId),
          eq(projects.workspaceId, ctx.workspace.id),
        ),
      )
      .limit(1);

    if (!proj) {
      return Response.json({ error: 'Selected project not found' }, { status: 404 });
    }
    linkedProjectTitle =
      decryptProjectFields({
        id: proj.id,
        workspaceId: proj.workspaceId,
        title: proj.title,
      }).title ?? proj.title;
  }

  if (parsed.data.assigneeMemberId) {
    const [seat] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, parsed.data.assigneeMemberId),
          eq(workspaceMembers.workspaceId, ctx.workspace.id),
          eq(workspaceMembers.status, 'active'),
        ),
      )
      .limit(1);
    if (!seat) {
      return Response.json(
        { error: 'Selected assignee is not an active workspace member.' },
        { status: 400 },
      );
    }
  }

  const existingTasks = await db
    .select({ position: tasks.position })
    .from(tasks)
    .where(eq(tasks.workspaceId, ctx.workspace.id));

  const nextPosition =
    existingTasks.reduce((max, row) => Math.max(max, row.position), 0) + 1;

  const now = new Date();
  const [created] = await db
    .insert(tasks)
    .values({
      id: newId(),
      workspaceId: ctx.workspace.id,
      projectId: parsed.data.projectId ?? null,
      briefItemId: null,
      title: parsed.data.title,
      status: parsed.data.status,
      priority: parsed.data.priority,
      estimatedHours: parsed.data.estimatedHours,
      dueDate: parsed.data.dueDateIso ? new Date(parsed.data.dueDateIso) : null,
      assigneeMemberId: parsed.data.assigneeMemberId ?? null,
      notes: parsed.data.notes ?? null,
      checklistJson: parsed.data.checklist,
      position: nextPosition,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const serialized: WorkspaceTaskRow = {
    id: created.id,
    projectId: created.projectId,
    projectTitle: linkedProjectTitle,
    briefItemId: created.briefItemId,
    title: created.title,
    status: created.status as WorkspaceTaskRow['status'],
    priority: created.priority as WorkspaceTaskRow['priority'],
    estimatedHours: created.estimatedHours,
    dueDateIso: created.dueDate ? created.dueDate.toISOString() : null,
    assigneeMemberId: created.assigneeMemberId ?? null,
    notes: created.notes ?? '',
    checklist: Array.isArray(created.checklistJson) ? created.checklistJson : [],
    position: created.position,
    createdAtIso: created.createdAt.toISOString(),
    updatedAtIso: created.updatedAt.toISOString(),
  };

  return withRateLimitHeaders(
    Response.json({ task: serialized }, { status: 201 }),
    rateLimit,
  );
}
