import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { projects, tasks, workspaces } from '@/db/schema';
import { getWorkspaceContext } from '@/lib/workspace';

const updateWorkspaceSchema = z.object({
  weeklyCapacityHours: z.number().int().min(1).max(168).optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
});

export async function GET() {
  const ctx = await getWorkspaceContext();
  if (!ctx) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const [workspaceProjects, workspaceTasks] = await Promise.all([
    db
      .select()
      .from(projects)
      .where(eq(projects.workspaceId, ctx.workspace.id))
      .orderBy(desc(projects.priorityScore), desc(projects.createdAt)),
    db
      .select()
      .from(tasks)
      .where(eq(tasks.workspaceId, ctx.workspace.id)),
  ]);

  const committedHours = workspaceProjects
    .filter((p) => p.isCommitted && p.triageStatus !== 'completed' && p.triageStatus !== 'archived')
    .reduce((sum, p) => sum + (p.estimatedHoursMax ?? p.estimatedHoursMin ?? 0), 0);

  return Response.json({
    mode: ctx.mode,
    workspace: {
      id: ctx.workspace.id,
      displayName: ctx.workspace.displayName,
      email: ctx.workspace.email,
      isDemo: ctx.workspace.isDemo,
      weeklyCapacityHours: ctx.workspace.weeklyCapacityHours,
      committedHours,
    },
    counts: {
      totalProjects: workspaceProjects.length,
      needsReply: workspaceProjects.filter((p) => p.triageStatus === 'needs_reply').length,
      readyToBuild: workspaceProjects.filter((p) => p.triageStatus === 'ready_to_build').length,
      readyTasks: workspaceTasks.filter((t) => t.status === 'ready_to_start').length,
      blockedTasks: workspaceTasks.filter((t) => t.status === 'blocked_waiting_on_client').length,
      doneTasks: workspaceTasks.filter((t) => t.status === 'done').length,
    },
  });
}

export async function PATCH(request: Request) {
  const ctx = await getWorkspaceContext();
  if (!ctx) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = updateWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid workspace update payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const updates: Partial<typeof workspaces.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (parsed.data.weeklyCapacityHours !== undefined) {
    updates.weeklyCapacityHours = parsed.data.weeklyCapacityHours;
  }
  if (parsed.data.displayName !== undefined) {
    updates.displayName = parsed.data.displayName;
  }

  const db = getDb();
  const [updated] = await db
    .update(workspaces)
    .set(updates)
    .where(eq(workspaces.id, ctx.workspace.id))
    .returning();

  return Response.json({ workspace: updated });
}
