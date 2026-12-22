import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import {
  activityEvents,
  briefItems,
  briefVersions,
  clarificationLinks,
  clarificationQuestions,
  projectMessages,
  projects,
  tasks,
  type BriefDiff,
  type BriefSnapshot,
} from '@/db/schema';
import { computePriorityAndRisk, scanMessageSignals } from '@/lib/analyzer/rules';
import { newId } from '@/lib/ids';
import { getWorkspaceContext } from '@/lib/workspace';

const uuidSchema = z.string().uuid();

const patchProjectSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  clientName: z.string().trim().min(1).max(100).optional(),
  triageStatus: z
    .enum(['needs_reply', 'ready_to_build', 'in_progress', 'completed', 'archived'])
    .optional(),
  isCommitted: z.boolean().optional(),
  deadlineText: z.string().trim().min(1).max(160).optional(),
  budgetText: z.string().trim().min(1).max(160).optional(),
  estimatedHoursMin: z.number().int().min(1).max(500).optional(),
  estimatedHoursMax: z.number().int().min(1).max(500).optional(),
  itemEdit: z
    .object({
      itemId: z.string().uuid(),
      value: z.string().trim().min(1).max(500),
      status: z.enum(['confirmed', 'unclear', 'missing']),
      lock: z.boolean().optional(),
    })
    .optional(),
  questionEdit: z
    .object({
      questionId: z.string().uuid(),
      questionText: z.string().trim().min(5).max(320),
    })
    .optional(),
});

async function loadScopedProjectDetail(workspaceId: string, projectId: string) {
  const db = getDb();
  const [project] = await db
    .select()
    .from(projects)
    .where(
      and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)),
    )
    .limit(1);

  if (!project) return null;

  const [items, versions, links, projectTasks, messages, allWorkspaceProjects] =
    await Promise.all([
      db
        .select()
        .from(briefItems)
        .where(eq(briefItems.projectId, projectId))
        .orderBy(asc(briefItems.sortOrder), asc(briefItems.createdAt)),
      db
        .select()
        .from(briefVersions)
        .where(eq(briefVersions.projectId, projectId))
        .orderBy(desc(briefVersions.versionNumber)),
      db
        .select()
        .from(clarificationLinks)
        .where(eq(clarificationLinks.projectId, projectId))
        .orderBy(desc(clarificationLinks.roundNumber)),
      db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, projectId))
        .orderBy(asc(tasks.position), asc(tasks.createdAt)),
      db
        .select()
        .from(projectMessages)
        .where(eq(projectMessages.projectId, projectId))
        .orderBy(asc(projectMessages.createdAt)),
      db
        .select({
          id: projects.id,
          isCommitted: projects.isCommitted,
          triageStatus: projects.triageStatus,
          estimatedHoursMin: projects.estimatedHoursMin,
          estimatedHoursMax: projects.estimatedHoursMax,
        })
        .from(projects)
        .where(eq(projects.workspaceId, workspaceId)),
    ]);

  const linkIds = links.map((l) => l.id);
  const questions = linkIds.length
    ? await db
        .select()
        .from(clarificationQuestions)
        .where(inArray(clarificationQuestions.linkId, linkIds))
        .orderBy(asc(clarificationQuestions.priorityOrder))
    : [];

  const committedHoursElsewhere = allWorkspaceProjects
    .filter(
      (p) =>
        p.id !== projectId &&
        p.isCommitted &&
        p.triageStatus !== 'completed' &&
        p.triageStatus !== 'archived',
    )
    .reduce(
      (sum, p) => sum + (p.estimatedHoursMax ?? p.estimatedHoursMin ?? 0),
      0,
    );

  return {
    project,
    items,
    versions,
    links: links.map((link) => ({
      ...link,
      questions: questions.filter((q) => q.linkId === link.id),
    })),
    tasks: projectTasks,
    messages,
    committedHoursElsewhere,
  };
}

export async function GET(
  _req: NextRequest,
  ctx: RouteContext<'/api/projects/[id]'>,
) {
  const workspaceCtx = await getWorkspaceContext();
  if (!workspaceCtx) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid project ID' }, { status: 400 });
  }

  const detail = await loadScopedProjectDetail(workspaceCtx.workspace.id, id);
  if (!detail) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }

  return Response.json({
    ...detail,
    workspace: {
      weeklyCapacityHours: workspaceCtx.workspace.weeklyCapacityHours,
      mode: workspaceCtx.mode,
    },
  });
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<'/api/projects/[id]'>,
) {
  const workspaceCtx = await getWorkspaceContext();
  if (!workspaceCtx) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid project ID' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = patchProjectSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid update payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(projects)
    .where(
      and(
        eq(projects.id, id),
        eq(projects.workspaceId, workspaceCtx.workspace.id),
      ),
    )
    .limit(1);

  if (!existing) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }

  await db.transaction(async (tx) => {
    const projectUpdates: Partial<typeof projects.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.title !== undefined) projectUpdates.title = parsed.data.title;
    if (parsed.data.clientName !== undefined) {
      projectUpdates.clientName = parsed.data.clientName;
    }
    if (parsed.data.triageStatus !== undefined) {
      projectUpdates.triageStatus = parsed.data.triageStatus;
    }
    if (parsed.data.isCommitted !== undefined) {
      projectUpdates.isCommitted = parsed.data.isCommitted;
    }
    if (parsed.data.deadlineText !== undefined) {
      projectUpdates.deadlineText = parsed.data.deadlineText;
    }
    if (parsed.data.budgetText !== undefined) {
      projectUpdates.budgetText = parsed.data.budgetText;
    }
    if (parsed.data.estimatedHoursMin !== undefined) {
      projectUpdates.estimatedHoursMin = parsed.data.estimatedHoursMin;
    }
    if (parsed.data.estimatedHoursMax !== undefined) {
      projectUpdates.estimatedHoursMax = parsed.data.estimatedHoursMax;
    }

    if (parsed.data.questionEdit) {
      const [qLink] = await tx
        .select({ id: clarificationLinks.id })
        .from(clarificationQuestions)
        .innerJoin(
          clarificationLinks,
          eq(clarificationQuestions.linkId, clarificationLinks.id),
        )
        .where(
          and(
            eq(clarificationQuestions.id, parsed.data.questionEdit.questionId),
            eq(clarificationLinks.projectId, id),
          ),
        )
        .limit(1);

      if (qLink) {
        await tx
          .update(clarificationQuestions)
          .set({ questionText: parsed.data.questionEdit.questionText })
          .where(eq(clarificationQuestions.id, parsed.data.questionEdit.questionId));
      }
    }

    if (parsed.data.itemEdit) {
      const [prevItem] = await tx
        .select()
        .from(briefItems)
        .where(
          and(
            eq(briefItems.id, parsed.data.itemEdit.itemId),
            eq(briefItems.projectId, id),
          ),
        )
        .limit(1);

      if (prevItem) {
        const nextVersion = existing.currentVersion + 1;
        const lock = parsed.data.itemEdit.lock ?? true;

        await tx
          .update(briefItems)
          .set({
            value: parsed.data.itemEdit.value,
            status: parsed.data.itemEdit.status,
            isLockedByFreelancer: lock,
            resolvedInVersion:
              parsed.data.itemEdit.status === 'confirmed'
                ? nextVersion
                : prevItem.resolvedInVersion,
            updatedAt: new Date(),
          })
          .where(eq(briefItems.id, prevItem.id));

        // Sync linked tasks if item flipped to/from confirmed
        await tx
          .update(tasks)
          .set({
            status:
              parsed.data.itemEdit.status === 'confirmed'
                ? 'ready_to_start'
                : 'blocked_waiting_on_client',
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(tasks.briefItemId, prevItem.id),
              eq(tasks.projectId, id),
            ),
          );

        const updatedItems = await tx
          .select()
          .from(briefItems)
          .where(eq(briefItems.projectId, id))
          .orderBy(asc(briefItems.sortOrder));

        const signals = scanMessageSignals(existing.rawMessage);
        const recalculated = computePriorityAndRisk(
          signals,
          updatedItems.map((i) => ({
            category: i.category as 'deliverable',
            fieldKey: i.fieldKey,
            label: i.label,
            value: i.value,
            status: i.status as 'confirmed' | 'unclear' | 'missing',
            verbatimQuote: i.verbatimQuote,
            quoteStart: i.quoteStart,
            quoteEnd: i.quoteEnd,
            sortOrder: i.sortOrder,
          })),
        );

        projectUpdates.currentVersion = nextVersion;
        projectUpdates.priorityScore = recalculated.priorityScore;
        projectUpdates.riskLevel = recalculated.riskLevel;
        if (
          existing.triageStatus === 'needs_reply' ||
          existing.triageStatus === 'ready_to_build'
        ) {
          projectUpdates.triageStatus = recalculated.triageStatus;
        }

        const snapshot: BriefSnapshot = {
          summary: existing.summary,
          deadlineText:
            projectUpdates.deadlineText ?? existing.deadlineText,
          budgetText: projectUpdates.budgetText ?? existing.budgetText,
          estimatedHoursMin:
            projectUpdates.estimatedHoursMin ?? existing.estimatedHoursMin,
          estimatedHoursMax:
            projectUpdates.estimatedHoursMax ?? existing.estimatedHoursMax,
          items: updatedItems.map((i) => ({
            id: i.id,
            category: i.category,
            fieldKey: i.fieldKey,
            label: i.label,
            value: i.value,
            status: i.status as 'confirmed' | 'unclear' | 'missing',
            verbatimQuote: i.verbatimQuote,
          })),
        };

        const diff: BriefDiff = {
          flippedToConfirmed:
            prevItem.status !== 'confirmed' &&
            parsed.data.itemEdit.status === 'confirmed'
              ? [
                  {
                    itemId: prevItem.id,
                    label: prevItem.label,
                    previousValue: prevItem.value,
                    newValue: parsed.data.itemEdit.value,
                  },
                ]
              : [],
          added: [],
          changed:
            prevItem.status === parsed.data.itemEdit.status &&
            prevItem.value !== parsed.data.itemEdit.value
              ? [
                  {
                    itemId: prevItem.id,
                    label: prevItem.label,
                    previousValue: prevItem.value,
                    newValue: parsed.data.itemEdit.value,
                  },
                ]
              : [],
          dropped: [],
        };

        await tx.insert(briefVersions).values({
          id: newId(),
          projectId: id,
          versionNumber: nextVersion,
          sourceType: 'manual_edit',
          snapshotJson: snapshot,
          diffJson: diff,
        });

        await tx.insert(activityEvents).values({
          id: newId(),
          workspaceId: workspaceCtx.workspace.id,
          projectId: id,
          eventType: 'version_updated',
          title: `${existing.title} updated to v${nextVersion}`,
          detail: `${prevItem.label} marked ${parsed.data.itemEdit.status}`,
        });
      }
    }

    if (parsed.data.isCommitted === true && !existing.isCommitted) {
      await tx.insert(activityEvents).values({
        id: newId(),
        workspaceId: workspaceCtx.workspace.id,
        projectId: id,
        eventType: 'scope_committed',
        title: `Scope committed for ${existing.title}`,
        detail: `${existing.estimatedHoursMax ?? existing.estimatedHoursMin ?? 0}h reserved in weekly capacity`,
      });
    }

    await tx
      .update(projects)
      .set(projectUpdates)
      .where(eq(projects.id, id));
  });

  const detail = await loadScopedProjectDetail(workspaceCtx.workspace.id, id);
  return Response.json(detail);
}

export async function DELETE(
  _req: NextRequest,
  ctx: RouteContext<'/api/projects/[id]'>,
) {
  const workspaceCtx = await getWorkspaceContext();
  if (!workspaceCtx) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid project ID' }, { status: 400 });
  }

  const db = getDb();
  const deleted = await db
    .delete(projects)
    .where(
      and(
        eq(projects.id, id),
        eq(projects.workspaceId, workspaceCtx.workspace.id),
      ),
    )
    .returning({ id: projects.id });

  if (deleted.length === 0) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }

  return Response.json({ ok: true, deletedId: id });
}
