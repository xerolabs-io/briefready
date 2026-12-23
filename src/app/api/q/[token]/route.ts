import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, isDatabaseConfigured } from '@/db';
import {
  activityEvents,
  clarificationLinks,
  clarificationQuestions,
  projects,
} from '@/db/schema';
import {
  isValidClarificationToken,
  loadPublicClarificationLink,
} from '@/lib/clarification/load-link';
import { newId } from '@/lib/ids';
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

class AlreadySubmittedError extends Error {}

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> },
) {
  if (!isDatabaseConfigured()) {
    return Response.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  const { token } = await context.params;
  const loaded = await loadPublicClarificationLink(token);

  if (loaded.state === 'not_found') {
    return Response.json(
      { error: 'Clarification link not found or not active yet.' },
      { status: 404 },
    );
  }

  if (loaded.state === 'expired') {
    return Response.json(
      {
        error: 'This clarification link has expired.',
        link: loaded.data,
      },
      { status: 410 },
    );
  }

  return Response.json({ link: loaded.data });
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

  const { token } = await context.params;
  const cleanToken = token.trim();

  if (!isValidClarificationToken(cleanToken)) {
    return Response.json({ error: 'Invalid clarification link.' }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const parsed = submitAnswersSchema.safeParse(body);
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

  const db = getDb();
  const [linkRow] = await db
    .select({
      id: clarificationLinks.id,
      projectId: clarificationLinks.projectId,
      roundNumber: clarificationLinks.roundNumber,
      status: clarificationLinks.status,
      expiresAt: clarificationLinks.expiresAt,
      workspaceId: projects.workspaceId,
      clientName: projects.clientName,
    })
    .from(clarificationLinks)
    .innerJoin(projects, eq(clarificationLinks.projectId, projects.id))
    .where(eq(clarificationLinks.token, cleanToken))
    .limit(1);

  if (!linkRow || linkRow.status === 'draft') {
    return Response.json(
      { error: 'Clarification link not found or not active yet.' },
      { status: 404 },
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
        .where(eq(clarificationLinks.id, linkRow.id));
    }
    return Response.json(
      { error: 'This clarification link has expired.' },
      { status: 410 },
    );
  }

  const roundQuestions = await db
    .select({
      id: clarificationQuestions.id,
      priorityOrder: clarificationQuestions.priorityOrder,
    })
    .from(clarificationQuestions)
    .where(eq(clarificationQuestions.linkId, linkRow.id));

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
      const updatedLinks = await tx
        .update(clarificationLinks)
        .set({
          status: 'submitted',
          clientNote: cleanNote,
          submittedAt: now,
        })
        .where(
          and(
            eq(clarificationLinks.id, linkRow.id),
            eq(clarificationLinks.status, 'active'),
          ),
        )
        .returning({ id: clarificationLinks.id });

      if (updatedLinks.length === 0) {
        throw new AlreadySubmittedError();
      }

      for (const q of roundQuestions) {
        const answer = answerMap.get(q.id);
        if (!answer) continue;
        await tx
          .update(clarificationQuestions)
          .set({
            answerText: answer,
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

  // Trigger the Neon-backed worker immediately so the brief, version history,
  // tasks, and AI copilot feed update before the client sees confirmation.
  const workerStatus = await processClaimedWorkerJobById(
    createdJobId,
    `client-submit-${process.pid}-${Date.now()}`,
  );

  const refreshed = await loadPublicClarificationLink(cleanToken);
  return Response.json({
    submitted: true,
    workerStatus,
    link: refreshed.state !== 'not_found' ? refreshed.data : null,
  });
}
