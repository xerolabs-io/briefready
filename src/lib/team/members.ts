import { and, asc, eq } from 'drizzle-orm';
import { getDb, getReadDb } from '@/db';
import { workspaceInvites, workspaceMembers } from '@/db/schema';
import type { InviteRole, WorkspaceRole } from '@/db/schema';
import { normalizeWorkspaceRole } from '@/lib/team/rbac';

export interface SerializedTeamMember {
  id: string;
  workspaceId: string;
  clerkUserId: string | null;
  displayName: string;
  email: string | null;
  role: WorkspaceRole;
  specialty: string | null;
  weeklyCapacityHours: number;
  isSampleSeat: boolean;
  createdAtIso: string;
}

export interface SerializedWorkspaceInvite {
  id: string;
  token: string;
  role: InviteRole;
  invitedLabel: string | null;
  status: 'pending' | 'accepted' | 'revoked';
  expiresAtIso: string;
  createdAtIso: string;
  isExpired: boolean;
}

export async function loadActiveTeamMembers(
  workspaceId: string,
  options?: { preferReadHttp?: boolean },
): Promise<SerializedTeamMember[]> {
  const reader = options?.preferReadHttp ? getReadDb() : getDb();
  const rows = await reader
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.status, 'active'),
      ),
    )
    .orderBy(asc(workspaceMembers.createdAt));

  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    clerkUserId: row.clerkUserId,
    displayName: row.displayName,
    email: row.email,
    role: normalizeWorkspaceRole(row.role),
    specialty: row.specialty ?? null,
    weeklyCapacityHours: row.weeklyCapacityHours ?? 40,
    isSampleSeat: row.isSampleSeat,
    createdAtIso: row.createdAt.toISOString(),
  }));
}

export async function loadWorkspaceInvites(
  workspaceId: string,
  options?: { preferReadHttp?: boolean },
): Promise<SerializedWorkspaceInvite[]> {
  const reader = options?.preferReadHttp ? getReadDb() : getDb();
  const rows = await reader
    .select()
    .from(workspaceInvites)
    .where(eq(workspaceInvites.workspaceId, workspaceId))
    .orderBy(asc(workspaceInvites.createdAt));

  const nowMs = Date.now();
  return [...rows].reverse().map((row) => ({
    id: row.id,
    token: row.token,
    role: row.role === 'admin' ? 'admin' : 'member',
    invitedLabel: row.invitedLabel,
    status:
      row.status === 'accepted'
        ? 'accepted'
        : row.status === 'revoked'
          ? 'revoked'
          : 'pending',
    expiresAtIso: row.expiresAt.toISOString(),
    createdAtIso: row.createdAt.toISOString(),
    isExpired: row.expiresAt.getTime() <= nowMs,
  }));
}
