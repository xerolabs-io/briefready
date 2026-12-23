import { and, asc, desc, eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import {
  briefItems,
  clarificationLinks,
  clarificationQuestions,
  projectDocuments,
  projectMessages,
  projects,
} from '@/db/schema';
import { runProjectCopilot } from '@/lib/analyzer/project-copilot';
import { newClarificationToken, newId } from '@/lib/ids';
import { getWorkspaceContext } from '@/lib/workspace';

const uuidSchema = z.string().uuid();

const chatInputSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Enter a message for the assistant.')
    .max(2000, 'Message is too long (max 2000 characters).'),
});

export async function POST(
  request: NextRequest,
  ctx: RouteContext<'/api/projects/[id]/chat'>,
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
  const parsed = chatInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message || 'Invalid chat message.' },
      { status: 400 },
    );
  }

  const db = getDb();
  const [project] = await db
    .select()
    .from(projects)
    .where(
      and(eq(projects.id, id), eq(projects.workspaceId, workspaceCtx.workspace.id)),
    )
    .limit(1);

  if (!project) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }

  const [items, links, recentMsgs] = await Promise.all([
    db
      .select()
      .from(briefItems)
      .where(eq(briefItems.projectId, id))
      .orderBy(asc(briefItems.sortOrder)),
    db
      .select()
      .from(clarificationLinks)
      .where(eq(clarificationLinks.projectId, id))
      .orderBy(desc(clarificationLinks.roundNumber)),
    db
      .select()
      .from(projectMessages)
      .where(eq(projectMessages.projectId, id))
      .orderBy(asc(projectMessages.createdAt)),
  ]);

  const latestLink = links[0] ?? null;
  const currentQuestions = latestLink
    ? await db
        .select()
        .from(clarificationQuestions)
        .where(eq(clarificationQuestions.linkId, latestLink.id))
        .orderBy(asc(clarificationQuestions.priorityOrder))
    : [];

  const copilotResult = await runProjectCopilot({
    title: project.title,
    clientName: project.clientName,
    rawMessage: project.rawMessage,
    summary: project.summary,
    deadlineText: project.deadlineText,
    budgetText: project.budgetText,
    estimatedHoursMin: project.estimatedHoursMin,
    estimatedHoursMax: project.estimatedHoursMax,
    items: items.map((i) => ({
      label: i.label,
      value: i.value,
      status: i.status,
      category: i.category,
      verbatimQuote: i.verbatimQuote,
    })),
    linkStatus:
      (latestLink?.status as 'draft' | 'active' | 'submitted') ?? 'none',
    introMessage:
      latestLink?.introMessage ??
      `Hi ${project.clientName} — thanks for sharing your request for "${project.title}". Could you clarify a few quick details?`,
    questions: currentQuestions.map((q) => ({
      priorityOrder: q.priorityOrder,
      questionText: q.questionText,
      whyItMatters: q.whyItMatters,
    })),
    recentMessages: recentMsgs.map((m) => ({
      role: m.role,
      content: m.content,
    })),
    userMessage: parsed.data.message,
  });

  const now = new Date();
  const replyTime = new Date(now.getTime() + 500);

  const saved = await db.transaction(async (tx) => {
    const [userMsg] = await tx
      .insert(projectMessages)
      .values({
        id: newId(),
        projectId: id,
        role: 'freelancer',
        messageKind: 'chat',
        content: parsed.data.message,
        createdAt: now,
      })
      .returning();

    let updatedLinkId: string | null = latestLink?.id ?? null;
    let questionsUpdated = false;
    let assistantContent = copilotResult.reply;

    const wantsDraftUpdate =
      copilotResult.questionDrafts !== null ||
      copilotResult.updatedIntroMessage !== null;

    if (wantsDraftUpdate) {
      let targetLink = latestLink;
      if (targetLink && targetLink.status === 'active') {
        // Protect already-shared live /q/<token> links so open client forms never
        // break or lose question UUIDs mid-session.
        if (copilotResult.questionDrafts && copilotResult.questionDrafts.length > 0) {
          assistantContent += `\n\n*(Round ${targetLink.roundNumber}'s client link is already active, so its live questions were kept intact to protect any open client response session. You can edit wording individually or start a follow-up round after submission.)*`;
        }
      } else {
        if (
          !targetLink ||
          targetLink.status === 'submitted' ||
          targetLink.status === 'expired'
        ) {
          const nextRound = (latestLink?.roundNumber ?? 0) + 1;
          const [createdLink] = await tx
            .insert(clarificationLinks)
            .values({
              id: newId(),
              projectId: id,
              token: newClarificationToken(),
              roundNumber: nextRound,
              status: 'draft',
              introMessage:
                copilotResult.updatedIntroMessage ??
                `Hi ${project.clientName} — could you clarify a few quick details for "${project.title}"?`,
              expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
            })
            .returning();
          targetLink = createdLink;
        } else if (copilotResult.updatedIntroMessage) {
          await tx
            .update(clarificationLinks)
            .set({ introMessage: copilotResult.updatedIntroMessage })
            .where(eq(clarificationLinks.id, targetLink.id));
        }

        updatedLinkId = targetLink.id;

        if (
          copilotResult.questionDrafts &&
          copilotResult.questionDrafts.length > 0
        ) {
          await tx
            .delete(clarificationQuestions)
            .where(eq(clarificationQuestions.linkId, targetLink.id));

          await tx.insert(clarificationQuestions).values(
            copilotResult.questionDrafts.slice(0, 10).map((q, idx) => ({
              id: newId(),
              linkId: targetLink.id,
              briefItemId: null,
              priorityOrder: idx + 1,
              questionText: q.questionText,
              whyItMatters: q.whyItMatters ?? null,
            })),
          );
          questionsUpdated = true;
        }
      }
    }

    let createdDocument: typeof projectDocuments.$inferSelect | null = null;
    let storedArtifact = copilotResult.artifact;

    if (storedArtifact && storedArtifact.type === 'document_pdf') {
      const [insertedDoc] = await tx
        .insert(projectDocuments)
        .values({
          id: newId(),
          workspaceId: workspaceCtx.workspace.id,
          projectId: id,
          docType: storedArtifact.docType,
          title: storedArtifact.title,
          subtitle: storedArtifact.subtitle ?? null,
          sectionsJson: storedArtifact.sections,
          disclaimer: storedArtifact.disclaimer ?? null,
          createdAt: replyTime,
          updatedAt: replyTime,
        })
        .returning();

      createdDocument = insertedDoc;
      storedArtifact = {
        ...storedArtifact,
        docId: insertedDoc.id,
      };
    }

    const [assistantMsg] = await tx
      .insert(projectMessages)
      .values({
        id: newId(),
        projectId: id,
        role: 'assistant',
        messageKind: 'chat',
        content: assistantContent,
        metadataJson: {
          providerUsed: copilotResult.providerUsed,
          questionsUpdated,
          updatedLinkId,
          artifact: storedArtifact,
        },
        createdAt: replyTime,
      })
      .returning();

    const updatedLinks = await tx
      .select()
      .from(clarificationLinks)
      .where(eq(clarificationLinks.projectId, id))
      .orderBy(desc(clarificationLinks.roundNumber));

    const refreshedLink = updatedLinks[0] ?? null;
    const refreshedQuestions = refreshedLink
      ? await tx
          .select()
          .from(clarificationQuestions)
          .where(eq(clarificationQuestions.linkId, refreshedLink.id))
          .orderBy(asc(clarificationQuestions.priorityOrder))
      : [];

    return {
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      questionsUpdated,
      createdDocument,
      latestLink: refreshedLink
        ? { ...refreshedLink, questions: refreshedQuestions }
        : null,
    };
  });

  return Response.json({
    ...saved,
    providerUsed: copilotResult.providerUsed,
  });
}
