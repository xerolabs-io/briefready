'use client';

import {
  Check,
  Copy,
  Link2,
  Loader2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { markWorkspaceMutated } from '@/lib/client-cache';
import { clearLocalSigningKey } from '@/lib/security/browser-signer';
import { signedFetch } from '@/lib/security/signed-fetch';
import type {
  SerializedTeamMember,
  SerializedWorkspaceInvite,
} from '@/lib/team/members';
import {
  canChangeMemberRole,
  canManageInvites,
  canManageWorkspaceSettings,
  canRemoveMember,
  type InviteRole,
  type WorkspaceRole,
} from '@/lib/team/rbac';
import type { WorkspaceMembershipOption } from '@/lib/workspace';

interface TeamSeatsModalProps {
  open: boolean;
  workspaceName: string;
  currentRole: WorkspaceRole;
  currentMemberId: string | null;
  availableWorkspaces: WorkspaceMembershipOption[];
  initialMembers: SerializedTeamMember[];
  isDemo: boolean;
  onClose: () => void;
  onMembersChange?: (members: SerializedTeamMember[]) => void;
}

const subscribeNoop = () => () => {};
const getIsClient = () => true;
const getIsServer = () => false;

const ROLE_BADGE_CLASS: Record<WorkspaceRole, string> = {
  owner: 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]',
  admin: 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]',
  member: 'bg-[var(--t-surface-high)] text-[var(--t-text-secondary)]',
};

function formatRoleLabel(role: WorkspaceRole): string {
  if (role === 'owner') return 'Owner';
  if (role === 'admin') return 'Admin';
  return 'Member';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TeamSeatsModal({
  open,
  workspaceName,
  currentRole,
  currentMemberId,
  availableWorkspaces,
  initialMembers,
  isDemo,
  onClose,
  onMembersChange,
}: TeamSeatsModalProps) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    getIsClient,
    getIsServer,
  );
  const [members, setMembers] = useState<SerializedTeamMember[]>(initialMembers);
  const [invites, setInvites] = useState<SerializedWorkspaceInvite[]>([]);
  const [workspacesList, setWorkspacesList] =
    useState<WorkspaceMembershipOption[]>(availableWorkspaces);
  const [loadingTeam, setLoadingTeam] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inviteRole, setInviteRole] = useState<InviteRole>('member');
  const [invitedLabel, setInvitedLabel] = useState('');
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const canInvite = canManageInvites(currentRole);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function loadTeam() {
      try {
        const res = await signedFetch('/api/workspace/team');
        if (!res.ok) {
          throw new Error('Failed to load workspace seats.');
        }
        const data = (await res.json()) as {
          members?: SerializedTeamMember[];
          invites?: SerializedWorkspaceInvite[];
          availableWorkspaces?: WorkspaceMembershipOption[];
        };
        if (cancelled) return;
        if (data.members) {
          setMembers(data.members);
          onMembersChange?.(data.members);
        }
        if (data.invites) {
          setInvites(data.invites);
        }
        if (data.availableWorkspaces) {
          setWorkspacesList(data.availableWorkspaces);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load workspace seats.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingTeam(false);
        }
      }
    }

    void loadTeam();

    return () => {
      cancelled = true;
    };
  }, [open, onMembersChange]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyKey) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, busyKey, onClose]);

  if (!open || !isClient) {
    return null;
  }

  async function copyInviteUrl(invite: SerializedWorkspaceInvite) {
    const url = `${window.location.origin}/invite/${invite.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInviteId(invite.id);
      setNotice('Shareable invite link copied to clipboard.');
      setTimeout(() => {
        setCopiedInviteId((prev) => (prev === invite.id ? null : prev));
      }, 2200);
    } catch {
      setError(`Copy link manually: ${url}`);
    }
  }

  async function handleCreateInvite() {
    if (busyKey) return;
    setBusyKey('create_invite');
    setError(null);
    setNotice(null);
    try {
      const res = await signedFetch('/api/workspace/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_invite',
          role: inviteRole,
          invitedLabel: invitedLabel.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        members?: SerializedTeamMember[];
        invites?: SerializedWorkspaceInvite[];
      };
      if (!res.ok) {
        setError(data.error || 'Could not generate invite link.');
        return;
      }
      if (data.members) {
        setMembers(data.members);
        onMembersChange?.(data.members);
      }
      if (data.invites) {
        setInvites(data.invites);
        const latest = data.invites[0];
        if (latest) {
          void copyInviteUrl(latest);
        }
      }
      setInvitedLabel('');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    if (busyKey) return;
    setBusyKey(`revoke:${inviteId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await signedFetch('/api/workspace/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke_invite', inviteId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        invites?: SerializedWorkspaceInvite[];
      };
      if (!res.ok) {
        setError(data.error || 'Could not revoke invite.');
        return;
      }
      if (data.invites) {
        setInvites(data.invites);
      }
      setNotice('Invite link revoked.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRoleChange(memberId: string, nextRole: InviteRole) {
    if (busyKey) return;
    setBusyKey(`role:${memberId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await signedFetch('/api/workspace/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_role',
          memberId,
          role: nextRole,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        members?: SerializedTeamMember[];
      };
      if (!res.ok) {
        setError(data.error || 'Could not update role.');
        return;
      }
      if (data.members) {
        setMembers(data.members);
        onMembersChange?.(data.members);
      }
      setNotice(`Updated seat role to ${formatRoleLabel(nextRole)}.`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (busyKey) return;
    setBusyKey(`remove:${memberId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await signedFetch('/api/workspace/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'remove_member',
          memberId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        members?: SerializedTeamMember[];
      };
      if (!res.ok) {
        setError(data.error || 'Could not remove team seat.');
        return;
      }
      if (data.members) {
        setMembers(data.members);
        onMembersChange?.(data.members);
      }
      setConfirmRemoveId(null);
      setNotice('Seat removed and open assignments unassigned.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSwitchWorkspace(workspaceId: string) {
    if (busyKey) return;
    setBusyKey(`switch:${workspaceId}`);
    setError(null);
    try {
      const res = await signedFetch('/api/workspace/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'switch_workspace',
          workspaceId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Could not switch workspace.');
        setBusyKey(null);
        return;
      }
      await clearLocalSigningKey().catch(() => undefined);
      markWorkspaceMutated();
      window.location.reload();
    } catch {
      setError('Network error while switching workspace.');
      setBusyKey(null);
    }
  }

  const pendingInvites = invites.filter(
    (inv) => inv.status === 'pending' && !inv.isExpired,
  );

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[110] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pt-16 pb-10 backdrop-blur-md sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-seats-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyKey) {
          onClose();
        }
      }}
    >
      <div className="animate-modal-in w-full max-w-2xl rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 text-[var(--t-text-strong)] shadow-2xl sm:p-7">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--t-hairline)] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="home-font-mono inline-flex items-center gap-1.5 rounded-md bg-[var(--t-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-accent-soft)]">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Team
              </span>
              <span
                className={`home-font-mono rounded-md px-2 py-0.5 text-[11px] font-medium ${ROLE_BADGE_CLASS[currentRole]}`}
              >
                Your Role: {formatRoleLabel(currentRole)}
              </span>
            </div>
            <h2
              id="team-seats-modal-title"
              className="home-font-display mt-2 text-[20px] font-semibold tracking-tight text-[var(--t-text-strong)]"
            >
              {workspaceName}
            </h2>
            <p className="mt-0.5 text-[13.5px] text-[var(--t-text-muted)]">
              Manage workspace roles, share single-use invite links, and switch
              between agency workspaces.
            </p>
          </div>

          <button
            type="button"
            disabled={Boolean(busyKey)}
            onClick={onClose}
            aria-label="Close Team modal"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)] transition-colors hover:text-[var(--t-text-strong)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Workspace Switcher when user holds multiple seats */}
        {workspacesList.length > 1 && (
          <div className="mt-5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="home-font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--t-text-muted)]">
                Switch Active Workspace
              </span>
              <span className="text-[12px] text-[var(--t-text-muted)]">
                {workspacesList.length} workspaces
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {workspacesList.map((ws) => {
                const isSwitching = busyKey === `switch:${ws.id}`;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => void handleSwitchWorkspace(ws.id)}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)] disabled:opacity-60"
                  >
                    {isSwitching && (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>{ws.displayName}</span>
                    <span
                      className={`home-font-mono rounded px-1.5 py-0.5 text-[10.5px] ${ROLE_BADGE_CLASS[ws.role]}`}
                    >
                      {formatRoleLabel(ws.role)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Feedback Banners */}
        {error && (
          <div className="mt-4 rounded-xl border border-[var(--t-error)]/30 bg-[var(--t-error-bg)] px-4 py-2.5 text-[13px] font-medium text-[var(--t-on-error-bg)]">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 rounded-xl border border-[var(--t-success)]/30 bg-[var(--t-success-bg)] px-4 py-2.5 text-[13px] font-medium text-[var(--t-on-success-bg)]">
            {notice}
          </div>
        )}

        {/* Active Seats List */}
        <div className="mt-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-[var(--t-text-strong)]">
              Active Seats ({members.length})
            </h3>
            {loadingTeam && (
              <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--t-text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Syncing…
              </span>
            )}
          </div>

          <ul className="mt-2.5 divide-y divide-[var(--t-hairline)] rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)]">
            {members.map((member) => {
              const isSelf = member.id === currentMemberId;
              const canEditRole = canChangeMemberRole(
                currentRole,
                member.role,
                member.role === 'admin' ? 'member' : 'admin',
                isSelf,
              );
              const canRemove = canRemoveMember(
                currentRole,
                member.role,
                isSelf,
              );
              const isBusy =
                busyKey === `role:${member.id}` ||
                busyKey === `remove:${member.id}`;

              return (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="home-font-mono flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--t-surface-high)] text-[12px] font-semibold text-[var(--t-text-strong)]">
                      {getInitials(member.displayName)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[14px] font-medium text-[var(--t-text-strong)]">
                          {member.displayName}
                        </span>
                        {isSelf && (
                          <span className="home-font-mono rounded bg-[var(--t-surface-card)] px-1.5 py-0.5 text-[10.5px] text-[var(--t-text-muted)]">
                            You
                          </span>
                        )}
                        {member.isSampleSeat && (
                          <span className="home-font-mono rounded bg-[var(--t-surface-card)] px-1.5 py-0.5 text-[10.5px] text-[var(--t-text-muted)]">
                            Demo seat
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[12px] text-[var(--t-text-muted)]">
                        {member.specialty ? `${member.specialty} · ` : ''}
                        {member.weeklyCapacityHours}h/wk
                        {member.email ? ` · ${member.email}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {canManageWorkspaceSettings(currentRole) && (
                      <label className="inline-flex items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2 py-1 text-[11.5px] text-[var(--t-text-muted)]">
                        <span className="sr-only">Weekly hours for {member.displayName}</span>
                        <input
                          type="number"
                          min={1}
                          max={168}
                          defaultValue={member.weeklyCapacityHours}
                          disabled={Boolean(busyKey)}
                          onBlur={async (e) => {
                            const nextVal = Number.parseInt(e.target.value, 10);
                            if (
                              !Number.isFinite(nextVal) ||
                              nextVal < 1 ||
                              nextVal > 168 ||
                              nextVal === member.weeklyCapacityHours
                            ) {
                              return;
                            }
                            setBusyKey(`cap:${member.id}`);
                            try {
                              const res = await signedFetch('/api/workspace/team', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  action: 'update_member_capacity',
                                  memberId: member.id,
                                  weeklyCapacityHours: nextVal,
                                }),
                              });
                              const data = (await res.json().catch(() => ({}))) as {
                                members?: SerializedTeamMember[];
                                error?: string;
                              };
                              if (res.ok && data.members) {
                                setMembers(data.members);
                                onMembersChange?.(data.members);
                                setNotice(
                                  `Updated ${member.displayName}'s weekly capacity to ${nextVal}h.`,
                                );
                              } else if (!res.ok) {
                                setError(data.error || 'Could not update capacity.');
                              }
                            } finally {
                              setBusyKey(null);
                            }
                          }}
                          className="home-font-mono w-10 bg-transparent text-right font-medium text-[var(--t-text-strong)] tabular-nums focus:outline-none"
                        />
                        <span>h/wk</span>
                      </label>
                    )}

                    {canEditRole ? (
                      <select
                        value={member.role}
                        disabled={Boolean(busyKey)}
                        aria-label={`Role for ${member.displayName}`}
                        onChange={(e) =>
                          void handleRoleChange(
                            member.id,
                            e.target.value as InviteRole,
                          )
                        }
                        className="rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2.5 py-1 text-[12.5px] font-medium text-[var(--t-text-strong)]"
                      >
                        <option value="admin">Admin</option>
                        <option value="member">Member</option>
                      </select>
                    ) : (
                      <span
                        className={`home-font-mono rounded-md px-2.5 py-1 text-[11.5px] font-medium ${ROLE_BADGE_CLASS[member.role]}`}
                      >
                        {formatRoleLabel(member.role)}
                      </span>
                    )}

                    {canRemove &&
                      (confirmRemoveId === member.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => void handleRemoveMember(member.id)}
                            className="cursor-pointer rounded-lg bg-[var(--t-error)] px-2.5 py-1 text-[11.5px] font-semibold text-white"
                          >
                            {isBusy ? 'Removing…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => setConfirmRemoveId(null)}
                            className="cursor-pointer rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2 py-1 text-[11.5px] text-[var(--t-text-muted)]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => setConfirmRemoveId(member.id)}
                          aria-label={`Remove ${member.displayName}`}
                          title="Remove team seat"
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] text-[var(--t-text-muted)] transition-colors hover:border-[var(--t-error)]/40 hover:text-[var(--t-error)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Shareable Invite Generator */}
        {canInvite ? (
          <div className="mt-6 border-t border-[var(--t-hairline)] pt-5">
            <div className="flex items-center gap-2">
              <UserPlus
                className="h-4 w-4 text-[var(--t-accent)]"
                aria-hidden="true"
              />
              <h3 className="text-[14px] font-semibold text-[var(--t-text-strong)]">
                Shareable Invite Links
              </h3>
            </div>
            <p className="mt-1 text-[13px] text-[var(--t-text-muted)]">
              Create a single-use link valid for 7 days. Teammates sign in with
              their account and join directly.
            </p>

            {isDemo && (
              <div className="mt-3 rounded-xl border border-[var(--t-warning)]/30 bg-[var(--t-warning-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--t-on-warning-bg)]">
                Demo invite links open in preview mode cleanly for review, while
                live seat joining is reserved for signed-in agency workspaces.
              </div>
            )}

            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={invitedLabel}
                maxLength={80}
                onChange={(e) => setInvitedLabel(e.target.value)}
                placeholder="Optional label (e.g., Frontend Engineer)"
                className="min-h-10 flex-1 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 text-[13.5px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:border-[var(--t-accent)] focus:outline-none"
              />
              <select
                value={inviteRole}
                aria-label="Invite role"
                onChange={(e) => setInviteRole(e.target.value as InviteRole)}
                className="min-h-10 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 text-[13px] font-medium text-[var(--t-text-strong)]"
              >
                <option value="member">Member role</option>
                <option value="admin">Admin role</option>
              </select>
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => void handleCreateInvite()}
                className="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[13.5px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:opacity-60"
              >
                {busyKey === 'create_invite' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Create Invite Link</span>
              </button>
            </div>

            {pendingInvites.length > 0 && (
              <ul className="mt-3 space-y-2">
                {pendingInvites.map((inv) => {
                  const isCopied = copiedInviteId === inv.id;
                  const isRevoking = busyKey === `revoke:${inv.id}`;
                  return (
                    <li
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13px] font-medium text-[var(--t-text-strong)]">
                            {inv.invitedLabel || 'Team seat invite'}
                          </span>
                          <span
                            className={`home-font-mono rounded px-1.5 py-0.5 text-[10.5px] font-medium ${ROLE_BADGE_CLASS[inv.role]}`}
                          >
                            {formatRoleLabel(inv.role)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[12px] text-[var(--t-text-muted)]">
                          Private invite link &middot; Expires{' '}
                          {new Intl.DateTimeFormat('en-US', {
                            month: 'short',
                            day: 'numeric',
                            timeZone: 'UTC',
                          }).format(new Date(inv.expiresAtIso))}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void copyInviteUrl(inv)}
                          className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
                        >
                          {isCopied ? (
                            <Check
                              className="h-3.5 w-3.5 text-[var(--t-success)]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => void handleRevokeInvite(inv.id)}
                          className="min-h-8 cursor-pointer rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2.5 py-1 text-[12px] text-[var(--t-text-muted)] transition-colors hover:border-[var(--t-error)]/40 hover:text-[var(--t-error)]"
                        >
                          {isRevoking ? 'Revoking…' : 'Revoke'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div className="mt-5 flex items-center gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-3 text-[13px] text-[var(--t-text-muted)]">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Only workspace Owners and Admins can create or revoke invite
              links.
            </span>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
