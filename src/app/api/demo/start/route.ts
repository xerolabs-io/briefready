import { NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { workspaces } from '@/db/schema';
import {
  createDemoCookieValue,
  DEMO_COOKIE_MAX_AGE_SECONDS,
  DEMO_COOKIE_NAME,
} from '@/lib/demo-cookie';
import { newId } from '@/lib/ids';
import { seedDemoWorkspaceProjects } from '@/lib/seed-demo';

export async function POST() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          'Neon DATABASE_URL is not configured yet. Add DATABASE_URL to .env and push the Drizzle schema first.',
      },
      { status: 503 },
    );
  }

  try {
    const db = getDb();
    const demoSessionId = newId();
    const workspaceId = newId();
    const expiresAt = new Date(Date.now() + DEMO_COOKIE_MAX_AGE_SECONDS * 1000);

    await db.insert(workspaces).values({
      id: workspaceId,
      demoSessionId,
      isDemo: true,
      displayName: 'Judge Demo Workspace',
      weeklyCapacityHours: 40,
      demoExpiresAt: expiresAt,
    });

    await seedDemoWorkspaceProjects(workspaceId, db);

    const cookieValue = await createDemoCookieValue(
      demoSessionId,
      expiresAt.getTime(),
    );

    const response = NextResponse.json({
      ok: true,
      workspaceId,
      redirectTo: '/dashboard',
    });

    response.cookies.set(DEMO_COOKIE_NAME, cookieValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: DEMO_COOKIE_MAX_AGE_SECONDS,
    });

    return response;
  } catch (error) {
    console.error('Failed to start demo workspace:', error);
    return NextResponse.json(
      {
        error:
          'Could not connect to Neon DB or seed demo workspace. Check DATABASE_URL, DNS resolution, and run npm run db:push.',
      },
      { status: 500 },
    );
  }
}
