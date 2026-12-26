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
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type DragEvent, type FormEvent } from 'react';
import { NewTaskModal } from '@/components/tasks/NewTaskModal';
import { NotesWorkspace } from '@/components/tasks/NotesWorkspace';
import { TaskDetailDrawer } from '@/components/tasks/TaskDetailDrawer';
import { signedFetch } from '@/lib/security/signed-fetch';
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
    classes: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    rank: 0,
  },
  high: {
    label: 'High',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    rank: 1,
  },
  normal: {
    label: 'Normal',
    classes: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    rank: 2,
  },
  low: {
    label: 'Low',
    classes: 'bg-zinc-500/12 text-muted',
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
    dotClass: 'bg-emerald-500',
    pillClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  },
  blocked_waiting_on_client: {
    title: 'Waiting on Client',
    subtitle: 'Unlocks automatically once the client replies to your link',
    dotClass: 'bg-amber-500',
    pillClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
  },
  done: {
    title: 'Completed',
    subtitle: 'Finished deliverables & verified milestones',
    dotClass: 'bg-indigo-500',
    pillClass: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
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
  weeklyCapacityHours,
  committedHours,
  renderedAtIso,
}: TasksWorkspaceProps) {
  const [tasksList, setTasksList] = useState<WorkspaceTaskRow[]>(initialTasks);
  const [notesList, setNotesList] = useState<WorkspaceNoteRow[]>(initialNotes);

  const [view, setView] = useState<WorkspaceView>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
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
  }, [tasksList, searchQuery, projectFilter, priorityFilter]);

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
    status: TaskStatus;
    priority: TaskPriority;
    estimatedHours: number;
    dueDateIso: string | null;
    notes: string | null;
  }): Promise<boolean> {
    const res = await signedFetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    if (!res.ok) return false;
    const data = (await res.json()) as { task?: WorkspaceTaskRow };
    if (data.task) {
      setTasksList((prev) => [...prev, data.task!]);
      return true;
    }
    return false;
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
          ...(typeof payload.notes === 'string' ? { notes: payload.notes } : {}),
          ...(Array.isArray(payload.checklist)
            ? { checklist: payload.checklist }
            : {}),
        };
      }),
    );

    const res = await signedFetch(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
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
      return data.task;
    }
    return null;
  }

  async function handleDeleteTask(taskId: string) {
    const res = await signedFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
    if (res.ok) {
      setTasksList((prev) => prev.filter((t) => t.id !== taskId));
      setActiveTaskId((prev) => (prev === taskId ? null : prev));
    }
  }

  async function handleCreateNote(input?: {
    title?: string;
    category?: NoteCategory;
    projectId?: string | null;
  }): Promise<WorkspaceNoteRow | null> {
    const res = await signedFetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input?.title ?? 'Untitled Note',
        category: input?.category ?? 'general',
        projectId: input?.projectId ?? null,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { note?: WorkspaceNoteRow };
    if (data.note) {
      setNotesList((prev) => [data.note!, ...prev]);
      return data.note;
    }
    return null;
  }

  async function handlePatchNote(
    noteId: string,
    payload: Record<string, unknown>,
  ): Promise<WorkspaceNoteRow | null> {
    const res = await signedFetch(`/api/notes/${noteId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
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
      return data.note;
    }
    return null;
  }

  async function handleDeleteNote(noteId: string) {
    const res = await signedFetch(`/api/notes/${noteId}`, { method: 'DELETE' });
    if (res.ok) {
      setNotesList((prev) => prev.filter((n) => n.id !== noteId));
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
    <div className="space-y-4 sm:space-y-5">
      {/* Top Notion-Style Header & Weekly Commitment Snapshot */}
      <section className="bento-card rounded-[28px] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
              Execution &amp; Notes
            </span>
            <h1 className="mt-1.5 text-[28px] font-semibold tracking-tight sm:text-[34px]">
              To-Do &amp; Workspace Notes
            </h1>
            <p className="mt-1.5 max-w-2xl text-[14.5px] leading-relaxed text-muted">
              Organize buildable client tasks, monitor items waiting on client
              clarification, and keep structured Notion-style notes in one
              place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setNewTaskDefaultStatus('ready_to_start');
                setNewTaskOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Task</span>
            </button>
          </div>
        </div>

        {/* 4 Spacious Metric Cards */}
        <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="bg-subtle/70 rounded-[20px] border border-[var(--border-subtle)] p-4">
            <p className="text-[12.5px] font-medium text-muted">
              Ready to Start
            </p>
            <p className="mt-1.5 text-[22px] font-semibold tracking-tight">
              {readyAll.length}{' '}
              <span className="text-[13.5px] font-normal text-muted">
                task{readyAll.length === 1 ? '' : 's'} &middot; {readyHours}h
              </span>
            </p>
          </div>

          <div className="bg-subtle/70 rounded-[20px] border border-[var(--border-subtle)] p-4">
            <p className="text-[12.5px] font-medium text-muted">
              Waiting on Client
            </p>
            <p className="mt-1.5 text-[22px] font-semibold tracking-tight">
              {blockedAll.length}{' '}
              <span className="text-[13.5px] font-normal text-muted">
                auto-unblock on reply
              </span>
            </p>
          </div>

          <div className="bg-subtle/70 rounded-[20px] border border-[var(--border-subtle)] p-4">
            <div className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-muted">
              <span>Completion</span>
              <span className="font-mono">{completionPct}%</span>
            </div>
            <p className="mt-1.5 text-[22px] font-semibold tracking-tight">
              {doneAll.length}
              <span className="text-[14px] font-normal text-muted">
                {' '}
                / {tasksList.length} done
              </span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>

          <div className="bg-subtle/70 rounded-[20px] border border-[var(--border-subtle)] p-4">
            <div className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-muted">
              <span>Weekly Committed</span>
              <span
                className={`font-mono ${
                  isOverCap
                    ? 'text-rose-500'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {loadPct}%
              </span>
            </div>
            <p className="mt-1.5 text-[22px] font-semibold tracking-tight">
              {committedHours}h
              <span className="text-[14px] font-normal text-muted">
                {' '}
                / {weeklyCapacityHours}h cap
              </span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isOverCap ? 'bg-rose-500' : 'bg-indigo-500'
                }`}
                style={{ width: `${loadPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Notion-Style View Switcher & Filter Toolbar */}
      <section className="bento-card flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-3.5 sm:px-6">
        <div
          role="tablist"
          aria-label="Workspace view"
          className="bg-subtle inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'list'}
            onClick={() => setView('list')}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13.5px] font-medium transition cursor-pointer ${
              view === 'list'
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] shadow-sm'
                : 'text-muted hover:text-[var(--text-main)]'
            }`}
          >
            <ListTodo className="h-4 w-4" aria-hidden="true" />
            <span>List</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={view === 'board'}
            onClick={() => setView('board')}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13.5px] font-medium transition cursor-pointer ${
              view === 'board'
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] shadow-sm'
                : 'text-muted hover:text-[var(--text-main)]'
            }`}
          >
            <Columns3 className="h-4 w-4" aria-hidden="true" />
            <span>Board</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={view === 'notes'}
            onClick={() => setView('notes')}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13.5px] font-medium transition cursor-pointer ${
              view === 'notes'
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] shadow-sm'
                : 'text-muted hover:text-[var(--text-main)]'
            }`}
          >
            <StickyNote className="h-4 w-4" aria-hidden="true" />
            <span>Notes</span>
            <span className="rounded-full bg-indigo-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
              {notesList.length}
            </span>
          </button>
        </div>

        {view !== 'notes' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks or notes…"
                className="bg-subtle w-48 rounded-full border border-[var(--border-subtle)] py-1.5 pr-3.5 pl-9 text-[13px] placeholder:text-muted focus:border-indigo-500/50 focus:outline-none sm:w-56"
              />
            </div>

            <select
              value={projectFilter}
              aria-label="Filter tasks by project"
              onChange={(e) => setProjectFilter(e.target.value)}
              className="bg-subtle max-w-[190px] rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-[13px]"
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
              className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-[13px]"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>

            {view === 'list' && (
              <button
                type="button"
                onClick={() => setShowCompleted((p) => !p)}
                className={`rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                  showCompleted
                    ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                    : 'border-[var(--border-subtle)] text-muted'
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
                className="bento-card overflow-hidden rounded-[26px]"
              >
                {/* Section Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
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
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-main)] cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>

                    <span
                      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12.5px] font-semibold ${meta.pillClass}`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                      />
                      {meta.title}
                    </span>

                    <span className="font-mono text-[12.5px] text-muted">
                      {items.length} &middot; {groupHours}h
                    </span>

                    <span className="hidden text-[13px] text-muted lg:inline">
                      {meta.subtitle}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setNewTaskDefaultStatus(statusKey);
                      setNewTaskOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[12.5px] font-medium text-muted transition hover:border-indigo-500/40 hover:text-[var(--text-main)] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Task</span>
                  </button>
                </div>

                {!isCollapsed && (
                  <>
                    {/* Desktop Column Headers */}
                    {items.length > 0 && (
                      <div className="hidden border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 px-6 py-2.5 text-[11.5px] font-semibold uppercase tracking-wider text-muted md:grid md:grid-cols-[minmax(0,1fr)_185px_105px_115px_72px_92px] md:gap-4">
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
                      <div className="px-6 py-6 text-[13.5px] text-muted">
                        No tasks in {meta.title.toLowerCase()} matching your
                        current filters.
                      </div>
                    ) : (
                      <ul className="divide-y divide-[var(--border-subtle)]">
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

                          return (
                            <li
                              key={task.id}
                              className="group flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--bg-subtle)]/65 md:grid md:grid-cols-[minmax(0,1fr)_185px_105px_115px_72px_92px] md:items-center md:gap-4 md:px-6"
                            >
                              {/* Task Name + Quick Toggle + Notion Note Indicators */}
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
                                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition cursor-pointer ${
                                    isDone
                                      ? 'border-emerald-500 bg-emerald-500 text-white'
                                      : isBlocked
                                        ? 'border-amber-500/70 bg-amber-500/10 text-amber-500 hover:border-emerald-500'
                                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-indigo-500'
                                  }`}
                                >
                                  {isDone ? (
                                    <Check
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                  ) : isBlocked ? (
                                    <Lock
                                      className="h-2.5 w-2.5"
                                      aria-hidden="true"
                                    />
                                  ) : null}
                                </button>

                                <div className="min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={() => setActiveTaskId(task.id)}
                                    className={`text-left text-[15px] font-medium leading-snug transition hover:text-indigo-500 cursor-pointer ${
                                      isDone ? 'text-muted line-through' : ''
                                    }`}
                                  >
                                    {task.title}
                                  </button>

                                  {(checkTotal > 0 || task.notes.trim()) && (
                                    <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[12px] text-muted">
                                      {checkTotal > 0 && (
                                        <span className="inline-flex items-center gap-1 font-mono">
                                          <CheckSquare
                                            className="h-3 w-3 text-indigo-500"
                                            aria-hidden="true"
                                          />
                                          {checkDone}/{checkTotal}
                                        </span>
                                      )}
                                      {task.notes.trim() && (
                                        <span className="inline-flex items-center gap-1">
                                          <FileText
                                            className="h-3 w-3 text-muted"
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
                                    className="bg-subtle inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[12px] font-medium transition hover:border-indigo-500/40"
                                  >
                                    <FolderKanban
                                      className="h-3 w-3 shrink-0 text-indigo-500"
                                      aria-hidden="true"
                                    />
                                    <span className="truncate">
                                      {task.projectTitle}
                                    </span>
                                  </Link>
                                ) : (
                                  <span className="bg-subtle inline-flex items-center rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[12px] text-muted">
                                    Personal
                                  </span>
                                )}
                                {isBlocked && projInfo?.activeLinkToken && (
                                  <Link
                                    href={`/q/${projInfo.activeLinkToken}`}
                                    target="_blank"
                                    className="text-[11px] font-medium text-amber-600 hover:underline dark:text-amber-300"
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
                                  className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition hover:opacity-85 cursor-pointer ${prio.classes}`}
                                >
                                  {prio.label}
                                </button>
                              </div>

                              {/* Due Date */}
                              <div className="pl-8 md:pl-0">
                                <span
                                  className={`inline-flex items-center gap-1 text-[12.5px] ${
                                    due.isOverdue && !isDone
                                      ? 'font-semibold text-rose-500'
                                      : 'text-muted'
                                  }`}
                                >
                                  <Calendar
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>{due.label}</span>
                                </span>
                              </div>

                              {/* Effort */}
                              <div className="pl-8 font-mono text-[12.5px] text-muted md:pl-0">
                                {task.estimatedHours}h
                              </div>

                              {/* Open Notion Side-Peek */}
                              <div className="flex justify-end pl-8 md:pl-0">
                                <button
                                  type="button"
                                  onClick={() => setActiveTaskId(task.id)}
                                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[12px] font-medium text-muted transition hover:border-indigo-500/40 hover:text-[var(--text-main)] cursor-pointer"
                                >
                                  <FileText
                                    className="h-3 w-3"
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

                    {/* Notion-Style Inline Quick Add inside Ready/Blocked groups */}
                    {statusKey !== 'done' && (
                      <form
                        onSubmit={(e) => void handleInlineAdd(e, statusKey)}
                        className="flex items-center gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/30 px-5 py-2.5 sm:px-6"
                      >
                        <Plus
                          className="h-4 w-4 shrink-0 text-muted"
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
                          placeholder={`Quick add to ${meta.title} and press Enter…`}
                          className="flex-1 border-0 bg-transparent py-1 text-[13.5px] text-[var(--text-main)] placeholder:text-muted focus:outline-none"
                        />
                        {inlineDrafts[statusKey].trim().length >= 2 && (
                          <button
                            type="submit"
                            disabled={creatingInlineGroup === statusKey}
                            className="rounded-full bg-[#18181b] px-3 py-1 text-[12px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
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
                  className={`bento-card flex flex-col justify-between rounded-[26px] p-4 transition-all sm:p-5 ${
                    isDropTarget
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                      : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12.5px] font-semibold ${meta.pillClass}`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                          />
                          {meta.title}
                        </span>
                        <span className="font-mono text-[12.5px] text-muted">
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
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:border-indigo-500/40 hover:text-[var(--text-main)] cursor-pointer"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-4 space-y-3">
                      {colTasks.length === 0 ? (
                        <div className="rounded-[20px] border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-[13px] text-muted">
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
                              className="bg-subtle/75 group cursor-pointer rounded-[20px] border border-[var(--border-subtle)] p-4 transition-all hover:border-indigo-500/45 hover:shadow-md"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${prio.classes}`}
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
                                  className={`flex h-6 w-6 items-center justify-center rounded-full border transition cursor-pointer ${
                                    isDone
                                      ? 'border-emerald-500 bg-emerald-500 text-white'
                                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-muted hover:border-emerald-500 hover:text-emerald-500'
                                  }`}
                                >
                                  {isDone ? (
                                    <Check
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <CheckCircle2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              </div>

                              <h3
                                className={`mt-2.5 text-[15px] font-semibold leading-snug ${
                                  isDone ? 'text-muted line-through' : ''
                                }`}
                              >
                                {task.title}
                              </h3>

                              {task.notes.trim() && (
                                <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-muted">
                                  {task.notes.trim()}
                                </p>
                              )}

                              {checkTotal > 0 && (
                                <div className="mt-3">
                                  <div className="flex items-center justify-between text-[11.5px] text-muted">
                                    <span>Progress</span>
                                    <span className="font-mono">
                                      {checkDone}/{checkTotal} ({checkPct}%)
                                    </span>
                                  </div>
                                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
                                    <div
                                      className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                                      style={{ width: `${checkPct}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[12px] text-muted">
                                <span className="max-w-[160px] truncate font-medium text-[var(--text-main)]">
                                  {task.projectTitle}
                                </span>

                                <div className="flex items-center gap-2 font-mono">
                                  {task.dueDateIso && (
                                    <span
                                      className={
                                        due.isOverdue && !isDone
                                          ? 'font-semibold text-rose-500'
                                          : ''
                                      }
                                    >
                                      {due.label}
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-card)] px-2 py-0.5">
                                    <Clock
                                      className="h-3 w-3"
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
          onClose={() => setNewTaskOpen(false)}
          onCreate={handleCreateTask}
        />
      )}
    </div>
  );
}
