'use client';

import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FolderKanban,
  Link2,
  ListChecks,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SpotlightCard } from '@/components/SpotlightCard';
import { NewProjectModal } from '@/components/dashboard/NewProjectModal';
import { SecurityKeyModal } from '@/components/security/SecurityKeyModal';
import { signedFetch } from '@/lib/security/signed-fetch';

export interface DashboardProjectSummary {
  id: string;
  title: string;
  clientName: string;
  triageStatus: string;
  riskLevel: string;
  priorityScore: number;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  isCommitted: boolean;
  confirmedCount: number;
  unresolvedCount: number;
  activeLinkToken: string | null;
  activeLinkQuestionCount: number;
  updatedAtIso: string;
}

export interface DashboardActivityItem {
  id: string;
  projectId: string | null;
  eventType: string;
  title: string;
  detail: string | null;
  createdAtIso: string;
}

export interface DashboardTaskItem {
  id: string;
  projectId: string | null;
  projectTitle: string;
  title: string;
  status: 'ready_to_start' | 'blocked_waiting_on_client' | 'done';
  estimatedHours: number;
  dueDateIso: string | null;
}

export interface DashboardClientReply {
  linkId: string;
  projectId: string;
  projectTitle: string;
  clientName: string;
  clientNote: string | null;
  submittedAtIso: string;
  answers: Array<{
    id: string;
    questionText: string;
    answerText: string | null;
    answerClarity: string;
  }>;
}

interface DashboardOverviewProps {
  workspaceName: string;
  weeklyCapacityHours: number;
  committedHours: number;
  projects: DashboardProjectSummary[];
  activities: DashboardActivityItem[];
  tasks: DashboardTaskItem[];
  clientReplies: DashboardClientReply[];
  renderedAtIso: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatRelativeTime(iso: string, baselineIso: string): string {
  const diffMs = Math.max(
    0,
    new Date(baselineIso).getTime() - new Date(iso).getTime(),
  );
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatDueDate(iso: string | null, baselineIso: string): string {
  if (!iso) return 'Flexible';
  const diffDays = Math.ceil(
    (new Date(iso).getTime() - new Date(baselineIso).getTime()) / 86_400_000,
  );
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return `In ${diffDays} days`;
}

function getEventBadge(eventType: string): {
  label: string;
  classes: string;
  icon: typeof CheckCircle2;
  iconBg: string;
} {
  switch (eventType) {
    case 'client_replied':
      return {
        label: 'Client replied',
        classes: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
        icon: CheckCircle2,
        iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
      };
    case 'task_completed':
      return {
        label: 'Completed',
        classes: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
        icon: CheckCircle2,
        iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
      };
    case 'gaps_flagged':
      return {
        label: 'Needs details',
        classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        icon: AlertCircle,
        iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
      };
    case 'link_generated':
      return {
        label: 'Questions sent',
        classes: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
        icon: Link2,
        iconBg: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
      };
    case 'scope_committed':
    case 'version_updated':
      return {
        label: 'Updated',
        classes: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
        icon: Check,
        iconBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
      };
    default:
      return {
        label: 'New',
        classes: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300',
        icon: MessageSquare,
        iconBg: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300',
      };
  }
}

function getProjectStatusLabel(project: DashboardProjectSummary): {
  label: string;
  classes: string;
} {
  if (
    project.triageStatus === 'ready_to_build' ||
    project.triageStatus === 'in_progress'
  ) {
    return {
      label: 'Ready to build',
      classes: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
    };
  }
  if (project.activeLinkToken) {
    return {
      label: 'Awaiting reply',
      classes: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
    };
  }
  return {
    label: 'Needs details',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  };
}

export function DashboardOverview({
  workspaceName,
  weeklyCapacityHours: initialCapacity,
  committedHours,
  projects,
  activities,
  tasks: initialTasks,
  clientReplies,
  renderedAtIso,
}: DashboardOverviewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'all' | 'ready' | 'waiting'>(
    'all',
  );
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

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

  const displayedTasks = useMemo(() => {
    const filtered = openTasks.filter((t) => {
      if (taskFilter === 'ready') return t.status === 'ready_to_start';
      if (taskFilter === 'waiting') {
        return t.status === 'blocked_waiting_on_client';
      }
      return true;
    });
    return filtered.slice(0, 5);
  }, [openTasks, taskFilter]);

  const capacityPct = Math.min(
    100,
    Math.round((committedHours / Math.max(1, weeklyCapacity)) * 100),
  );
  const isOverCapacity = committedHours > weeklyCapacity;
  const lastActivityLabel = activities[0]
    ? formatRelativeTime(activities[0].createdAtIso, renderedAtIso)
    : 'No recent activity';

  async function handleCopyLink(token: string) {
    const url = `${window.location.origin}/q/${token}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopiedToken(token);
    window.setTimeout(() => {
      setCopiedToken((prev) => (prev === token ? null : prev));
    }, 2000);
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
      }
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
      }
    } finally {
      setTogglingTaskId(null);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Workspace Header Bento Card */}
      <section className="bento-card rounded-[28px] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="bg-subtle inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] px-3.5 py-1 text-[12.5px] font-medium text-muted">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>Last activity {lastActivityLabel}</span>
            </div>

            <h1 className="text-[28px] font-semibold tracking-tight sm:text-[34px]">
              {workspaceName}
            </h1>
            <p className="max-w-2xl text-[15px] leading-relaxed text-muted">
              Keep track of your latest client updates, upcoming tasks, and
              incoming replies in one calm workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSecurityModalOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-4 py-2.5 text-[14px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              <span>Security Keys</span>
            </button>

            <Link
              href="/projects"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-5 py-2.5 text-[14px] font-medium transition hover:border-indigo-500/40"
            >
              <FolderKanban className="h-4 w-4 text-muted" aria-hidden="true" />
              <span>All Projects ({projects.length})</span>
            </Link>

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#18181b] px-6 py-2.5 text-[14px] font-semibold text-white transition hover:opacity-90 active:scale-95 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        </div>

        {batchNotice && (
          <div
            role="status"
            className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-[13.5px] font-medium text-emerald-700 dark:text-emerald-300"
          >
            <span>{batchNotice}</span>
            <button
              type="button"
              onClick={() => setBatchNotice(null)}
              className="underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* 2. KPI Summary Bento Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 sm:gap-5">
        <SpotlightCard className="bento-card rounded-[26px] p-6">
          <div className="relative z-10 flex items-center justify-between">
            <span className="text-[13.5px] font-medium text-muted">
              Active Projects
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-500">
              <Briefcase className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="relative z-10 mt-3 text-[34px] font-semibold tracking-tight">
            {activeProjects.length}
          </p>
          <p className="relative z-10 mt-1 text-[13px] text-muted">
            {readyBuildCount} ready to build
          </p>
        </SpotlightCard>

        <SpotlightCard className="bento-card rounded-[26px] p-6">
          <div className="relative z-10 flex items-center justify-between">
            <span className="text-[13.5px] font-medium text-muted">
              Client Replies
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="relative z-10 mt-3 text-[34px] font-semibold tracking-tight">
            {clientReplies.length}
          </p>
          <p className="relative z-10 mt-1 text-[13px] text-muted">
            {pendingReplyProjects.length} waiting for reply
          </p>
        </SpotlightCard>

        <SpotlightCard className="bento-card rounded-[26px] p-6">
          <div className="relative z-10 flex items-center justify-between">
            <span className="text-[13.5px] font-medium text-muted">
              Next Up Tasks
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/12 text-sky-500">
              <ListChecks className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="relative z-10 mt-3 text-[34px] font-semibold tracking-tight">
            {openTasks.length}
          </p>
          <p className="relative z-10 mt-1 text-[13px] text-muted">
            {readyTasksCount} ready &middot; {blockedTasksCount} waiting
          </p>
        </SpotlightCard>

        <section
          aria-label="Weekly workload"
          className={`bento-card rounded-[26px] p-6 ${
            isOverCapacity ? 'ring-1 ring-rose-500/50' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-medium text-muted">
              Weekly Workload
            </span>
            <button
              type="button"
              onClick={() => {
                setCapacityDraft(String(weeklyCapacity));
                setEditingCapacity((prev) => !prev);
              }}
              aria-label="Edit weekly capacity"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[12px] font-medium text-muted transition hover:text-[var(--text-main)] cursor-pointer"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              <span>Adjust</span>
            </button>
          </div>

          {editingCapacity ? (
            <div className="mt-4 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={168}
                aria-label="Weekly hours capacity"
                value={capacityDraft}
                onChange={(e) => setCapacityDraft(e.target.value)}
                className="bg-subtle h-10 w-24 rounded-xl border border-[var(--border-subtle)] px-3 text-[15px] font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              <button
                type="button"
                onClick={handleSaveCapacity}
                disabled={savingCapacity}
                className="rounded-full bg-[#18181b] px-4 py-2 text-[13px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
              >
                {savingCapacity ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : (
            <>
              <p
                className={`mt-3 text-[34px] font-semibold tracking-tight ${
                  isOverCapacity ? 'text-rose-500' : ''
                }`}
              >
                {committedHours}
                <span className="text-[16px] font-medium text-muted">
                  /{weeklyCapacity} hrs
                </span>
              </p>
              <div className="bg-subtle mt-2.5 h-2 w-full overflow-hidden rounded-full">
                <div
                  className={`h-full rounded-full transition-all ${
                    isOverCapacity ? 'bg-rose-500' : 'bg-indigo-500'
                  }`}
                  style={{ width: `${capacityPct}%` }}
                />
              </div>
            </>
          )}
        </section>
      </div>

      {/* 3. Main Bento Split: Latest Updates + Next Up To-Do */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 sm:gap-5">
        {/* Latest Updates */}
        <section
          aria-labelledby="latest-updates-heading"
          className="bento-card rounded-[28px] p-6 sm:p-8 lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="latest-updates-heading"
                className="text-[21px] font-semibold tracking-tight"
              >
                Latest Updates
              </h2>
              <p className="mt-1 text-[13.5px] text-muted">
                Recent replies, missing details flagged, and finished tasks.
              </p>
            </div>
          </div>

          {activities.length === 0 ? (
            <p className="mt-6 text-[14px] text-muted">
              No updates yet. Create a project or share questions with a client
              to see live updates here.
            </p>
          ) : (
            <ul className="relative mt-6 space-y-6">
              {activities.slice(0, 5).map((event, idx, arr) => {
                const badge = getEventBadge(event.eventType);
                const Icon = badge.icon;
                const isLast = idx === arr.length - 1;

                return (
                  <li key={event.id} className="relative flex gap-4">
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className="absolute top-9 bottom-[-24px] left-[15px] w-px bg-[var(--border-subtle)]"
                      />
                    )}

                    <span
                      className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${badge.iconBg}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-medium leading-snug">
                        {event.title}
                      </p>
                      {event.detail && (
                        <p className="mt-1 text-[13px] leading-relaxed text-muted">
                          {event.detail}
                        </p>
                      )}
                      <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[12.5px] text-muted">
                          {formatRelativeTime(event.createdAtIso, renderedAtIso)}
                        </span>
                        {event.projectId && (
                          <Link
                            href={`/projects/${event.projectId}`}
                            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-indigo-500 hover:underline"
                          >
                            <span>Open</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Next Up (To-Do) */}
        <section
          aria-labelledby="next-up-heading"
          className="bento-card rounded-[28px] p-6 sm:p-8 lg:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2
                id="next-up-heading"
                className="text-[21px] font-semibold tracking-tight"
              >
                Next Up
              </h2>
              <p className="mt-1 text-[13.5px] text-muted">
                Tasks ready to start alongside items waiting on client answers.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="bg-subtle inline-flex items-center rounded-full border border-[var(--border-subtle)] p-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'ready', label: 'Ready' },
                    { id: 'waiting', label: 'Waiting' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTaskFilter(tab.id)}
                    className={`rounded-full px-3.5 py-1 text-[13px] font-medium transition-all cursor-pointer ${
                      taskFilter === tab.id
                        ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1f2130]'
                        : 'text-muted hover:text-[var(--text-main)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <Link
                href="/tasks"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-1.5 text-[13px] font-medium transition hover:border-indigo-500/40"
              >
                <span>All Tasks</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {displayedTasks.length === 0 ? (
            <div className="bg-subtle/50 mt-6 rounded-[22px] border border-dashed border-[var(--border-subtle)] p-8 text-center">
              <p className="text-[15px] font-medium">
                No tasks matching this view
              </p>
              <p className="mt-1 text-[13.5px] text-muted">
                Create a project or switch filters to review remaining tasks.
              </p>
            </div>
          ) : (
            <ul className="mt-6 space-y-3">
              {displayedTasks.map((task) => {
                const isBlocked = task.status === 'blocked_waiting_on_client';
                const isDone = task.status === 'done';

                return (
                  <li
                    key={task.id}
                    className="bg-subtle/55 rounded-[20px] border border-[var(--border-subtle)] p-4 transition hover:border-indigo-500/35 sm:p-5"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-start gap-3.5">
                        <button
                          type="button"
                          disabled={isBlocked || togglingTaskId === task.id}
                          onClick={() => handleToggleTask(task)}
                          aria-label={
                            isBlocked
                              ? `${task.title} (waiting on client)`
                              : `Mark "${task.title}" complete`
                          }
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                            isBlocked
                              ? 'border-amber-500/40 bg-amber-500/12 text-amber-600 cursor-not-allowed dark:text-amber-400'
                              : isDone
                                ? 'border-emerald-500 bg-emerald-500 text-white cursor-pointer'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-indigo-500 cursor-pointer'
                          }`}
                        >
                          {togglingTaskId === task.id ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : isDone ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : isBlocked ? (
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : null}
                        </button>

                        <div className="min-w-0">
                          <p
                            className={`text-[15px] font-medium leading-snug ${
                              isDone ? 'text-muted line-through' : ''
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="mt-1 text-[13px] text-muted">
                            {task.projectId ? (
                              <Link
                                href={`/projects/${task.projectId}`}
                                className="hover:text-indigo-500 hover:underline"
                              >
                                {task.projectTitle}
                              </Link>
                            ) : (
                              <span>{task.projectTitle}</span>
                            )}
                            <span> &middot; {task.estimatedHours} hrs est.</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2.5 pl-9 sm:pl-0">
                        <span className="text-[13px] text-muted">
                          Due:{' '}
                          <strong className="font-medium text-[var(--text-main)]">
                            {formatDueDate(task.dueDateIso, renderedAtIso)}
                          </strong>
                        </span>

                        <span
                          className={`inline-flex items-center rounded-full px-3 py-1 text-[12px] font-medium ${
                            isBlocked
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {isBlocked ? 'Waiting on client' : 'Ready to start'}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* 4. Bottom Bento Split: Client Replies + Active Projects */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 sm:gap-5">
        {/* Client Replies */}
        <section
          aria-labelledby="client-replies-heading"
          className="bento-card rounded-[28px] p-6 sm:p-8 lg:col-span-7"
        >
          <div>
            <h2
              id="client-replies-heading"
              className="text-[21px] font-semibold tracking-tight"
            >
              Client Replies
            </h2>
            <p className="mt-1 text-[13.5px] text-muted">
              Answers submitted by clients and follow-up links currently awaiting
              a response.
            </p>
          </div>

          <div className="mt-6 space-y-4">
            {clientReplies.length === 0 && pendingReplyProjects.length === 0 ? (
              <div className="bg-subtle/50 rounded-[22px] border border-dashed border-[var(--border-subtle)] p-8 text-center">
                <p className="text-[15px] font-medium">No client replies yet</p>
                <p className="mt-1 text-[13.5px] text-muted">
                  Once a client answers your questions, their replies appear
                  here automatically.
                </p>
              </div>
            ) : (
              <>
                {clientReplies.slice(0, 3).map((reply) => (
                  <div
                    key={reply.linkId}
                    className="bg-subtle/55 rounded-[22px] border border-[var(--border-subtle)] p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {getInitials(reply.clientName)}
                        </span>
                        <div>
                          <p className="text-[15px] font-semibold">
                            {reply.clientName}
                          </p>
                          <p className="text-[13px] text-muted">
                            {reply.projectTitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="text-[12.5px] text-muted">
                          {formatRelativeTime(
                            reply.submittedAtIso,
                            renderedAtIso,
                          )}
                        </span>
                        <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
                          Answered
                        </span>
                      </div>
                    </div>

                    {reply.clientNote && (
                      <p className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-[13.5px] italic text-muted">
                        &ldquo;{reply.clientNote}&rdquo;
                      </p>
                    )}

                    <ul className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
                      {reply.answers.slice(0, 3).map((item) => (
                        <li key={item.id}>
                          <p className="text-[13px] text-muted">
                            {item.questionText}
                          </p>
                          <p className="mt-1 text-[14.5px] font-medium leading-snug">
                            {item.answerText || 'No response entered'}
                          </p>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-4 flex justify-end">
                      <Link
                        href={`/projects/${reply.projectId}`}
                        className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-indigo-500 hover:underline"
                      >
                        <span>Review project brief</span>
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ))}

                {pendingReplyProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="bg-subtle/55 flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[var(--border-subtle)] p-4 sm:px-5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[12px] font-semibold text-muted">
                        {getInitials(proj.clientName)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14.5px] font-semibold">
                          {proj.clientName}
                        </p>
                        <p className="truncate text-[13px] text-muted">
                          {proj.title} &middot; {proj.activeLinkQuestionCount}{' '}
                          questions awaiting reply
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(proj.activeLinkToken!)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-1.5 text-[13px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
                      >
                        {copiedToken === proj.activeLinkToken ? (
                          <>
                            <Check
                              className="h-3.5 w-3.5 text-emerald-500"
                              aria-hidden="true"
                            />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copy link</span>
                          </>
                        )}
                      </button>

                      <Link
                        href={`/projects/${proj.id}`}
                        className="rounded-full px-3 py-1.5 text-[13px] font-medium text-indigo-500 hover:underline"
                      >
                        Open
                      </Link>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </section>

        {/* Active Projects Quick Jump */}
        <section
          aria-labelledby="active-projects-heading"
          className="bento-card flex flex-col justify-between rounded-[28px] p-6 sm:p-8 lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2
                id="active-projects-heading"
                className="text-[21px] font-semibold tracking-tight"
              >
                Active Projects
              </h2>
              <Link
                href="/projects"
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-indigo-500 hover:underline"
              >
                <span>See all</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <p className="mt-1 text-[13.5px] text-muted">
              Open any client project to review messages, brief details, and Q&amp;A.
            </p>

            {activeProjects.length === 0 ? (
              <div className="bg-subtle/50 mt-6 rounded-[22px] border border-dashed border-[var(--border-subtle)] p-8 text-center">
                <p className="text-[15px] font-medium">No projects yet</p>
                <p className="mt-1 text-[13.5px] text-muted">
                  Click New Project above to start analyzing your first client
                  brief.
                </p>
              </div>
            ) : (
              <ul className="mt-6 space-y-3">
                {activeProjects.slice(0, 4).map((project) => {
                  const status = getProjectStatusLabel(project);
                  return (
                    <li key={project.id}>
                      <Link
                        href={`/projects/${project.id}`}
                        className="bg-subtle/55 group flex items-center justify-between gap-3 rounded-[20px] border border-[var(--border-subtle)] p-4 transition hover:border-indigo-500/40"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[12px] font-semibold text-muted">
                            {getInitials(project.clientName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[14.5px] font-semibold group-hover:text-indigo-500">
                              {project.title}
                            </p>
                            <p className="truncate text-[13px] text-muted">
                              {project.clientName}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded-full px-3 py-1 text-[12px] font-medium ${status.classes}`}
                          >
                            {status.label}
                          </span>
                          <ArrowUpRight
                            className="h-4 w-4 text-muted transition group-hover:text-indigo-500"
                            aria-hidden="true"
                          />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {modalOpen && (
        <NewProjectModal
          open
          onClose={() => setModalOpen(false)}
          onBatchComplete={(msg) => setBatchNotice(msg)}
        />
      )}

      {securityModalOpen && (
        <SecurityKeyModal
          open
          onClose={() => setSecurityModalOpen(false)}
        />
      )}
    </div>
  );
}
