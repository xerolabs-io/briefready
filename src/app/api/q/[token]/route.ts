import { createHash } from 'node:crypto';
import { and, eq, gte, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, isDatabaseConfigured } from '@/db';
import {
  activityEvents,
  clarificationLinks,
  clarificationQuestions,
  projectDocuments,
  projectMessages,
  projects,
} from '@/db/schema';
import {
  isPublicLinkSealValid,
  isValidClarificationToken,
  loadPublicClarificationLink,
} from '@/lib/clarification/load-link';
import { newId } from '@/lib/ids';
import {
  computeSignatureDigest,
  signProjectDocument,
} from '@/lib/security/integrity';
import { annotateDocumentIntegrity } from '@/lib/security/integrity-views';
import {
  checkRateLimit,
  PORTAL_TOKEN_POOL,
  rateLimitExceededResponse,
  withRateLimitHeaders,
} from '@/lib/security/rate-limit';
import {
  enforceSameOrigin,
  extractClientIp,
  readBoundedJsonBody,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';
import {
  decryptClarificationLinkFields,
  decryptProjectDocumentRow,
  decryptProjectFields,
  encryptClarificationLinkFields,
  encryptClarificationQuestionFields,
  encryptProjectDocumentFields,
  encryptProjectMessageFields,
} from '@/lib/security/project-crypto';
import { enqueueWorkerJob } from '@/lib/worker-queue';
import { processClaimedWorkerJobById } from '@/lib/worker-runner';

const submitAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        answerText: z
          .string()
          .trim()
          .min(2, 'Please provide at least a brief answer for every question.')
          .max(2000),
      }),
    )
    .min(1),
  clientNote: z.string().trim().max(2000).optional(),
});

const submitContractApprovalSchema = z.object({
  action: z.literal('approve_contract'),
  clientSignedByName: z
    .string()
    .trim()
    .min(2, 'Enter your full legal name to sign.')
    .max(120),
  clientSignatureDataUrl: z
    .string()
    .max(150_000, 'Signature image is too large.')
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Draw or type a valid signature.'),
  acceptedDeliverableIds: z.array(z.string().min(1)).max(40).optional(),
  consentConfirmed: z.literal(true, {
    message: 'Please confirm that you agree to the scope and milestones.',
  }),
  clientNote: z.string().trim().max(2000).optional(),
});

class AlreadySubmittedError extends Error {}

class ContractPortalError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'CONTRACT_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function GET(
  req: Request,
  context: { params: Promise<{ token: string }> },
) {
  if (!isDatabaseConfigured()) {
    return Response.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  try {
    const ip = extractClientIp(req);
    const rl = await checkRateLimit('portal_read', ip, { isIp: true });
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    const { token } = await context.params;
    const loaded = await loadPublicClarificationLink(token);

    if (loaded.state === 'not_found') {
      return withRateLimitHeaders(
        Response.json(
          { error: 'Clarification link not found or not active yet.' },
          { status: 404 },
        ),
        rl,
      );
    }

    if (loaded.state === 'expired') {
      return withRateLimitHeaders(
        Response.json(
          {
            error: 'This clarification link has expired.',
            link: loaded.data,
          },
          { status: 410 },
        ),
        rl,
      );
    }

    return withRateLimitHeaders(Response.json({ link: loaded.data }), rl);
  } catch (error) {
    return toSecurityErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  if (!isDatabaseConfigured()) {
    return Response.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  try {
    enforceSameOrigin(request);

    const ip = extractClientIp(request);
    const ipLimit = await checkRateLimit('portal_submit', ip, { isIp: true });
    if (!ipLimit.allowed) return rateLimitExceededResponse(ipLimit);

    const { token } = await context.params;
    const cleanToken = token.trim();

    if (!isValidClarificationToken(cleanToken)) {
      return Response.json(
        { error: 'Invalid clarification link.' },
        { status: 404 },
      );
    }

    const tokenDigest = createHash('sha256')
      .update(cleanToken)
      .digest('hex')
      .slice(0, 24);
    const tokLimit = await checkRateLimit('portal_submit', tokenDigest, {
      customConfig: PORTAL_TOKEN_POOL,
    });
    if (!tokLimit.allowed) return rateLimitExceededResponse(tokLimit);

    const { parsed: rawBody } = await readBoundedJsonBody(request, 200 * 1024);

    const db = getDb();
    const [rawLinkRow] = await db
      .select({
        id: clarificationLinks.id,
        projectId: clarificationLinks.projectId,
        linkType: clarificationLinks.linkType,
        documentId: clarificationLinks.documentId,
        token: clarificationLinks.token,
        roundNumber: clarificationLinks.roundNumber,
        status: clarificationLinks.status,
        introMessage: clarificationLinks.introMessage,
        integritySig: clarificationLinks.integritySig,
        expiresAt: clarificationLinks.expiresAt,
        workspaceId: projects.workspaceId,
        clientName: projects.clientName,
        triageStatus: projects.triageStatus,
      })
      .from(clarificationLinks)
      .innerJoin(projects, eq(clarificationLinks.projectId, projects.id))
      .where(eq(clarificationLinks.token, cleanToken))
      .limit(1);

    if (!rawLinkRow || rawLinkRow.status === 'draft') {
      return Response.json(
        { error: 'Clarification link not found or not active yet.' },
        { status: 404 },
      );
    }

    const decLinkMeta = decryptClarificationLinkFields({
      id: rawLinkRow.id,
      projectId: rawLinkRow.projectId,
      introMessage: rawLinkRow.introMessage,
    });
    const decProjMeta = decryptProjectFields({
      id: rawLinkRow.projectId,
      workspaceId: rawLinkRow.workspaceId,
      clientName: rawLinkRow.clientName,
    });
    const linkRow = {
      ...rawLinkRow,
      introMessage: decLinkMeta.introMessage ?? rawLinkRow.introMessage,
      clientName: decProjMeta.clientName ?? rawLinkRow.clientName,
    };

    if (!isPublicLinkSealValid(linkRow)) {
      console.error(`Rejected tampered clarification link submit: ${linkRow.id}`);
      return Response.json(
        {
          error: 'Clarification link failed integrity verification.',
          code: 'INTEGRITY_CHECK_FAILED',
        },
        { status: 403 },
      );
    }

    if (linkRow.status === 'submitted') {
      return Response.json(
        { error: 'You have already submitted answers for this link.' },
        { status: 409 },
      );
    }

    const now = new Date();
    if (
      linkRow.status === 'expired' ||
      (linkRow.expiresAt && linkRow.expiresAt.getTime() < now.getTime())
    ) {
      if (linkRow.status === 'active') {
        await db
          .update(clarificationLinks)
          .set({ status: 'expired' })
          .where(
            and(
              eq(clarificationLinks.id, linkRow.id),
              eq(clarificationLinks.status, 'active'),
            ),
          );
      }
      return Response.json(
        { error: 'This link has expired.' },
        { status: 410 },
      );
    }

    if (rawLinkRow.linkType === 'contract_approval') {
      const approvalParsed = submitContractApprovalSchema.safeParse(rawBody);
      if (!approvalParsed.success) {
        return Response.json(
          {
            error:
              approvalParsed.error.issues[0]?.message ??
              'Please sign and confirm acceptance before locking scope.',
          },
          { status: 400 },
        );
      }
      if (!rawLinkRow.documentId) {
        return Response.json(
          { error: 'Linked scope contract was not found.' },
          { status: 404 },
        );
      }

      const approvalData = approvalParsed.data;
      const cleanNote = approvalData.clientNote?.trim() || null;

      try {
        await db.transaction(async (tx) => {
          const encLinkPatch = encryptClarificationLinkFields(
            linkRow.id,
            linkRow.projectId,
            { clientNote: cleanNote },
          );
          const claimed = await tx
            .update(clarificationLinks)
            .set({
              status: 'submitted',
              clientNote: encLinkPatch.clientNote ?? null,
              submittedAt: now,
            })
            .where(
              and(
                eq(clarificationLinks.id, linkRow.id),
                eq(clarificationLinks.status, 'active'),
                or(
                  isNull(clarificationLinks.expiresAt),
                  gte(clarificationLinks.expiresAt, now),
                ),
              ),
            )
            .returning({ id: clarificationLinks.id });

          if (claimed.length === 0) {
            throw new AlreadySubmittedError();
          }

          const [rawDoc] = await tx
            .select()
            .from(projectDocuments)
            .where(
              and(
                eq(projectDocuments.id, rawLinkRow.documentId!),
                eq(projectDocuments.projectId, linkRow.projectId),
              ),
            )
            .limit(1);

          if (!rawDoc) {
            throw new ContractPortalError(
              'Linked scope contract was not found.',
              404,
              'CONTRACT_NOT_FOUND',
            );
          }
          const existingDoc = decryptProjectDocumentRow(rawDoc);

          if (existingDoc.isScopeLocked) {
            throw new ContractPortalError(
              'This scope contract has already been signed and locked.',
              409,
              'ALREADY_LOCKED',
            );
          }

          const annotatedExisting = annotateDocumentIntegrity(existingDoc);
          if (annotatedExisting.integrityStatus !== 'verified') {
            throw new ContractPortalError(
              'Contract failed integrity verification and cannot be signed.',
              403,
              'INTEGRITY_CHECK_FAILED',
            );
          }

          const acceptedSet = approvalData.acceptedDeliverableIds
            ? new Set(approvalData.acceptedDeliverableIds)
            : null;
          const originalDeliverables = existingDoc.deliverablesJson ?? [];
          const nextDeliverables = originalDeliverables.map((d) =>
            d.included && acceptedSet
              ? { ...d, included: acceptedSet.has(d.id) }
              : d,
          );
          if (
            originalDeliverables.some((d) => d.included) &&
            nextDeliverables.every((d) => !d.included)
          ) {
            throw new ContractPortalError(
              'Select at least one agreed deliverable before signing.',
              400,
              'DELIVERABLE_REQUIRED',
            );
          }

          const freelancerSignedAtIso = existingDoc.signedAt
            ? existingDoc.signedAt.toISOString()
            : null;
          const clientSignedAtIso = now.toISOString();

          const sealedSig = signProjectDocument({
            workspaceId: existingDoc.workspaceId,
            projectId: existingDoc.projectId,
            docType: existingDoc.docType,
            title: existingDoc.title,
            subtitle: existingDoc.subtitle,
            sectionsJson: existingDoc.sectionsJson,
            deliverablesJson: nextDeliverables,
            milestonesJson: existingDoc.milestonesJson,
            disclaimer: existingDoc.disclaimer,
            signedByName: existingDoc.signedByName ?? null,
            signedByRole: existingDoc.signedByRole ?? null,
            signedAtIso: freelancerSignedAtIso,
            signatureHash: freelancerSignedAtIso
              ? computeSignatureDigest(existingDoc.signatureDataUrl)
              : null,
            clientSignedByName: approvalData.clientSignedByName,
            clientSignedAtIso,
            clientSignatureHash: computeSignatureDigest(
              approvalData.clientSignatureDataUrl,
            ),
            isScopeLocked: true,
          });

          const encDocPatch = encryptProjectDocumentFields(
            existingDoc.id,
            existingDoc.projectId,
            {
              deliverablesJson: nextDeliverables,
              clientSignatureDataUrl: approvalData.clientSignatureDataUrl,
              clientSignedByName: approvalData.clientSignedByName,
            },
          );

          await tx
            .update(projectDocuments)
            .set({
              deliverablesJson:
                encDocPatch.deliverablesJson as typeof existingDoc.deliverablesJson,
              clientSignatureDataUrl: encDocPatch.clientSignatureDataUrl,
              clientSignedByName: encDocPatch.clientSignedByName,
              clientSignedAt: now,
              isScopeLocked: true,
              integritySig: sealedSig,
              updatedAt: now,
            })
            .where(eq(projectDocuments.id, existingDoc.id));

          if (rawLinkRow.triageStatus === 'needs_reply') {
            await tx
              .update(projects)
              .set({ triageStatus: 'ready_to_build', updatedAt: now })
              .where(eq(projects.id, linkRow.projectId));
          }

          await tx.insert(activityEvents).values({
            id: newId(),
            workspaceId: linkRow.workspaceId,
            projectId: linkRow.projectId,
            eventType: 'scope_committed',
            title: `${approvalData.clientSignedByName} signed & locked scope contract`,
            detail: `${existingDoc.title} · Deliverables & milestones locked`,
            createdAt: now,
          });

          const msgId = newId();
          const summaryMsg = `**${approvalData.clientSignedByName}** reviewed, e-signed, and locked **"${existingDoc.title}"** (${nextDeliverables.filter((d) => d.included).length} deliverables, ${(existingDoc.milestonesJson ?? []).length} payment milestones).${cleanNote ? `\n\n> "${cleanNote}"` : ''}`;
          await tx.insert(projectMessages).values({
            id: msgId,
            projectId: linkRow.projectId,
            role: 'assistant',
            messageKind: 'client_reply_summary',
            ...encryptProjectMessageFields(msgId, linkRow.projectId, {
              content: summaryMsg,
              metadataJson: {
                kind: 'contract_signed_and_locked',
                documentId: existingDoc.id,
                clientSignedByName: approvalData.clientSignedByName,
                clientSignedAtIso,
              },
            }),
            createdAt: now,
          });
        });
      } catch (error) {
        if (error instanceof AlreadySubmittedError) {
          return Response.json(
            { error: 'This scope contract has already been signed and locked.' },
            { status: 409 },
          );
        }
        if (error instanceof ContractPortalError) {
          return Response.json(
            { error: error.message, code: error.code },
            { status: error.status },
          );
        }
        throw error;
      }

      const refreshed = await loadPublicClarificationLink(cleanToken);
      return withRateLimitHeaders(
        Response.json({
          submitted: true,
          link: refreshed.state !== 'not_found' ? refreshed.data : null,
        }),
        tokLimit,
      );
    }

    const parsed = submitAnswersSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            'Please answer every question before submitting.',
        },
        { status: 400 },
      );
    }

    const roundQuestions = await db
      .select({
        id: clarificationQuestions.id,
        priorityOrder: clarificationQuestions.priorityOrder,
      })
      .from(clarificationQuestions)
      .where(eq(clarificationQuestions.linkId, linkRow.id));

    if (roundQuestions.length === 0) {
      return Response.json(
        { error: 'This clarification link has no active questions to answer.' },
        { status: 400 },
      );
    }

    const answerMap = new Map(
      parsed.data.answers.map((a) => [a.questionId, a.answerText]),
    );

    for (const q of roundQuestions) {
      if (!answerMap.has(q.id)) {
        return Response.json(
          {
            error: `Please answer Question ${q.priorityOrder} before submitting.`,
          },
          { status: 400 },
        );
      }
    }

    const cleanNote = parsed.data.clientNote?.trim() || null;

    let createdJobId: string;
    try {
      createdJobId = await db.transaction(async (tx) => {
        const encLinkPatch = encryptClarificationLinkFields(
          linkRow.id,
          linkRow.projectId,
          { clientNote: cleanNote },
        );
        const updatedLinks = await tx
          .update(clarificationLinks)
          .set({
            status: 'submitted',
            clientNote: encLinkPatch.clientNote ?? null,
            submittedAt: now,
          })
          .where(
            and(
              eq(clarificationLinks.id, linkRow.id),
              eq(clarificationLinks.status, 'active'),
              or(
                isNull(clarificationLinks.expiresAt),
                gte(clarificationLinks.expiresAt, now),
              ),
            ),
          )
          .returning({ id: clarificationLinks.id });

        if (updatedLinks.length === 0) {
          throw new AlreadySubmittedError();
        }

        for (const q of roundQuestions) {
          const answer = answerMap.get(q.id);
          if (!answer) continue;
          const encAnswerPatch = encryptClarificationQuestionFields(
            q.id,
            linkRow.id,
            { answerText: answer },
          );
          await tx
            .update(clarificationQuestions)
            .set({
              answerText: encAnswerPatch.answerText ?? answer,
              answeredAt: now,
            })
            .where(
              and(
                eq(clarificationQuestions.id, q.id),
                eq(clarificationQuestions.linkId, linkRow.id),
              ),
            );
        }

        await tx.insert(activityEvents).values({
          id: newId(),
          workspaceId: linkRow.workspaceId,
          projectId: linkRow.projectId,
          eventType: 'client_replied',
          title: `${linkRow.clientName} replied to Round ${linkRow.roundNumber}`,
          detail: `${roundQuestions.length} clarification answer${roundQuestions.length === 1 ? '' : 's'} submitted`,
          createdAt: now,
        });

        const job = await enqueueWorkerJob(
          {
            workspaceId: linkRow.workspaceId,
            projectId: linkRow.projectId,
            linkId: linkRow.id,
            jobType: 'resolve_client_reply',
            payload: { roundNumber: linkRow.roundNumber },
          },
          tx,
        );

        return job.id;
      });
    } catch (error) {
      if (error instanceof AlreadySubmittedError) {
        return Response.json(
          { error: 'You have already submitted answers for this link.' },
          { status: 409 },
        );
      }
      throw error;
    }

    // Trigger immediate worker processing; if AI times out, answers stay locked/committed
    // and workerStatus reports 'pending_retry' so client gets a clean 200 confirmation.
    const workerStatus = await processClaimedWorkerJobById(
      createdJobId,
      `client-submit-${process.pid}-${Date.now()}`,
    );

    const refreshed = await loadPublicClarificationLink(cleanToken);
    return withRateLimitHeaders(
      Response.json({
        submitted: true,
        workerStatus,
        link: refreshed.state !== 'not_found' ? refreshed.data : null,
      }),
      tokLimit,
    );
  } catch (error) {
    return toSecurityErrorResponse(error);
  }
}
