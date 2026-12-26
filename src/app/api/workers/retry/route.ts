import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { workerJobs } from '@/db/schema';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  withRateLimitHeaders,
} from '@/lib/security/rate-limit';
import {
  enforceSameOrigin,
  readBoundedJsonBody,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';
import {
  SignatureAuthError,
  verifyEcdsaSignatureHeaders,
} from '@/lib/security/verify-signature';
import { processClaimedWorkerJobById } from '@/lib/worker-runner';
import { getWorkspaceContext } from '@/lib/workspace';

const retryPayloadSchema = z.object({
  projectId: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    enforceSameOrigin(request);

    const ctx = await getWorkspaceContext();
    if (!ctx) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkRateLimit('workspace_write', ctx.workspace.id);
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    const { rawText, parsed } = await readBoundedJsonBody(request, 8 * 1024);

    await verifyEcdsaSignatureHeaders({
      method: request.method,
      url: request.url,
      rawBody: rawText,
      headers: request.headers,
      ctx,
    });

    const body = retryPayloadSchema.safeParse(parsed);
    if (!body.success) {
      return Response.json(
        { error: 'Valid projectId is required.' },
        { status: 400 },
      );
    }

    const db = getDb();
    const [targetJob] = await db
      .select()
      .from(workerJobs)
      .where(
        and(
          eq(workerJobs.workspaceId, ctx.workspace.id),
          eq(workerJobs.projectId, body.data.projectId),
          inArray(workerJobs.status, ['failed', 'pending']),
        ),
      )
      .orderBy(desc(workerJobs.createdAt))
      .limit(1);

    if (!targetJob) {
      return withRateLimitHeaders(
        Response.json(
          { error: 'No pending or failed worker jobs found for this project.' },
          { status: 404 },
        ),
        rl,
      );
    }

    await db
      .update(workerJobs)
      .set({
        status: 'pending',
        attempts: 0,
        nextRunAt: new Date(),
        workerId: null,
        lockedAt: null,
      })
      .where(eq(workerJobs.id, targetJob.id));

    const outcome = await processClaimedWorkerJobById(
      targetJob.id,
      `manual-retry-${process.pid}-${Date.now()}`,
    );

    return withRateLimitHeaders(
      Response.json({
        ok: outcome === 'completed',
        jobId: targetJob.id,
        outcome,
      }),
      rl,
    );
  } catch (error) {
    if (error instanceof SignatureAuthError) {
      return Response.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    return toSecurityErrorResponse(error);
  }
}
