import { and, eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityEvents, projects, tasks } from '@/db/schema';
import { newId } from '@/lib/ids';
import { getWorkspaceContext } from '@/lib/workspace';

const uuidSchema = z.string().uuid();

const patchTaskSchema = z.object({
  status: z.enum(['ready_to_start', 'blocked_waiting_on_client', 'done']),
});

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<'/api/tasks/[id]'>,
) {
  const workspaceCtx = await getWorkspaceContext();
  if (!workspaceCtx) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid task ID' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = patchTaskSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid task status update', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(tasks)
      .where(
        and(eq(tasks.id, id), eq(tasks.workspaceId, workspaceCtx.workspace.id)),
      )
      .limit(1);

    if (!existing) return null;

    const [row] = await tx
      .update(tasks)
      .set({
        status: parsed.data.status,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, id))
      .returning();

    if (existing.status !== 'done' && parsed.data.status === 'done') {
      const [proj] = await tx
        .select({ title: projects.title })
        .from(projects)
        .where(eq(projects.id, existing.projectId))
        .limit(1);

      await tx.insert(activityEvents).values({
        id: newId(),
        workspaceId: workspaceCtx.workspace.id,
        projectId: existing.projectId,
        eventType: 'task_completed',
        title: `Completed: ${existing.title}`,
        detail: proj ? `${proj.title} · ${existing.estimatedHours}h` : undefined,
      });
    }

    return row;
  });

  if (!updated) {
    return Response.json({ error: 'Task not found' }, { status: 404 });
  }

  return Response.json({ task: updated });
}
