import { NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import {
  requireSecuredWorkspaceRequest,
} from '@/lib/security/api-guard';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';
import { seedDemoWorkspaceProjects } from '@/lib/seed-demo';

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;

  if (guard.ctx.mode !== 'demo') {
    return NextResponse.json(
      { error: 'Active demo workspace not found.' },
      { status: 401 },
    );
  }

  try {
    await seedDemoWorkspaceProjects(guard.ctx.workspace.id, getDb());

    return withRateLimitHeaders(
      NextResponse.json({
        ok: true,
        workspaceId: guard.ctx.workspace.id,
      }),
      guard.rateLimit,
    );
  } catch (error) {
    console.error('Failed to reset demo workspace:', error);
    return NextResponse.json(
      { error: 'Failed to reset demo workspace.' },
      { status: 500 },
    );
  }
}
