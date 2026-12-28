import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/db';
import { loadWorkspaceBillingData } from '@/lib/billing/server';
import { getWorkspaceContext } from '@/lib/workspace';

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  const ctx = await getWorkspaceContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const data = await loadWorkspaceBillingData(ctx.workspace);
    return NextResponse.json({
      billing: data.summary,
      invoices: data.invoices,
    });
  } catch (error) {
    console.error('Failed to load workspace billing summary:', error);
    return NextResponse.json(
      { error: 'Failed to load billing summary.' },
      { status: 500 },
    );
  }
}
