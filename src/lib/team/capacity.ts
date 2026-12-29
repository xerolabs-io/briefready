import type { SerializedTeamMember } from '@/lib/team/members';

export type CapacityStatus = 'available' | 'near_limit' | 'overloaded';

export interface CapacityProjectInput {
  id: string;
  triageStatus: string;
  isCommitted: boolean;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  leadMemberId?: string | null;
}

export interface CapacityTaskInput {
  id: string;
  projectId: string | null;
  status: string;
  estimatedHours: number;
  assigneeMemberId?: string | null;
}

export interface MemberCapacitySnapshot {
  memberId: string;
  displayName: string;
  role: SerializedTeamMember['role'];
  specialty: string | null;
  weeklyCapacityHours: number;
  assignedTaskHours: number;
  leadBufferHours: number;
  totalCommittedHours: number;
  availableHours: number;
  utilizationPct: number;
  status: CapacityStatus;
  openTasksCount: number;
  ledProjectsCount: number;
}

export interface AgencyCapacitySummary {
  members: MemberCapacitySnapshot[];
  totalTeamCapacityHours: number;
  totalAssignedHours: number;
  unassignedHours: number;
  totalAgencyLoadPct: number;
  overloadedCount: number;
  nearLimitCount: number;
  availableCount: number;
  recommendedMemberId: string | null;
}

export interface BriefImpactPreview {
  overloadedMembers: MemberCapacitySnapshot[];
  targetMemberBefore: MemberCapacitySnapshot | null;
  targetProjectedHours: number | null;
  targetWillOverload: boolean;
  agencyProjectedLoadPct: number;
  agencyWillOverload: boolean;
}

function classifyUtilization(
  committedHours: number,
  capacityHours: number,
): { utilizationPct: number; status: CapacityStatus } {
  const safeCap = Math.max(1, capacityHours);
  const utilizationPct = Math.round((committedHours / safeCap) * 100);
  if (committedHours > safeCap) {
    return { utilizationPct, status: 'overloaded' };
  }
  if (utilizationPct >= 80) {
    return { utilizationPct, status: 'near_limit' };
  }
  return { utilizationPct, status: 'available' };
}

function toNonNegativeHours(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

/**
 * Computes per-teammate and agency-wide weekly capacity utilization from
 * open tasks (`status !== 'done'`) and committed active projects.
 * Task hours on a project count once; if a committed project has remaining
 * estimated hours beyond its tasks (open + completed), the difference is
 * attributed to `project.leadMemberId` (or `unassignedHours` when no lead is set).
 */
export function computeAgencyCapacity(
  members: readonly SerializedTeamMember[],
  projects: readonly CapacityProjectInput[],
  tasks: readonly CapacityTaskInput[],
): AgencyCapacitySummary {
  const memberIds = new Set(members.map((m) => m.id));
  const closedProjectIds = new Set(
    projects
      .filter(
        (p) => p.triageStatus === 'completed' || p.triageStatus === 'archived',
      )
      .map((p) => p.id),
  );
  const assignedTaskHoursByMember = new Map<string, number>();
  const openTaskCountByMember = new Map<string, number>();
  const allTaskHoursByProject = new Map<string, number>();
  let unassignedTaskHours = 0;

  for (const task of tasks) {
    if (task.projectId && closedProjectIds.has(task.projectId)) continue;

    const hrs = toNonNegativeHours(task.estimatedHours);
    if (task.projectId) {
      allTaskHoursByProject.set(
        task.projectId,
        (allTaskHoursByProject.get(task.projectId) ?? 0) + hrs,
      );
    }
    if (task.status === 'done') continue;

    if (task.assigneeMemberId && memberIds.has(task.assigneeMemberId)) {
      assignedTaskHoursByMember.set(
        task.assigneeMemberId,
        (assignedTaskHoursByMember.get(task.assigneeMemberId) ?? 0) + hrs,
      );
      openTaskCountByMember.set(
        task.assigneeMemberId,
        (openTaskCountByMember.get(task.assigneeMemberId) ?? 0) + 1,
      );
    } else {
      unassignedTaskHours += hrs;
    }
  }

  const leadBufferHoursByMember = new Map<string, number>();
  const ledProjectCountByMember = new Map<string, number>();
  let unassignedProjectHours = 0;

  for (const project of projects) {
    if (closedProjectIds.has(project.id)) {
      continue;
    }
    if (project.leadMemberId && memberIds.has(project.leadMemberId)) {
      ledProjectCountByMember.set(
        project.leadMemberId,
        (ledProjectCountByMember.get(project.leadMemberId) ?? 0) + 1,
      );
    }
    if (!project.isCommitted) continue;

    const projEst = toNonNegativeHours(
      project.estimatedHoursMax ?? project.estimatedHoursMin,
    );
    const taskSum = allTaskHoursByProject.get(project.id) ?? 0;
    const remainingBuffer = Math.max(0, projEst - taskSum);
    if (remainingBuffer <= 0) continue;

    if (project.leadMemberId && memberIds.has(project.leadMemberId)) {
      leadBufferHoursByMember.set(
        project.leadMemberId,
        (leadBufferHoursByMember.get(project.leadMemberId) ?? 0) +
          remainingBuffer,
      );
    } else {
      unassignedProjectHours += remainingBuffer;
    }
  }

  const snapshots: MemberCapacitySnapshot[] = members.map((member) => {
    const weeklyCapacityHours = Math.max(1, member.weeklyCapacityHours || 40);
    const assignedTaskHours = assignedTaskHoursByMember.get(member.id) ?? 0;
    const leadBufferHours = leadBufferHoursByMember.get(member.id) ?? 0;
    const totalCommittedHours = assignedTaskHours + leadBufferHours;
    const availableHours = weeklyCapacityHours - totalCommittedHours;
    const { utilizationPct, status } = classifyUtilization(
      totalCommittedHours,
      weeklyCapacityHours,
    );

    return {
      memberId: member.id,
      displayName: member.displayName,
      role: member.role,
      specialty: member.specialty ?? null,
      weeklyCapacityHours,
      assignedTaskHours,
      leadBufferHours,
      totalCommittedHours,
      availableHours,
      utilizationPct,
      status,
      openTasksCount: openTaskCountByMember.get(member.id) ?? 0,
      ledProjectsCount: ledProjectCountByMember.get(member.id) ?? 0,
    };
  });

  const totalTeamCapacityHours = snapshots.reduce(
    (sum, m) => sum + m.weeklyCapacityHours,
    0,
  );
  const totalAssignedHours = snapshots.reduce(
    (sum, m) => sum + m.totalCommittedHours,
    0,
  );
  const unassignedHours = unassignedTaskHours + unassignedProjectHours;
  const totalAgencyLoadPct =
    totalTeamCapacityHours > 0
      ? Math.round(
          ((totalAssignedHours + unassignedHours) / totalTeamCapacityHours) *
            100,
        )
      : 0;

  let recommendedMemberId: string | null = null;
  let bestAvailable = -Infinity;
  for (const snap of snapshots) {
    if (snap.availableHours > bestAvailable) {
      bestAvailable = snap.availableHours;
      recommendedMemberId = snap.memberId;
    }
  }

  return {
    members: snapshots,
    totalTeamCapacityHours,
    totalAssignedHours,
    unassignedHours,
    totalAgencyLoadPct,
    overloadedCount: snapshots.filter((m) => m.status === 'overloaded').length,
    nearLimitCount: snapshots.filter((m) => m.status === 'near_limit').length,
    availableCount: snapshots.filter((m) => m.status === 'available').length,
    recommendedMemberId,
  };
}

export function formatMemberLoadLabel(snap: MemberCapacitySnapshot): string {
  const roleTag = snap.specialty || (snap.role === 'owner' ? 'Lead' : snap.role);
  const load = `${snap.totalCommittedHours}/${snap.weeklyCapacityHours}h`;
  if (snap.status === 'overloaded') {
    return `${snap.displayName} (${roleTag}) · ${load} · Overloaded`;
  }
  if (snap.status === 'near_limit') {
    return `${snap.displayName} (${roleTag}) · ${load} · Near limit`;
  }
  return `${snap.displayName} (${roleTag}) · ${load} · ${snap.availableHours}h free`;
}

export function simulateBriefImpact(
  summary: AgencyCapacitySummary,
  estimatedNewHours: number,
  targetMemberId?: string | null,
): BriefImpactPreview {
  const extra = toNonNegativeHours(estimatedNewHours);
  const overloadedMembers = summary.members.filter(
    (m) => m.status === 'overloaded',
  );
  const targetMemberBefore = targetMemberId
    ? (summary.members.find((m) => m.memberId === targetMemberId) ?? null)
    : null;
  const targetProjectedHours = targetMemberBefore
    ? targetMemberBefore.totalCommittedHours + extra
    : null;
  const targetWillOverload =
    targetMemberBefore !== null &&
    targetProjectedHours !== null &&
    targetProjectedHours > targetMemberBefore.weeklyCapacityHours;

  const totalAfter = summary.totalAssignedHours + summary.unassignedHours + extra;
  const agencyProjectedLoadPct =
    summary.totalTeamCapacityHours > 0
      ? Math.round((totalAfter / summary.totalTeamCapacityHours) * 100)
      : 0;

  return {
    overloadedMembers,
    targetMemberBefore,
    targetProjectedHours,
    targetWillOverload,
    agencyProjectedLoadPct,
    agencyWillOverload: totalAfter > summary.totalTeamCapacityHours,
  };
}
