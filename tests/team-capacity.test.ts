import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAgencyCapacity,
  formatMemberLoadLabel,
  simulateBriefImpact,
} from '../src/lib/team/capacity';
import type { SerializedTeamMember } from '../src/lib/team/members';

const MEMBERS: SerializedTeamMember[] = [
  {
    id: 'm-lead',
    workspaceId: 'ws-1',
    clerkUserId: 'u-1',
    displayName: 'You · Agency Lead',
    email: 'lead@studio.test',
    role: 'owner',
    specialty: 'Agency Lead',
    weeklyCapacityHours: 40,
    isSampleSeat: false,
    createdAtIso: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'm-dev',
    workspaceId: 'ws-1',
    clerkUserId: 'u-2',
    displayName: 'Kabir Sen',
    email: 'kabir@studio.test',
    role: 'member',
    specialty: 'Developer',
    weeklyCapacityHours: 40,
    isSampleSeat: false,
    createdAtIso: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'm-des',
    workspaceId: 'ws-1',
    clerkUserId: 'u-3',
    displayName: 'Ananya Rao',
    email: 'ananya@studio.test',
    role: 'admin',
    specialty: 'Designer',
    weeklyCapacityHours: 32,
    isSampleSeat: false,
    createdAtIso: '2026-12-01T00:00:00.000Z',
  },
];

test('computeAgencyCapacity tracks overloaded, near_limit, available, and avoids double counting', () => {
  const projects = [
    {
      id: 'p-1',
      triageStatus: 'in_progress',
      isCommitted: true,
      estimatedHoursMin: 20,
      estimatedHoursMax: 24,
      leadMemberId: 'm-lead',
    },
    {
      id: 'p-done',
      triageStatus: 'completed',
      isCommitted: true,
      estimatedHoursMin: 30,
      estimatedHoursMax: 30,
      leadMemberId: 'm-des',
    },
  ];

  const tasks = [
    // On p-1: 14h assigned to Kabir + 6h to Ananya = 20h total open tasks (so p-1 lead buffer = 24 - 20 = 4h for lead)
    {
      id: 't-1',
      projectId: 'p-1',
      status: 'ready_to_start',
      estimatedHours: 14,
      assigneeMemberId: 'm-dev',
    },
    {
      id: 't-2',
      projectId: 'p-1',
      status: 'ready_to_start',
      estimatedHours: 6,
      assigneeMemberId: 'm-des',
    },
    // Personal / extra tasks pushing Kabir to 44/40 (overloaded)
    {
      id: 't-3',
      projectId: null,
      status: 'ready_to_start',
      estimatedHours: 30,
      assigneeMemberId: 'm-dev',
    },
    // Done task should be ignored in assigned hours
    {
      id: 't-done',
      projectId: 'p-done',
      status: 'done',
      estimatedHours: 12,
      assigneeMemberId: 'm-des',
    },
    // Unassigned task
    {
      id: 't-unassigned',
      projectId: null,
      status: 'blocked_waiting_on_client',
      estimatedHours: 8,
      assigneeMemberId: null,
    },
  ];

  const summary = computeAgencyCapacity(MEMBERS, projects, tasks);
  assert.equal(summary.totalTeamCapacityHours, 112);
  assert.equal(summary.unassignedHours, 8);
  assert.equal(summary.overloadedCount, 1);
  assert.equal(summary.availableCount, 2);

  const dev = summary.members.find((m) => m.memberId === 'm-dev')!;
  assert.equal(dev.totalCommittedHours, 44);
  assert.equal(dev.status, 'overloaded');
  assert.equal(dev.availableHours, -4);
  assert.match(formatMemberLoadLabel(dev), /Overloaded/);

  const lead = summary.members.find((m) => m.memberId === 'm-lead')!;
  assert.equal(lead.leadBufferHours, 4);
  assert.equal(lead.totalCommittedHours, 4);
  assert.equal(lead.status, 'available');

  const des = summary.members.find((m) => m.memberId === 'm-des')!;
  assert.equal(des.totalCommittedHours, 6);
  assert.equal(summary.recommendedMemberId, 'm-lead');
});

test('simulateBriefImpact detects target lead overload before accepting new client brief', () => {
  const summary = computeAgencyCapacity(
    MEMBERS,
    [],
    [
      {
        id: 't-1',
        projectId: null,
        status: 'ready_to_start',
        estimatedHours: 28,
        assigneeMemberId: 'm-des',
      },
      {
        id: 't-2',
        projectId: null,
        status: 'ready_to_start',
        estimatedHours: 42,
        assigneeMemberId: 'm-dev',
      },
    ],
  );

  const impact = simulateBriefImpact(summary, 10, 'm-des');
  assert.equal(impact.overloadedMembers.length, 1);
  assert.equal(impact.overloadedMembers[0].memberId, 'm-dev');
  assert.equal(impact.targetProjectedHours, 38);
  assert.equal(impact.targetWillOverload, true);
});

test('computeAgencyCapacity excludes tasks of completed projects and never shifts done hours onto lead buffer', () => {
  const summary = computeAgencyCapacity(
    MEMBERS,
    [
      {
        id: 'p-active',
        triageStatus: 'in_progress',
        isCommitted: true,
        estimatedHoursMin: 10,
        estimatedHoursMax: 20,
        leadMemberId: 'm-lead',
      },
      {
        id: 'p-closed',
        triageStatus: 'completed',
        isCommitted: true,
        estimatedHoursMin: 15,
        estimatedHoursMax: 15,
        leadMemberId: 'm-lead',
      },
    ],
    [
      {
        id: 't-finished',
        projectId: 'p-active',
        status: 'done',
        estimatedHours: 15,
        assigneeMemberId: 'm-dev',
      },
      {
        id: 't-open',
        projectId: 'p-active',
        status: 'ready_to_start',
        estimatedHours: 3,
        assigneeMemberId: 'm-des',
      },
      {
        id: 't-closed-open',
        projectId: 'p-closed',
        status: 'ready_to_start',
        estimatedHours: 25,
        assigneeMemberId: 'm-dev',
      },
    ],
  );

  const lead = summary.members.find((m) => m.memberId === 'm-lead')!;
  // 20h est - (15h done + 3h open) = 2h buffer left on p-active, NOT 17h
  assert.equal(lead.leadBufferHours, 2);
  const dev = summary.members.find((m) => m.memberId === 'm-dev')!;
  // Closed-project open task must not load m-dev
  assert.equal(dev.totalCommittedHours, 0);
});
