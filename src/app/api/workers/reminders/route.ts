import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/db';
import { sweepOverdueClarificationLinks } from '@/lib/clarification/stale-links';

function safeEquals(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isAuthorizedReminderRequest(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const workerSecret = process.env.WORKER_SECRET?.trim();

  if (!cronSecret && !workerSecret) {
    return process.env.NODE_ENV !== 'production';
  }

  const workerHeader = request.headers.get('x-worker-secret');
  if (safeEquals(workerHeader, workerSecret)) {
    return true;
  }

  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;
  if (safeEquals(bearerToken, cronSecret) || safeEquals(bearerToken, workerSecret)) {
    return true;
  }

  return false;
}

async function handleReminderSweep(request: Request) {
  if (!isAuthorizedReminderRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  try {
    const result = await sweepOverdueClarificationLinks();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error('Failed to sweep overdue clarification links:', error);
    return NextResponse.json(
      { error: 'Reminder sweep failed.' },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  return handleReminderSweep(request);
}

export async function POST(request: Request) {
  return handleReminderSweep(request);
}
