'use client';

import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Check,
  Clock,
  Compass,
  FolderKanban,
  ListChecks,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { AgencyCapacityBalancer } from '@/components/dashboard/AgencyCapacityBalancer';
import {
  DemoQuickTourBar,
  useDemoTourVisibility,
} from '@/components/dashboard/DemoQuickTourBar';
import { NewProjectModal } from '@/components/dashboard/NewProjectModal';
import { TeamSeatsModal } from '@/components/dashboard/TeamSeatsModal';
import { buildFollowUpReminderMessage } from '@/lib/clarification/overdue-utils';
import { signedFetch } from '@/lib/security/signed-fetch';
import { computeAgencyCapacity } from '@/lib/team/capacity';
import type { SerializedTeamMember } from '@/lib/team/members';
import type { WorkspaceRole } from '@/lib/team/rbac';
import type { WorkspaceMembershipOption } from '@/lib/workspace';
import {
  ActivityFeedList,
  CardPaginationFooter,
  ClientFeedList,
  DashboardListDialog,
} from './DashboardFeedSections';
import {
  buildClientFeedItems,
  formatDueDate,
  formatRelativeTime,
  getInitials,
  getProjectStatusLabel,
  paginateItems,
  type ClientFeedFilter,
} from './dashboardPagination';
import type {
  DashboardActivityItem,
  DashboardClientReply,
  DashboardProjectSummary,
  DashboardTaskItem,
} from './types';

export type {
  DashboardActivityItem,
  DashboardClientReply,
  DashboardProjectSummary,
  DashboardTaskItem,
};

interface DashboardOverviewProps {
  workspaceName: string;
  weeklyCapacityHours: number;
  committedHours: number;
  projects: DashboardProjectSummary[];
  activities: DashboardActivityItem[];
  tasks: DashboardTaskItem[];
  clientReplies: DashboardClientReply[];
  renderedAtIso: string;
  currentRole?: WorkspaceRole;
  currentMemberId?: string | null;
  availableWorkspaces?: WorkspaceMembershipOption[];
  teamMembers?: SerializedTeamMember[];
  isDemo?: boolean;
}

const CARD_UPDATES_PAGE_SIZE = 5;
const DIALOG_UPDATES_PAGE_SIZE = 10;
const CARD_TASKS_PAGE_SIZE = 5;
const CARD_REPLIES_PAGE_SIZE = 3;
const DIALOG_REPLIES_PAGE_SIZE = 6;
const CARD_PROJECTS_PAGE_SIZE = 4;

export function DashboardOverview({
  workspaceName,
  weeklyCapacityHours: initialCapacity,
  committedHours,
  projects,
  activities,
  tasks: initialTasks,
  clientReplies,
  renderedAtIso,
  currentRole = 'owner',
  currentMemberId = null,
  availableWorkspaces = [],
  teamMembers = [],
  isDemo = false,
}: DashboardOverviewProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [membersList, setMembersList] =
    useState<SerializedTeamMember[]>(teamMembers);
  const [taskFilter, setTaskFilter] = useState<'all' | 'ready' | 'waiting'>(
    'all',
  );
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [copiedFollowUpId, setCopiedFollowUpId] = useState<string | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

  const [updatesPage, setUpdatesPage] = useState(1);
  const [tasksPage, setTasksPage] = useState(1);
  const [repliesPage, setRepliesPage] = useState(1);
  const [projectsPage, setProjectsPage] = useState(1);

  const [updatesDialogOpen, setUpdatesDialogOpen] = useState(false);
  const [updatesDialogPage, setUpdatesDialogPage] = useState(1);
  const [repliesDialogOpen, setRepliesDialogOpen] = useState(false);
  const [repliesDialogFilter, setRepliesDialogFilter] =
    useState<ClientFeedFilter>('all');
  const [repliesDialogPage, setRepliesDialogPage] = useState(1);

  const [capacityOverride, setCapacityOverride] = useState<number | null>(null);
  const weeklyCapacity = capacityOverride ?? initialCapacity;
  const [editingCapacity, setEditingCapacity] = useState(false);
  const [capacityDraft, setCapacityDraft] = useState(String(initialCapacity));
  const [savingCapacity, setSavingCapacity] = useState(false);

  const [taskStatusOverrides, setTaskStatusOverrides] = useState<
    Record<string, DashboardTaskItem['status']>
  >({});
  const taskItems = useMemo(
    () =>
      initialTasks.map((t) =>
        taskStatusOverrides[t.id]
          ? { ...t, status: taskStatusOverrides[t.id] }
          : t,
      ),
    [initialTasks, taskStatusOverrides],
  );
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);

  const activeProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.triageStatus !== 'archived' && p.triageStatus !== 'completed',
      ),
    [projects],
  );

  const pendingReplyProjects = useMemo(
    () => activeProjects.filter((p) => p.activeLinkToken !== null),
    [activeProjects],
  );

  const readyBuildCount = useMemo(
    () =>
      activeProjects.filter(
        (p) =>
          p.triageStatus === 'ready_to_build' ||
          p.triageStatus === 'in_progress',
      ).length,
    [activeProjects],
  );

  const readyTasksCount = useMemo(
    () => taskItems.filter((t) => t.status === 'ready_to_start').length,
    [taskItems],
  );
  const blockedTasksCount = useMemo(
    () =>
      taskItems.filter((t) => t.status === 'blocked_waiting_on_client').length,
    [taskItems],
  );
  const openTasks = useMemo(
    () => taskItems.filter((t) => t.status !== 'done'),
    [taskItems],
  );

  const filteredTasks = useMemo(
    () =>
      openTasks.filter((t) => {
        if (taskFilter === 'ready') return t.status === 'ready_to_start';
        if (taskFilter === 'waiting') {
          return t.status === 'blocked_waiting_on_client';
        }
        return true;
      }),
    [openTasks, taskFilter],
  );

  const paginatedTasks = useMemo(
    () => paginateItems(filteredTasks, tasksPage, CARD_TASKS_PAGE_SIZE),
    [filteredTasks, tasksPage],
  );

  const paginatedUpdates = useMemo(
    () => paginateItems(activities, updatesPage, CARD_UPDATES_PAGE_SIZE),
    [activities, updatesPage],
  );

  const paginatedUpdatesDialog = useMemo(
    () => paginateItems(activities, updatesDialogPage, DIALOG_UPDATES_PAGE_SIZE),
    [activities, updatesDialogPage],
  );

  const allClientFeedItems = useMemo(
    () => buildClientFeedItems(clientReplies, pendingReplyProjects, 'all'),
    [clientReplies, pendingReplyProjects],
  );

  const paginatedRepliesCard = useMemo(
    () =>
      paginateItems(allClientFeedItems, repliesPage, CARD_REPLIES_PAGE_SIZE),
    [allClientFeedItems, repliesPage],
  );

  const filteredClientDialogItems = useMemo(
    () =>
      buildClientFeedItems(
        clientReplies,
        pendingReplyProjects,
        repliesDialogFilter,
      ),
    [clientReplies, pendingReplyProjects, repliesDialogFilter],
  );

  const paginatedRepliesDialog = useMemo(
    () =>
      paginateItems(
        filteredClientDialogItems,
        repliesDialogPage,
        DIALOG_REPLIES_PAGE_SIZE,
      ),
    [filteredClientDialogItems, repliesDialogPage],
  );

  const paginatedProjects = useMemo(
    () => paginateItems(activeProjects, projectsPage, CARD_PROJECTS_PAGE_SIZE),
    [activeProjects, projectsPage],
  );

  const hasLongReplyAnswers = useMemo(
    () => clientReplies.some((reply) => reply.answers.length > 3),
    [clientReplies],
  );

  const capacityPct = Math.min(
    100,
    Math.round((committedHours / Math.max(1, weeklyCapacity)) * 100),
  );
  const isOverCapacity = committedHours > weeklyCapacity;
  const agencyCapacity = useMemo(
    () => computeAgencyCapacity(membersList, projects, taskItems),
    [membersList, projects, taskItems],
  );
  const demoTour = useDemoTourVisibility(isDemo);
  const waitingReplyProject = useMemo(
    () =>
      activeProjects.find((p) => p.activeLinkToken !== null) ??
      activeProjects.find((p) => p.triageStatus === 'needs_reply') ??
      activeProjects[0] ??
      null,
    [activeProjects],
  );
  const readyContractProject = useMemo(
    () =>
      activeProjects.find(
        (p) =>
          p.triageStatus === 'ready_to_build' ||
          p.triageStatus === 'in_progress',
      ) ??
      activeProjects[0] ??
      null,
    [activeProjects],
  );
  const newestActivityIso = useMemo(() => {
    if (activities.length === 0) return null;
    return activities.reduce(
      (latest, cur) =>
        new Date(cur.createdAtIso).getTime() > new Date(latest).getTime()
          ? cur.createdAtIso
          : latest,
      activities[0].createdAtIso,
    );
  }, [activities]);

  const overdueCount = useMemo(
    () =>
      activities.filter(
        (a) => Boolean(a.isUrgent) || a.eventType === 'link_overdue',
      ).length,
    [activities],
  );

  const lastActivityLabel = newestActivityIso
    ? formatRelativeTime(newestActivityIso, renderedAtIso)
    : 'No recent activity';

  async function handleCopyLink(token: string) {
    const url = `${window.location.origin}/q/${token}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopiedToken(token);
    window.setTimeout(() => {
      setCopiedToken((prev) => (prev === token ? null : prev));
    }, 2000);
  }

  async function handleCopyFollowUp(event: DashboardActivityItem) {
    if (!event.linkToken) return;
    const message = buildFollowUpReminderMessage({
      clientName: event.clientName || 'there',
      projectTitle: event.projectTitle || 'your project',
      token: event.linkToken,
      origin: window.location.origin,
    });
    await navigator.clipboard.writeText(message).catch(() => undefined);
    setCopiedFollowUpId(event.id);
    window.setTimeout(() => {
      setCopiedFollowUpId((prev) => (prev === event.id ? null : prev));
    }, 2200);
  }

  async function handleSaveCapacity() {
    const parsed = Number.parseInt(capacityDraft, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 168) {
      return;
    }
    setSavingCapacity(true);
    try {
      const res = await signedFetch('/api/workspace', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weeklyCapacityHours: parsed }),
      });
      if (res.ok) {
        setCapacityOverride(parsed);
        setEditingCapacity(false);
        router.refresh();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setBatchNotice(err.error || 'Could not update weekly capacity.');
      }
    } catch {
      setBatchNotice('Network error while saving weekly capacity.');
    } finally {
      setSavingCapacity(false);
    }
  }

  async function handleToggleTask(task: DashboardTaskItem) {
    if (task.status === 'blocked_waiting_on_client') return;
    const nextStatus = task.status === 'done' ? 'ready_to_start' : 'done';
    setTogglingTaskId(task.id);
    try {
      const res = await signedFetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setTaskStatusOverrides((prev) => ({ ...prev, [task.id]: nextStatus }));
        router.refresh();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setBatchNotice(err.error || 'Could not update task status.');
      }
    } catch {
      setBatchNotice('Network error while updating task.');
    } finally {
      setTogglingTaskId(null);
    }
  }

  async function handleUpdateMemberCapacity(
    memberId: string,
    weeklyCapacityHours: number,
    specialty: string | null,
  ): Promise<boolean> {
    try {
      const res = await signedFetch('/api/workspace/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_member_capacity',
          memberId,
          weeklyCapacityHours,
          specialty,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setBatchNotice(err.error || 'Could not update teammate capacity.');
        return false;
      }
      const data = (await res.json().catch(() => ({}))) as {
        members?: SerializedTeamMember[];
      };
      if (data.members) {
        setMembersList(data.members);
      } else {
        setMembersList((prev) =>
          prev.map((m) =>
            m.id === memberId
              ? { ...m, weeklyCapacityHours, specialty }
              : m,
          ),
        );
      }
      router.refresh();
      return true;
    } catch {
      setBatchNotice('Network error while updating teammate capacity.');
      return false;
    }
  }

  return (
    <div className="home-enter space-y-6">
      <DemoQuickTourBar
        visible={demoTour.visible}
        onDismiss={demoTour.dismiss}
        onOpenNewProject={() => setModalOpen(true)}
        waitingReplyProjectId={waitingReplyProject?.id ?? null}
        readyContractProjectId={readyContractProject?.id ?? null}
      />

      {/* 1. Workspace Overview Hero + 4-Card KPI Strip */}
      <section className="flex flex-col gap-6 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="home-font-mono inline-flex w-fit items-center gap-2 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-success-bg)] px-3 py-1 text-[12px] font-medium text-[var(--t-on-success-bg)] tabular-nums">
                <span
                  className="h-2 w-2 shrink-0 rounded-full bg-[var(--t-success)]"
                  aria-hidden="true"
                />
                <span>Last activity {lastActivityLabel}</span>
              </span>

              {demoTour.isDismissed && (
                <button
                  type="button"
                  onClick={demoTour.reopen}
                  className="home-font-mono inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1 text-[12px] font-medium text-[var(--t-text-secondary)] transition-colors hover:border-[var(--t-accent)] hover:text-[var(--t-text-strong)]"
                >
                  <Compass className="h-3.5 w-3.5 text-[var(--t-accent)]" aria-hidden="true" />
                  <span>Demo Tour</span>
                </button>
              )}

              {availableWorkspaces.length > 1 && (
                <button
                  type="button"
                  onClick={() => setTeamModalOpen(true)}
                  className="home-font-mono inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1 text-[12px] font-medium text-[var(--t-text-secondary)] transition-colors hover:border-[var(--t-accent)] hover:text-[var(--t-text-strong)]"
                >
                  <Users className="h-3.5 w-3.5 text-[var(--t-accent)]" aria-hidden="true" />
                  <span>
                    {availableWorkspaces.length} workspaces · {currentRole}
                  </span>
                </button>
              )}
            </div>

            <h1 className="home-font-display text-[28px] leading-[1.15] font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] md:text-[36px]">
              {workspaceName}
            </h1>

            <p className="max-w-2xl text-[15px] leading-[1.6] text-[var(--t-text-secondary)] text-pretty">
              Keep track of your latest client updates, upcoming tasks, and
              incoming replies in one calm workspace.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTeamModalOpen(true)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[14px] font-medium text-[var(--t-text-strong)] transition-colors duration-150 hover:border-[var(--t-control-border)]"
            >
              <Users
                className="h-4 w-4 text-[var(--t-text-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span className="tabular-nums">
                Team ({membersList.length || 1})
              </span>
            </button>

            <Link
              href="/projects"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[14px] font-medium text-[var(--t-text-strong)] transition-colors duration-150 hover:border-[var(--t-control-border)]"
            >
              <FolderKanban
                className="h-4 w-4 text-[var(--t-text-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span className="tabular-nums">
                All Projects ({projects.length})
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[14px] font-medium text-[var(--t-on-primary)] transition-colors duration-150 hover:bg-[var(--t-primary-hover)] active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        </div>

        {batchNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--t-success)]/30 bg-[var(--t-success-bg)] px-4 py-3 text-[13.5px] font-medium text-[var(--t-on-success-bg)]"
          >
            <span>{batchNotice}</span>
            <button
              type="button"
              onClick={() => setBatchNotice(null)}
              className="inline-flex cursor-pointer items-center gap-1 underline"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Dismiss</span>
            </button>
          </div>
        )}

        {/* 4-Card KPI Strip (numbers + label + context, quiet neutral surface) */}
        <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex h-full flex-col justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-medium text-[var(--t-text-secondary)]">
                Active Projects
              </span>
              <Briefcase
                className="h-4 w-4 text-[var(--t-accent)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="home-font-display text-[30px] leading-none font-semibold tracking-[-0.02em] text-[var(--t-text-strong)] tabular-nums">
                {activeProjects.length}
              </span>
              <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                {readyBuildCount} ready to build
              </span>
            </div>
          </div>

          <div className="flex h-full flex-col justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-medium text-[var(--t-text-secondary)]">
                Client Replies
              </span>
              <MessageSquare
                className="h-4 w-4 text-[var(--t-success)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="home-font-display text-[30px] leading-none font-semibold tracking-[-0.02em] text-[var(--t-text-strong)] tabular-nums">
                {clientReplies.length}
              </span>
              <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                {pendingReplyProjects.length} waiting for reply
              </span>
            </div>
          </div>

          <div className="flex h-full flex-col justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-medium text-[var(--t-text-secondary)]">
                Next Up Tasks
              </span>
              <ListChecks
                className="h-4 w-4 text-[var(--t-accent)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="home-font-display text-[30px] leading-none font-semibold tracking-[-0.02em] text-[var(--t-text-strong)] tabular-nums">
                {openTasks.length}
              </span>
              <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                {readyTasksCount} ready &middot; {blockedTasksCount} waiting
              </span>
            </div>
          </div>

          <section
            aria-label="Weekly workload"
            className={`flex h-full flex-col justify-between gap-3 rounded-xl border bg-[var(--t-surface-low)] p-5 ${
              isOverCapacity
                ? 'border-[var(--t-error)]'
                : 'border-[var(--t-hairline)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-medium text-[var(--t-text-secondary)]">
                Weekly Workload
              </span>
              <button
                type="button"
                onClick={() => {
                  setCapacityDraft(String(weeklyCapacity));
                  setEditingCapacity((prev) => !prev);
                }}
                aria-label="Edit weekly capacity"
                className="inline-flex cursor-pointer items-center gap-1 text-[12.5px] font-medium text-[var(--t-accent)] hover:underline"
              >
                <Pencil
                  className="h-3 w-3"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{editingCapacity ? 'Cancel' : 'Adjust'}</span>
              </button>
            </div>

            {editingCapacity ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={168}
                  aria-label="Weekly hours capacity"
                  value={capacityDraft}
                  onChange={(e) => setCapacityDraft(e.target.value)}
                  className="min-h-9 w-24 rounded-lg border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[14.5px] font-semibold text-[var(--t-text-strong)] tabular-nums focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveCapacity}
                  disabled={savingCapacity}
                  className="min-h-9 cursor-pointer rounded-lg bg-[var(--t-primary)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:opacity-60"
                >
                  {savingCapacity ? 'Saving...' : 'Save'}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`home-font-display text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums ${
                      isOverCapacity
                        ? 'text-[var(--t-error)]'
                        : 'text-[var(--t-text-strong)]'
                    }`}
                  >
                    {committedHours}
                  </span>
                  <span className="home-font-mono text-[12.5px] text-[var(--t-text-muted)] tabular-nums">
                    / {weeklyCapacity} hrs
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={capacityPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Weekly capacity usage"
                  className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--t-surface-high)]"
                >
                  <div
                    className={`h-full rounded-full transition-[width,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isOverCapacity
                        ? 'bg-[var(--t-error)]'
                        : 'bg-[var(--t-accent)]'
                    }`}
                    style={{ width: `${capacityPct}%` }}
                  />
                </div>
              </div>
            )}
          </section>
        </div>
      </section>

      {/* 1b. Agency-Wide Weekly Capacity Balancer */}
      {membersList.length > 0 && (
        <AgencyCapacityBalancer
          summary={agencyCapacity}
          currentRole={currentRole}
          onOpenTeamModal={() => setTeamModalOpen(true)}
          onUpdateMemberCapacity={handleUpdateMemberCapacity}
        />
      )}

      {/* 2. Latest Updates + Next Up (6 / 6 balanced split) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Latest Updates */}
        <section
          aria-labelledby="latest-updates-heading"
          className="flex flex-col gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] lg:col-span-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id="latest-updates-heading"
                  className="home-font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]"
                >
                  Latest Updates
                </h2>
                {overdueCount > 0 && (
                  <span className="home-font-mono inline-flex items-center gap-1.5 rounded-full bg-[var(--t-error)] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    <AlertTriangle
                      className="h-3 w-3"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>{overdueCount} Overdue 48h+</span>
                  </span>
                )}
              </div>
              <p className="text-[13.5px] text-[var(--t-text-secondary)]">
                Recent replies, missing details flagged, and finished tasks.
              </p>
            </div>

            {activities.length > CARD_UPDATES_PAGE_SIZE && (
              <button
                type="button"
                onClick={() => {
                  setUpdatesDialogPage(1);
                  setUpdatesDialogOpen(true);
                }}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[13px] font-medium text-[var(--t-accent)] tabular-nums hover:underline"
              >
                <span>View all ({activities.length})</span>
                <ArrowRight
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>

          {activities.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-8 text-center">
              <p className="text-[14.5px] font-medium text-[var(--t-text-strong)]">
                No updates yet
              </p>
              <p className="mt-1 text-[13px] text-[var(--t-text-muted)]">
                Create a project or share questions with a client to see live
                updates here.
              </p>
            </div>
          ) : (
            <>
              <ActivityFeedList
                items={paginatedUpdates.pageItems}
                renderedAtIso={renderedAtIso}
                copiedFollowUpId={copiedFollowUpId}
                onCopyFollowUp={handleCopyFollowUp}
              />
              <CardPaginationFooter
                currentPage={paginatedUpdates.currentPage}
                totalPages={paginatedUpdates.totalPages}
                totalItems={paginatedUpdates.totalItems}
                startIndex={paginatedUpdates.startIndex}
                endIndex={paginatedUpdates.endIndex}
                onPageChange={setUpdatesPage}
                itemLabel="updates"
              />
            </>
          )}
        </section>

        {/* Right: Next Up Tasks */}
        <section
          aria-labelledby="next-up-heading"
          className="flex flex-col gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] lg:col-span-6"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-1">
              <h2
                id="next-up-heading"
                className="home-font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]"
              >
                Next Up
              </h2>
              <p className="text-[13.5px] text-[var(--t-text-secondary)]">
                Tasks ready to start alongside items waiting on client answers.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <div
                role="group"
                aria-label="Filter next up tasks"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'ready', label: 'Ready' },
                    { id: 'waiting', label: 'Waiting' },
                  ] as const
                ).map((tab) => {
                  const isActive = taskFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setTaskFilter(tab.id);
                        setTasksPage(1);
                      }}
                      className={`cursor-pointer rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors duration-150 ${
                        isActive
                          ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                          : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <Link
                href="/tasks"
                className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-[var(--t-accent)] hover:underline"
              >
                <span>All Tasks</span>
                <ArrowRight
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>

          {paginatedTasks.pageItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-8 text-center">
              <p className="text-[14.5px] font-medium text-[var(--t-text-strong)]">
                No tasks matching this view
              </p>
              <p className="mt-1 text-[13px] text-[var(--t-text-muted)]">
                Create a project or switch filters to review remaining tasks.
              </p>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-[var(--t-hairline)]">
                {paginatedTasks.pageItems.map((task) => {
                  const isBlocked = task.status === 'blocked_waiting_on_client';
                  const isDone = task.status === 'done';

                  return (
                    <li
                      key={task.id}
                      className="flex flex-col justify-between gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <button
                          type="button"
                          disabled={isBlocked || togglingTaskId === task.id}
                          onClick={() => handleToggleTask(task)}
                          aria-label={
                            isBlocked
                              ? `${task.title} (waiting on client)`
                              : `Mark "${task.title}" complete`
                          }
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-150 ${
                            isBlocked
                              ? 'cursor-not-allowed border-[var(--t-warning)]/40 bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]'
                              : isDone
                                ? 'cursor-pointer border-[var(--t-accent)] bg-[var(--t-accent)] text-[var(--t-on-accent)]'
                                : 'cursor-pointer border-[var(--t-control-border)] bg-[var(--t-surface-card)] hover:border-[var(--t-accent)]'
                          }`}
                        >
                          {togglingTaskId === task.id ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          ) : isDone ? (
                            <Check
                              className="h-3.5 w-3.5"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          ) : isBlocked ? (
                            <Clock
                              className="h-3.5 w-3.5"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>

                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span
                            className={`text-[15px] font-medium leading-[1.45] ${
                              isDone
                                ? 'text-[var(--t-text-muted)] line-through'
                                : 'text-[var(--t-text-strong)]'
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className="text-[13px] text-[var(--t-text-muted)]">
                            {task.projectId ? (
                              <Link
                                href={`/projects/${task.projectId}`}
                                className="hover:text-[var(--t-accent)] hover:underline"
                              >
                                {task.projectTitle}
                              </Link>
                            ) : (
                              <span>{task.projectTitle}</span>
                            )}
                            <span className="tabular-nums">
                              {' '}
                              &middot; {task.estimatedHours} hrs est.
                            </span>
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5 pl-8 sm:pl-0">
                        <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                          Due: {formatDueDate(task.dueDateIso, renderedAtIso)}
                        </span>

                        <span
                          className={`home-font-mono rounded-md px-2.5 py-0.5 text-[11.5px] font-medium ${
                            isBlocked
                              ? 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]'
                              : 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]'
                          }`}
                        >
                          {isBlocked ? 'Waiting on client' : 'Ready to start'}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <CardPaginationFooter
                currentPage={paginatedTasks.currentPage}
                totalPages={paginatedTasks.totalPages}
                totalItems={paginatedTasks.totalItems}
                startIndex={paginatedTasks.startIndex}
                endIndex={paginatedTasks.endIndex}
                onPageChange={setTasksPage}
                itemLabel="tasks"
              />
            </>
          )}
        </section>
      </div>

      {/* 3. Client Replies (7 cols) + Active Projects (5 cols) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Client Replies */}
        <section
          aria-labelledby="client-replies-heading"
          className="flex flex-col gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] lg:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2
                id="client-replies-heading"
                className="home-font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]"
              >
                Client Replies
              </h2>
              <p className="text-[13.5px] text-[var(--t-text-secondary)]">
                Answers submitted by clients and follow-up links currently
                awaiting a response.
              </p>
            </div>

            {(allClientFeedItems.length > CARD_REPLIES_PAGE_SIZE ||
              hasLongReplyAnswers) && (
              <button
                type="button"
                onClick={() => {
                  setRepliesDialogFilter('all');
                  setRepliesDialogPage(1);
                  setRepliesDialogOpen(true);
                }}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[13px] font-medium text-[var(--t-accent)] tabular-nums hover:underline"
              >
                <span>View all ({allClientFeedItems.length})</span>
                <ArrowRight
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>

          {allClientFeedItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-8 text-center">
              <p className="text-[14.5px] font-medium text-[var(--t-text-strong)]">
                No client replies yet
              </p>
              <p className="mt-1 text-[13px] text-[var(--t-text-muted)]">
                Once a client answers your questions, their replies appear here
                automatically.
              </p>
            </div>
          ) : (
            <>
              <ClientFeedList
                items={paginatedRepliesCard.pageItems}
                renderedAtIso={renderedAtIso}
                copiedToken={copiedToken}
                onCopyLink={handleCopyLink}
                maxAnswersPerReply={3}
              />

              <CardPaginationFooter
                currentPage={paginatedRepliesCard.currentPage}
                totalPages={paginatedRepliesCard.totalPages}
                totalItems={paginatedRepliesCard.totalItems}
                startIndex={paginatedRepliesCard.startIndex}
                endIndex={paginatedRepliesCard.endIndex}
                onPageChange={setRepliesPage}
                itemLabel="entries"
              />
            </>
          )}
        </section>

        {/* Active Projects */}
        <section
          id="active-projects"
          aria-labelledby="active-projects-heading"
          className="flex flex-col gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1">
              <h2
                id="active-projects-heading"
                className="home-font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]"
              >
                Active Projects
              </h2>
              <p className="text-[13.5px] text-[var(--t-text-secondary)]">
                Open any client project to review messages, brief details, and
                Q&amp;A.
              </p>
            </div>
            <Link
              href="/projects"
              className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-[var(--t-accent)] hover:underline"
            >
              <span>See all</span>
              <ArrowRight
                className="h-3.5 w-3.5"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </Link>
          </div>

          {activeProjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-8 text-center">
              <p className="text-[14.5px] font-medium text-[var(--t-text-strong)]">
                No projects yet
              </p>
              <p className="mt-1 text-[13px] text-[var(--t-text-muted)]">
                Click New Project above to start analyzing your first client
                brief.
              </p>
            </div>
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {paginatedProjects.pageItems.map((project) => {
                  const status = getProjectStatusLabel(project);
                  const isReady =
                    project.triageStatus === 'ready_to_build' ||
                    project.triageStatus === 'in_progress';
                  return (
                    <li key={project.id}>
                      <Link
                        href={`/projects/${project.id}`}
                        className="group flex items-center justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 transition-colors duration-150 hover:border-[var(--t-accent)]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`home-font-mono flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-medium ${
                              isReady
                                ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                                : 'bg-[var(--t-surface-high)] text-[var(--t-text-strong)]'
                            }`}
                          >
                            {getInitials(project.clientName)}
                          </span>
                          <div className="flex min-w-0 flex-col">
                            <span className="home-font-display truncate text-[15.5px] font-semibold text-[var(--t-text-strong)] transition-colors group-hover:text-[var(--t-accent)]">
                              {project.title}
                            </span>
                            <span className="truncate text-[13px] text-[var(--t-text-muted)]">
                              {project.clientName}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`home-font-mono shrink-0 rounded-md px-2.5 py-0.5 text-[11.5px] font-medium ${status.classes}`}
                        >
                          {status.label}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>

              <CardPaginationFooter
                currentPage={paginatedProjects.currentPage}
                totalPages={paginatedProjects.totalPages}
                totalItems={paginatedProjects.totalItems}
                startIndex={paginatedProjects.startIndex}
                endIndex={paginatedProjects.endIndex}
                onPageChange={setProjectsPage}
                itemLabel="projects"
              />
            </>
          )}
        </section>
      </div>

      {/* Full-view Latest Updates Dialog */}
      <DashboardListDialog
        open={updatesDialogOpen}
        onClose={() => setUpdatesDialogOpen(false)}
        title="Latest Updates"
        subtitle="All recent client replies, flagged gaps, and completed project activity."
        footer={
          <CardPaginationFooter
            currentPage={paginatedUpdatesDialog.currentPage}
            totalPages={paginatedUpdatesDialog.totalPages}
            totalItems={paginatedUpdatesDialog.totalItems}
            startIndex={paginatedUpdatesDialog.startIndex}
            endIndex={paginatedUpdatesDialog.endIndex}
            onPageChange={setUpdatesDialogPage}
            itemLabel="updates"
          />
        }
      >
        <ActivityFeedList
          items={paginatedUpdatesDialog.pageItems}
          renderedAtIso={renderedAtIso}
          copiedFollowUpId={copiedFollowUpId}
          onCopyFollowUp={handleCopyFollowUp}
          onNavigate={() => setUpdatesDialogOpen(false)}
        />
      </DashboardListDialog>

      {/* Full-view Client Replies Dialog */}
      <DashboardListDialog
        open={repliesDialogOpen}
        onClose={() => setRepliesDialogOpen(false)}
        title="Client Replies"
        subtitle="Browse full answers submitted by clients and pending question links."
        headerControls={
          <div
            role="group"
            aria-label="Filter client replies"
            className="inline-flex w-fit items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1"
          >
            {(
              [
                {
                  id: 'all',
                  label: `All (${allClientFeedItems.length})`,
                },
                {
                  id: 'answered',
                  label: `Answered (${clientReplies.length})`,
                },
                {
                  id: 'waiting',
                  label: `Waiting (${pendingReplyProjects.length})`,
                },
              ] as const
            ).map((tab) => {
              const isActive = repliesDialogFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setRepliesDialogFilter(tab.id);
                    setRepliesDialogPage(1);
                  }}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[12.5px] font-medium tabular-nums transition-colors duration-150 ${
                    isActive
                      ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                      : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        }
        footer={
          <CardPaginationFooter
            currentPage={paginatedRepliesDialog.currentPage}
            totalPages={paginatedRepliesDialog.totalPages}
            totalItems={paginatedRepliesDialog.totalItems}
            startIndex={paginatedRepliesDialog.startIndex}
            endIndex={paginatedRepliesDialog.endIndex}
            onPageChange={setRepliesDialogPage}
            itemLabel="entries"
          />
        }
      >
        {paginatedRepliesDialog.pageItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-8 text-center">
            <p className="text-[14.5px] font-medium text-[var(--t-text-strong)]">
              No items in this view
            </p>
            <p className="mt-1 text-[13px] text-[var(--t-text-muted)]">
              Switch filters to inspect remaining replies or awaiting links.
            </p>
          </div>
        ) : (
          <ClientFeedList
            items={paginatedRepliesDialog.pageItems}
            renderedAtIso={renderedAtIso}
            copiedToken={copiedToken}
            onCopyLink={handleCopyLink}
            onNavigate={() => setRepliesDialogOpen(false)}
          />
        )}
      </DashboardListDialog>

      {modalOpen && (
        <NewProjectModal
          open
          teamCapacity={agencyCapacity}
          onClose={() => setModalOpen(false)}
          onBatchComplete={(msg) => setBatchNotice(msg)}
        />
      )}

      {teamModalOpen && (
        <TeamSeatsModal
          open
          workspaceName={workspaceName}
          currentRole={currentRole}
          currentMemberId={currentMemberId}
          availableWorkspaces={availableWorkspaces}
          initialMembers={membersList}
          isDemo={isDemo}
          onClose={() => setTeamModalOpen(false)}
          onMembersChange={setMembersList}
        />
      )}
    </div>
  );
}
