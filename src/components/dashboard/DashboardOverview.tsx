'use client';

import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FolderKanban,
  Gauge,
  Link2,
  ListChecks,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SpotlightCard } from '@/components/SpotlightCard';
import { NewProjectModal } from '@/components/dashboard/NewProjectModal';

export interface DashboardProjectSummary {
  id: string;
  title: string;
  clientName: string;
  triageStatus: string;
  riskLevel: string;
  priorityScore: number;
  summary: string | null;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  isCommitted: boolean;
  currentVersion: number;
  confirmedCount: number;
  unresolvedCount: number;
  contradictionCount: number;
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
  projectId: string;
  projectTitle: string;
  title: string;
  status: 'ready_to_start' | 'blocked_waiting_on_client' | 'done';
  estimatedHours: number;
  dueDateIso: string | null;
}

interface DashboardOverviewProps {
  workspaceName: string;
  weeklyCapacityHours: number;
  committedHours: number;
  projects: DashboardProjectSummary[];
  activities: DashboardActivityItem[];
  tasks: DashboardTaskItem[];
  renderedAtIso: string;
}

function formatRelativeTime(iso: string, baselineIso: string): string {
  const diffMs = Math.max(
    0,
    new Date(baselineIso).getTime() - new Date(iso).getTime(),
  );
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatDueBadge(iso: string | null, baselineIso: string): string | null {
  if (!iso) return null;
  const diffDays = Math.ceil(
    (new Date(iso).getTime() - new Date(baselineIso).getTime()) / 86_400_000,
  );
  if (diffDays <= 0) return 'Due today';
  if (diffDays === 1) return 'Due tomorrow';
  return `In ${diffDays}d`;
}

function getEventIconConfig(eventType: string) {
  switch (eventType) {
    case 'client_replied':
    case 'task_completed':
      return {
        icon: CheckCircle2,
        tone: 'bg-emerald-500/15 text-emerald-500',
      };
    case 'gaps_flagged':
      return {
        icon: AlertTriangle,
        tone: 'bg-rose-500/15 text-rose-500',
      };
    case 'link_generated':
      return {
        icon: Link2,
        tone: 'bg-indigo-500/15 text-indigo-500',
      };
    case 'version_updated':
    case 'scope_committed':
      return {
        icon: Sparkles,
        tone: 'bg-sky-500/15 text-sky-500',
      };
    default:
      return {
        icon: MessageSquareText,
        tone: 'bg-amber-500/15 text-amber-500',
      };
  }
}

export function DashboardOverview({
  workspaceName,
  weeklyCapacityHours: initialCapacity,
  committedHours,
  projects,
  activities,
  tasks: initialTasks,
  renderedAtIso,
}: DashboardOverviewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'needs_reply' | 'ready_to_build'
  >('all');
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

  const needsReplyCount = useMemo(
    () =>
      activeProjects.filter((p) => p.triageStatus === 'needs_reply').length,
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
  const activeLinks = useMemo(
    () => activeProjects.filter((p) => p.activeLinkToken !== null),
    [activeProjects],
  );
  const totalOpenGaps = useMemo(
    () => activeProjects.reduce((sum, p) => sum + p.unresolvedCount, 0),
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
  const doneTasksCount = useMemo(
    () => taskItems.filter((t) => t.status === 'done').length,
    [taskItems],
  );

  const capacityPct = Math.min(
    100,
    Math.round((committedHours / Math.max(1, weeklyCapacity)) * 100),
  );
  const isOverCapacity = committedHours > weeklyCapacity;

  const displayedProjects = useMemo(() => {
    const filtered = activeProjects.filter((p) => {
      if (statusFilter === 'needs_reply') return p.triageStatus === 'needs_reply';
      if (statusFilter === 'ready_to_build') {
        return (
          p.triageStatus === 'ready_to_build' ||
          p.triageStatus === 'in_progress'
        );
      }
      return true;
    });
    return filtered.slice(0, 4);
  }, [activeProjects, statusFilter]);

  const upcomingTasks = useMemo(() => {
    const open = taskItems.filter((t) => t.status !== 'done');
    const readyFirst = [
      ...open.filter((t) => t.status === 'ready_to_start'),
      ...open.filter((t) => t.status === 'blocked_waiting_on_client'),
    ];
    return readyFirst.slice(0, 5);
  }, [taskItems]);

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
      const res = await fetch('/api/workspace', {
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
      const res = await fetch(`/api/tasks/${task.id}`, {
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
    <div className="space-y-6">
      {/* Command Center Top Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
            Workspace Command Deck
          </span>
          <h1 className="mt-0.5 text-[28px] font-semibold tracking-tight sm:text-[34px]">
            {workspaceName}
          </h1>
          <p className="mt-1 max-w-2xl text-[14px] text-muted">
            Monitor recent client replies, track project clarity scores, and
            protect your weekly delivery bandwidth.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/projects"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-2.5 text-[13.5px] font-medium transition hover:border-indigo-500/40"
          >
            <FolderKanban className="h-4 w-4 text-muted" aria-hidden="true" />
            <span>All Projects ({projects.length})</span>
          </Link>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#18181b] px-5 py-2.5 text-[13.5px] font-semibold text-white transition hover:opacity-90 active:scale-95 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {batchNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300"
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

      {/* 4-Column KPI & Capacity Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span className="font-mono uppercase tracking-wider">
              Active Projects
            </span>
            <FolderKanban className="h-4 w-4 text-indigo-500" aria-hidden="true" />
          </div>
          <p className="mt-2.5 text-3xl font-semibold tracking-tight">
            {activeProjects.length}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            {needsReplyCount} awaiting reply &middot; {readyBuildCount} ready
          </p>
        </SpotlightCard>

        <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span className="font-mono uppercase tracking-wider">
              Open Clarifications
            </span>
            <Link2 className="h-4 w-4 text-sky-500" aria-hidden="true" />
          </div>
          <p className="mt-2.5 text-3xl font-semibold tracking-tight">
            {activeLinks.length}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            {totalOpenGaps} total unresolved gap(s)
          </p>
        </SpotlightCard>

        <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span className="font-mono uppercase tracking-wider">
              Tasks Ready
            </span>
            <ListChecks className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          </div>
          <p className="mt-2.5 text-3xl font-semibold tracking-tight text-emerald-500">
            {readyTasksCount}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            {blockedTasksCount} blocked on client &middot; {doneTasksCount} done
          </p>
        </SpotlightCard>

        <section
          aria-label="Weekly capacity"
          className={`glass-card rounded-[24px] p-5 shadow-sm ${
            isOverCapacity ? 'ring-1 ring-rose-500/50' : ''
          }`}
        >
          <div className="flex items-center justify-between font-mono text-xs">
            <span className="uppercase tracking-wider text-muted">
              Weekly Bandwidth
            </span>
            <button
              type="button"
              onClick={() => {
                setCapacityDraft(String(weeklyCapacity));
                setEditingCapacity((prev) => !prev);
              }}
              aria-label="Edit weekly capacity hours"
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-indigo-500 transition hover:bg-indigo-500/10 cursor-pointer"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              <span>{weeklyCapacity}h cap</span>
            </button>
          </div>

          {editingCapacity ? (
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={168}
                aria-label="Weekly hours capacity"
                value={capacityDraft}
                onChange={(e) => setCapacityDraft(e.target.value)}
                className="bg-subtle h-9 w-20 rounded-xl border border-[var(--border-subtle)] px-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              <button
                type="button"
                onClick={handleSaveCapacity}
                disabled={savingCapacity}
                className="rounded-xl bg-[#18181b] px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
              >
                {savingCapacity ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : (
            <>
              <p
                className={`mt-2.5 text-3xl font-semibold tracking-tight ${
                  isOverCapacity ? 'text-rose-500' : ''
                }`}
              >
                {committedHours}
                <span className="text-base font-medium text-muted">
                  /{weeklyCapacity}h
                </span>
              </p>
              <div className="bg-subtle mt-2.5 h-2 w-full overflow-hidden rounded-full">
                <div
                  className={`h-full rounded-full transition-all ${
                    isOverCapacity
                      ? 'bg-rose-500'
                      : 'bg-gradient-to-r from-indigo-500 to-sky-500'
                  }`}
                  style={{ width: `${capacityPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11.5px] text-muted">
                {isOverCapacity
                  ? `${committedHours - weeklyCapacity}h overbooked — clarify before committing.`
                  : `${Math.max(0, weeklyCapacity - committedHours)}h buffer available`}
              </p>
            </>
          )}
        </section>
      </div>

      {/* Main Bento Split: Priority Radar + Latest Updates Feed */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="glass-card rounded-[26px] p-5 shadow-sm sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Gauge className="h-5 w-5 text-indigo-500" aria-hidden="true" />
                <span>Priority &amp; Clarity Radar</span>
              </h2>
              <p className="text-xs text-muted">
                Ranked highest-risk first so vague briefs never catch you off guard.
              </p>
            </div>

            <div className="bg-subtle inline-flex items-center rounded-full border border-[var(--border-subtle)] p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'needs_reply', label: 'Needs Reply' },
                  { id: 'ready_to_build', label: 'Ready' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white shadow-sm dark:bg-[#1e2030]'
                      : 'text-muted'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {displayedProjects.length === 0 ? (
            <div className="bg-subtle/60 mt-5 rounded-[22px] border border-dashed border-[var(--border-subtle)] p-8 text-center">
              <p className="text-sm font-medium">No matching active projects</p>
              <p className="mt-1 text-xs text-muted">
                Create a project from a client message or adjust your filter.
              </p>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#18181b] px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Project</span>
              </button>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {displayedProjects.map((project) => {
                const totalItems =
                  project.confirmedCount + project.unresolvedCount;
                const clarityPct = totalItems
                  ? Math.round((project.confirmedCount / totalItems) * 100)
                  : 100;

                return (
                  <div
                    key={project.id}
                    className="bg-subtle/75 flex flex-col justify-between rounded-[22px] border border-[var(--border-subtle)] p-4 transition hover:border-indigo-500/40"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                            project.riskLevel === 'high'
                              ? 'bg-rose-500/15 text-rose-500'
                              : project.riskLevel === 'medium'
                                ? 'bg-amber-500/15 text-amber-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                          }`}
                        >
                          {project.riskLevel.toUpperCase()} &middot;{' '}
                          {project.priorityScore}
                        </span>

                        <span className="font-mono text-[11px] text-muted">
                          v{project.currentVersion}
                          {project.isCommitted &&
                          project.estimatedHoursMax !== null
                            ? ` · ${project.estimatedHoursMax}h`
                            : ''}
                        </span>
                      </div>

                      <Link
                        href={`/projects/${project.id}`}
                        className="mt-2.5 block text-[15px] font-semibold leading-snug tracking-tight hover:text-indigo-500"
                      >
                        {project.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted">
                        {project.clientName}
                      </p>

                      <div className="mt-3.5 space-y-1.5">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-muted">Scope Clarity</span>
                          <span className="font-semibold">{clarityPct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                          <div
                            className={`h-full rounded-full ${
                              clarityPct >= 80
                                ? 'bg-emerald-500'
                                : clarityPct >= 50
                                  ? 'bg-indigo-500'
                                  : 'bg-amber-500'
                            }`}
                            style={{ width: `${clarityPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                      {project.activeLinkToken ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyLink(project.activeLinkToken!)
                          }
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-indigo-500 hover:underline cursor-pointer"
                        >
                          {copiedToken === project.activeLinkToken ? (
                            <>
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>Copied /q/ link</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Copy /q/ link</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                          {project.unresolvedCount === 0
                            ? 'Scope locked'
                            : `${project.unresolvedCount} gap(s) open`}
                        </span>
                      )}

                      <Link
                        href={`/projects/${project.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold hover:text-indigo-500"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeProjects.length > 4 && (
            <div className="mt-4 flex justify-end">
              <Link
                href="/projects"
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-500 hover:underline"
              >
                <span>View all {activeProjects.length} active projects</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>

        {/* Latest Updates Feed */}
        <section className="glass-card flex flex-col justify-between rounded-[26px] p-5 shadow-sm sm:p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Activity className="h-5 w-5 text-indigo-500" aria-hidden="true" />
                <span>Latest Updates</span>
              </h2>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-emerald-500">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live Neon Feed
              </span>
            </div>

            {activities.length === 0 ? (
              <p className="mt-6 text-xs text-muted">
                No recent updates yet. Updates appear automatically when you
                analyze briefs, send links, or receive client replies.
              </p>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {activities.slice(0, 6).map((event) => {
                  const cfg = getEventIconConfig(event.eventType);
                  const Icon = cfg.icon;
                  return (
                    <li
                      key={event.id}
                      className="bg-subtle/75 flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] p-3.5"
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${cfg.tone}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[13px] font-medium leading-snug">
                            {event.title}
                          </p>
                          <span className="shrink-0 font-mono text-[10.5px] text-muted">
                            {formatRelativeTime(event.createdAtIso, renderedAtIso)}
                          </span>
                        </div>
                        {event.detail && (
                          <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
                            {event.detail}
                          </p>
                        )}
                        {event.projectId && (
                          <Link
                            href={`/projects/${event.projectId}`}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-500 hover:underline"
                          >
                            <span>Inspect project</span>
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Bento Split: Upcoming Commitments + Client Link Pulse */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="glass-card rounded-[26px] p-5 shadow-sm sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                Upcoming Commitments
              </h2>
              <p className="text-xs text-muted">
                Unblocked deliverables ready for work vs. tasks waiting on client clarity.
              </p>
            </div>
            <Link
              href="/tasks"
              className="text-xs font-semibold text-indigo-500 hover:underline"
            >
              Open To-Do Board &rarr;
            </Link>
          </div>

          {upcomingTasks.length === 0 ? (
            <p className="mt-6 text-xs text-muted">
              No pending tasks in queue. Add a project to automatically generate
              clarity-linked deliverables.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {upcomingTasks.map((task) => {
                const isBlocked = task.status === 'blocked_waiting_on_client';
                const isDone = task.status === 'done';
                const dueLabel = formatDueBadge(task.dueDateIso, renderedAtIso);
                return (
                  <li
                    key={task.id}
                    className="bg-subtle/75 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <button
                        type="button"
                        disabled={isBlocked || togglingTaskId === task.id}
                        onClick={() => handleToggleTask(task)}
                        aria-label={
                          isBlocked
                            ? `${task.title} (blocked waiting on client)`
                            : `Toggle ${task.title}`
                        }
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                          isBlocked
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-500 cursor-not-allowed'
                            : isDone
                              ? 'border-emerald-500 bg-emerald-500 text-white cursor-pointer'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-indigo-500 cursor-pointer'
                        }`}
                      >
                        {togglingTaskId === task.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : isDone ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : isBlocked ? (
                          <Clock className="h-3 w-3" aria-hidden="true" />
                        ) : null}
                      </button>

                      <div className="min-w-0">
                        <p
                          className={`text-[13.5px] font-medium ${
                            isDone ? 'text-muted line-through' : ''
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          <Link
                            href={`/projects/${task.projectId}`}
                            className="hover:text-indigo-500 hover:underline"
                          >
                            {task.projectTitle}
                          </Link>
                          {dueLabel ? ` · ${dueLabel}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          isBlocked
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        }`}
                      >
                        {isBlocked ? 'Waiting on Client' : 'Ready'}
                      </span>
                      <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-muted">
                        {task.estimatedHours}h
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Client Clarification Links Waiting */}
        <section className="glass-card flex flex-col justify-between rounded-[26px] p-5 shadow-sm sm:p-6 lg:col-span-5">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Client Links Pending Reply
            </h2>
            <p className="text-xs text-muted">
              One-time <code>/q/</code> links waiting for client confirmation.
            </p>

            {activeLinks.length === 0 ? (
              <div className="bg-subtle/60 mt-4 rounded-2xl border border-[var(--border-subtle)] p-5">
                <p className="text-xs font-medium">
                  No pending client links right now.
                </p>
                <p className="mt-1 text-[11.5px] text-muted">
                  Open any project needing clarification to generate or share a
                  one-time client portal link.
                </p>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {activeLinks.slice(0, 3).map((proj) => (
                  <li
                    key={proj.id}
                    className="bg-subtle/75 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] p-3.5"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/projects/${proj.id}`}
                        className="block truncate text-[13.5px] font-semibold hover:text-indigo-500"
                      >
                        {proj.clientName}
                      </Link>
                      <p className="truncate text-[11.5px] text-muted">
                        {proj.title} &middot; {proj.activeLinkQuestionCount} question(s)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyLink(proj.activeLinkToken!)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 font-mono text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-500/20 dark:text-indigo-300 cursor-pointer"
                    >
                      {copiedToken === proj.activeLinkToken ? (
                        <>
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          <span>/q/{proj.activeLinkToken!.slice(0, 8)}</span>
                        </>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-4 text-center">
            <div>
              <div className="text-lg font-semibold">{projects.length}</div>
              <div className="font-mono text-[10.5px] uppercase text-muted">
                Total Briefs
              </div>
            </div>
            <div>
              <div className="text-lg font-semibold text-emerald-500">
                {projects.filter((p) => p.currentVersion > 1).length}
              </div>
              <div className="font-mono text-[10.5px] uppercase text-muted">
                Revised (v2+)
              </div>
            </div>
            <div>
              <div className="text-lg font-semibold text-indigo-500">
                {doneTasksCount}
              </div>
              <div className="font-mono text-[10.5px] uppercase text-muted">
                Done Tasks
              </div>
            </div>
          </div>
        </section>
      </div>

      <NewProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onBatchComplete={(msg) => setBatchNotice(msg)}
      />
    </div>
  );
}
