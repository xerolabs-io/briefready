'use client';

import {
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns3,
  FileText,
  FolderKanban,
  ListTodo,
  Lock,
  Plus,
  Search,
  StickyNote,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type DragEvent, type FormEvent } from 'react';
import { NewTaskModal } from '@/components/tasks/NewTaskModal';
import { NotesWorkspace } from '@/components/tasks/NotesWorkspace';
import { TaskDetailDrawer } from '@/components/tasks/TaskDetailDrawer';
import { signedFetch } from '@/lib/security/signed-fetch';
import {
  computeAgencyCapacity,
  type AgencyCapacitySummary,
} from '@/lib/team/capacity';
import type { SerializedTeamMember } from '@/lib/team/members';
import type {
  NoteCategory,
  TaskPriority,
  TaskProjectOption,
  TaskStatus,
  WorkspaceNoteRow,
  WorkspaceTaskRow,
} from '@/components/tasks/types';

interface TasksWorkspaceProps {
  initialTasks: WorkspaceTaskRow[];
  initialNotes: WorkspaceNoteRow[];
  projects: TaskProjectOption[];
  teamMembers?: SerializedTeamMember[];
  weeklyCapacityHours: number;
  committedHours: number;
  renderedAtIso: string;
}

type WorkspaceView = 'list' | 'board' | 'notes';

const PRIORITY_META: Record<
  TaskPriority,
  { label: string; classes: string; rank: number }
> = {
  urgent: {
    label: 'Urgent',
    classes: 'bg-[var(--t-error-bg)] text-[var(--t-on-error-bg)]',
    rank: 0,
  },
  high: {
    label: 'High',
    classes: 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]',
    rank: 1,
  },
  normal: {
    label: 'Normal',
    classes: 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]',
    rank: 2,
  },
  low: {
    label: 'Low',
    classes:
      'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)]',
    rank: 3,
  },
};

const GROUP_META: Record<
  TaskStatus,
  {
    title: string;
    subtitle: string;
    dotClass: string;
    pillClass: string;
  }
> = {
  ready_to_start: {
    title: 'Ready to Start',
    subtitle: 'Clear scope tasks you can build immediately',
    dotClass: 'bg-[var(--t-success)]',
    pillClass: 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]',
  },
  blocked_waiting_on_client: {
    title: 'Waiting on Client',
    subtitle: 'Unlocks automatically once the client replies to your link',
    dotClass: 'bg-[var(--t-warning)]',
    pillClass: 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]',
  },
  done: {
    title: 'Completed',
    subtitle: 'Finished deliverables & verified milestones',
    dotClass: 'bg-[var(--t-accent)]',
    pillClass: 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]',
  },
};

function formatDueBadge(
  dueDateIso: string | null,
  renderedAtIso: string,
): { label: string; isOverdue: boolean } {
  if (!dueDateIso) {
    return { label: 'No due date', isOverdue: false };
  }
  const dueMs = new Date(dueDateIso).getTime();
  const refMs = new Date(renderedAtIso).getTime();
  if (Number.isNaN(dueMs)) {
    return { label: 'No due date', isOverdue: false };
  }
  const formatted = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(dueMs));

  const dayDiff = Math.floor((dueMs - refMs) / (1000 * 60 * 60 * 24));
  return {
    label: dayDiff < 0 ? `${formatted} (Late)` : formatted,
    isOverdue: dayDiff < 0,
  };
}

export function TasksWorkspace({
  initialTasks,
  initialNotes,
  projects,
  teamMembers = [],
  weeklyCapacityHours,
  committedHours,
  renderedAtIso,
}: TasksWorkspaceProps) {
  const router = useRouter();
  const [tasksList, setTasksList] = useState<WorkspaceTaskRow[]>(initialTasks);
  const [notesList, setNotesList] = useState<WorkspaceNoteRow[]>(initialNotes);
  const [actionError, setActionError] = useState<string | null>(null);

  const [view, setView] = useState<WorkspaceView>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [showCompleted, setShowCompleted] = useState(true);

  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<TaskStatus, boolean>
  >({
    ready_to_start: false,
    blocked_waiting_on_client: false,
    done: false,
  });

  const [inlineDrafts, setInlineDrafts] = useState<Record<TaskStatus, string>>({
    ready_to_start: '',
    blocked_waiting_on_client: '',
    done: '',
  });
  const [creatingInlineGroup, setCreatingInlineGroup] =
    useState<TaskStatus | null>(null);

  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskDefaultStatus, setNewTaskDefaultStatus] =
    useState<TaskStatus>('ready_to_start');

  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  const activeTask = useMemo(
    () => tasksList.find((t) => t.id === activeTaskId) ?? null,
    [tasksList, activeTaskId],
  );

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects],
  );

  const memberById = useMemo(
    () => new Map(teamMembers.map((m) => [m.id, m])),
    [teamMembers],
  );

  const teamCapacity: AgencyCapacitySummary = useMemo(
    () => computeAgencyCapacity(teamMembers, projects, tasksList),
    [teamMembers, projects, tasksList],
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasksList
      .filter((t) => {
        if (projectFilter === 'personal' && t.projectId !== null) return false;
        if (
          projectFilter !== 'all' &&
          projectFilter !== 'personal' &&
          t.projectId !== projectFilter
        ) {
          return false;
        }
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) {
          return false;
        }
        if (assigneeFilter === 'unassigned' && t.assigneeMemberId !== null) {
          return false;
        }
        if (
          assigneeFilter !== 'all' &&
          assigneeFilter !== 'unassigned' &&
          t.assigneeMemberId !== assigneeFilter
        ) {
          return false;
        }
        if (q) {
          const hay =
            `${t.title} ${t.projectTitle} ${t.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const pDiff = PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank;
        if (pDiff !== 0) return pDiff;
        return a.position - b.position;
      });
  }, [tasksList, searchQuery, projectFilter, priorityFilter, assigneeFilter]);

  const groupedTasks = useMemo(() => {
    const map: Record<TaskStatus, WorkspaceTaskRow[]> = {
      ready_to_start: [],
      blocked_waiting_on_client: [],
      done: [],
    };
    for (const t of filteredTasks) {
      map[t.status].push(t);
    }
    return map;
  }, [filteredTasks]);

  const readyAll = tasksList.filter((t) => t.status === 'ready_to_start');
  const blockedAll = tasksList.filter(
    (t) => t.status === 'blocked_waiting_on_client',
  );
  const doneAll = tasksList.filter((t) => t.status === 'done');
  const readyHours = readyAll.reduce((sum, t) => sum + t.estimatedHours, 0);
  const completionPct =
    tasksList.length > 0
      ? Math.round((doneAll.length / tasksList.length) * 100)
      : 0;
  const loadPct = Math.min(
    100,
    Math.round((committedHours / Math.max(1, weeklyCapacityHours)) * 100),
  );
  const isOverCap = committedHours > weeklyCapacityHours;

  async function handleCreateTask(input: {
    title: string;
    projectId: string | null;
    assigneeMemberId?: string | null;
    status: TaskStatus;
    priority: TaskPriority;
    estimatedHours: number;
    dueDateIso: string | null;
    notes: string | null;
  }): Promise<boolean> {
    setActionError(null);
    try {
      const res = await signedFetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(err.error || 'Could not create task.');
        return false;
      }
      const data = (await res.json()) as { task?: WorkspaceTaskRow };
      if (data.task) {
        setTasksList((prev) => [...prev, data.task!]);
        router.refresh();
        return true;
      }
      return false;
    } catch {
      setActionError('Network error while creating task.');
      return false;
    }
  }

  async function handleInlineAdd(e: FormEvent, status: TaskStatus) {
    e.preventDefault();
    const text = inlineDrafts[status].trim();
    if (text.length < 2 || creatingInlineGroup) return;

    setCreatingInlineGroup(status);
    try {
      const ok = await handleCreateTask({
        title: text,
        projectId:
          projectFilter !== 'all' && projectFilter !== 'personal'
            ? projectFilter
            : null,
        assigneeMemberId:
          assigneeFilter !== 'all' && assigneeFilter !== 'unassigned'
            ? assigneeFilter
            : null,
        status,
        priority: 'normal',
        estimatedHours: 2,
        dueDateIso: null,
        notes: null,
      });
      if (ok) {
        setInlineDrafts((prev) => ({ ...prev, [status]: '' }));
      }
    } finally {
      setCreatingInlineGroup(null);
    }
  }

  async function handlePatchTask(
    taskId: string,
    payload: Record<string, unknown>,
  ): Promise<WorkspaceTaskRow | null> {
    const previous = tasksList.find((t) => t.id === taskId) ?? null;

    // Optimistic update for snappy Notion feel
    setTasksList((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const nextProjectTitle =
          payload.projectId !== undefined
            ? payload.projectId
              ? (projectById.get(String(payload.projectId))?.title ??
                'Client Project')
              : 'Personal Workspace'
            : t.projectTitle;

        return {
          ...t,
          ...(typeof payload.title === 'string' ? { title: payload.title } : {}),
          ...(typeof payload.status === 'string'
            ? { status: payload.status as TaskStatus }
            : {}),
          ...(typeof payload.priority === 'string'
            ? { priority: payload.priority as TaskPriority }
            : {}),
          ...(typeof payload.estimatedHours === 'number'
            ? { estimatedHours: payload.estimatedHours }
            : {}),
          ...(payload.dueDateIso !== undefined
            ? {
                dueDateIso:
                  typeof payload.dueDateIso === 'string'
                    ? payload.dueDateIso
                    : null,
              }
            : {}),
          ...(payload.projectId !== undefined
            ? {
                projectId:
                  typeof payload.projectId === 'string'
                    ? payload.projectId
                    : null,
                projectTitle: nextProjectTitle,
              }
            : {}),
          ...(payload.assigneeMemberId !== undefined
            ? {
                assigneeMemberId:
                  typeof payload.assigneeMemberId === 'string'
                    ? payload.assigneeMemberId
                    : null,
              }
            : {}),
          ...(typeof payload.notes === 'string' ? { notes: payload.notes } : {}),
          ...(Array.isArray(payload.checklist)
            ? { checklist: payload.checklist }
            : {}),
        };
      }),
    );

    setActionError(null);
    try {
      const res = await signedFetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(err.error || 'Could not update task.');
        if (previous) {
          setTasksList((prev) =>
            prev.map((t) => (t.id === taskId ? previous : t)),
          );
        }
        return null;
      }

      const data = (await res.json()) as { task?: WorkspaceTaskRow };
      if (data.task) {
        setTasksList((prev) =>
          prev.map((t) => (t.id === taskId ? data.task! : t)),
        );
        router.refresh();
        return data.task;
      }
      return null;
    } catch {
      setActionError('Network error while updating task.');
      if (previous) {
        setTasksList((prev) =>
          prev.map((t) => (t.id === taskId ? previous : t)),
        );
      }
      return null;
    }
  }

  async function handleDeleteTask(taskId: string) {
    setActionError(null);
    try {
      const res = await signedFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(err.error || 'Could not delete task.');
        return;
      }
      setTasksList((prev) => prev.filter((t) => t.id !== taskId));
      setActiveTaskId((prev) => (prev === taskId ? null : prev));
      router.refresh();
    } catch {
      setActionError('Network error while deleting task.');
    }
  }

  async function handleCreateNote(input?: {
    title?: string;
    category?: NoteCategory;
    projectId?: string | null;
  }): Promise<WorkspaceNoteRow | null> {
    setActionError(null);
    try {
      const res = await signedFetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: input?.title ?? 'Untitled Note',
          category: input?.category ?? 'general',
          projectId: input?.projectId ?? null,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(err.error || 'Could not create note.');
        return null;
      }
      const data = (await res.json()) as { note?: WorkspaceNoteRow };
      if (data.note) {
        setNotesList((prev) => [data.note!, ...prev]);
        router.refresh();
        return data.note;
      }
      return null;
    } catch {
      setActionError('Network error while creating note.');
      return null;
    }
  }

  async function handlePatchNote(
    noteId: string,
    payload: Record<string, unknown>,
  ): Promise<WorkspaceNoteRow | null> {
    setActionError(null);
    try {
      const res = await signedFetch(`/api/notes/${noteId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(err.error || 'Could not save note changes.');
        return null;
      }
      const data = (await res.json()) as { note?: WorkspaceNoteRow };
      if (data.note) {
        setNotesList((prev) => {
          const next = prev.map((n) => (n.id === noteId ? data.note! : n));
          return [...next].sort((a, b) => {
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
            return (
              new Date(b.updatedAtIso).getTime() -
              new Date(a.updatedAtIso).getTime()
            );
          });
        });
        router.refresh();
        return data.note;
      }
      return null;
    } catch {
      setActionError('Network error while saving note.');
      return null;
    }
  }

  async function handleDeleteNote(noteId: string) {
    setActionError(null);
    try {
      const res = await signedFetch(`/api/notes/${noteId}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(err.error || 'Could not delete note.');
        return;
      }
      setNotesList((prev) => prev.filter((n) => n.id !== noteId));
      router.refresh();
    } catch {
      setActionError('Network error while deleting note.');
    }
  }

  function handleDropOnColumn(e: DragEvent<HTMLElement>, target: TaskStatus) {
    e.preventDefault();
    setDragOverColumn(null);
    if (!draggingTaskId) return;
    const dragged = tasksList.find((t) => t.id === draggingTaskId);
    setDraggingTaskId(null);
    if (dragged && dragged.status !== target) {
      void handlePatchTask(dragged.id, { status: target });
    }
  }

  const visibleListStatuses: TaskStatus[] = showCompleted
    ? ['ready_to_start', 'blocked_waiting_on_client', 'done']
    : ['ready_to_start', 'blocked_waiting_on_client'];

  return (
    <div className="home-enter space-y-5">
      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-[13.5px] font-medium text-rose-700 dark:text-rose-300"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="cursor-pointer underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Header & Weekly Commitment Snapshot */}
      <section className="flex flex-col gap-6 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-col gap-2">
            <h1 className="home-font-display text-[28px] leading-[1.15] font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] sm:text-[32px]">
              To-Do &amp; Workspace Notes
            </h1>
            <p className="max-w-2xl text-[15px] leading-[1.6] text-[var(--t-text-secondary)] text-pretty">
              Organize buildable client tasks, monitor items waiting on client
              clarification, and keep structured workspace notes in one place.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setNewTaskDefaultStatus('ready_to_start');
                setNewTaskOpen(true);
              }}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[14px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>New Task</span>
            </button>
          </div>
        </div>

        {/* 4 Neutral Metric Cards */}
        <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex h-full flex-col justify-between gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5">
            <p className="text-[13px] font-medium text-[var(--t-text-secondary)]">
              Ready to Start
            </p>
            <div className="flex items-baseline gap-2">
              <span className="home-font-display text-[26px] leading-none font-semibold tracking-[-0.02em] text-[var(--t-text-strong)] tabular-nums">
                {readyAll.length}
              </span>
              <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                task{readyAll.length === 1 ? '' : 's'} &middot; {readyHours}h
              </span>
            </div>
          </div>

          <div className="flex h-full flex-col justify-between gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5">
            <p className="text-[13px] font-medium text-[var(--t-text-secondary)]">
              Waiting on Client
            </p>
            <div className="flex items-baseline gap-2">
              <span className="home-font-display text-[26px] leading-none font-semibold tracking-[-0.02em] text-[var(--t-text-strong)] tabular-nums">
                {blockedAll.length}
              </span>
              <span className="home-font-mono text-[12px] text-[var(--t-text-muted)]">
                auto-unblock on reply
              </span>
            </div>
          </div>

          <div className="flex h-full flex-col justify-between gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5">
            <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--t-text-secondary)]">
              <span>Completion</span>
              <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                {completionPct}%
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="home-font-display text-[26px] leading-none font-semibold tracking-[-0.02em] text-[var(--t-text-strong)] tabular-nums">
                  {doneAll.length}
                </span>
                <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                  / {tasksList.length} done
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--t-surface-high)]">
                <div
                  className="h-full rounded-full bg-[var(--t-success)] transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
          </div>

          <div
            className={`flex h-full flex-col justify-between gap-2 rounded-xl border bg-[var(--t-surface-low)] p-5 ${
              isOverCap
                ? 'border-[var(--t-error)]'
                : 'border-[var(--t-hairline)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--t-text-secondary)]">
              <span>Weekly Committed</span>
              <span
                className={`home-font-mono text-[12px] tabular-nums ${
                  isOverCap ? 'text-[var(--t-error)]' : 'text-[var(--t-success)]'
                }`}
              >
                {loadPct}%
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`home-font-display text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums ${
                    isOverCap
                      ? 'text-[var(--t-error)]'
                      : 'text-[var(--t-text-strong)]'
                  }`}
                >
                  {committedHours}h
                </span>
                <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                  / {weeklyCapacityHours}h cap
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--t-surface-high)]">
                <div
                  className={`h-full rounded-full transition-[width,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isOverCap ? 'bg-[var(--t-error)]' : 'bg-[var(--t-accent)]'
                  }`}
                  style={{ width: `${loadPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* View Switcher & Filter Toolbar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-4 py-3.5 shadow-[var(--t-shadow-card)] sm:px-6">
        <div
          role="tablist"
          aria-label="Workspace view"
          className="inline-flex items-center gap-1 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'list'}
            onClick={() => setView('list')}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1 text-[13px] font-medium transition-colors ${
              view === 'list'
                ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
            }`}
          >
            <ListTodo className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>List</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={view === 'board'}
            onClick={() => setView('board')}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1 text-[13px] font-medium transition-colors ${
              view === 'board'
                ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
            }`}
          >
            <Columns3 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Board</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={view === 'notes'}
            onClick={() => setView('notes')}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1 text-[13px] font-medium transition-colors ${
              view === 'notes'
                ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
            }`}
          >
            <StickyNote className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Notes</span>
            <span className="home-font-mono rounded-md bg-[var(--t-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-accent-soft)] tabular-nums">
              {notesList.length}
            </span>
          </button>
        </div>

        {view !== 'notes' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--t-text-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search tasks"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks"
                className="min-h-10 w-48 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] pr-3.5 pl-9 text-[13px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:border-[var(--t-accent)] focus:outline-none sm:w-56"
              />
            </div>

            <select
              value={projectFilter}
              aria-label="Filter tasks by project"
              onChange={(e) => setProjectFilter(e.target.value)}
              className="min-h-10 max-w-[190px] rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 text-[13px] text-[var(--t-text-strong)]"
            >
              <option value="all">All Projects</option>
              <option value="personal">Personal Workspace</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              aria-label="Filter tasks by priority"
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="min-h-10 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 text-[13px] text-[var(--t-text-strong)]"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>

            {teamMembers.length > 0 && (
              <select
                value={assigneeFilter}
                aria-label="Filter tasks by assignee"
                onChange={(e) => setAssigneeFilter(e.target.value)}
                className="min-h-10 max-w-[180px] rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 text-[13px] text-[var(--t-text-strong)]"
              >
                <option value="all">All Assignees</option>
                <option value="unassigned">Unassigned</option>
                {teamMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.displayName}
                  </option>
                ))}
              </select>
            )}

            {view === 'list' && (
              <button
                type="button"
                aria-pressed={showCompleted}
                onClick={() => setShowCompleted((p) => !p)}
                className={`min-h-10 cursor-pointer rounded-xl border px-3.5 text-[13px] font-medium transition-colors ${
                  showCompleted
                    ? 'border-[var(--t-accent)] bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]'
                    : 'border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)]'
                }`}
              >
                {showCompleted ? 'Showing Done' : 'Show Done'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* VIEW 1: Notion Grouped List View */}
      {view === 'list' && (
        <div className="space-y-4">
          {visibleListStatuses.map((statusKey) => {
            const meta = GROUP_META[statusKey];
            const items = groupedTasks[statusKey];
            const isCollapsed = collapsedGroups[statusKey];
            const groupHours = items.reduce((s, t) => s + t.estimatedHours, 0);

            return (
              <section
                key={statusKey}
                className="overflow-hidden rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] shadow-[var(--t-shadow-card)]"
              >
                {/* Section Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--t-hairline)] px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({
                          ...prev,
                          [statusKey]: !prev[statusKey],
                        }))
                      }
                      aria-expanded={!isCollapsed}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[var(--t-text-muted)] transition-colors hover:bg-[var(--t-surface-low)] hover:text-[var(--t-text-strong)]"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </button>

                    <span
                      className={`home-font-mono inline-flex items-center gap-2 rounded-md px-2.5 py-0.5 text-[12px] font-medium ${meta.pillClass}`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                      />
                      {meta.title}
                    </span>

                    <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                      {items.length} &middot; {groupHours}h
                    </span>

                    <span className="hidden text-[13px] text-[var(--t-text-secondary)] lg:inline">
                      {meta.subtitle}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setNewTaskDefaultStatus(statusKey);
                      setNewTaskOpen(true);
                    }}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1 text-[12px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Add Task</span>
                  </button>
                </div>

                {!isCollapsed && (
                  <>
                    {/* Desktop Column Headers */}
                    {items.length > 0 && (
                      <div className="home-font-mono hidden border-b border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-6 py-2.5 text-[12px] font-medium text-[var(--t-text-muted)] md:grid md:grid-cols-[minmax(0,1fr)_185px_105px_115px_72px_92px] md:gap-4">
                        <span>Task &amp; Checklist</span>
                        <span>Project</span>
                        <span>Priority</span>
                        <span>Due Date</span>
                        <span>Effort</span>
                        <span className="text-right">Details</span>
                      </div>
                    )}

                    {/* Rows */}
                    {items.length === 0 ? (
                      <div className="px-6 py-6 text-[13px] text-[var(--t-text-muted)]">
                        No tasks in {meta.title.toLowerCase()} matching your
                        current filters.
                      </div>
                    ) : (
                      <ul className="divide-y divide-[var(--t-hairline)]">
                        {items.map((task) => {
                          const isDone = task.status === 'done';
                          const isBlocked =
                            task.status === 'blocked_waiting_on_client';
                          const due = formatDueBadge(
                            task.dueDateIso,
                            renderedAtIso,
                          );
                          const prio = PRIORITY_META[task.priority];
                          const checkDone = task.checklist.filter(
                            (c) => c.done,
                          ).length;
                          const checkTotal = task.checklist.length;
                          const projInfo = task.projectId
                            ? projectById.get(task.projectId)
                            : undefined;
                          const assignee = task.assigneeMemberId
                            ? memberById.get(task.assigneeMemberId)
                            : undefined;

                          return (
                            <li
                              key={task.id}
                              className="group flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--t-surface-low)] md:grid md:grid-cols-[minmax(0,1fr)_185px_105px_115px_72px_92px] md:items-center md:gap-4 md:px-6"
                            >
                              {/* Task Name + Quick Toggle + Note Indicators */}
                              <div className="flex min-w-0 items-start gap-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handlePatchTask(task.id, {
                                      status: isDone
                                        ? 'ready_to_start'
                                        : 'done',
                                    })
                                  }
                                  aria-label={
                                    isDone
                                      ? `Reopen ${task.title}`
                                      : `Mark ${task.title} done`
                                  }
                                  title={
                                    isDone
                                      ? 'Mark as Ready to Start'
                                      : 'Mark as Done'
                                  }
                                  className={`mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                                    isDone
                                      ? 'border-[var(--t-accent)] bg-[var(--t-accent)] text-[var(--t-on-accent)]'
                                      : isBlocked
                                        ? 'border-[var(--t-warning)]/50 bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)] hover:border-[var(--t-accent)]'
                                        : 'border-[var(--t-control-border)] bg-[var(--t-surface-card)] hover:border-[var(--t-accent)]'
                                  }`}
                                >
                                  {isDone ? (
                                    <Check
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2}
                                      aria-hidden="true"
                                    />
                                  ) : isBlocked ? (
                                    <Lock
                                      className="h-2.5 w-2.5"
                                      strokeWidth={1.5}
                                      aria-hidden="true"
                                    />
                                  ) : null}
                                </button>

                                <div className="min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={() => setActiveTaskId(task.id)}
                                    className={`cursor-pointer text-left text-[15px] font-medium leading-[1.45] transition-colors hover:text-[var(--t-accent)] ${
                                      isDone
                                        ? 'text-[var(--t-text-muted)] line-through'
                                        : 'text-[var(--t-text-strong)]'
                                    }`}
                                  >
                                    {task.title}
                                  </button>

                                  {(checkTotal > 0 ||
                                    task.notes.trim() ||
                                    assignee) && (
                                    <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[12px] text-[var(--t-text-muted)]">
                                      {assignee && (
                                        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--t-text-secondary)]">
                                          <UserCheck
                                            className="h-3 w-3 text-[var(--t-accent)]"
                                            strokeWidth={1.5}
                                            aria-hidden="true"
                                          />
                                          <span className="max-w-[140px] truncate">
                                            {assignee.displayName}
                                          </span>
                                        </span>
                                      )}
                                      {checkTotal > 0 && (
                                        <span className="home-font-mono inline-flex items-center gap-1 tabular-nums">
                                          <CheckSquare
                                            className="h-3 w-3 text-[var(--t-accent)]"
                                            strokeWidth={1.5}
                                            aria-hidden="true"
                                          />
                                          {checkDone}/{checkTotal}
                                        </span>
                                      )}
                                      {task.notes.trim() && (
                                        <span className="inline-flex items-center gap-1">
                                          <FileText
                                            className="h-3 w-3 text-[var(--t-text-muted)]"
                                            strokeWidth={1.5}
                                            aria-hidden="true"
                                          />
                                          <span className="max-w-[260px] truncate">
                                            {task.notes.trim()}
                                          </span>
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Project Cell */}
                              <div className="flex flex-wrap items-center gap-1.5 pl-8 md:pl-0">
                                {task.projectId ? (
                                  <Link
                                    href={`/projects/${task.projectId}`}
                                    className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
                                  >
                                    <FolderKanban
                                      className="h-3 w-3 shrink-0 text-[var(--t-accent)]"
                                      strokeWidth={1.5}
                                      aria-hidden="true"
                                    />
                                    <span className="truncate">
                                      {task.projectTitle}
                                    </span>
                                  </Link>
                                ) : (
                                  <span className="inline-flex items-center rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] text-[var(--t-text-muted)]">
                                    Personal
                                  </span>
                                )}
                                {isBlocked && projInfo?.activeLinkToken && (
                                  <Link
                                    href={`/q/${projInfo.activeLinkToken}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[12px] font-medium text-[var(--t-warning)] hover:underline"
                                  >
                                    Client link
                                  </Link>
                                )}
                              </div>

                              {/* Priority Pill (Click to Cycle) */}
                              <div className="pl-8 md:pl-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const order: TaskPriority[] = [
                                      'normal',
                                      'high',
                                      'urgent',
                                      'low',
                                    ];
                                    const next =
                                      order[
                                        (order.indexOf(task.priority) + 1) %
                                          order.length
                                      ];
                                    void handlePatchTask(task.id, {
                                      priority: next,
                                    });
                                  }}
                                  title="Click to cycle priority"
                                  className={`home-font-mono cursor-pointer rounded-md px-2.5 py-0.5 text-[12px] font-medium transition-opacity hover:opacity-85 ${prio.classes}`}
                                >
                                  {prio.label}
                                </button>
                              </div>

                              {/* Due Date */}
                              <div className="pl-8 md:pl-0">
                                <span
                                  className={`home-font-mono inline-flex items-center gap-1 text-[12px] tabular-nums ${
                                    due.isOverdue && !isDone
                                      ? 'font-semibold text-[var(--t-error)]'
                                      : 'text-[var(--t-text-muted)]'
                                  }`}
                                >
                                  <Calendar
                                    className="h-3 w-3 shrink-0"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                  />
                                  <span>{due.label}</span>
                                </span>
                              </div>

                              {/* Effort */}
                              <div className="home-font-mono pl-8 text-[12px] text-[var(--t-text-muted)] tabular-nums md:pl-0">
                                {task.estimatedHours}h
                              </div>

                              {/* Open Side-Peek */}
                              <div className="flex justify-end pl-8 md:pl-0">
                                <button
                                  type="button"
                                  onClick={() => setActiveTaskId(task.id)}
                                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-text-secondary)] transition-colors hover:border-[var(--t-control-border)] hover:text-[var(--t-text-strong)]"
                                >
                                  <FileText
                                    className="h-3 w-3"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                  />
                                  <span>Open</span>
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {/* Inline Quick Add inside Ready/Blocked groups */}
                    {statusKey !== 'done' && (
                      <form
                        onSubmit={(e) => void handleInlineAdd(e, statusKey)}
                        className="flex items-center gap-2.5 border-t border-[var(--t-hairline)] bg-[var(--t-surface-low)]/60 px-5 py-2.5 sm:px-6"
                      >
                        <Plus
                          className="h-4 w-4 shrink-0 text-[var(--t-text-muted)]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={inlineDrafts[statusKey]}
                          disabled={creatingInlineGroup === statusKey}
                          onChange={(e) =>
                            setInlineDrafts((prev) => ({
                              ...prev,
                              [statusKey]: e.target.value,
                            }))
                          }
                          placeholder={`Quick add to ${meta.title} and press Enter`}
                          className="flex-1 border-0 bg-transparent py-1 text-[13px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:outline-none"
                        />
                        {inlineDrafts[statusKey].trim().length >= 2 && (
                          <button
                            type="submit"
                            disabled={creatingInlineGroup === statusKey}
                            className="cursor-pointer rounded-lg bg-[var(--t-primary)] px-3 py-1 text-[12px] font-medium text-[var(--t-on-primary)]"
                          >
                            Add
                          </button>
                        )}
                      </form>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* VIEW 2: 3-Column Bento Kanban Board */}
      {view === 'board' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 sm:gap-5">
          {(['ready_to_start', 'blocked_waiting_on_client', 'done'] as TaskStatus[]).map(
            (colStatus) => {
              const meta = GROUP_META[colStatus];
              const colTasks = groupedTasks[colStatus];
              const isDropTarget = dragOverColumn === colStatus;

              return (
                <section
                  key={colStatus}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverColumn(colStatus);
                  }}
                  onDragLeave={() => setDragOverColumn(null)}
                  onDrop={(e) => handleDropOnColumn(e, colStatus)}
                  className={`flex flex-col justify-between rounded-2xl border bg-[var(--t-surface-card)] p-4 shadow-[var(--t-shadow-card)] transition-colors sm:p-5 ${
                    isDropTarget
                      ? 'border-[var(--t-accent)] ring-2 ring-[var(--t-accent)]/20'
                      : 'border-[var(--t-hairline)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--t-hairline)] pb-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`home-font-mono inline-flex items-center gap-2 rounded-md px-2.5 py-0.5 text-[12px] font-medium ${meta.pillClass}`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                          />
                          {meta.title}
                        </span>
                        <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                          {colTasks.length}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setNewTaskDefaultStatus(colStatus);
                          setNewTaskOpen(true);
                        }}
                        aria-label={`Add task to ${meta.title}`}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)] transition-colors hover:border-[var(--t-control-border)] hover:text-[var(--t-text-strong)]"
                      >
                        <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-4 space-y-3">
                      {colTasks.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-8 text-center text-[13px] text-[var(--t-text-muted)]">
                          Drag a task here or click + to add one.
                        </div>
                      ) : (
                        colTasks.map((task) => {
                          const prio = PRIORITY_META[task.priority];
                          const due = formatDueBadge(
                            task.dueDateIso,
                            renderedAtIso,
                          );
                          const checkTotal = task.checklist.length;
                          const checkDone = task.checklist.filter(
                            (c) => c.done,
                          ).length;
                          const checkPct =
                            checkTotal > 0
                              ? Math.round((checkDone / checkTotal) * 100)
                              : 0;
                          const isDone = task.status === 'done';
                          const assignee = task.assigneeMemberId
                            ? memberById.get(task.assigneeMemberId)
                            : undefined;

                          return (
                            <article
                              key={task.id}
                              draggable
                              onDragStart={() => setDraggingTaskId(task.id)}
                              onDragEnd={() => {
                                setDraggingTaskId(null);
                                setDragOverColumn(null);
                              }}
                              onClick={() => setActiveTaskId(task.id)}
                              className="group cursor-pointer rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 transition-colors hover:border-[var(--t-accent)]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`home-font-mono rounded-md px-2 py-0.5 text-[11px] font-medium ${prio.classes}`}
                                >
                                  {prio.label}
                                </span>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handlePatchTask(task.id, {
                                      status: isDone
                                        ? 'ready_to_start'
                                        : 'done',
                                    });
                                  }}
                                  aria-label={
                                    isDone ? 'Reopen task' : 'Complete task'
                                  }
                                  className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                                    isDone
                                      ? 'border-[var(--t-accent)] bg-[var(--t-accent)] text-[var(--t-on-accent)]'
                                      : 'border-[var(--t-control-border)] bg-[var(--t-surface-card)] text-[var(--t-text-muted)] hover:border-[var(--t-accent)] hover:text-[var(--t-accent)]'
                                  }`}
                                >
                                  {isDone ? (
                                    <Check
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2}
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <CheckCircle2
                                      className="h-3.5 w-3.5"
                                      strokeWidth={1.5}
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              </div>

                              <h3
                                className={`mt-2.5 text-[15px] font-semibold leading-[1.4] ${
                                  isDone
                                    ? 'text-[var(--t-text-muted)] line-through'
                                    : 'text-[var(--t-text-strong)]'
                                }`}
                              >
                                {task.title}
                              </h3>

                              {task.notes.trim() && (
                                <p className="mt-1.5 line-clamp-2 text-[13px] leading-[1.55] text-[var(--t-text-secondary)]">
                                  {task.notes.trim()}
                                </p>
                              )}

                              {checkTotal > 0 && (
                                <div className="mt-3">
                                  <div className="flex items-center justify-between text-[12px] text-[var(--t-text-muted)]">
                                    <span>Progress</span>
                                    <span className="home-font-mono tabular-nums">
                                      {checkDone}/{checkTotal} ({checkPct}%)
                                    </span>
                                  </div>
                                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--t-surface-high)]">
                                    <div
                                      className="h-full rounded-full bg-[var(--t-accent)] transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                      style={{ width: `${checkPct}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--t-hairline)] pt-3 text-[12px] text-[var(--t-text-muted)]">
                                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                  <span className="max-w-[140px] truncate font-medium text-[var(--t-text-strong)]">
                                    {task.projectTitle}
                                  </span>
                                  {assignee && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--t-text-secondary)]">
                                      <UserCheck
                                        className="h-3 w-3 text-[var(--t-accent)]"
                                        strokeWidth={1.5}
                                        aria-hidden="true"
                                      />
                                      <span className="max-w-[90px] truncate">
                                        {assignee.displayName}
                                      </span>
                                    </span>
                                  )}
                                </div>

                                <div className="home-font-mono flex items-center gap-2 tabular-nums">
                                  {task.dueDateIso && (
                                    <span
                                      className={
                                        due.isOverdue && !isDone
                                          ? 'font-semibold text-[var(--t-error)]'
                                          : ''
                                      }
                                    >
                                      {due.label}
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2 py-0.5">
                                    <Clock
                                      className="h-3 w-3"
                                      strokeWidth={1.5}
                                      aria-hidden="true"
                                    />
                                    {task.estimatedHours}h
                                  </span>
                                </div>
                              </div>
                            </article>
                          );
                        })
                      )}
                    </div>
                  </div>
                </section>
              );
            },
          )}
        </div>
      )}

      {/* VIEW 3: Notion-Style Pages & Notes Workspace */}
      {view === 'notes' && (
        <NotesWorkspace
          notes={notesList}
          projects={projects}
          onCreateNote={handleCreateNote}
          onPatchNote={handlePatchNote}
          onDeleteNote={handleDeleteNote}
        />
      )}

      {/* Notion Right Side-Peek Task Note Drawer */}
      {activeTask && (
        <TaskDetailDrawer
          key={activeTask.id}
          task={activeTask}
          projects={projects}
          teamMembers={teamMembers}
          teamCapacity={teamCapacity}
          onClose={() => setActiveTaskId(null)}
          onPatchTask={handlePatchTask}
          onDeleteTask={handleDeleteTask}
        />
      )}

      {/* Create Task Modal */}
      {newTaskOpen && (
        <NewTaskModal
          key={newTaskDefaultStatus}
          open
          defaultStatus={newTaskDefaultStatus}
          projects={projects}
          teamMembers={teamMembers}
          teamCapacity={teamCapacity}
          onClose={() => setNewTaskOpen(false)}
          onCreate={handleCreateTask}
        />
      )}
    </div>
  );
}
