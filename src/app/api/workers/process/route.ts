import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/db';
import {
  claimNextWorkerJob,
  completeWorkerJob,
  failWorkerJob,
} from '@/lib/worker-queue';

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
 * Claims one pending job with FOR UPDATE SKIP LOCKED and processes it.
 * Part 2/3 will attach the AI analysis and client-reply auto-resolution processors here.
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
    // Part 2 & Part 3 will dispatch `job.jobType` ('analyze_brief' | 'resolve_client_reply')
    // to the AI + quote-verifier pipeline here.
    await completeWorkerJob(job.id);
    return NextResponse.json({
      processed: true,
      jobId: job.id,
      jobType: job.jobType,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Worker job failed';
    await failWorkerJob(job.id, message);
    return NextResponse.json(
      { processed: false, jobId: job.id, error: message },
      { status: 500 },
    );
  }
}
