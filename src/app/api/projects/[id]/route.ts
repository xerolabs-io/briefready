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
  projectDocuments,
  projectMessages,
  projects,
  tasks,
  workspaceMembers,
  type BriefDiff,
  type BriefSnapshot,
} from '@/db/schema';
import { computePriorityAndRisk, scanMessageSignals } from '@/lib/analyzer/rules';
import { newClarificationToken, newId } from '@/lib/ids';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import {
  computeSignatureDigest,
  signBriefVersion,
  signClarificationLink,
  signProjectDocument,
} from '@/lib/security/integrity';
import {
  annotateDocumentIntegrity,
  annotateVersionIntegrity,
} from '@/lib/security/integrity-views';
import {
  decryptBriefItemRow,
  decryptBriefVersionRow,
  decryptClarificationLinkRow,
  decryptClarificationQuestionRow,
  decryptProjectDocumentRow,
  decryptProjectMessageRow,
  decryptProjectRow,
  encryptBriefItemFields,
  encryptBriefVersionFields,
  encryptClarificationLinkFields,
  encryptClarificationQuestionFields,
  encryptProjectDocumentFields,
  encryptProjectFields,
  encryptProjectMessageFields,
  encryptWorkerJobPayload,
} from '@/lib/security/project-crypto';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';
import { canDeleteProjects } from '@/lib/team/rbac';
import { enqueueWorkerJob } from '@/lib/worker-queue';
import { processClaimedWorkerJobById } from '@/lib/worker-runner';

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
  leadMemberId: z.string().uuid().nullable().optional(),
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
      whyItMatters: z.string().trim().max(240).nullable().optional(),
    })
    .optional(),
  questionAdd: z
    .object({
      linkId: z.string().uuid().optional(),
      questionText: z.string().trim().min(5).max(320),
      whyItMatters: z.string().trim().max(240).nullable().optional(),
    })
    .optional(),
  questionDelete: z
    .object({
      questionId: z.string().uuid(),
    })
    .optional(),
  introEdit: z
    .object({
      linkId: z.string().uuid(),
      introMessage: z.string().trim().min(5).max(800),
    })
    .optional(),
  approveLink: z
    .object({
      linkId: z.string().uuid(),
    })
    .optional(),
  createDraftRound: z.boolean().optional(),
});

const pastedReplyPatchSchema = z.object({
  replyText: z
    .string()
    .trim()
    .min(5, 'Paste at least a brief client reply message.')
    .max(8000, 'Pasted reply is too long (max 8000 characters).'),
  channel: z.enum(['email', 'whatsapp', 'slack', 'other']).default('email'),
  targetLinkId: z.string().uuid().nullable().optional(),
  markLinkSubmitted: z.boolean().optional().default(false),
});

const documentEditPatchSchema = z.object({
  docId: z.string().uuid(),
  docType: z.enum(['agreement', 'proposal', 'scope_summary']),
  title: z
    .string()
    .trim()
    .min(2, 'Document title must be at least 2 characters.')
    .max(160),
  subtitle: z.string().trim().max(240).nullable().optional(),
  disclaimer: z.string().trim().max(400).nullable().optional(),
  sections: z
    .array(
      z.object({
        heading: z.string().trim().min(1, 'Section heading cannot be empty.').max(140),
        body: z.string().trim().min(1, 'Section body cannot be empty.').max(4000),
        bullets: z.array(z.string().trim().min(1).max(400)).max(20).optional(),
      }),
    )
    .min(1, 'Keep at least one section in the document.')
    .max(15),
  deliverables: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        title: z.string().trim().min(1, 'Deliverable title cannot be empty.').max(240),
        included: z.boolean(),
      }),
    )
    .max(40)
    .optional(),
  milestones: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        title: z.string().trim().min(1, 'Milestone title cannot be empty.').max(140),
        dueTrigger: z.string().trim().min(1, 'Milestone trigger cannot be empty.').max(200),
        amountLabel: z.string().trim().min(1, 'Milestone amount cannot be empty.').max(80),
      }),
    )
    .max(20)
    .optional(),
  publishApprovalLink: z.boolean().optional().default(false),
  signatureAction: z.enum(['keep', 'sign', 'clear']).optional().default('keep'),
  signatureDataUrl: z
    .string()
    .max(150_000, 'Signature image payload is too large.')
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Invalid PNG signature format.')
    .nullable()
    .optional(),
  signedByName: z.string().trim().min(1).max(120).nullable().optional(),
  signedByRole: z.string().trim().max(120).nullable().optional(),
});

async function loadScopedProjectDetail(workspaceId: string, projectId: string) {
  const db = getDb();
  const [rawProject] = await db
    .select()
    .from(projects)
    .where(
      and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)),
    )
    .limit(1);

  if (!rawProject) return null;
  const project = decryptProjectRow(rawProject);

  const [
    rawItems,
    rawVersions,
    rawLinks,
    projectTasks,
    rawMessages,
    rawDocuments,
    allWorkspaceProjects,
  ] = await Promise.all([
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
      .select()
      .from(projectDocuments)
      .where(eq(projectDocuments.projectId, projectId))
      .orderBy(desc(projectDocuments.createdAt)),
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

  const linkIds = rawLinks.map((l) => l.id);
  const rawQuestions = linkIds.length
    ? await db
        .select()
        .from(clarificationQuestions)
        .where(inArray(clarificationQuestions.linkId, linkIds))
        .orderBy(asc(clarificationQuestions.priorityOrder))
    : [];

  const items = rawItems.map((row) => decryptBriefItemRow(row));
  const versions = rawVersions.map((row) => decryptBriefVersionRow(row));
  const links = rawLinks.map((row) => decryptClarificationLinkRow(row));
  const questions = rawQuestions.map((row) => decryptClarificationQuestionRow(row));
  const messages = rawMessages.map((row) => decryptProjectMessageRow(row));
  const documents = rawDocuments.map((row) => decryptProjectDocumentRow(row));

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
    versions: versions.map(annotateVersionIntegrity),
    links: links.map((link) => ({
      ...link,
      questions: questions.filter((q) => q.linkId === link.id),
    })),
    tasks: projectTasks,
    messages,
    documents: documents.map(annotateDocumentIntegrity),
    committedHoursElsewhere,
  };
}

export async function GET(
  request: NextRequest,
  ctx: RouteContext<'/api/projects/[id]'>,
) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;
  const { ctx: workspaceCtx, rateLimit } = guard;

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid project ID' }, { status: 400 });
  }

  const detail = await loadScopedProjectDetail(workspaceCtx.workspace.id, id);
  if (!detail) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }

  return withRateLimitHeaders(
    Response.json({
      ...detail,
      workspace: {
        weeklyCapacityHours: workspaceCtx.workspace.weeklyCapacityHours,
        mode: workspaceCtx.mode,
      },
    }),
    rateLimit,
  );
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<'/api/projects/[id]'>,
) {
  const actionParam = request.nextUrl.searchParams.get('action');
  const isPastedReplyAction = actionParam === 'pasted_reply';
  const isDocumentEditAction = actionParam === 'document_edit';

  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: isPastedReplyAction ? 'ai_intake' : 'workspace_write',
    readJsonBody: true,
    maxBodyBytes: isDocumentEditAction ? 256 * 1024 : 64 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx: workspaceCtx, parsed: rawBody, rateLimit } = guard;

  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: 'Invalid project ID' }, { status: 400 });
  }

  if (isPastedReplyAction) {
    const pastedParsed = pastedReplyPatchSchema.safeParse(rawBody);
    if (!pastedParsed.success) {
      return Response.json(
        {
          error:
            pastedParsed.error.issues[0]?.message ||
            'Invalid pasted reply payload.',
        },
        { status: 400 },
      );
    }

    const db = getDb();
    const [rawExisting] = await db
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.id, id),
          eq(projects.workspaceId, workspaceCtx.workspace.id),
        ),
      )
      .limit(1);

    if (!rawExisting) {
      return Response.json({ error: 'Project not found' }, { status: 404 });
    }
    const existing = decryptProjectRow(rawExisting);
    const { replyText, channel, targetLinkId, markLinkSubmitted } =
      pastedParsed.data;

    if (targetLinkId) {
      const [ownedLink] = await db
        .select({
          id: clarificationLinks.id,
          linkType: clarificationLinks.linkType,
        })
        .from(clarificationLinks)
        .where(
          and(
            eq(clarificationLinks.id, targetLinkId),
            eq(clarificationLinks.projectId, id),
          ),
        )
        .limit(1);
      if (!ownedLink || ownedLink.linkType === 'contract_approval') {
        return Response.json(
          { error: 'Selected clarification round not found.' },
          { status: 404 },
        );
      }
    }

    const jobId = newId();
    const now = new Date();
    const channelLabel =
      channel === 'whatsapp'
        ? 'WhatsApp'
        : channel === 'slack'
          ? 'Slack'
          : channel === 'email'
            ? 'Email'
            : 'Message';

    const encryptedPayload = encryptWorkerJobPayload(jobId, id, {
      sourceType: 'pasted_reply',
      channel,
      targetLinkId: targetLinkId ?? null,
      markLinkSubmitted,
      pastedReplyText: replyText,
    });

    await db.transaction(async (tx) => {
      const intakeMsgId = newId();
      const encMsg = encryptProjectMessageFields(intakeMsgId, id, {
        content: replyText,
        metadataJson: {
          sourceType: 'pasted_reply',
          channel,
          targetLinkId: targetLinkId ?? null,
        },
      });
      await tx.insert(projectMessages).values({
        id: intakeMsgId,
        projectId: id,
        role: 'freelancer',
        messageKind: 'intake_note',
        content: encMsg.content,
        metadataJson: encMsg.metadataJson as Record<string, unknown>,
        createdAt: now,
      });

      if (targetLinkId && markLinkSubmitted) {
        const encLinkPatch = encryptClarificationLinkFields(targetLinkId, id, {
          clientNote: replyText,
        });
        await tx
          .update(clarificationLinks)
          .set({
            status: 'submitted',
            clientNote: encLinkPatch.clientNote ?? replyText,
            submittedAt: now,
          })
          .where(
            and(
              eq(clarificationLinks.id, targetLinkId),
              eq(clarificationLinks.projectId, id),
              eq(clarificationLinks.status, 'active'),
            ),
          );
      }

      await tx.insert(activityEvents).values({
        id: newId(),
        workspaceId: workspaceCtx.workspace.id,
        projectId: id,
        eventType: 'client_replied',
        title: `Pasted ${existing.clientName}'s reply (${channelLabel})`,
        detail: `${replyText.slice(0, 110)}${replyText.length > 110 ? '…' : ''}`,
        createdAt: now,
      });

      await enqueueWorkerJob(
        {
          id: jobId,
          workspaceId: workspaceCtx.workspace.id,
          projectId: id,
          linkId: targetLinkId ?? null,
          jobType: 'resolve_client_reply',
          payload: encryptedPayload,
        },
        tx,
      );
    });

    const workerStatus = await processClaimedWorkerJobById(
      jobId,
      `pasted-reply-${workspaceCtx.workspace.id.slice(0, 8)}-${Date.now()}`,
    );

    const detail = await loadScopedProjectDetail(
      workspaceCtx.workspace.id,
      id,
    );
    return withRateLimitHeaders(
      Response.json({
        ...detail,
        workerStatus,
      }),
      rateLimit,
    );
  }

  if (isDocumentEditAction) {
    const docParsed = documentEditPatchSchema.safeParse(rawBody);
    if (!docParsed.success) {
      return Response.json(
        {
          error:
            docParsed.error.issues[0]?.message ||
            'Invalid document edit payload.',
        },
        { status: 400 },
      );
    }

    const db = getDb();
    const {
      docId,
      docType,
      title,
      subtitle,
      disclaimer,
      sections,
      deliverables,
      milestones,
      publishApprovalLink,
      signatureAction,
      signatureDataUrl,
      signedByName,
      signedByRole,
    } = docParsed.data;

    const [rawDoc] = await db
      .select()
      .from(projectDocuments)
      .where(
        and(
          eq(projectDocuments.id, docId),
          eq(projectDocuments.projectId, id),
          eq(projectDocuments.workspaceId, workspaceCtx.workspace.id),
        ),
      )
      .limit(1);

    if (!rawDoc) {
      return Response.json({ error: 'Document not found' }, { status: 404 });
    }
    const existingDoc = decryptProjectDocumentRow(rawDoc);

    if (existingDoc.isScopeLocked) {
      return Response.json(
        {
          error:
            'This scope contract has been signed and locked by the client and cannot be edited.',
        },
        { status: 409 },
      );
    }

    const now = new Date();
    let nextSigDataUrl = existingDoc.signatureDataUrl ?? null;
    let nextSignedByName = existingDoc.signedByName ?? null;
    let nextSignedByRole = existingDoc.signedByRole ?? null;
    let nextSignedAt: Date | null = existingDoc.signedAt ?? null;

    if (signatureAction === 'clear') {
      nextSigDataUrl = null;
      nextSignedByName = null;
      nextSignedByRole = null;
      nextSignedAt = null;
    } else if (signatureAction === 'sign') {
      if (!signatureDataUrl || !signedByName) {
        return Response.json(
          { error: 'Provide both signer name and signature to sign.' },
          { status: 400 },
        );
      }
      nextSigDataUrl = signatureDataUrl;
      nextSignedByName = signedByName;
      nextSignedByRole = signedByRole?.trim() || null;
      nextSignedAt = now;
    }

    const cleanSubtitle = subtitle?.trim() || null;
    const cleanDisclaimer = disclaimer?.trim() || null;
    const normalizedSections = sections.map((sec) => ({
      heading: sec.heading,
      body: sec.body,
      ...(sec.bullets && sec.bullets.length > 0 ? { bullets: sec.bullets } : {}),
    }));
    const normalizedDeliverables =
      deliverables !== undefined
        ? deliverables.map((d) => ({
            id: d.id,
            title: d.title,
            included: d.included,
          }))
        : (existingDoc.deliverablesJson ?? []);
    const normalizedMilestones =
      milestones !== undefined
        ? milestones.map((m) => ({
            id: m.id,
            title: m.title,
            dueTrigger: m.dueTrigger,
            amountLabel: m.amountLabel,
          }))
        : (existingDoc.milestonesJson ?? []);

    const signedAtIso = nextSignedAt ? nextSignedAt.toISOString() : null;
    const clientSignedAtIso = existingDoc.clientSignedAt
      ? existingDoc.clientSignedAt.toISOString()
      : null;

    const integritySig = signProjectDocument({
      workspaceId: workspaceCtx.workspace.id,
      projectId: id,
      docType,
      title,
      subtitle: cleanSubtitle,
      sectionsJson: normalizedSections,
      deliverablesJson: normalizedDeliverables,
      milestonesJson: normalizedMilestones,
      disclaimer: cleanDisclaimer,
      signedByName: nextSignedByName,
      signedByRole: nextSignedByRole,
      signedAtIso,
      signatureHash: signedAtIso
        ? computeSignatureDigest(nextSigDataUrl)
        : null,
      clientSignedByName: existingDoc.clientSignedByName ?? null,
      clientSignedAtIso,
      clientSignatureHash: clientSignedAtIso
        ? computeSignatureDigest(existingDoc.clientSignatureDataUrl)
        : null,
      isScopeLocked: Boolean(existingDoc.isScopeLocked),
    });

    const encDoc = encryptProjectDocumentFields(docId, id, {
      title,
      subtitle: cleanSubtitle,
      sectionsJson: normalizedSections,
      deliverablesJson: normalizedDeliverables,
      milestonesJson: normalizedMilestones,
      disclaimer: cleanDisclaimer,
      signatureDataUrl: nextSigDataUrl,
      signedByName: nextSignedByName,
      signedByRole: nextSignedByRole,
    });

    let approvalToken = existingDoc.clientApprovalToken ?? null;

    await db.transaction(async (tx) => {
      if (publishApprovalLink) {
        const [rawProj] = await tx
          .select({ clientName: projects.clientName })
          .from(projects)
          .where(eq(projects.id, id))
          .limit(1);
        const clientName = rawProj
          ? (decryptProjectRow({ ...rawProj, id, workspaceId: workspaceCtx.workspace.id } as typeof projects.$inferSelect).clientName)
          : 'Client';

        const [existingContractLink] = await tx
          .select({ id: clarificationLinks.id, token: clarificationLinks.token, status: clarificationLinks.status })
          .from(clarificationLinks)
          .where(
            and(
              eq(clarificationLinks.projectId, id),
              eq(clarificationLinks.linkType, 'contract_approval'),
              eq(clarificationLinks.documentId, docId),
            ),
          )
          .orderBy(desc(clarificationLinks.createdAt))
          .limit(1);

        if (existingContractLink && existingContractLink.status === 'active') {
          approvalToken = existingContractLink.token;
          await tx
            .update(clarificationLinks)
            .set({
              expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
            })
            .where(eq(clarificationLinks.id, existingContractLink.id));
        } else {
          const linkId = newId();
          const newToken = newClarificationToken();
          const introMsg = `Review the confirmed deliverables, payment milestones, and terms for "${title}" and e-sign below to lock scope.`;
          approvalToken = newToken;

          await tx.insert(clarificationLinks).values({
            id: linkId,
            projectId: id,
            linkType: 'contract_approval',
            documentId: docId,
            token: newToken,
            roundNumber: 1,
            status: 'active',
            activatedAt: now,
            ...encryptClarificationLinkFields(linkId, id, {
              introMessage: introMsg,
            }),
            integritySig: signClarificationLink({
              id: linkId,
              projectId: id,
              token: newToken,
              roundNumber: 1,
              introMessage: introMsg,
            }),
            expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
          });

          await tx.insert(activityEvents).values({
            id: newId(),
            workspaceId: workspaceCtx.workspace.id,
            projectId: id,
            eventType: 'link_generated',
            title: `Contract sign-off link ready for ${clientName}`,
            detail: title,
            createdAt: now,
          });
        }
      }

      await tx
        .update(projectDocuments)
        .set({
          docType,
          title: encDoc.title,
          subtitle: encDoc.subtitle,
          sectionsJson: encDoc.sectionsJson as typeof rawDoc.sectionsJson,
          deliverablesJson:
            encDoc.deliverablesJson as typeof rawDoc.deliverablesJson,
          milestonesJson:
            encDoc.milestonesJson as typeof rawDoc.milestonesJson,
          disclaimer: encDoc.disclaimer,
          signatureDataUrl: encDoc.signatureDataUrl,
          signedByName: encDoc.signedByName,
          signedByRole: encDoc.signedByRole,
          signedAt: nextSignedAt,
          clientApprovalToken: approvalToken,
          integritySig,
          updatedAt: now,
        })
        .where(
          and(
            eq(projectDocuments.id, docId),
            eq(projectDocuments.projectId, id),
            eq(projectDocuments.workspaceId, workspaceCtx.workspace.id),
          ),
        );
    });

    const detail = await loadScopedProjectDetail(
      workspaceCtx.workspace.id,
      id,
    );
    return withRateLimitHeaders(Response.json(detail), rateLimit);
  }

  const parsed = patchProjectSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid update payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const [rawExisting] = await db
    .select()
    .from(projects)
    .where(
      and(
        eq(projects.id, id),
        eq(projects.workspaceId, workspaceCtx.workspace.id),
      ),
    )
    .limit(1);

  if (!rawExisting) {
    return Response.json({ error: 'Project not found' }, { status: 404 });
  }
  const existing = decryptProjectRow(rawExisting);

  if (parsed.data.leadMemberId) {
    const [leadSeat] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, parsed.data.leadMemberId),
          eq(workspaceMembers.workspaceId, workspaceCtx.workspace.id),
          eq(workspaceMembers.status, 'active'),
        ),
      )
      .limit(1);
    if (!leadSeat) {
      return Response.json(
        { error: 'Selected project lead is not an active team member.' },
        { status: 400 },
      );
    }
  }

  if (parsed.data.questionAdd?.linkId) {
    const [ownedQLink] = await db
      .select({
        id: clarificationLinks.id,
        linkType: clarificationLinks.linkType,
      })
      .from(clarificationLinks)
      .where(
        and(
          eq(clarificationLinks.id, parsed.data.questionAdd.linkId),
          eq(clarificationLinks.projectId, id),
        ),
      )
      .limit(1);
    if (!ownedQLink || ownedQLink.linkType === 'contract_approval') {
      return Response.json(
        { error: 'Clarification round not found.' },
        { status: 404 },
      );
    }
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
    if (parsed.data.leadMemberId !== undefined) {
      projectUpdates.leadMemberId = parsed.data.leadMemberId;
    }
    if (parsed.data.deadlineText !== undefined) {
      projectUpdates.deadlineText = parsed.data.deadlineText;
    }
    if (parsed.data.budgetText !== undefined) {
      projectUpdates.budgetText = parsed.data.budgetText;
    }
    if (
      parsed.data.estimatedHoursMin !== undefined ||
      parsed.data.estimatedHoursMax !== undefined
    ) {
      const nextMin =
        parsed.data.estimatedHoursMin ?? existing.estimatedHoursMin;
      let nextMax =
        parsed.data.estimatedHoursMax ?? existing.estimatedHoursMax;

      if (nextMin !== null && nextMax !== null && nextMin > nextMax) {
        nextMax = nextMin;
      }
      if (nextMin !== null) {
        projectUpdates.estimatedHoursMin = nextMin;
      }
      if (nextMax !== null) {
        projectUpdates.estimatedHoursMax = nextMax;
      }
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
            inArray(clarificationLinks.status, ['draft', 'active']),
          ),
        )
        .limit(1);

      if (qLink) {
        const qUpdates = encryptClarificationQuestionFields(
          parsed.data.questionEdit.questionId,
          qLink.id,
          {
            questionText: parsed.data.questionEdit.questionText,
            ...(parsed.data.questionEdit.whyItMatters !== undefined
              ? { whyItMatters: parsed.data.questionEdit.whyItMatters }
              : {}),
          },
        );
        await tx
          .update(clarificationQuestions)
          .set(qUpdates)
          .where(eq(clarificationQuestions.id, parsed.data.questionEdit.questionId));
      }
    }

    if (parsed.data.introEdit) {
      const [existingIntroLink] = await tx
        .select()
        .from(clarificationLinks)
        .where(
          and(
            eq(clarificationLinks.id, parsed.data.introEdit.linkId),
            eq(clarificationLinks.projectId, id),
            inArray(clarificationLinks.status, ['draft', 'active']),
          ),
        )
        .limit(1);

      if (existingIntroLink) {
        const nextIntro = parsed.data.introEdit.introMessage;
        await tx
          .update(clarificationLinks)
          .set({
            ...encryptClarificationLinkFields(existingIntroLink.id, id, {
              introMessage: nextIntro,
            }),
            integritySig: signClarificationLink({
              id: existingIntroLink.id,
              projectId: id,
              token: existingIntroLink.token,
              roundNumber: existingIntroLink.roundNumber,
              introMessage: nextIntro,
            }),
          })
          .where(eq(clarificationLinks.id, existingIntroLink.id));
      }
    }

    if (parsed.data.questionAdd) {
      const existingLinks = (
        await tx
          .select()
          .from(clarificationLinks)
          .where(eq(clarificationLinks.projectId, id))
          .orderBy(desc(clarificationLinks.roundNumber))
      ).filter((l) => l.linkType !== 'contract_approval');

      let targetLink = parsed.data.questionAdd.linkId
        ? existingLinks.find((l) => l.id === parsed.data.questionAdd!.linkId)
        : existingLinks.find((l) => l.status === 'draft' || l.status === 'active');

      if (!targetLink || targetLink.status === 'submitted' || targetLink.status === 'expired') {
        const nextRound = (existingLinks[0]?.roundNumber ?? 0) + 1;
        const newLinkId = newId();
        const newToken = newClarificationToken();
        const newIntro = `Hi ${existing.clientName} — thanks for your time on "${existing.title}". Could you clarify these details?`;
        const [created] = await tx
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
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          })
          .returning();
        targetLink = created;
      }

      const currentQuestions = await tx
        .select({ id: clarificationQuestions.id })
        .from(clarificationQuestions)
        .where(eq(clarificationQuestions.linkId, targetLink.id));

      if (currentQuestions.length < 10) {
        const newQId = newId();
        await tx.insert(clarificationQuestions).values({
          id: newQId,
          linkId: targetLink.id,
          briefItemId: null,
          priorityOrder: currentQuestions.length + 1,
          ...encryptClarificationQuestionFields(newQId, targetLink.id, {
            questionText: parsed.data.questionAdd.questionText,
            whyItMatters: parsed.data.questionAdd.whyItMatters ?? null,
          }),
        });
      }
    }

    if (parsed.data.questionDelete) {
      const [qRow] = await tx
        .select({
          id: clarificationQuestions.id,
          linkId: clarificationQuestions.linkId,
          status: clarificationLinks.status,
        })
        .from(clarificationQuestions)
        .innerJoin(
          clarificationLinks,
          eq(clarificationQuestions.linkId, clarificationLinks.id),
        )
        .where(
          and(
            eq(clarificationQuestions.id, parsed.data.questionDelete.questionId),
            eq(clarificationLinks.projectId, id),
          ),
        )
        .limit(1);

      if (qRow && (qRow.status === 'draft' || qRow.status === 'active')) {
        const currentInLink = await tx
          .select({ id: clarificationQuestions.id })
          .from(clarificationQuestions)
          .where(eq(clarificationQuestions.linkId, qRow.linkId));

        // Keep at least 1 question on already-active /q/<token> links
        if (!(qRow.status === 'active' && currentInLink.length <= 1)) {
          await tx
            .delete(clarificationQuestions)
            .where(eq(clarificationQuestions.id, qRow.id));

          const remaining = await tx
            .select()
            .from(clarificationQuestions)
            .where(eq(clarificationQuestions.linkId, qRow.linkId))
            .orderBy(asc(clarificationQuestions.priorityOrder));

          for (let idx = 0; idx < remaining.length; idx++) {
            await tx
              .update(clarificationQuestions)
              .set({ priorityOrder: idx + 1 })
              .where(eq(clarificationQuestions.id, remaining[idx].id));
          }
        }
      }
    }

    if (parsed.data.createDraftRound) {
      const existingLinks = (
        await tx
          .select()
          .from(clarificationLinks)
          .where(eq(clarificationLinks.projectId, id))
          .orderBy(desc(clarificationLinks.roundNumber))
      ).filter((l) => l.linkType !== 'contract_approval');

      const hasDraftOrActive = existingLinks.some(
        (l) => l.status === 'draft' || l.status === 'active',
      );
      if (!hasDraftOrActive) {
        const nextRound = (existingLinks[0]?.roundNumber ?? 0) + 1;
        const newLinkId = newId();
        const newToken = newClarificationToken();
        const newIntro = `Hi ${existing.clientName} — thanks for the earlier details on "${existing.title}". Could you clarify one or two follow-up points?`;
        await tx.insert(clarificationLinks).values({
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
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });
      }
    }

    if (parsed.data.approveLink) {
      const [rawTarget] = await tx
        .select()
        .from(clarificationLinks)
        .where(
          and(
            eq(clarificationLinks.id, parsed.data.approveLink.linkId),
            eq(clarificationLinks.projectId, id),
          ),
        )
        .limit(1);

      const target = rawTarget ? decryptClarificationLinkRow(rawTarget) : null;
      if (
        target &&
        target.status === 'draft' &&
        target.linkType !== 'contract_approval'
      ) {
        const now = new Date();
        const activeToken = target.token || newClarificationToken();
        const qs = await tx
          .select({ id: clarificationQuestions.id })
          .from(clarificationQuestions)
          .where(eq(clarificationQuestions.linkId, target.id));

        if (qs.length > 0) {
          await tx
            .update(clarificationLinks)
            .set({
              status: 'active',
              token: activeToken,
              activatedAt: now,
              integritySig: signClarificationLink({
                id: target.id,
                projectId: id,
                token: activeToken,
                roundNumber: target.roundNumber,
                introMessage: target.introMessage,
              }),
              expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
            })
            .where(eq(clarificationLinks.id, target.id));

          await tx.insert(activityEvents).values({
            id: newId(),
            workspaceId: workspaceCtx.workspace.id,
            projectId: id,
            eventType: 'link_generated',
            title: `Clarification link ready for ${existing.clientName}`,
            detail: `${qs.length} approved question${qs.length === 1 ? '' : 's'} ready to send`,
            createdAt: now,
          });

          const msgId = newId();
          await tx.insert(projectMessages).values({
            id: msgId,
            projectId: id,
            role: 'assistant',
            messageKind: 'follow_up_draft',
            ...encryptProjectMessageFields(msgId, id, {
              content: `Approved! Your shareable client link with ${qs.length} question${qs.length === 1 ? '' : 's'} is now active. You can copy the ready-to-send message or review the Questions & Replies tab anytime.`,
            }),
            createdAt: now,
          });
        }
      }
    }

    if (parsed.data.itemEdit) {
      const [rawPrevItem] = await tx
        .select()
        .from(briefItems)
        .where(
          and(
            eq(briefItems.id, parsed.data.itemEdit.itemId),
            eq(briefItems.projectId, id),
          ),
        )
        .limit(1);

      const prevItem = rawPrevItem ? decryptBriefItemRow(rawPrevItem) : null;
      if (prevItem) {
        const nextVersion = existing.currentVersion + 1;
        const lock = parsed.data.itemEdit.lock ?? true;

        await tx
          .update(briefItems)
          .set({
            ...encryptBriefItemFields(prevItem.id, id, {
              value: parsed.data.itemEdit.value,
            }),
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

        const rawUpdatedItems = await tx
          .select()
          .from(briefItems)
          .where(eq(briefItems.projectId, id))
          .orderBy(asc(briefItems.sortOrder));
        const updatedItems = rawUpdatedItems.map((i) => decryptBriefItemRow(i));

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

        const versionId = newId();
        const encVer = encryptBriefVersionFields(versionId, id, {
          snapshotJson: snapshot,
          diffJson: diff,
        });

        await tx.insert(briefVersions).values({
          id: versionId,
          projectId: id,
          versionNumber: nextVersion,
          sourceType: 'manual_edit',
          snapshotJson: encVer.snapshotJson as BriefSnapshot,
          diffJson: encVer.diffJson as BriefDiff,
          integritySig: signBriefVersion({
            projectId: id,
            versionNumber: nextVersion,
            sourceType: 'manual_edit',
            snapshotJson: snapshot,
            diffJson: diff,
          }),
        });

        await tx.insert(activityEvents).values({
          id: newId(),
          workspaceId: workspaceCtx.workspace.id,
          projectId: id,
          eventType: 'version_updated',
          title: `Updated brief for ${existing.title}`,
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
      .set(encryptProjectFields(id, existing.workspaceId, projectUpdates))
      .where(eq(projects.id, id));
  });

  const detail = await loadScopedProjectDetail(workspaceCtx.workspace.id, id);
  return withRateLimitHeaders(Response.json(detail), rateLimit);
}

export async function DELETE(
  request: NextRequest,
  ctx: RouteContext<'/api/projects/[id]'>,
) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;
  const { ctx: workspaceCtx, rateLimit } = guard;

  if (!canDeleteProjects(workspaceCtx.role)) {
    return withRateLimitHeaders(
      Response.json(
        { error: 'Only workspace owners or admins can delete projects.' },
        { status: 403 },
      ),
      rateLimit,
    );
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

  return withRateLimitHeaders(
    Response.json({ ok: true, deletedId: id }),
    rateLimit,
  );
}
