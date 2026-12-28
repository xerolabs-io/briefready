import { auth } from '@clerk/nextjs/server';
import { and, eq } from 'drizzle-orm';
import type { InvitePreviewPayload } from '@/components/team/InviteAcceptClient';
import { getReadDb } from '@/db';
import { workspaceInvites, workspaceMembers, workspaces } from '@/db/schema';
import { hasClerkServerConfig } from '@/lib/clerk-config';

export async function loadPublicInvitePreview(
  cleanToken: string,
): Promise<InvitePreviewPayload | null> {
  const db = getReadDb();
  const [row] = await db
    .select({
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
    return null;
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
  const status: InvitePreviewPayload['status'] =
    row.status === 'pending' && isExpired
      ? 'expired'
      : row.status === 'accepted' ||
          row.status === 'revoked' ||
          row.status === 'pending'
        ? row.status
        : 'revoked';

  return {
    token: cleanToken,
    workspaceDisplayName: row.workspaceDisplayName,
    role: row.role === 'admin' ? 'admin' : 'member',
    invitedLabel: row.invitedLabel,
    status,
    expiresAtIso: row.expiresAt.toISOString(),
    isDemo: row.isDemo,
    alreadyMember,
    viewerSignedIn: Boolean(clerkUserId),
  };
}
