import { NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { workspaces } from '@/db/schema';
import {
  createDemoCookieValue,
  DEMO_COOKIE_MAX_AGE_SECONDS,
  DEMO_COOKIE_NAME,
} from '@/lib/demo-cookie';
import { sanitizeRelativeRedirectUrl } from '@/lib/billing/redirect';
import { newId } from '@/lib/ids';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  withRateLimitHeaders,
} from '@/lib/security/rate-limit';
import {
  enforceSameOrigin,
  extractClientIp,
  readBoundedJsonBody,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';
import { seedDemoWorkspaceProjects } from '@/lib/seed-demo';

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          'DATABASE_URL is not configured yet. Add DATABASE_URL to .env and push the schema first.',
      },
      { status: 503 },
    );
  }

  try {
    enforceSameOrigin(request);

    const ip = extractClientIp(request);
    const rl = await checkRateLimit('demo_start', ip, { isIp: true });
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    let requestedRedirect: string | undefined;
    const contentType = request.headers.get('content-type') ?? '';
    const contentLen = Number(request.headers.get('content-length') ?? '0');
    if (contentType.includes('application/json') && contentLen !== 0) {
      const { parsed } = await readBoundedJsonBody(request, 4096);
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof (parsed as { redirectTo?: unknown }).redirectTo === 'string'
      ) {
        requestedRedirect = (parsed as { redirectTo: string }).redirectTo;
      }
    }

    const db = getDb();
    const demoSessionId = newId();
    const workspaceId = newId();
    const expiresAt = new Date(Date.now() + DEMO_COOKIE_MAX_AGE_SECONDS * 1000);

    await db.insert(workspaces).values({
      id: workspaceId,
      demoSessionId,
      isDemo: true,
      displayName: 'Workspace Overview',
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
      redirectTo: sanitizeRelativeRedirectUrl(requestedRedirect, '/dashboard'),
    });

    response.cookies.set(DEMO_COOKIE_NAME, cookieValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: DEMO_COOKIE_MAX_AGE_SECONDS,
    });

    return withRateLimitHeaders(response, rl);
  } catch (error) {
    console.error('Failed to start demo workspace:', error);
    return toSecurityErrorResponse(error);
  }
}
