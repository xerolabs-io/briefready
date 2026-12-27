import { and, eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { WorkspaceNoteRow } from '@/components/tasks/types';
import { getDb } from '@/db';
import { projects, workspaceNotes } from '@/db/schema';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import { decryptProjectFields } from '@/lib/security/project-crypto';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';

const uuidSchema = z.string().uuid();

const checklistItemSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.string().trim().min(1).max(300),
  done: z.boolean(),
});

const patchNoteSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  category: z.enum(['general', 'meeting', 'spec', 'checklist']).optional(),
  projectId: z.string().uuid().nullable().optional(),
  content: z.string().max(25000).optional(),
  checklist: z.array(checklistItemSchema).max(60).optional(),
  isPinned: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<'/api/notes/[id]'>,
) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
    readJsonBody: true,
    maxBodyBytes: 48 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx: workspaceCtx, parsed: rawBody, rateLimit } = guard;

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid note ID' }, { status: 400 });
  }

  const parsed = patchNoteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid note update', details: parsed.error.flatten() },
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

  const updates: Partial<typeof workspaceNotes.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (parsed.data.title !== undefined) updates.title = parsed.data.title;
  if (parsed.data.category !== undefined) {
    updates.category = parsed.data.category;
  }
  if (parsed.data.projectId !== undefined) {
    updates.projectId = parsed.data.projectId;
  }
  if (parsed.data.content !== undefined) updates.content = parsed.data.content;
  if (parsed.data.checklist !== undefined) {
    updates.checklistJson = parsed.data.checklist;
  }
  if (parsed.data.isPinned !== undefined) updates.isPinned = parsed.data.isPinned;

  const [updated] = await db
    .update(workspaceNotes)
    .set(updates)
    .where(
      and(
        eq(workspaceNotes.id, id),
        eq(workspaceNotes.workspaceId, workspaceCtx.workspace.id),
      ),
    )
    .returning();

  if (!updated) {
    return Response.json({ error: 'Note not found' }, { status: 404 });
  }

  let projectTitle: string | null = null;
  if (updated.projectId) {
    const [proj] = await db
      .select({
        id: projects.id,
        workspaceId: projects.workspaceId,
        title: projects.title,
      })
      .from(projects)
      .where(eq(projects.id, updated.projectId))
      .limit(1);
    projectTitle = proj
      ? (decryptProjectFields({
          id: proj.id,
          workspaceId: proj.workspaceId,
          title: proj.title,
        }).title ?? proj.title)
      : null;
  }

  const note: WorkspaceNoteRow = {
    id: updated.id,
    projectId: updated.projectId,
    projectTitle,
    title: updated.title,
    category: updated.category as WorkspaceNoteRow['category'],
    content: updated.content,
    checklist: Array.isArray(updated.checklistJson) ? updated.checklistJson : [],
    isPinned: updated.isPinned,
    createdAtIso: updated.createdAt.toISOString(),
    updatedAtIso: updated.updatedAt.toISOString(),
  };

  return withRateLimitHeaders(Response.json({ note }), rateLimit);
}

export async function DELETE(
  request: NextRequest,
  ctx: RouteContext<'/api/notes/[id]'>,
) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;
  const { ctx: workspaceCtx, rateLimit } = guard;

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid note ID' }, { status: 400 });
  }

  const db = getDb();
  const deleted = await db
    .delete(workspaceNotes)
    .where(
      and(
        eq(workspaceNotes.id, id),
        eq(workspaceNotes.workspaceId, workspaceCtx.workspace.id),
      ),
    )
    .returning({ id: workspaceNotes.id });

  if (deleted.length === 0) {
    return Response.json({ error: 'Note not found' }, { status: 404 });
  }

  return withRateLimitHeaders(Response.json({ deletedId: id }), rateLimit);
}
