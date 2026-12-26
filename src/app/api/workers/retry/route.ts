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

const retryPayloadSchema = z
  .object({
    projectId: z.string().uuid().optional(),
    jobId: z.string().uuid().optional(),
  })
  .refine((val) => Boolean(val.projectId || val.jobId), {
    message: 'projectId or jobId is required.',
  });

export async function POST(request: Request) {
  try {
    enforceSameOrigin(request);

    const ctx = await getWorkspaceContext();
    if (!ctx) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { rawText, parsed } = await readBoundedJsonBody(request, 8 * 1024);

    await verifyEcdsaSignatureHeaders({
      method: request.method,
      url: request.url,
      rawBody: rawText,
      headers: request.headers,
      ctx,
    });

    const rl = await checkRateLimit('workspace_write', ctx.workspace.id);
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    const body = retryPayloadSchema.safeParse(parsed);
    if (!body.success) {
      return Response.json(
        { error: 'Valid projectId or jobId is required.' },
        { status: 400 },
      );
    }

    const db = getDb();
    const scopeFilters = [
      eq(workerJobs.workspaceId, ctx.workspace.id),
      inArray(workerJobs.status, ['failed', 'pending']),
    ];
    if (body.data.jobId) {
      scopeFilters.push(eq(workerJobs.id, body.data.jobId));
    }
    if (body.data.projectId) {
      scopeFilters.push(eq(workerJobs.projectId, body.data.projectId));
    }

    const [targetJob] = await db
      .select()
      .from(workerJobs)
      .where(and(...scopeFilters))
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

    const [resetJob] = await db
      .update(workerJobs)
      .set({
        status: 'pending',
        attempts: 0,
        nextRunAt: new Date(),
        workerId: null,
        lockedAt: null,
      })
      .where(
        and(
          eq(workerJobs.id, targetJob.id),
          inArray(workerJobs.status, ['failed', 'pending']),
        ),
      )
      .returning({ id: workerJobs.id });

    if (!resetJob) {
      return withRateLimitHeaders(
        Response.json(
          { error: 'Job was claimed by another worker before retry started.' },
          { status: 409 },
        ),
        rl,
      );
    }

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
