import { and, eq, lt, sql } from 'drizzle-orm';
import { getDb, type DbClient } from '@/db';
import { workerJobs, type WorkerJob } from '@/db/schema';
import { newId } from '@/lib/ids';

export type WorkerJobType = 'analyze_brief' | 'resolve_client_reply';

export interface EnqueueWorkerJobInput {
  id?: string;
  workspaceId: string;
  projectId: string;
  linkId?: string | null;
  jobType: WorkerJobType;
  payload?: Record<string, unknown>;
}

/**
 * Pure retry scheduler for worker failures/timeouts:
 * - Attempt 1 failure: short 15s cooldown (yields to immediately queued jobs)
 * - Attempt 2+ failure: moves to the back of the pending queue (>= 60s ahead)
 * - Attempts exhausted (>= maxAttempts): marks permanently failed
 */
export function computeRetrySchedule(
  attemptsAfterFailure: number,
  maxAttempts: number,
  nowMs: number,
  latestPendingRunMs: number | null,
): { status: 'pending' | 'failed'; nextRunAt: Date } {
  if (attemptsAfterFailure >= maxAttempts) {
    return { status: 'failed', nextRunAt: new Date(nowMs) };
  }

  if (attemptsAfterFailure <= 1) {
    return {
      status: 'pending',
      nextRunAt: new Date(nowMs + 15_000),
    };
  }

  const backOfQueueMs =
    latestPendingRunMs !== null
      ? Math.max(nowMs + 60_000, latestPendingRunMs + 10_000)
      : nowMs + 60_000;

  return {
    status: 'pending',
    nextRunAt: new Date(backOfQueueMs),
  };
}

/**
 * Inserts a durable job row into Neon Postgres. Can run inside an existing
 * transaction so enqueueing is atomic with saving a client submission.
 */
export async function enqueueWorkerJob(
  input: EnqueueWorkerJobInput,
  executor: DbClient = getDb(),
): Promise<WorkerJob> {
  const [job] = await executor
    .insert(workerJobs)
    .values({
      id: input.id ?? newId(),
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      linkId: input.linkId ?? null,
      jobType: input.jobType,
      status: 'pending',
      payload: input.payload ?? {},
      nextRunAt: new Date(),
    })
    .returning();

  return job;
}

/**
 * Reclaims jobs stuck in `processing` beyond `staleThresholdSeconds` (default 90s)
 * after a serverless timeout/crash and applies queue-yielding retry scheduling.
 */
export async function reclaimStaleWorkerJobs(
  staleThresholdSeconds = 90,
): Promise<number> {
  const db = getDb();
  const nowMs = Date.now();
  const cutoff = new Date(nowMs - staleThresholdSeconds * 1000);

  const staleRows = await db
    .select({
      id: workerJobs.id,
      attempts: workerJobs.attempts,
      maxAttempts: workerJobs.maxAttempts,
    })
    .from(workerJobs)
    .where(
      and(
        eq(workerJobs.status, 'processing'),
        lt(workerJobs.lockedAt, cutoff),
      ),
    );

  if (staleRows.length === 0) return 0;

  const maxPendingRes = await db.execute<{ maxNextRunAt: Date | null }>(sql`
    select max(next_run_at) as "maxNextRunAt"
    from worker_jobs
    where status = 'pending'
  `);
  let latestPendingMs = maxPendingRes.rows[0]?.maxNextRunAt
    ? new Date(maxPendingRes.rows[0].maxNextRunAt).getTime()
    : null;

  let reclaimed = 0;
  for (const row of staleRows) {
    const decision = computeRetrySchedule(
      row.attempts,
      row.maxAttempts,
      nowMs,
      latestPendingMs,
    );
    if (decision.status === 'pending') {
      latestPendingMs = Math.max(
        latestPendingMs ?? 0,
        decision.nextRunAt.getTime(),
      );
    }

    const updated = await db
      .update(workerJobs)
      .set({
        status: decision.status,
        nextRunAt: decision.nextRunAt,
        workerId: null,
        lockedAt: null,
        lastError:
          decision.status === 'failed'
            ? 'Process timed out after max retry attempts.'
            : 'Process timed out before completion; scheduled for retry.',
      })
      .where(
        and(
          eq(workerJobs.id, row.id),
          eq(workerJobs.status, 'processing'),
          lt(workerJobs.lockedAt, cutoff),
        ),
      )
      .returning({ id: workerJobs.id });

    if (updated.length > 0) reclaimed += 1;
  }

  return reclaimed;
}

/**
 * Atomically claims the oldest ready pending job (`next_run_at <= now()`)
 * using PostgreSQL FOR UPDATE SKIP LOCKED after reclaiming stale locks.
 */
export async function claimNextWorkerJob(
  workerId: string,
  jobType?: WorkerJobType,
): Promise<WorkerJob | null> {
  await reclaimStaleWorkerJobs().catch((err) => {
    console.error('Stale worker reclamation warning:', err);
  });

  const db = getDb();
  const typeFilter = jobType ? sql`and job_type = ${jobType}` : sql``;

  const result = await db.execute<WorkerJob>(sql`
    update worker_jobs
    set
      status = 'processing',
      attempts = attempts + 1,
      worker_id = ${workerId},
      locked_at = now()
    where id = (
      select id
      from worker_jobs
      where status = 'pending'
        and next_run_at <= now()
        ${typeFilter}
      order by next_run_at asc, created_at asc
      limit 1
      for update skip locked
    )
    returning
      id,
      workspace_id as "workspaceId",
      project_id as "projectId",
      link_id as "linkId",
      job_type as "jobType",
      status,
      attempts,
      max_attempts as "maxAttempts",
      payload,
      last_error as "lastError",
      worker_id as "workerId",
      next_run_at as "nextRunAt",
      locked_at as "lockedAt",
      completed_at as "completedAt",
      created_at as "createdAt"
  `);

  return result.rows[0] ?? null;
}

export async function completeWorkerJob(
  jobId: string,
  workerId?: string | null,
): Promise<boolean> {
  const db = getDb();
  const updated = await db
    .update(workerJobs)
    .set({
      status: 'completed',
      completedAt: new Date(),
      workerId: null,
      lockedAt: null,
      lastError: null,
    })
    .where(
      and(
        eq(workerJobs.id, jobId),
        eq(workerJobs.status, 'processing'),
        workerId ? eq(workerJobs.workerId, workerId) : sql`true`,
      ),
    )
    .returning({ id: workerJobs.id });
  return updated.length > 0;
}

export async function failWorkerJob(
  jobId: string,
  errorMessage: string,
  workerId?: string | null,
): Promise<'pending' | 'failed'> {
  const db = getDb();
  const [existing] = await db
    .select({
      attempts: workerJobs.attempts,
      maxAttempts: workerJobs.maxAttempts,
      status: workerJobs.status,
      workerId: workerJobs.workerId,
    })
    .from(workerJobs)
    .where(eq(workerJobs.id, jobId))
    .limit(1);

  if (!existing) return 'failed';
  if (
    existing.status !== 'processing' ||
    (workerId && existing.workerId !== workerId)
  ) {
    return existing.status === 'pending' ? 'pending' : 'failed';
  }

  const maxPendingRes = await db.execute<{ maxNextRunAt: Date | null }>(sql`
    select max(next_run_at) as "maxNextRunAt"
    from worker_jobs
    where status = 'pending'
      and id <> ${jobId}
  `);
  const latestPendingMs = maxPendingRes.rows[0]?.maxNextRunAt
    ? new Date(maxPendingRes.rows[0].maxNextRunAt).getTime()
    : null;

  const decision = computeRetrySchedule(
    existing.attempts,
    existing.maxAttempts,
    Date.now(),
    latestPendingMs,
  );

  await db
    .update(workerJobs)
    .set({
      status: decision.status,
      nextRunAt: decision.nextRunAt,
      lastError: errorMessage.slice(0, 1000),
      workerId: null,
      lockedAt: null,
    })
    .where(
      and(
        eq(workerJobs.id, jobId),
        eq(workerJobs.status, 'processing'),
        workerId ? eq(workerJobs.workerId, workerId) : sql`true`,
      ),
    );

  return decision.status;
}
