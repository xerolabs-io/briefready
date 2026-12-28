'use client';

import {
  AlertTriangle,
  Check,
  Pencil,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AgencyCapacitySummary,
  MemberCapacitySnapshot,
} from '@/lib/team/capacity';
import type { WorkspaceRole } from '@/lib/team/rbac';
import { canManageWorkspaceSettings } from '@/lib/team/rbac';

interface AgencyCapacityBalancerProps {
  summary: AgencyCapacitySummary;
  currentRole: WorkspaceRole;
  onOpenTeamModal: () => void;
  onUpdateMemberCapacity: (
    memberId: string,
    weeklyCapacityHours: number,
    specialty: string | null,
  ) => Promise<boolean>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getBarColorClass(status: MemberCapacitySnapshot['status']): string {
  if (status === 'overloaded') return 'bg-[var(--t-error)]';
  if (status === 'near_limit') return 'bg-[var(--t-warning)]';
  return 'bg-[var(--t-success)]';
}

function getStatusBadge(member: MemberCapacitySnapshot): {
  label: string;
  classes: string;
} {
  if (member.status === 'overloaded') {
    const over = Math.abs(member.availableHours);
    return {
      label: `Overloaded (+${over}h)`,
      classes: 'bg-[var(--t-error-bg)] text-[var(--t-on-error-bg)]',
    };
  }
  if (member.status === 'near_limit') {
    return {
      label: `${member.availableHours}h free · Near limit`,
      classes: 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]',
    };
  }
  return {
    label: `${member.availableHours}h free`,
    classes: 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]',
  };
}

export function AgencyCapacityBalancer({
  summary,
  currentRole,
  onOpenTeamModal,
  onUpdateMemberCapacity,
}: AgencyCapacityBalancerProps) {
  const canEdit = canManageWorkspaceSettings(currentRole);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [hoursDraft, setHoursDraft] = useState('40');
  const [specialtyDraft, setSpecialtyDraft] = useState('');
  const [saving, setSaving] = useState(false);

  if (summary.members.length === 0) {
    return null;
  }

  function startEdit(member: MemberCapacitySnapshot) {
    setEditingMemberId(member.memberId);
    setHoursDraft(String(member.weeklyCapacityHours));
    setSpecialtyDraft(member.specialty ?? '');
  }

  async function saveEdit(memberId: string) {
    const parsedHours = Number.parseInt(hoursDraft, 10);
    if (!Number.isFinite(parsedHours) || parsedHours < 1 || parsedHours > 168) {
      return;
    }
    setSaving(true);
    const ok = await onUpdateMemberCapacity(
      memberId,
      parsedHours,
      specialtyDraft.trim() || null,
    );
    setSaving(false);
    if (ok) {
      setEditingMemberId(null);
    }
  }

  return (
    <section
      aria-labelledby="agency-capacity-heading"
      className="flex flex-col gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="agency-capacity-heading"
              className="home-font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]"
            >
              Team Capacity Balancer
            </h2>
            {summary.overloadedCount > 0 && (
              <span className="home-font-mono inline-flex items-center gap-1 rounded-md bg-[var(--t-error-bg)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--t-on-error-bg)] tabular-nums">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>
                  {summary.overloadedCount} overloaded
                </span>
              </span>
            )}
            {summary.unassignedHours > 0 && (
              <span className="home-font-mono rounded-md border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-0.5 text-[12px] text-[var(--t-text-muted)] tabular-nums">
                {summary.unassignedHours}h unassigned
              </span>
            )}
          </div>
          <p className="text-[14px] text-[var(--t-text-secondary)]">
            See who has bandwidth and who is overloaded before accepting new
            client briefs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="home-font-mono rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] tabular-nums">
            Agency load: {summary.totalAssignedHours} / {summary.totalTeamCapacityHours}h ({summary.totalAgencyLoadPct}%)
          </span>
          <button
            type="button"
            onClick={onOpenTeamModal}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
          >
            <Users className="h-3.5 w-3.5 text-[var(--t-accent)]" strokeWidth={1.5} aria-hidden="true" />
            <span>Manage team</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
        {summary.members.map((member) => {
          const badge = getStatusBadge(member);
          const barWidth = Math.min(100, Math.max(0, member.utilizationPct));
          const isEditing = editingMemberId === member.memberId;

          return (
            <div
              key={member.memberId}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-4 ${
                member.status === 'overloaded'
                  ? 'border-[var(--t-error)]/55 bg-[var(--t-error-bg)]/25'
                  : 'border-[var(--t-hairline)] bg-[var(--t-surface-low)]'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="home-font-mono flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--t-surface-card)] text-[12px] font-semibold text-[var(--t-text-strong)] ring-1 ring-[var(--t-hairline)]">
                    {getInitials(member.displayName)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-[var(--t-text-strong)]">
                      {member.displayName}
                    </p>
                    <p className="truncate text-[12px] text-[var(--t-text-muted)]">
                      {member.specialty || (member.role === 'owner' ? 'Owner' : member.role === 'admin' ? 'Admin' : 'Member')}
                      {' · '}
                      {member.openTasksCount} {member.openTasksCount === 1 ? 'task' : 'tasks'}
                      {member.ledProjectsCount > 0
                        ? ` · ${member.ledProjectsCount} ${member.ledProjectsCount === 1 ? 'project' : 'projects'}`
                        : ''}
                    </p>
                  </div>
                </div>

                {canEdit && !isEditing && (
                  <button
                    type="button"
                    onClick={() => startEdit(member)}
                    aria-label={`Adjust weekly capacity for ${member.displayName}`}
                    className="shrink-0 cursor-pointer rounded-lg p-1.5 text-[var(--t-text-muted)] transition-colors hover:bg-[var(--t-surface-card)] hover:text-[var(--t-text-strong)]"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                )}
              </div>

              {isEditing ? (
                <div className="space-y-2 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-2.5">
                  <div className="grid grid-cols-[1fr_84px] gap-2">
                    <input
                      type="text"
                      value={specialtyDraft}
                      maxLength={60}
                      onChange={(e) => setSpecialtyDraft(e.target.value)}
                      placeholder="Role (e.g. Developer)"
                      aria-label="Teammate specialty"
                      className="rounded-lg border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-2.5 py-1.5 text-[12.5px] text-[var(--t-text-strong)]"
                    />
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={hoursDraft}
                      onChange={(e) => setHoursDraft(e.target.value)}
                      aria-label="Weekly capacity hours"
                      className="home-font-mono rounded-lg border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-2.5 py-1.5 text-[12.5px] text-[var(--t-text-strong)] tabular-nums"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setEditingMemberId(null)}
                      className="cursor-pointer rounded-lg px-2.5 py-1 text-[12px] text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void saveEdit(member.memberId)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--t-primary)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-on-primary)]"
                    >
                      <Check className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                      <span>{saving ? 'Saving…' : 'Save'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="home-font-mono font-medium text-[var(--t-text-strong)] tabular-nums">
                      {member.totalCommittedHours} / {member.weeklyCapacityHours} hrs
                    </span>
                    <span
                      className={`home-font-mono rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums ${badge.classes}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-valuenow={barWidth}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${member.displayName} weekly capacity utilization`}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--t-surface-high)]"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ${getBarColorClass(member.status)}`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
