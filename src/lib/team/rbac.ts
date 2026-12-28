import type { InviteRole, WorkspaceRole } from '@/db/schema';

export type { InviteRole, WorkspaceRole };

export function normalizeWorkspaceRole(
  raw: string | null | undefined,
): WorkspaceRole {
  if (raw === 'owner' || raw === 'admin' || raw === 'member') {
    return raw;
  }
  return 'member';
}

export function canManageWorkspaceSettings(role: WorkspaceRole): boolean {
  return role === 'owner' || role === 'admin';
}

export function canManageInvites(role: WorkspaceRole): boolean {
  return role === 'owner' || role === 'admin';
}

export function canDeleteProjects(role: WorkspaceRole): boolean {
  return role === 'owner' || role === 'admin';
}

export function canManageBilling(role: WorkspaceRole): boolean {
  return role === 'owner';
}

export function canChangeMemberRole(
  actorRole: WorkspaceRole,
  targetCurrentRole: WorkspaceRole,
  targetNextRole: InviteRole,
  isSelf: boolean,
): boolean {
  if (isSelf) return false;
  if (actorRole !== 'owner') return false;
  if (targetCurrentRole === 'owner') return false;
  return targetNextRole === 'admin' || targetNextRole === 'member';
}

export function canRemoveMember(
  actorRole: WorkspaceRole,
  targetRole: WorkspaceRole,
  isSelf: boolean,
): boolean {
  if (isSelf) return false;
  if (targetRole === 'owner') return false;
  if (actorRole === 'owner') return true;
  if (actorRole === 'admin') return targetRole === 'member';
  return false;
}
