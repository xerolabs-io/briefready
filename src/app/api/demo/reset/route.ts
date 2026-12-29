import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { billingInvoices, workspaces } from '@/db/schema';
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
    const db = getDb();
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .delete(billingInvoices)
        .where(eq(billingInvoices.workspaceId, guard.ctx.workspace.id));
      await tx
        .update(workspaces)
        .set({
          planTier: 'starter',
          billingInterval: 'monthly',
          planStatus: 'active',
          billingEmail: null,
          planUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(workspaces.id, guard.ctx.workspace.id));
    });

    await seedDemoWorkspaceProjects(guard.ctx.workspace.id, db);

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
