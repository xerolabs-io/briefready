import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { WorkspaceNoteRow } from '@/components/tasks/types';
import { getDb } from '@/db';
import { projects, workspaceNotes } from '@/db/schema';
import { newId } from '@/lib/ids';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import { decryptProjectFields } from '@/lib/security/project-crypto';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';

const checklistItemSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.string().trim().min(1).max(300),
  done: z.boolean(),
});

const createNoteSchema = z.object({
  title: z.string().trim().min(1).max(160).optional().default('Untitled Note'),
  category: z
    .enum(['general', 'meeting', 'spec', 'checklist'])
    .optional()
    .default('general'),
  projectId: z.string().uuid().nullable().optional(),
  content: z.string().max(25000).optional().default(''),
  checklist: z.array(checklistItemSchema).max(60).optional().default([]),
  isPinned: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;
  const { ctx, rateLimit } = guard;

  const db = getDb();
  const [notesRows, projectRows] = await Promise.all([
    db
      .select()
      .from(workspaceNotes)
      .where(eq(workspaceNotes.workspaceId, ctx.workspace.id))
      .orderBy(desc(workspaceNotes.isPinned), desc(workspaceNotes.updatedAt)),
    db
      .select({
        id: projects.id,
        workspaceId: projects.workspaceId,
        title: projects.title,
      })
      .from(projects)
      .where(eq(projects.workspaceId, ctx.workspace.id)),
  ]);

  const projectMap = new Map(
    projectRows.map((p) => [
      p.id,
      decryptProjectFields({
        id: p.id,
        workspaceId: p.workspaceId,
        title: p.title,
      }).title ?? p.title,
    ]),
  );

  const notes: WorkspaceNoteRow[] = notesRows.map((n) => ({
    id: n.id,
    projectId: n.projectId,
    projectTitle: n.projectId ? (projectMap.get(n.projectId) ?? null) : null,
    title: n.title,
    category: n.category as WorkspaceNoteRow['category'],
    content: n.content,
    checklist: Array.isArray(n.checklistJson) ? n.checklistJson : [],
    isPinned: n.isPinned,
    createdAtIso: n.createdAt.toISOString(),
    updatedAtIso: n.updatedAt.toISOString(),
  }));

  return withRateLimitHeaders(Response.json({ notes }), rateLimit);
}

export async function POST(request: Request) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
    readJsonBody: true,
    maxBodyBytes: 48 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx, parsed: rawBody, rateLimit } = guard;

  const parsed = createNoteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid note payload' },
      { status: 400 },
    );
  }

  const db = getDb();
  let projectTitle: string | null = null;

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
    projectTitle =
      decryptProjectFields({
        id: proj.id,
        workspaceId: proj.workspaceId,
        title: proj.title,
      }).title ?? proj.title;
  }

  const now = new Date();
  const [created] = await db
    .insert(workspaceNotes)
    .values({
      id: newId(),
      workspaceId: ctx.workspace.id,
      projectId: parsed.data.projectId ?? null,
      title: parsed.data.title,
      category: parsed.data.category,
      content: parsed.data.content,
      checklistJson: parsed.data.checklist,
      isPinned: parsed.data.isPinned,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const note: WorkspaceNoteRow = {
    id: created.id,
    projectId: created.projectId,
    projectTitle,
    title: created.title,
    category: created.category as WorkspaceNoteRow['category'],
    content: created.content,
    checklist: Array.isArray(created.checklistJson) ? created.checklistJson : [],
    isPinned: created.isPinned,
    createdAtIso: created.createdAt.toISOString(),
    updatedAtIso: created.updatedAt.toISOString(),
  };

  return withRateLimitHeaders(
    Response.json({ note }, { status: 201 }),
    rateLimit,
  );
}
