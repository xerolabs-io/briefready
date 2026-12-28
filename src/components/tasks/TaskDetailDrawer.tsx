'use client';

import {
  ArrowUpRight,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Eye,
  FileText,
  FolderKanban,
  Loader2,
  PencilLine,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { MarkdownMessage } from '@/components/project/MarkdownMessage';
import {
  formatMemberLoadLabel,
  type AgencyCapacitySummary,
} from '@/lib/team/capacity';
import type { SerializedTeamMember } from '@/lib/team/members';
import type {
  TaskChecklistItem,
  TaskPriority,
  TaskProjectOption,
  TaskStatus,
  WorkspaceTaskRow,
} from '@/components/tasks/types';

interface TaskDetailDrawerProps {
  task: WorkspaceTaskRow | null;
  projects: TaskProjectOption[];
  teamMembers?: SerializedTeamMember[];
  teamCapacity?: AgencyCapacitySummary | null;
  onClose: () => void;
  onPatchTask: (
    taskId: string,
    payload: Record<string, unknown>,
  ) => Promise<WorkspaceTaskRow | null>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

const PRIORITY_STYLES: Record<TaskPriority, { label: string; classes: string }> = {
  urgent: {
    label: 'Urgent',
    classes: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  high: {
    label: 'High',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  normal: {
    label: 'Normal',
    classes: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  low: {
    label: 'Low',
    classes: 'bg-zinc-500/12 text-muted',
  },
};

function isoToDateInput(iso: string | null): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

export function TaskDetailDrawer({
  task,
  projects,
  teamMembers = [],
  teamCapacity = null,
  onClose,
  onPatchTask,
  onDeleteTask,
}: TaskDetailDrawerProps) {
  const [titleDraft, setTitleDraft] = useState(task?.title ?? '');
  const [notesDraft, setNotesDraft] = useState(task?.notes ?? '');
  const [hoursDraft, setHoursDraft] = useState(String(task?.estimatedHours ?? 2));
  const [newStepText, setNewStepText] = useState('');
  const [previewNotes, setPreviewNotes] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const debounceRef = useRef<number | null>(null);

  function flushAndClose() {
    if (debounceRef.current && task) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
      const cleanTitle = titleDraft.trim();
      const payload: Record<string, unknown> = {
        notes: notesDraft,
      };
      if (cleanTitle.length >= 2) {
        payload.title = cleanTitle;
      }
      void onPatchTask(task.id, payload);
    }
    onClose();
  }

  const flushAndCloseRef = useRef(flushAndClose);
  useEffect(() => {
    flushAndCloseRef.current = flushAndClose;
  });

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        flushAndCloseRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  if (!task || typeof document === 'undefined') {
    return null;
  }

  async function saveImmediate(payload: Record<string, unknown>) {
    if (!task) return;
    setSaveState('saving');
    const updated = await onPatchTask(task.id, payload);
    setSaveState(updated ? 'saved' : 'idle');
  }

  function scheduleTextSave(nextTitle: string, nextNotes: string) {
    if (!task) return;
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }
    setSaveState('saving');
    const taskId = task.id;
    debounceRef.current = window.setTimeout(() => {
      const cleanTitle = nextTitle.trim();
      const payload: Record<string, unknown> = {
        notes: nextNotes,
      };
      if (cleanTitle.length >= 2) {
        payload.title = cleanTitle;
      }
      void onPatchTask(taskId, payload).then((ok) => {
        setSaveState(ok ? 'saved' : 'idle');
      });
    }, 500);
  }

  function insertNoteSnippet(snippet: string) {
    const prefix = notesDraft && !notesDraft.endsWith('\n') ? '\n' : '';
    const next = `${notesDraft}${prefix}${snippet}`;
    setNotesDraft(next);
    setPreviewNotes(false);
    scheduleTextSave(titleDraft, next);
  }

  async function handleAddChecklistItem(e: FormEvent) {
    e.preventDefault();
    if (!task) return;
    const text = newStepText.trim();
    if (!text) return;

    const item: TaskChecklistItem = {
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `step-${Date.now()}`,
      text,
      done: false,
    };
    const nextList = [...task.checklist, item];
    setNewStepText('');
    await saveImmediate({ checklist: nextList });
  }

  async function handleToggleChecklist(stepId: string) {
    if (!task) return;
    const nextList = task.checklist.map((s) =>
      s.id === stepId ? { ...s, done: !s.done } : s,
    );
    await saveImmediate({ checklist: nextList });
  }

  async function handleDeleteChecklist(stepId: string) {
    if (!task) return;
    const nextList = task.checklist.filter((s) => s.id !== stepId);
    await saveImmediate({ checklist: nextList });
  }

  const checklistDone = task.checklist.filter((c) => c.done).length;
  const checklistTotal = task.checklist.length;
  const checklistPct =
    checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex justify-end bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Task note: ${task.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          flushAndClose();
        }
      }}
    >
      <div className="animate-drawer-in subtle-scrollbar flex h-full w-full max-w-2xl flex-col justify-between overflow-y-auto border-l border-[var(--border-subtle)] bg-white p-6 text-[#111827] shadow-2xl sm:p-8 dark:bg-[#11131d] dark:text-[#f5f6fa]">
        <div>
          {/* Top Breadcrumb + Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-muted">
              {task.projectId ? (
                <Link
                  href={`/projects/${task.projectId}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1 font-medium text-[var(--text-main)] transition hover:border-indigo-500/40"
                >
                  <FolderKanban
                    className="h-3.5 w-3.5 text-indigo-500"
                    aria-hidden="true"
                  />
                  <span className="max-w-[200px] truncate">
                    {task.projectTitle}
                  </span>
                  <ArrowUpRight className="h-3 w-3 text-muted" aria-hidden="true" />
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1 font-medium">
                  Personal Workspace
                </span>
              )}

              <span className="text-[12px] text-muted">
                {saveState === 'saving' ? (
                  <span className="inline-flex items-center gap-1">
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    Saving
                  </span>
                ) : saveState === 'saved' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-500">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Saved
                  </span>
                ) : null}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={async () => {
                      setDeleting(true);
                      await onDeleteTask(task.id);
                    }}
                    className="rounded-full bg-rose-600 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                  >
                    {deleting ? 'Deleting…' : 'Confirm delete'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1.5 text-[12px] text-muted cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Delete task"
                  title="Delete task"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:border-rose-500/40 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={flushAndClose}
                aria-label="Close task note drawer"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:text-[var(--text-main)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Notion-Style Borderless Editable Title */}
          <div className="mt-5">
            <input
              type="text"
              value={titleDraft}
              maxLength={200}
              onChange={(e) => {
                setTitleDraft(e.target.value);
                scheduleTextSave(e.target.value, notesDraft);
              }}
              aria-label="Task title"
              className="w-full border-0 bg-transparent text-[22px] font-semibold tracking-tight focus:outline-none sm:text-[26px]"
            />
          </div>

          {/* Notion Property Table */}
          <div className="mt-5 space-y-2.5 rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-4 text-[13.5px]">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[130px_1fr] sm:items-center">
              <span className="text-[12.5px] font-medium text-muted">Status</span>
              <select
                value={task.status}
                aria-label="Task status"
                onChange={(e) =>
                  void saveImmediate({ status: e.target.value as TaskStatus })
                }
                className="w-full max-w-[240px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[13px] font-medium"
              >
                <option value="ready_to_start">Ready to Start</option>
                <option value="blocked_waiting_on_client">
                  Waiting on Client
                </option>
                <option value="done">Done</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[130px_1fr] sm:items-center">
              <span className="text-[12.5px] font-medium text-muted">Priority</span>
              <div className="flex flex-wrap gap-1.5">
                {(['urgent', 'high', 'normal', 'low'] as TaskPriority[]).map(
                  (prio) => {
                    const active = task.priority === prio;
                    return (
                      <button
                        key={prio}
                        type="button"
                        onClick={() => void saveImmediate({ priority: prio })}
                        className={`rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
                          active
                            ? `${PRIORITY_STYLES[prio].classes} ring-1 ring-current/30`
                            : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-muted hover:text-[var(--text-main)]'
                        }`}
                      >
                        {PRIORITY_STYLES[prio].label}
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[130px_1fr] sm:items-center">
              <span className="text-[12.5px] font-medium text-muted">Project</span>
              <select
                value={task.projectId ?? ''}
                aria-label="Linked project"
                onChange={(e) =>
                  void saveImmediate({
                    projectId: e.target.value ? e.target.value : null,
                  })
                }
                className="w-full max-w-[300px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[13px]"
              >
                <option value="">Personal Workspace (Unlinked)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} · {p.clientName}
                  </option>
                ))}
              </select>
            </div>

            {teamMembers.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[130px_1fr] sm:items-center">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted">
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Assignee</span>
                </span>
                <select
                  value={task.assigneeMemberId ?? ''}
                  aria-label="Task assignee"
                  onChange={(e) =>
                    void saveImmediate({
                      assigneeMemberId: e.target.value ? e.target.value : null,
                    })
                  }
                  className="w-full max-w-[300px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[13px]"
                >
                  <option value="">Unassigned</option>
                  {teamMembers.map((member) => {
                    const snap = teamCapacity?.members.find(
                      (m) => m.memberId === member.id,
                    );
                    return (
                      <option key={member.id} value={member.id}>
                        {snap
                          ? formatMemberLoadLabel(snap)
                          : `${member.displayName} (${member.role})`}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[130px_1fr] sm:items-center">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Due Date</span>
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={isoToDateInput(task.dueDateIso)}
                  aria-label="Due date"
                  onChange={(e) => {
                    const val = e.target.value;
                    void saveImmediate({
                      dueDateIso: val ? `${val}T17:00:00.000Z` : null,
                    });
                  }}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[13px]"
                />
                {task.dueDateIso && (
                  <button
                    type="button"
                    onClick={() => void saveImmediate({ dueDateIso: null })}
                    className="text-[12px] text-muted hover:text-[var(--text-main)] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[130px_1fr] sm:items-center">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Est. Hours</span>
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={hoursDraft}
                  aria-label="Estimated hours"
                  onChange={(e) => setHoursDraft(e.target.value)}
                  onBlur={() => {
                    const num = Math.min(
                      200,
                      Math.max(0, Math.round(Number(hoursDraft) || 0)),
                    );
                    setHoursDraft(String(num));
                    if (num !== task.estimatedHours) {
                      void saveImmediate({ estimatedHours: num });
                    }
                  }}
                  className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[13px] font-medium"
                />
                <span className="text-[12.5px] text-muted">hours</span>
              </div>
            </div>
          </div>

          {/* Interactive Sub-Checklist Section */}
          <div className="mt-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckSquare
                  className="h-4 w-4 text-indigo-500"
                  aria-hidden="true"
                />
                <h3 className="text-[15px] font-semibold">Action Checklist</h3>
              </div>
              {checklistTotal > 0 && (
                <span className="font-mono text-[12px] text-muted">
                  {checklistDone}/{checklistTotal} ({checklistPct}%)
                </span>
              )}
            </div>

            {checklistTotal > 0 && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                  style={{ width: `${checklistPct}%` }}
                />
              </div>
            )}

            <ul className="mt-3 space-y-1.5">
              {task.checklist.map((step) => (
                <li
                  key={step.id}
                  className="group flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 px-3 py-2"
                >
                  <label className="flex min-w-0 flex-1 items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={step.done}
                      onChange={() => void handleToggleChecklist(step.id)}
                      className="h-4 w-4 rounded accent-indigo-600 cursor-pointer"
                    />
                    <span
                      className={`text-[14px] ${
                        step.done ? 'text-muted line-through' : ''
                      }`}
                    >
                      {step.text}
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => void handleDeleteChecklist(step.id)}
                    aria-label="Remove checklist item"
                    className="text-muted opacity-0 transition group-hover:opacity-100 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>

            <form
              onSubmit={handleAddChecklistItem}
              className="mt-2.5 flex items-center gap-2"
            >
              <input
                type="text"
                value={newStepText}
                onChange={(e) => setNewStepText(e.target.value)}
                placeholder="Add a sub-task or verification step…"
                maxLength={300}
                className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[13.5px] placeholder:text-muted focus:border-indigo-500/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newStepText.trim()}
                className="inline-flex h-9 items-center gap-1 rounded-full bg-[#18181b] px-4 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </form>
          </div>

          {/* Notion-Style Freeform Task Notes */}
          <div className="mt-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText
                  className="h-4 w-4 text-indigo-500"
                  aria-hidden="true"
                />
                <h3 className="text-[15px] font-semibold">Task Notes</h3>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!previewNotes && (
                  <>
                    <button
                      type="button"
                      onClick={() => insertNoteSnippet('### Section\n')}
                      className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
                    >
                      + Heading
                    </button>
                    <button
                      type="button"
                      onClick={() => insertNoteSnippet('- ')}
                      className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
                    >
                      + Bullet
                    </button>
                    <button
                      type="button"
                      onClick={() => insertNoteSnippet('> Key requirement: ')}
                      className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
                    >
                      + Callout
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewNotes((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1 text-[12px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
                >
                  {previewNotes ? (
                    <>
                      <PencilLine className="h-3 w-3" aria-hidden="true" />
                      <span>Edit</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      <span>Preview</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {previewNotes ? (
              <div className="mt-3 min-h-[180px] rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-4 text-[14.5px]">
                {notesDraft.trim() ? (
                  <MarkdownMessage content={notesDraft} />
                ) : (
                  <p className="italic text-muted">
                    No notes written yet. Switch to Edit to add context, client
                    links, or implementation notes.
                  </p>
                )}
              </div>
            ) : (
              <textarea
                rows={7}
                value={notesDraft}
                maxLength={12000}
                onChange={(e) => {
                  setNotesDraft(e.target.value);
                  scheduleTextSave(titleDraft, e.target.value);
                }}
                placeholder="Write Notion-style implementation notes, Markdown headings, edge cases, or client decisions here..."
                className="mt-3 w-full rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 p-4 text-[14.5px] leading-relaxed text-[var(--text-main)] placeholder:text-muted focus:border-indigo-500/50 focus:outline-none"
              />
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
