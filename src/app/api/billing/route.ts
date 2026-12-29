import { io } from 'next/cache';
import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/db';
import { loadWorkspaceBillingData } from '@/lib/billing/server';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';
import { canManageBilling } from '@/lib/team/rbac';

export async function GET(request: Request) {
  await io();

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

  if (!canManageBilling(guard.ctx.role)) {
    return withRateLimitHeaders(
      NextResponse.json(
        { error: 'Only workspace owners can view workspace billing details.' },
        { status: 403 },
      ),
      guard.rateLimit,
    );
  }

  try {
    const data = await loadWorkspaceBillingData(guard.ctx.workspace);
    return withRateLimitHeaders(
      NextResponse.json({
        billing: data.summary,
        invoices: data.invoices,
      }),
      guard.rateLimit,
    );
  } catch (error) {
    console.error('Failed to load workspace billing summary:', error);
    return withRateLimitHeaders(
      NextResponse.json(
        { error: 'Failed to load billing summary.' },
        { status: 500 },
      ),
      guard.rateLimit,
    );
  }
}
