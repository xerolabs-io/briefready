'use client';

import { Loader2, Plus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type {
  TaskPriority,
  TaskProjectOption,
  TaskStatus,
} from '@/components/tasks/types';
import {
  formatMemberLoadLabel,
  type AgencyCapacitySummary,
} from '@/lib/team/capacity';
import type { SerializedTeamMember } from '@/lib/team/members';

interface NewTaskModalProps {
  open: boolean;
  defaultStatus?: TaskStatus;
  projects: TaskProjectOption[];
  teamMembers?: SerializedTeamMember[];
  teamCapacity?: AgencyCapacitySummary | null;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    projectId: string | null;
    assigneeMemberId?: string | null;
    status: TaskStatus;
    priority: TaskPriority;
    estimatedHours: number;
    dueDateIso: string | null;
    notes: string | null;
  }) => Promise<boolean>;
}

export function NewTaskModal({
  open,
  defaultStatus = 'ready_to_start',
  projects,
  teamMembers = [],
  teamCapacity = null,
  onClose,
  onCreate,
}: NewTaskModalProps) {
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState('');
  const [assigneeMemberId, setAssigneeMemberId] = useState('');
  const [status, setStatus] = useState<TaskStatus>(defaultStatus);
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [hours, setHours] = useState('2');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, submitting, onClose]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (title.trim().length < 2) {
      setError('Please enter a short task title.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const ok = await onCreate({
        title: title.trim(),
        projectId: projectId || null,
        assigneeMemberId: assigneeMemberId || null,
        status,
        priority,
        estimatedHours: Math.min(200, Math.max(0, Math.round(Number(hours) || 0))),
        dueDateIso: dueDate ? `${dueDate}T17:00:00.000Z` : null,
        notes: notes.trim() || null,
      });
      if (ok) {
        onClose();
      } else {
        setError('Could not save task. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pt-24 pb-8 backdrop-blur-md sm:pt-28"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-task-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="animate-modal-in bento-card w-full max-w-lg rounded-[28px] bg-white p-6 text-[#111827] shadow-2xl sm:p-7 dark:bg-[#131520] dark:text-[#f5f6fa]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="new-task-modal-title"
              className="text-[20px] font-semibold tracking-tight"
            >
              Add New Task
            </h2>
            <p className="mt-1 text-[13.5px] text-muted">
              Link to a client project or keep it in your personal workspace.
            </p>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:text-[var(--text-main)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="task-title-input"
              className="block text-[13px] font-medium text-muted"
            >
              Task Title
            </label>
            <input
              id="task-title-input"
              type="text"
              required
              minLength={2}
              maxLength={200}
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Prepare Stripe webhook verification endpoints"
              className="bg-subtle mt-1.5 w-full rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5 text-[14.5px] focus:border-indigo-500/60 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="task-project-select"
                className="block text-[13px] font-medium text-muted"
              >
                Project
              </label>
              <select
                id="task-project-select"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="bg-subtle mt-1.5 w-full rounded-2xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-[13.5px]"
              >
                <option value="">Personal Workspace</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="task-status-select"
                className="block text-[13px] font-medium text-muted"
              >
                Column / Group
              </label>
              <select
                id="task-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="bg-subtle mt-1.5 w-full rounded-2xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-[13.5px]"
              >
                <option value="ready_to_start">Ready to Start</option>
                <option value="blocked_waiting_on_client">
                  Waiting on Client
                </option>
                <option value="done">Done</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="task-priority-select"
                className="block text-[13px] font-medium text-muted"
              >
                Priority
              </label>
              <select
                id="task-priority-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="bg-subtle mt-1.5 w-full rounded-2xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-[13.5px]"
              >
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>
            </div>

            {teamMembers.length > 0 && (
              <div>
                <label
                  htmlFor="task-assignee-select"
                  className="block text-[13px] font-medium text-muted"
                >
                  Assignee
                </label>
                <select
                  id="task-assignee-select"
                  value={assigneeMemberId}
                  onChange={(e) => setAssigneeMemberId(e.target.value)}
                  className="bg-subtle mt-1.5 w-full rounded-2xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-[13.5px]"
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
                {(() => {
                  const selectedSnap = teamCapacity?.members.find(
                    (m) => m.memberId === assigneeMemberId,
                  );
                  if (selectedSnap?.status === 'overloaded') {
                    return (
                      <p className="mt-1.5 text-[12px] font-medium text-rose-600 dark:text-rose-400">
                        {selectedSnap.displayName} is already overloaded ({selectedSnap.totalCommittedHours}/{selectedSnap.weeklyCapacityHours}h).
                      </p>
                    );
                  }
                  return null;
                })()}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="task-hours-input"
                  className="block text-[13px] font-medium text-muted"
                >
                  Hours
                </label>
                <input
                  id="task-hours-input"
                  type="number"
                  min={0}
                  max={200}
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  className="bg-subtle mt-1.5 w-full rounded-2xl border border-[var(--border-subtle)] px-3 py-2.5 text-[13.5px]"
                />
              </div>
              <div>
                <label
                  htmlFor="task-due-input"
                  className="block text-[13px] font-medium text-muted"
                >
                  Due Date
                </label>
                <input
                  id="task-due-input"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="bg-subtle mt-1.5 w-full rounded-2xl border border-[var(--border-subtle)] px-2.5 py-2.5 text-[12.5px]"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="task-note-input"
              className="block text-[13px] font-medium text-muted"
            >
              Notes <span className="font-normal">(Optional)</span>
            </label>
            <textarea
              id="task-note-input"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Acceptance criteria, client comments, or quick links..."
              className="bg-subtle mt-1.5 w-full rounded-2xl border border-[var(--border-subtle)] p-3.5 text-[13.5px] leading-relaxed focus:border-indigo-500/60 focus:outline-none"
            />
          </div>

          {error && (
            <p className="text-[13px] font-medium text-rose-500">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13.5px] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{submitting ? 'Creating…' : 'Create Task'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
