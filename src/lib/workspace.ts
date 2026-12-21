import { auth, currentUser } from '@clerk/nextjs/server';
import { and, eq, gt } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDb, isDatabaseConfigured } from '@/db';
import { workspaces, type Workspace } from '@/db/schema';
import { hasClerkServerConfig } from '@/lib/clerk-config';
import { DEMO_COOKIE_NAME, verifyDemoCookieValue } from '@/lib/demo-cookie';
import { newId } from '@/lib/ids';

export interface WorkspaceContext {
  workspace: Workspace;
  mode: 'clerk' | 'demo';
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

  const db = getDb();

  if (hasClerkServerConfig()) {
    const { userId } = await auth();

    if (userId) {
      const [existing] = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.clerkUserId, userId))
        .limit(1);

      if (existing) {
        return { workspace: existing, mode: 'clerk' };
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

      return { workspace: created, mode: 'clerk' };
    }
  }

  const cookieStore = await cookies();
  const rawDemoCookie = cookieStore.get(DEMO_COOKIE_NAME)?.value;
  const verifiedDemo = await verifyDemoCookieValue(rawDemoCookie);

  if (!verifiedDemo) {
    return null;
  }

  const [demoWorkspace] = await db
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

  if (!demoWorkspace) {
    return null;
  }

  return { workspace: demoWorkspace, mode: 'demo' };
}
