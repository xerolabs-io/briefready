import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { projects, tasks, workspaces } from '@/db/schema';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';
import { canManageWorkspaceSettings } from '@/lib/team/rbac';

const updateWorkspaceSchema = z.object({
  weeklyCapacityHours: z.number().int().min(1).max(168).optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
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

  return withRateLimitHeaders(
    Response.json({
      mode: ctx.mode,
      role: ctx.role,
      availableWorkspaces: ctx.availableWorkspaces,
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
    }),
    rateLimit,
  );
}

export async function PATCH(request: Request) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
    readJsonBody: true,
    maxBodyBytes: 16 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx, parsed: rawBody, rateLimit } = guard;

  if (!canManageWorkspaceSettings(ctx.role)) {
    return withRateLimitHeaders(
      Response.json(
        { error: 'Only workspace owners or admins can update settings.' },
        { status: 403 },
      ),
      rateLimit,
    );
  }

  const parsed = updateWorkspaceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return withRateLimitHeaders(
      Response.json(
        { error: 'Invalid workspace update payload', details: parsed.error.flatten() },
        { status: 400 },
      ),
      rateLimit,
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

  return withRateLimitHeaders(Response.json({ workspace: updated }), rateLimit);
}
