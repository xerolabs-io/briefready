import { and, eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { WorkspaceTaskRow } from '@/components/tasks/types';
import { getDb } from '@/db';
import { activityEvents, projects, tasks, workspaceMembers } from '@/db/schema';
import { newId } from '@/lib/ids';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import { decryptProjectFields } from '@/lib/security/project-crypto';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';

const uuidSchema = z.string().uuid();

const checklistItemSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.string().trim().min(1).max(300),
  done: z.boolean(),
});

const patchTaskSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  status: z
    .enum(['ready_to_start', 'blocked_waiting_on_client', 'done'])
    .optional(),
  priority: z.enum(['urgent', 'high', 'normal', 'low']).optional(),
  estimatedHours: z.coerce.number().int().min(0).max(200).optional(),
  dueDateIso: z.string().datetime({ offset: true }).nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  assigneeMemberId: z.string().uuid().nullable().optional(),
  notes: z.string().max(12000).nullable().optional(),
  checklist: z.array(checklistItemSchema).max(40).optional(),
});

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<'/api/tasks/[id]'>,
) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
    readJsonBody: true,
    maxBodyBytes: 32 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx: workspaceCtx, parsed: rawBody, rateLimit } = guard;

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid task ID' }, { status: 400 });
  }

  const parsed = patchTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid task update', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();

  if (parsed.data.projectId) {
    const [projCheck] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.id, parsed.data.projectId),
          eq(projects.workspaceId, workspaceCtx.workspace.id),
        ),
      )
      .limit(1);

    if (!projCheck) {
      return Response.json({ error: 'Project not found' }, { status: 404 });
    }
  }

  if (parsed.data.assigneeMemberId) {
    const [seat] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, parsed.data.assigneeMemberId),
          eq(workspaceMembers.workspaceId, workspaceCtx.workspace.id),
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

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(tasks)
      .where(
        and(eq(tasks.id, id), eq(tasks.workspaceId, workspaceCtx.workspace.id)),
      )
      .limit(1);

    if (!existing) return null;

    const updates: Partial<typeof tasks.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.title !== undefined) updates.title = parsed.data.title;
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;
    if (parsed.data.priority !== undefined) {
      updates.priority = parsed.data.priority;
    }
    if (parsed.data.estimatedHours !== undefined) {
      updates.estimatedHours = parsed.data.estimatedHours;
    }
    if (parsed.data.dueDateIso !== undefined) {
      updates.dueDate = parsed.data.dueDateIso
        ? new Date(parsed.data.dueDateIso)
        : null;
    }
    if (parsed.data.projectId !== undefined) {
      updates.projectId = parsed.data.projectId;
    }
    if (parsed.data.assigneeMemberId !== undefined) {
      updates.assigneeMemberId = parsed.data.assigneeMemberId;
    }
    if (parsed.data.notes !== undefined) {
      updates.notes = parsed.data.notes;
    }
    if (parsed.data.checklist !== undefined) {
      updates.checklistJson = parsed.data.checklist;
    }

    const [row] = await tx
      .update(tasks)
      .set(updates)
      .where(eq(tasks.id, id))
      .returning();

    let projectTitle = 'Personal Workspace';
    if (row.projectId) {
      const [proj] = await tx
        .select({
          id: projects.id,
          workspaceId: projects.workspaceId,
          title: projects.title,
        })
        .from(projects)
        .where(eq(projects.id, row.projectId))
        .limit(1);
      if (proj) {
        projectTitle =
          decryptProjectFields({
            id: proj.id,
            workspaceId: proj.workspaceId,
            title: proj.title,
          }).title ?? proj.title;
      }
    }

    if (existing.status !== 'done' && row.status === 'done') {
      await tx.insert(activityEvents).values({
        id: newId(),
        workspaceId: workspaceCtx.workspace.id,
        projectId: row.projectId,
        eventType: 'task_completed',
        title: `Completed: ${row.title}`,
        detail: `${projectTitle} · ${row.estimatedHours}h`,
      });
    }

    const serialized: WorkspaceTaskRow = {
      id: row.id,
      projectId: row.projectId,
      projectTitle,
      briefItemId: row.briefItemId,
      title: row.title,
      status: row.status as WorkspaceTaskRow['status'],
      priority: row.priority as WorkspaceTaskRow['priority'],
      estimatedHours: row.estimatedHours,
      dueDateIso: row.dueDate ? row.dueDate.toISOString() : null,
      assigneeMemberId: row.assigneeMemberId ?? null,
      notes: row.notes ?? '',
      checklist: Array.isArray(row.checklistJson) ? row.checklistJson : [],
      position: row.position,
      createdAtIso: row.createdAt.toISOString(),
      updatedAtIso: row.updatedAt.toISOString(),
    };

    return serialized;
  });

  if (!updated) {
    return Response.json({ error: 'Task not found' }, { status: 404 });
  }

  return withRateLimitHeaders(Response.json({ task: updated }), rateLimit);
}

export async function DELETE(
  request: NextRequest,
  ctx: RouteContext<'/api/tasks/[id]'>,
) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;
  const { ctx: workspaceCtx, rateLimit } = guard;

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid task ID' }, { status: 400 });
  }

  const db = getDb();
  const deleted = await db
    .delete(tasks)
    .where(
      and(eq(tasks.id, id), eq(tasks.workspaceId, workspaceCtx.workspace.id)),
    )
    .returning({ id: tasks.id });

  if (deleted.length === 0) {
    return Response.json({ error: 'Task not found' }, { status: 404 });
  }

  return withRateLimitHeaders(Response.json({ deletedId: id }), rateLimit);
}
