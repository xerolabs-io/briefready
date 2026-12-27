import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/db';
import { TimeoutError } from '@/lib/security/resilience';
import {
  claimNextWorkerJob,
  completeWorkerJob,
  failWorkerJob,
} from '@/lib/worker-queue';
import { processWorkerJob } from '@/lib/worker-runner';

function isAuthorizedWorkerRequest(request: Request): boolean {
  const configuredSecret = process.env.WORKER_SECRET?.trim();
  if (!configuredSecret) {
    return process.env.NODE_ENV !== 'production';
  }
  const provided = request.headers.get('x-worker-secret');
  if (!provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(configuredSecret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Neon-backed background worker endpoint.
 * Reclaims stale timed-out locks, claims one pending job via FOR UPDATE SKIP LOCKED,
 * throws/logs timeouts, and schedules failed retries behind healthy tasks.
 */
export async function POST(request: Request) {
  if (!isAuthorizedWorkerRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  const workerId = `worker-${process.pid}-${Date.now()}`;
  const job = await claimNextWorkerJob(workerId);

  if (!job) {
    return NextResponse.json({ processed: false, reason: 'queue_empty' });
  }

  try {
    await processWorkerJob(job);
    await completeWorkerJob(job.id);
    return NextResponse.json({
      processed: true,
      jobId: job.id,
      jobType: job.jobType,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Worker job failed';
    console.error(`Worker job ${job.id} (${job.jobType}) failed:`, error);
    const nextState = await failWorkerJob(job.id, message);
    const statusCode = error instanceof TimeoutError ? 504 : 500;
    return NextResponse.json(
      {
        processed: false,
        jobId: job.id,
        nextState,
        code: error instanceof TimeoutError ? error.code : 'WORKER_JOB_FAILED',
        error: message,
      },
      { status: statusCode },
    );
  }
}
