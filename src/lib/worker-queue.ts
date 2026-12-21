import { eq, sql } from 'drizzle-orm';
import { getDb, type DbClient } from '@/db';
import { workerJobs, type WorkerJob } from '@/db/schema';
import { newId } from '@/lib/ids';

export type WorkerJobType = 'analyze_brief' | 'resolve_client_reply';

export interface EnqueueWorkerJobInput {
  workspaceId: string;
  projectId: string;
  linkId?: string | null;
  jobType: WorkerJobType;
  payload?: Record<string, unknown>;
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
      id: newId(),
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      linkId: input.linkId ?? null,
      jobType: input.jobType,
      status: 'pending',
      payload: input.payload ?? {},
    })
    .returning();

  return job;
}

/**
 * Atomically claims the oldest pending job using PostgreSQL FOR UPDATE SKIP LOCKED.
 * Multiple concurrent serverless workers never block or double-claim the same row.
 */
export async function claimNextWorkerJob(
  workerId: string,
  jobType?: WorkerJobType,
): Promise<WorkerJob | null> {
  const db = getDb();

  const typeFilter = jobType
    ? sql`and job_type = ${jobType}`
    : sql``;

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
        ${typeFilter}
      order by created_at asc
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
      locked_at as "lockedAt",
      completed_at as "completedAt",
      created_at as "createdAt"
  `);

  return result.rows[0] ?? null;
}

export async function completeWorkerJob(jobId: string): Promise<void> {
  const db = getDb();
  await db
    .update(workerJobs)
    .set({
      status: 'completed',
      completedAt: new Date(),
      lastError: null,
    })
    .where(eq(workerJobs.id, jobId));
}

export async function failWorkerJob(
  jobId: string,
  errorMessage: string,
): Promise<void> {
  const db = getDb();
  const [existing] = await db
    .select({
      attempts: workerJobs.attempts,
      maxAttempts: workerJobs.maxAttempts,
    })
    .from(workerJobs)
    .where(eq(workerJobs.id, jobId))
    .limit(1);

  if (!existing) return;

  const shouldRetry = existing.attempts < existing.maxAttempts;

  await db
    .update(workerJobs)
    .set({
      status: shouldRetry ? 'pending' : 'failed',
      lastError: errorMessage.slice(0, 1000),
      workerId: null,
      lockedAt: null,
    })
    .where(eq(workerJobs.id, jobId));
}
