import { NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { seedDemoWorkspaceProjects } from '@/lib/seed-demo';
import { getWorkspaceContext } from '@/lib/workspace';

export async function POST() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  try {
    const ctx = await getWorkspaceContext();
    if (!ctx || ctx.mode !== 'demo') {
      return NextResponse.json(
        { error: 'Active demo workspace not found.' },
        { status: 401 },
      );
    }

    await seedDemoWorkspaceProjects(ctx.workspace.id, getDb());

    return NextResponse.json({
      ok: true,
      workspaceId: ctx.workspace.id,
    });
  } catch (error) {
    console.error('Failed to reset demo workspace:', error);
    return NextResponse.json(
      { error: 'Failed to reset demo workspace in Neon DB.' },
      { status: 500 },
    );
  }
}
