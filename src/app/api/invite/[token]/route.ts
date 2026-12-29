import { auth, currentUser } from '@clerk/nextjs/server';
import { and, eq, gt } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, getReadDb, isDatabaseConfigured } from '@/db';
import { workspaceInvites, workspaceMembers, workspaces } from '@/db/schema';
import {
  ACTIVE_WORKSPACE_COOKIE_MAX_AGE_SECONDS,
  ACTIVE_WORKSPACE_COOKIE_NAME,
  createActiveWorkspaceCookieValue,
} from '@/lib/active-workspace-cookie';
import { isValidClarificationToken } from '@/lib/clarification/load-link';
import { hasClerkServerConfig } from '@/lib/clerk-config';
import { newId } from '@/lib/ids';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  withRateLimitHeaders,
} from '@/lib/security/rate-limit';
import {
  enforceSameOrigin,
  extractClientIp,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';

class InviteClaimError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function GET(
  req: Request,
  context: { params: Promise<{ token: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  try {
    const ip = extractClientIp(req);
    const rl = await checkRateLimit('portal_read', ip, { isIp: true });
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    const { token } = await context.params;
    const cleanToken = token.trim();
    if (!isValidClarificationToken(cleanToken)) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Invite link not found.' }, { status: 404 }),
        rl,
      );
    }

    const db = getReadDb();
    const [row] = await db
      .select({
        id: workspaceInvites.id,
        workspaceId: workspaceInvites.workspaceId,
        role: workspaceInvites.role,
        invitedLabel: workspaceInvites.invitedLabel,
        status: workspaceInvites.status,
        expiresAt: workspaceInvites.expiresAt,
        workspaceDisplayName: workspaces.displayName,
        isDemo: workspaces.isDemo,
      })
      .from(workspaceInvites)
      .innerJoin(workspaces, eq(workspaceInvites.workspaceId, workspaces.id))
      .where(eq(workspaceInvites.token, cleanToken))
      .limit(1);

    if (!row) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Invite link not found.' }, { status: 404 }),
        rl,
      );
    }

    let clerkUserId: string | null = null;
    if (hasClerkServerConfig()) {
      const session = await auth();
      clerkUserId = session.userId ?? null;
    }

    let alreadyMember = false;
    if (clerkUserId) {
      const [existingSeat] = await db
        .select({ id: workspaceMembers.id })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, row.workspaceId),
            eq(workspaceMembers.clerkUserId, clerkUserId),
            eq(workspaceMembers.status, 'active'),
          ),
        )
        .limit(1);
      alreadyMember = Boolean(existingSeat);
    }

    const isExpired = row.expiresAt.getTime() <= Date.now();
    return withRateLimitHeaders(
      NextResponse.json({
        invite: {
          workspaceDisplayName: row.workspaceDisplayName,
          role: row.role === 'admin' ? 'admin' : 'member',
          invitedLabel: row.invitedLabel,
          status:
            row.status === 'pending' && isExpired ? 'expired' : row.status,
          expiresAtIso: row.expiresAt.toISOString(),
          isDemo: row.isDemo,
          alreadyMember,
          viewerSignedIn: Boolean(clerkUserId),
        },
      }),
      rl,
    );
  } catch (error) {
    return toSecurityErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  try {
    enforceSameOrigin(request);

    const ip = extractClientIp(request);
    const rl = await checkRateLimit('workspace_write', ip, { isIp: true });
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    if (!hasClerkServerConfig()) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'Authentication must be configured to accept team invites.' },
          { status: 503 },
        ),
        rl,
      );
    }

    const { userId } = await auth();
    if (!userId) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'Sign in first to accept this workspace invite.' },
          { status: 401 },
        ),
        rl,
      );
    }

    const { token } = await context.params;
    const cleanToken = token.trim();
    if (!isValidClarificationToken(cleanToken)) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Invite link not found.' }, { status: 404 }),
        rl,
      );
    }

    const db = getDb();
    const [inviteRow] = await db
      .select({
        id: workspaceInvites.id,
        workspaceId: workspaceInvites.workspaceId,
        role: workspaceInvites.role,
        status: workspaceInvites.status,
        expiresAt: workspaceInvites.expiresAt,
        isDemo: workspaces.isDemo,
      })
      .from(workspaceInvites)
      .innerJoin(workspaces, eq(workspaceInvites.workspaceId, workspaces.id))
      .where(eq(workspaceInvites.token, cleanToken))
      .limit(1);

    if (!inviteRow) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Invite link not found.' }, { status: 404 }),
        rl,
      );
    }

    if (inviteRow.isDemo) {
      return withRateLimitHeaders(
        NextResponse.json(
          {
            error:
              'Demo sandbox invites are preview-only. Sign in to a workspace to create live team invites.',
          },
          { status: 400 },
        ),
        rl,
      );
    }

    const profile = await currentUser();
    const email =
      profile?.primaryEmailAddress?.emailAddress ??
      profile?.emailAddresses[0]?.emailAddress ??
      null;
    const displayName =
      [profile?.firstName, profile?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      profile?.username ||
      email?.split('@')[0] ||
      'Team Member';

    const now = new Date();
    const outcome = await db.transaction(async (tx) => {
      const [existingSeat] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, inviteRow.workspaceId),
            eq(workspaceMembers.clerkUserId, userId),
          ),
        )
        .limit(1);

      if (existingSeat && existingSeat.status === 'active') {
        if (inviteRow.status !== 'pending' || inviteRow.expiresAt <= now) {
          throw new InviteClaimError(
            'This invite link has expired, been revoked, or was already claimed.',
            409,
          );
        }
        return { workspaceId: inviteRow.workspaceId, alreadyMember: true };
      }

      const claimed = await tx
        .update(workspaceInvites)
        .set({
          status: 'accepted',
          acceptedByClerkUserId: userId,
          acceptedAt: now,
        })
        .where(
          and(
            eq(workspaceInvites.id, inviteRow.id),
            eq(workspaceInvites.status, 'pending'),
            gt(workspaceInvites.expiresAt, now),
          ),
        )
        .returning({ id: workspaceInvites.id });

      if (claimed.length === 0) {
        throw new InviteClaimError(
          'This invite link has expired, been revoked, or was already claimed.',
          409,
        );
      }

      if (existingSeat) {
        if (existingSeat.role === 'owner') {
          throw new InviteClaimError(
            'Owner seats cannot be modified via invite.',
            403,
          );
        }
        await tx
          .update(workspaceMembers)
          .set({
            status: 'active',
            role: inviteRow.role,
            displayName,
            email,
            updatedAt: now,
          })
          .where(eq(workspaceMembers.id, existingSeat.id));
      } else {
        await tx.insert(workspaceMembers).values({
          id: newId(),
          workspaceId: inviteRow.workspaceId,
          clerkUserId: userId,
          displayName,
          email,
          role: inviteRow.role,
          status: 'active',
          isSampleSeat: false,
          createdAt: now,
          updatedAt: now,
        });
      }

      return { workspaceId: inviteRow.workspaceId, alreadyMember: false };
    });

    const cookieVal = await createActiveWorkspaceCookieValue(
      outcome.workspaceId,
      userId,
    );
    const response = NextResponse.json({
      ok: true,
      workspaceId: outcome.workspaceId,
      alreadyMember: outcome.alreadyMember,
      redirectTo: '/dashboard',
    });
    response.cookies.set(ACTIVE_WORKSPACE_COOKIE_NAME, cookieVal, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: ACTIVE_WORKSPACE_COOKIE_MAX_AGE_SECONDS,
    });
    return withRateLimitHeaders(response, rl);
  } catch (error) {
    if (error instanceof InviteClaimError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    return toSecurityErrorResponse(error);
  }
}
