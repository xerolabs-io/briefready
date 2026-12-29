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
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import {
  signClarificationLink,
  signProjectDocument,
} from '@/lib/security/integrity';
import { annotateDocumentIntegrity } from '@/lib/security/integrity-views';
import {
  buildDefaultDeliverablesFromBrief,
  buildDefaultMilestonesFromProject,
} from '@/lib/contracts/contract-helpers';
import {
  decryptBriefItemRow,
  decryptClarificationLinkRow,
  decryptClarificationQuestionRow,
  decryptProjectDocumentRow,
  decryptProjectMessageRow,
  decryptProjectRow,
  encryptClarificationLinkFields,
  encryptClarificationQuestionFields,
  encryptProjectDocumentFields,
  encryptProjectMessageFields,
} from '@/lib/security/project-crypto';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';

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
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'ai_chat',
    readJsonBody: true,
    maxBodyBytes: 16 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx: workspaceCtx, parsed: rawBody, rateLimit } = guard;

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid project ID' }, { status: 400 });
  }

  const parsed = chatInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message || 'Invalid chat message.' },
      { status: 400 },
    );
  }

  const db = getDb();
  const [rawProject] = await db
    .select()
    .from(projects)
    .where(
      and(eq(projects.id, id), eq(projects.workspaceId, workspaceCtx.workspace.id)),
    )
    .limit(1);

  if (!rawProject) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }
  const project = decryptProjectRow(rawProject);

  const [rawItems, rawLinks, rawMsgs] = await Promise.all([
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

  const items = rawItems.map((i) => decryptBriefItemRow(i));
  const links = rawLinks.map((l) => decryptClarificationLinkRow(l));
  const recentMsgs = rawMsgs.map((m) => decryptProjectMessageRow(m));

  const latestLink =
    links.find((l) => l.linkType !== 'contract_approval') ?? null;
  const rawQuestions = latestLink
    ? await db
        .select()
        .from(clarificationQuestions)
        .where(eq(clarificationQuestions.linkId, latestLink.id))
        .orderBy(asc(clarificationQuestions.priorityOrder))
    : [];
  const currentQuestions = rawQuestions.map((q) =>
    decryptClarificationQuestionRow(q),
  );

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
    const userMsgId = newId();
    const [rawUserMsg] = await tx
      .insert(projectMessages)
      .values({
        id: userMsgId,
        projectId: id,
        role: 'freelancer',
        messageKind: 'chat',
        ...encryptProjectMessageFields(userMsgId, id, {
          content: parsed.data.message,
        }),
        createdAt: now,
      })
      .returning();
    const userMsg = decryptProjectMessageRow(rawUserMsg);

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
          const newLinkId = newId();
          const newToken = newClarificationToken();
          const newIntro =
            copilotResult.updatedIntroMessage ??
            `Hi ${project.clientName} — could you clarify a few quick details for "${project.title}"?`;

          const [createdLink] = await tx
            .insert(clarificationLinks)
            .values({
              id: newLinkId,
              projectId: id,
              token: newToken,
              roundNumber: nextRound,
              status: 'draft',
              ...encryptClarificationLinkFields(newLinkId, id, {
                introMessage: newIntro,
              }),
              integritySig: signClarificationLink({
                id: newLinkId,
                projectId: id,
                token: newToken,
                roundNumber: nextRound,
                introMessage: newIntro,
              }),
              expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
            })
            .returning();
          targetLink = decryptClarificationLinkRow(createdLink);
        } else if (copilotResult.updatedIntroMessage) {
          await tx
            .update(clarificationLinks)
            .set({
              ...encryptClarificationLinkFields(targetLink.id, id, {
                introMessage: copilotResult.updatedIntroMessage,
              }),
              integritySig: signClarificationLink({
                id: targetLink.id,
                projectId: id,
                token: targetLink.token,
                roundNumber: targetLink.roundNumber,
                introMessage: copilotResult.updatedIntroMessage,
              }),
            })
            .where(eq(clarificationLinks.id, targetLink.id));
        }

        const activeTargetId = targetLink.id;
        updatedLinkId = activeTargetId;

        if (
          copilotResult.questionDrafts &&
          copilotResult.questionDrafts.length > 0
        ) {
          await tx
            .delete(clarificationQuestions)
            .where(eq(clarificationQuestions.linkId, activeTargetId));

          await tx.insert(clarificationQuestions).values(
            copilotResult.questionDrafts.slice(0, 10).map((q, idx) => {
              const qId = newId();
              return {
                id: qId,
                linkId: activeTargetId,
                briefItemId: null,
                priorityOrder: idx + 1,
                ...encryptClarificationQuestionFields(qId, activeTargetId, {
                  questionText: q.questionText,
                  whyItMatters: q.whyItMatters ?? null,
                }),
              };
            }),
          );
          questionsUpdated = true;
        }
      }
    }

    let createdDocument: ReturnType<typeof annotateDocumentIntegrity> | null =
      null;
    let storedArtifact = copilotResult.artifact;

    if (storedArtifact && storedArtifact.type === 'document_pdf') {
      const docSubtitle = storedArtifact.subtitle ?? null;
      const docDisclaimer = storedArtifact.disclaimer ?? null;
      const deliverablesJson =
        storedArtifact.docType === 'agreement'
          ? buildDefaultDeliverablesFromBrief(items, project.title)
          : [];
      const milestonesJson =
        storedArtifact.docType === 'agreement'
          ? buildDefaultMilestonesFromProject({
              budgetText: project.budgetText,
              deadlineText: project.deadlineText,
            })
          : [];
      const docId = newId();
      const encDoc = encryptProjectDocumentFields(docId, id, {
        title: storedArtifact.title,
        subtitle: docSubtitle,
        sectionsJson: storedArtifact.sections,
        deliverablesJson,
        milestonesJson,
        disclaimer: docDisclaimer,
      });

      const [insertedDoc] = await tx
        .insert(projectDocuments)
        .values({
          id: docId,
          workspaceId: workspaceCtx.workspace.id,
          projectId: id,
          docType: storedArtifact.docType,
          title: encDoc.title,
          subtitle: encDoc.subtitle,
          sectionsJson: encDoc.sectionsJson as typeof storedArtifact.sections,
          deliverablesJson:
            encDoc.deliverablesJson as typeof deliverablesJson,
          milestonesJson: encDoc.milestonesJson as typeof milestonesJson,
          disclaimer: encDoc.disclaimer,
          integritySig: signProjectDocument({
            workspaceId: workspaceCtx.workspace.id,
            projectId: id,
            docType: storedArtifact.docType,
            title: storedArtifact.title,
            subtitle: docSubtitle,
            sectionsJson: storedArtifact.sections,
            deliverablesJson,
            milestonesJson,
            disclaimer: docDisclaimer,
          }),
          createdAt: replyTime,
          updatedAt: replyTime,
        })
        .returning();

      createdDocument = annotateDocumentIntegrity(
        decryptProjectDocumentRow(insertedDoc),
      );
      storedArtifact = {
        ...storedArtifact,
        docId: insertedDoc.id,
      };
    }

    const assistantMsgId = newId();
    const encAssistantMsg = encryptProjectMessageFields(assistantMsgId, id, {
      content: assistantContent,
      metadataJson: {
        providerUsed: copilotResult.providerUsed,
        questionsUpdated,
        updatedLinkId,
        artifact: storedArtifact,
      },
    });

    const [rawAssistantMsg] = await tx
      .insert(projectMessages)
      .values({
        id: assistantMsgId,
        projectId: id,
        role: 'assistant',
        messageKind: 'chat',
        content: encAssistantMsg.content,
        metadataJson: encAssistantMsg.metadataJson as Record<string, unknown>,
        createdAt: replyTime,
      })
      .returning();
    const assistantMsg = decryptProjectMessageRow(rawAssistantMsg);

    const rawUpdatedLinks = (
      await tx
        .select()
        .from(clarificationLinks)
        .where(eq(clarificationLinks.projectId, id))
        .orderBy(desc(clarificationLinks.roundNumber))
    ).filter((l) => l.linkType !== 'contract_approval');

    const refreshedLink = rawUpdatedLinks[0]
      ? decryptClarificationLinkRow(rawUpdatedLinks[0])
      : null;
    const rawRefreshedQuestions = refreshedLink
      ? await tx
          .select()
          .from(clarificationQuestions)
          .where(eq(clarificationQuestions.linkId, refreshedLink.id))
          .orderBy(asc(clarificationQuestions.priorityOrder))
      : [];
    const refreshedQuestions = rawRefreshedQuestions.map((q) =>
      decryptClarificationQuestionRow(q),
    );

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

  return withRateLimitHeaders(
    Response.json({
      ...saved,
      providerUsed: copilotResult.providerUsed,
    }),
    rateLimit,
  );
}
