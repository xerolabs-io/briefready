import { auth, clerkClient, currentUser } from '@clerk/nextjs/server';
import { and, eq, gt } from 'drizzle-orm';
import { io } from 'next/cache';
import { cookies } from 'next/headers';
import {
  getReadDb,
  isDatabaseConfigured,
  toSerializableDatabaseError,
} from '@/db';
import {
  workspaceMembers,
  workspaces,
  type Workspace,
  type WorkspaceRole,
} from '@/db/schema';
import {
  ACTIVE_WORKSPACE_COOKIE_NAME,
  verifyActiveWorkspaceCookieValue,
} from '@/lib/active-workspace-cookie';
import { hasClerkServerConfig } from '@/lib/clerk-config';
import { DEMO_COOKIE_NAME, verifyDemoCookieValue } from '@/lib/demo-cookie';
import { newId } from '@/lib/ids';
import { normalizeWorkspaceRole } from '@/lib/team/rbac';

export interface WorkspaceMembershipOption {
  id: string;
  displayName: string;
  role: WorkspaceRole;
}

export interface WorkspaceContext {
  workspace: Workspace;
  mode: 'clerk' | 'demo';
  userId: string | null;
  sessionId: string;
  actorScope: string;
  sessionCreatedAtMs: number | null;
  role: WorkspaceRole;
  memberId: string | null;
  availableWorkspaces: WorkspaceMembershipOption[];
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

async function ensurePersonalOwnerSeat(
  workspace: Workspace,
  userId: string,
): Promise<string> {
  const db = getReadDb();
  const [existingMember] = await db
    .select({ id: workspaceMembers.id, role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspace.id),
        eq(workspaceMembers.clerkUserId, userId),
      ),
    )
    .limit(1);

  if (existingMember) {
    return existingMember.id;
  }

  const newMemberId = newId();
  const [inserted] = await db
    .insert(workspaceMembers)
    .values({
      id: newMemberId,
      workspaceId: workspace.id,
      clerkUserId: userId,
      displayName: workspace.displayName,
      email: workspace.email,
      role: 'owner',
      status: 'active',
      isSampleSeat: false,
    })
    .onConflictDoNothing()
    .returning({ id: workspaceMembers.id });

  if (inserted) return inserted.id;

  const [retried] = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspace.id),
        eq(workspaceMembers.clerkUserId, userId),
      ),
    )
    .limit(1);

  return retried?.id ?? newMemberId;
}

async function ensureDemoOwnerSeat(demoWorkspace: Workspace): Promise<string> {
  const db = getReadDb();
  const [existingOwner] = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, demoWorkspace.id),
        eq(workspaceMembers.role, 'owner'),
        eq(workspaceMembers.status, 'active'),
      ),
    )
    .limit(1);

  if (existingOwner) return existingOwner.id;

  const ownerId = newId();
  await db.insert(workspaceMembers).values({
    id: ownerId,
    workspaceId: demoWorkspace.id,
    clerkUserId: null,
    displayName: 'You · Agency Lead',
    email: 'owner@demo.briefready.app',
    role: 'owner',
    status: 'active',
    isSampleSeat: false,
  });
  return ownerId;
}

/**
 * Resolves the active workspace for Server Components and API Route Handlers.
 * - Priority 1: Signed-in Clerk user (auto-provisioned JIT in Neon on first request,
 *   honoring signed `briefready_active_ws` cookie when user belongs to multiple workspaces).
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
        let [personalWorkspace] = await db
          .select()
          .from(workspaces)
          .where(eq(workspaces.clerkUserId, userId))
          .limit(1);

        if (!personalWorkspace) {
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

          personalWorkspace = created;
        }

        const personalOwnerMemberId = await ensurePersonalOwnerSeat(
          personalWorkspace,
          userId,
        );

        const memberships = await db
          .select({
            memberId: workspaceMembers.id,
            role: workspaceMembers.role,
            workspace: workspaces,
          })
          .from(workspaceMembers)
          .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
          .where(
            and(
              eq(workspaceMembers.clerkUserId, userId),
              eq(workspaceMembers.status, 'active'),
            ),
          );

        const cookieStore = await cookies();
        const rawActiveWsCookie = cookieStore.get(
          ACTIVE_WORKSPACE_COOKIE_NAME,
        )?.value;
        const verifiedActiveWs = await verifyActiveWorkspaceCookieValue(
          rawActiveWsCookie,
          userId,
        );

        const matchedMembership = verifiedActiveWs
          ? memberships.find(
              (m) => m.workspace.id === verifiedActiveWs.workspaceId,
            )
          : undefined;

        const personalMembership = memberships.find(
          (m) => m.workspace.id === personalWorkspace.id,
        );

        const selected = matchedMembership ?? personalMembership;
        const activeWorkspace = selected?.workspace ?? personalWorkspace;
        const activeRole = normalizeWorkspaceRole(selected?.role ?? 'owner');
        const activeMemberId = selected?.memberId ?? personalOwnerMemberId;

        const availableWorkspaces: WorkspaceMembershipOption[] =
          memberships.length > 0
            ? memberships.map((m) => ({
                id: m.workspace.id,
                displayName: m.workspace.displayName,
                role: normalizeWorkspaceRole(m.role),
              }))
            : [
                {
                  id: personalWorkspace.id,
                  displayName: personalWorkspace.displayName,
                  role: 'owner',
                },
              ];

        return {
          workspace: activeWorkspace,
          mode: 'clerk',
          userId,
          sessionId: resolvedSessionId,
          actorScope,
          sessionCreatedAtMs: null,
          role: activeRole,
          memberId: activeMemberId,
          availableWorkspaces,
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

  const demoOwnerId = await ensureDemoOwnerSeat(demoWorkspace);

  return {
    workspace: demoWorkspace,
    mode: 'demo',
    userId: null,
    sessionId: verifiedDemo.demoSessionId,
    actorScope: `demo:${verifiedDemo.demoSessionId}`,
    sessionCreatedAtMs: demoWorkspace.createdAt.getTime(),
    role: 'owner',
    memberId: demoOwnerId,
    availableWorkspaces: [
      {
        id: demoWorkspace.id,
        displayName: demoWorkspace.displayName,
        role: 'owner',
      },
    ],
  };
}
