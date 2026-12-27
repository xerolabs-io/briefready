import { auth, clerkClient, currentUser } from '@clerk/nextjs/server';
import { and, eq, gt } from 'drizzle-orm';
import { io } from 'next/cache';
import { cookies } from 'next/headers';
import {
  getReadDb,
  isDatabaseConfigured,
  toSerializableDatabaseError,
} from '@/db';
import { workspaces, type Workspace } from '@/db/schema';
import { hasClerkServerConfig } from '@/lib/clerk-config';
import { DEMO_COOKIE_NAME, verifyDemoCookieValue } from '@/lib/demo-cookie';
import { newId } from '@/lib/ids';

export interface WorkspaceContext {
  workspace: Workspace;
  mode: 'clerk' | 'demo';
  userId: string | null;
  sessionId: string;
  actorScope: string;
  sessionCreatedAtMs: number | null;
}

/**
 * Fetches authoritative Clerk Session creation time when verifying whether a
 * user re-authenticated after a browser signing key revocation.
 */
export async function resolveClerkSessionCreatedAtMs(
  sessionId: string,
): Promise<number | null> {
  if (!hasClerkServerConfig() || !sessionId) return null;
  try {
    const client = await clerkClient();
    const session = await client.sessions.getSession(sessionId);
    return typeof session.createdAt === 'number' ? session.createdAt : null;
  } catch (error) {
    console.error('Failed to inspect Clerk session creation timestamp:', error);
    return null;
  }
}

/**
 * Resolves the active workspace for Server Components and API Route Handlers.
 * - Priority 1: Signed-in Clerk user (auto-provisioned JIT in Neon on first request).
 * - Priority 2: Valid HMAC-signed Judge Demo cookie mapped to an isolated demo workspace.
 */
export async function getWorkspaceContext(): Promise<WorkspaceContext | null> {
  if (!isDatabaseConfigured()) {
    return null;
  }

  // Stop Next.js Cache Components / Partial Prefetching before Clerk/DB WebSocket crypto runs.
  await io();

  const db = getReadDb();

  if (hasClerkServerConfig()) {
    const { userId, sessionId } = await auth();

    if (userId) {
      const resolvedSessionId = sessionId ?? `clerk-sess:${userId}`;
      const actorScope = `clerk:${userId}`;

      try {
        const [existing] = await db
          .select()
          .from(workspaces)
          .where(eq(workspaces.clerkUserId, userId))
          .limit(1);

        if (existing) {
          return {
            workspace: existing,
            mode: 'clerk',
            userId,
            sessionId: resolvedSessionId,
            actorScope,
            sessionCreatedAtMs: null,
          };
        }

        const clerkProfile = await currentUser();
        const email =
          clerkProfile?.primaryEmailAddress?.emailAddress ??
          clerkProfile?.emailAddresses[0]?.emailAddress ??
          null;
        const displayName =
          [clerkProfile?.firstName, clerkProfile?.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() ||
          clerkProfile?.username ||
          email?.split('@')[0] ||
          'Freelancer';

        const [created] = await db
          .insert(workspaces)
          .values({
            id: newId(),
            clerkUserId: userId,
            isDemo: false,
            email,
            displayName,
            weeklyCapacityHours: 40,
          })
          .onConflictDoUpdate({
            target: workspaces.clerkUserId,
            set: {
              email,
              displayName,
              updatedAt: new Date(),
            },
          })
          .returning();

        return {
          workspace: created,
          mode: 'clerk',
          userId,
          sessionId: resolvedSessionId,
          actorScope,
          sessionCreatedAtMs: null,
        };
      } catch (error) {
        console.error('Failed to resolve Clerk workspace in PostgreSQL:', error);
        throw toSerializableDatabaseError(error);
      }
    }
  }

  const cookieStore = await cookies();
  const rawDemoCookie = cookieStore.get(DEMO_COOKIE_NAME)?.value;
  const verifiedDemo = await verifyDemoCookieValue(rawDemoCookie);

  if (!verifiedDemo) {
    return null;
  }

  let demoWorkspace: Workspace | undefined;
  try {
    [demoWorkspace] = await db
      .select()
      .from(workspaces)
      .where(
        and(
          eq(workspaces.demoSessionId, verifiedDemo.demoSessionId),
          eq(workspaces.isDemo, true),
          gt(workspaces.demoExpiresAt, new Date()),
        ),
      )
      .limit(1);
  } catch (error) {
    console.error('Failed to resolve demo workspace in PostgreSQL:', error);
    throw toSerializableDatabaseError(error);
  }

  if (!demoWorkspace) {
    return null;
  }

  return {
    workspace: demoWorkspace,
    mode: 'demo',
    userId: null,
    sessionId: verifiedDemo.demoSessionId,
    actorScope: `demo:${verifiedDemo.demoSessionId}`,
    sessionCreatedAtMs: demoWorkspace.createdAt.getTime(),
  };
}
