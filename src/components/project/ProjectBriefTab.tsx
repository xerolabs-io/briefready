'use client';

import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileText,
  HelpCircle,
  History,
  Loader2,
  Lock,
  Quote,
  ShieldAlert,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  RoomDocument,
  RoomItem,
  RoomProject,
  RoomTask,
  RoomVersion,
} from '@/components/project/types';
import { downloadProjectDocumentPdf } from '@/lib/pdf/export-document-pdf';
import { isDocumentExportAllowed } from '@/lib/security/integrity-views';

interface ProjectBriefTabProps {
  project: RoomProject;
  items: RoomItem[];
  versions: RoomVersion[];
  tasks: RoomTask[];
  documents: RoomDocument[];
  weeklyCapacityHours: number;
  committedHoursElsewhere: number;
  busyAction: string | null;
  onSaveItemEdit: (
    itemId: string,
    value: string,
    status: 'confirmed' | 'unclear' | 'missing',
  ) => Promise<void>;
  onSaveEstimatedEffort: (minHours: number, maxHours: number) => Promise<void>;
  onToggleTask: (task: RoomTask) => Promise<void>;
  onAskAiDoubt: (questionPrompt: string) => void;
}

interface MessageSegment {
  text: string;
  itemId: string | null;
  status: 'confirmed' | 'unclear' | 'missing' | null;
  isContradiction: boolean;
}

function buildHighlightedSegments(
  rawMessage: string,
  items: RoomItem[],
  activeItemId: string | null,
): MessageSegment[] {
  const withOffsets = items.filter(
    (i) =>
      typeof i.quoteStart === 'number' &&
      typeof i.quoteEnd === 'number' &&
      i.quoteEnd > i.quoteStart &&
      i.quoteStart >= 0 &&
      i.quoteEnd <= rawMessage.length,
  );

  if (withOffsets.length === 0) {
    return [
      { text: rawMessage, itemId: null, status: null, isContradiction: false },
    ];
  }

  const prioritized = [...withOffsets].sort((a, b) => {
    if (a.id === activeItemId) return -1;
    if (b.id === activeItemId) return 1;
    return (a.quoteStart ?? 0) - (b.quoteStart ?? 0);
  });

  const accepted: RoomItem[] = [];
  for (const candidate of prioritized) {
    const start = candidate.quoteStart!;
    const end = candidate.quoteEnd!;
    const overlaps = accepted.some(
      (existing) => start < existing.quoteEnd! && end > existing.quoteStart!,
    );
    if (!overlaps) accepted.push(candidate);
  }

  accepted.sort((a, b) => a.quoteStart! - b.quoteStart!);

  const segments: MessageSegment[] = [];
  let cursor = 0;

  for (const item of accepted) {
    const start = item.quoteStart!;
    const end = item.quoteEnd!;
    if (start > cursor) {
      segments.push({
        text: rawMessage.slice(cursor, start),
        itemId: null,
        status: null,
        isContradiction: false,
      });
    }
    segments.push({
      text: rawMessage.slice(start, end),
      itemId: item.id,
      status: item.status,
      isContradiction: item.category === 'contradiction',
    });
    cursor = end;
  }

  if (cursor < rawMessage.length) {
    segments.push({
      text: rawMessage.slice(cursor),
      itemId: null,
      status: null,
      isContradiction: false,
    });
  }

  return segments;
}

function formatVersionSource(sourceType: string): string {
  switch (sourceType) {
    case 'client_link_reply':
      return 'Client replied';
    case 'manual_edit':
      return 'Edited by you';
    case 'pasted_reply':
      return 'Follow-up added';
    default:
      return 'Initial analysis';
  }
}

export function ProjectBriefTab({
  project,
  items,
  versions,
  tasks,
  documents,
  weeklyCapacityHours,
  committedHoursElsewhere,
  busyAction,
  onSaveItemEdit,
  onSaveEstimatedEffort,
  onToggleTask,
  onAskAiDoubt,
}: ProjectBriefTabProps) {
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editStatus, setEditStatus] = useState<
    'confirmed' | 'unclear' | 'missing'
  >('confirmed');
  const [editingEffort, setEditingEffort] = useState(false);
  const [effortMinDraft, setEffortMinDraft] = useState('');
  const [effortMaxDraft, setEffortMaxDraft] = useState('');

  const segments = useMemo(
    () => buildHighlightedSegments(project.rawMessage, items, activeItemId),
    [project.rawMessage, items, activeItemId],
  );

  const confirmedCount = items.filter((i) => i.status === 'confirmed').length;
  const unresolvedCount = items.length - confirmedCount;
  const contradictionsCount = items.filter(
    (i) => i.category === 'contradiction' && i.status !== 'confirmed',
  ).length;

  const projectHoursMax =
    project.estimatedHoursMax ?? project.estimatedHoursMin ?? 0;
  const hypotheticalIfCommitted = committedHoursElsewhere + projectHoursMax;
  const wouldOvercommit = hypotheticalIfCommitted > weeklyCapacityHours;

  function focusQuoteInSource(itemId: string) {
    setActiveItemId(itemId);
    const el = document.getElementById(`quote-span-${itemId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 4-Card Key Snapshot Row */}
      <section
        aria-label="Project overview snapshot"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="bento-card rounded-[24px] p-5">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-muted">
            <Calendar className="h-4 w-4 text-indigo-500" aria-hidden="true" />
            <span>Timeline</span>
          </div>
          <p className="mt-2 text-[15px] font-semibold">{project.deadlineText}</p>
        </div>

        <div className="bento-card rounded-[24px] p-5">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-muted">
            <Wallet className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            <span>Budget</span>
          </div>
          <p className="mt-2 text-[15px] font-semibold">{project.budgetText}</p>
        </div>

        <div className="bento-card rounded-[24px] p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-muted">
              <Clock className="h-4 w-4 text-sky-500" aria-hidden="true" />
              <span>Estimated Effort</span>
            </div>
            {!editingEffort && (
              <button
                type="button"
                onClick={() => {
                  const currentMin = project.estimatedHoursMin ?? 8;
                  const currentMax =
                    project.estimatedHoursMax ?? Math.max(currentMin, 16);
                  setEffortMinDraft(String(currentMin));
                  setEffortMaxDraft(String(currentMax));
                  setEditingEffort(true);
                }}
                aria-label="Edit estimated effort"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-indigo-600 transition hover:underline dark:text-indigo-400 cursor-pointer"
              >
                <Edit3 className="h-3 w-3" aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}
          </div>

          {editingEffort ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const parsedMin = Math.min(
                  500,
                  Math.max(1, Math.round(Number(effortMinDraft) || 1)),
                );
                const rawMax = Math.round(Number(effortMaxDraft) || parsedMin);
                const parsedMax = Math.min(500, Math.max(parsedMin, rawMax));
                await onSaveEstimatedEffort(parsedMin, parsedMax);
                setEditingEffort(false);
              }}
              className="mt-2.5 space-y-2.5"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  aria-label="Minimum estimated hours"
                  value={effortMinDraft}
                  onChange={(e) => setEffortMinDraft(e.target.value)}
                  className="w-16 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[13.5px] font-semibold"
                />
                <span className="text-[13px] text-muted">&ndash;</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  aria-label="Maximum estimated hours"
                  value={effortMaxDraft}
                  onChange={(e) => setEffortMaxDraft(e.target.value)}
                  className="w-16 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[13.5px] font-semibold"
                />
                <span className="text-[12.5px] font-medium text-muted">
                  hrs
                </span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busyAction === 'effort'}
                  onClick={() => setEditingEffort(false)}
                  className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[11.5px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction === 'effort'}
                  className="inline-flex items-center gap-1 rounded-full bg-[#18181b] px-3.5 py-1 text-[11.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                >
                  {busyAction === 'effort' && (
                    <Loader2
                      className="h-3 w-3 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>Save</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              <p className="mt-2 text-[15px] font-semibold">
                {project.estimatedHoursMin !== null &&
                project.estimatedHoursMin === project.estimatedHoursMax
                  ? `${project.estimatedHoursMin} hrs`
                  : `${project.estimatedHoursMin ?? '?'}–${project.estimatedHoursMax ?? '?'} hrs`}
              </p>
              <p className="mt-0.5 text-[12px] text-muted">
                Verify before locking quote
              </p>
            </>
          )}
        </div>

        <div className="bento-card rounded-[24px] p-5">
          <p className="text-[12.5px] font-medium text-muted">Schedule Fit</p>
          <p className="mt-2 text-[15px] font-semibold">
            {unresolvedCount} open detail{unresolvedCount === 1 ? '' : 's'}
            {contradictionsCount > 0
              ? ` · ${contradictionsCount} conflict`
              : ''}
          </p>
          <p
            className={`mt-0.5 text-[12px] font-medium ${
              wouldOvercommit
                ? 'text-rose-500'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {wouldOvercommit
              ? `Exceeds weekly cap (${hypotheticalIfCommitted}/${weeklyCapacityHours}h)`
              : `Fits your week (${hypotheticalIfCommitted}/${weeklyCapacityHours}h)`}
          </p>
        </div>
      </section>

      {/* Main Side-by-Side Evidence & Brief Split */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 sm:gap-5">
        {/* Original Client Message + Doubt Clarifier */}
        <section
          aria-labelledby="raw-message-heading"
          className="bento-card flex flex-col rounded-[28px] p-6 lg:sticky lg:top-24 lg:col-span-5 lg:self-start"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="raw-message-heading"
                className="text-[19px] font-semibold tracking-tight"
              >
                Original Client Message
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                Every brief point traces back to what {project.clientName} wrote.
              </p>
            </div>
          </div>

          <div className="bg-subtle subtle-scrollbar mt-4 max-h-[460px] overflow-y-auto rounded-2xl border border-[var(--border-subtle)] p-4 text-[14.5px] leading-7 whitespace-pre-wrap">
            {segments.map((seg, idx) => {
              if (!seg.itemId) {
                return <span key={idx}>{seg.text}</span>;
              }
              const isSelected = seg.itemId === activeItemId;
              const tone = seg.isContradiction
                ? 'bg-rose-500/20 text-rose-900 dark:text-rose-200 border-b-2 border-rose-500'
                : seg.status === 'confirmed'
                  ? 'bg-emerald-500/20 text-emerald-950 dark:text-emerald-200 border-b-2 border-emerald-500'
                  : 'bg-amber-500/25 text-amber-950 dark:text-amber-200 border-b-2 border-amber-500';

              return (
                <mark
                  key={`${seg.itemId}-${idx}`}
                  id={`quote-span-${seg.itemId}`}
                  onClick={() => setActiveItemId(seg.itemId)}
                  className={`cursor-pointer rounded px-1 py-0.5 transition-all ${tone} ${
                    isSelected ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                  }`}
                >
                  {seg.text}
                </mark>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-[12px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              Needs clarity
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Conflict
            </span>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
            <span className="text-[12.5px] text-muted">
              Unsure what something means?
            </span>
            <button
              type="button"
              onClick={() =>
                onAskAiDoubt(
                  `Can you break down the technical requirements in ${project.clientName}'s original message in plain terms, and highlight anything subtle I might overlook?`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-[12.5px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
              <span>Ask AI to explain</span>
            </button>
          </div>
        </section>

        {/* Structured Brief Breakdown */}
        <div className="space-y-4 lg:col-span-7">
          <section
            aria-labelledby="brief-items-heading"
            className="bento-card rounded-[28px] p-6 sm:p-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  id="brief-items-heading"
                  className="text-[20px] font-semibold tracking-tight"
                >
                  Brief Overview
                </h2>
                <p className="mt-0.5 text-[13.5px] text-muted">
                  {confirmedCount} confirmed &middot; {unresolvedCount} needing
                  clarification
                </p>
              </div>
            </div>

            {project.summary && (
              <p className="bg-subtle mt-4 rounded-2xl border border-[var(--border-subtle)] p-4 text-[14px] leading-relaxed text-[var(--text-main)]">
                {project.summary}
              </p>
            )}

            <ul className="mt-5 space-y-3">
              {items.map((item) => {
                const isEditing = editingItemId === item.id;
                const isSelected = activeItemId === item.id;
                const isContradiction = item.category === 'contradiction';

                return (
                  <li
                    key={item.id}
                    className={`bg-subtle/60 rounded-[20px] border p-4 sm:p-5 transition-all ${
                      isSelected
                        ? 'border-indigo-500 ring-1 ring-indigo-500/30'
                        : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                            isContradiction
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                              : item.status === 'confirmed'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : item.status === 'unclear'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {isContradiction ? (
                            <ShieldAlert
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                          ) : item.status === 'confirmed' ? (
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                          ) : item.status === 'unclear' ? (
                            <Clock className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <AlertTriangle
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                          )}
                          {isContradiction
                            ? 'Conflict'
                            : item.status === 'confirmed'
                              ? 'Confirmed'
                              : item.status === 'unclear'
                                ? 'Needs clarity'
                                : 'Missing'}
                        </span>

                        {item.isLockedByFreelancer && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11.5px] font-medium text-indigo-600 dark:text-indigo-300">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Locked
                          </span>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onAskAiDoubt(
                                `Clarify what "${item.label}" (${item.value}) means in practice for this project—including technical scope, effort, and anything else I should ask ${project.clientName}.`,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[12px] font-medium text-indigo-500 transition hover:border-indigo-500/40 cursor-pointer"
                          >
                            <HelpCircle className="h-3 w-3" aria-hidden="true" />
                            <span>Ask AI</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItemId(item.id);
                              setEditValue(item.value);
                              setEditStatus(item.status);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[12px] font-medium text-muted transition hover:text-[var(--text-main)] cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <h3 className="mt-2.5 text-[15.5px] font-semibold">
                      {item.label}
                    </h3>

                    {isEditing ? (
                      <div className="mt-3 space-y-2.5">
                        <input
                          type="text"
                          aria-label={`Edit value for ${item.label}`}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <select
                            aria-label={`Status for ${item.label}`}
                            value={editStatus}
                            onChange={(e) =>
                              setEditStatus(
                                e.target.value as
                                  | 'confirmed'
                                  | 'unclear'
                                  | 'missing',
                              )
                            }
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[13px] font-medium"
                          >
                            <option value="confirmed">Confirmed</option>
                            <option value="unclear">Needs clarity</option>
                            <option value="missing">Missing</option>
                          </select>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingItemId(null)}
                              className="rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-[12.5px] font-medium text-muted cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busyAction === `item-${item.id}`}
                              onClick={async () => {
                                await onSaveItemEdit(
                                  item.id,
                                  editValue,
                                  editStatus,
                                );
                                setEditingItemId(null);
                              }}
                              className="rounded-full bg-[#18181b] px-4 py-1.5 text-[12.5px] font-semibold text-white dark:bg-white dark:text-black cursor-pointer"
                            >
                              Save &amp; Lock
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 text-[14px] leading-relaxed text-muted">
                        {item.value}
                      </p>
                    )}

                    {item.verbatimQuote && (
                      <button
                        type="button"
                        onClick={() => focusQuoteInSource(item.id)}
                        className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-left text-[12px] text-muted transition hover:border-indigo-500/40 hover:text-[var(--text-main)] cursor-pointer"
                      >
                        <Quote
                          className="h-3 w-3 shrink-0 text-indigo-500"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          &ldquo;{item.verbatimQuote}&rdquo;
                        </span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Bottom Tasks & Revision Log */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="bento-card rounded-[24px] p-5 sm:p-6">
              <h2 className="text-[16px] font-semibold tracking-tight">
                Project Tasks ({tasks.length})
              </h2>
              <ul className="mt-3.5 space-y-2.5">
                {tasks.map((task) => {
                  const isBlocked =
                    task.status === 'blocked_waiting_on_client';
                  const isDone = task.status === 'done';

                  return (
                    <li
                      key={task.id}
                      className="bg-subtle/70 flex items-start justify-between gap-2.5 rounded-2xl border border-[var(--border-subtle)] p-3.5"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <button
                          type="button"
                          disabled={
                            isBlocked || busyAction === `task-${task.id}`
                          }
                          onClick={() => void onToggleTask(task)}
                          aria-label={task.title}
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                            isBlocked
                              ? 'border-amber-500/40 bg-amber-500/12 text-amber-600 cursor-not-allowed'
                              : isDone
                                ? 'border-emerald-500 bg-emerald-500 text-white cursor-pointer'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-indigo-500 cursor-pointer'
                          }`}
                        >
                          {busyAction === `task-${task.id}` ? (
                            <Loader2
                              className="h-3 w-3 animate-spin"
                              aria-hidden="true"
                            />
                          ) : isDone ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : isBlocked ? (
                            <Clock className="h-3 w-3" aria-hidden="true" />
                          ) : null}
                        </button>
                        <p
                          className={`text-[13px] font-medium leading-snug ${
                            isDone ? 'text-muted line-through' : ''
                          }`}
                        >
                          {task.title}
                        </p>
                      </div>
                      <span className="shrink-0 text-[12px] text-muted">
                        {task.estimatedHours}h
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="bento-card rounded-[24px] p-5 sm:p-6">
              <h2 className="inline-flex items-center gap-2 text-[16px] font-semibold tracking-tight">
                <History
                  className="h-4 w-4 text-indigo-500"
                  aria-hidden="true"
                />
                <span>Brief Updates</span>
              </h2>
              <ul className="mt-3.5 space-y-2.5">
                {versions.map((ver) => (
                  <li
                    key={ver.id}
                    className="bg-subtle/70 rounded-2xl border border-[var(--border-subtle)] p-3.5 text-[13px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {formatVersionSource(ver.sourceType)}
                      </span>
                      <div className="flex items-center gap-2">
                        {ver.integrityStatus === 'tampered' && (
                          <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            Integrity Mismatch
                          </span>
                        )}
                        {ver.integrityStatus === 'verified' && (
                          <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            Verified
                          </span>
                        )}
                        {ver.integrityStatus === 'unsealed' && (
                          <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            Unsealed
                          </span>
                        )}
                        <span className="text-[12px] text-muted">
                          Revision {ver.versionNumber}
                        </span>
                      </div>
                    </div>
                    {ver.diffJson &&
                      ver.diffJson.flippedToConfirmed.length > 0 && (
                        <p className="mt-1.5 text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                          Confirmed:{' '}
                          {ver.diffJson.flippedToConfirmed
                            .map((f) => f.label)
                            .join(', ')}
                        </p>
                      )}
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Saved Agreements & PDF Documents */}
          <section className="bento-card rounded-[24px] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="inline-flex items-center gap-2 text-[16px] font-semibold tracking-tight">
                  <FileText
                    className="h-4 w-4 text-indigo-500"
                    aria-hidden="true"
                  />
                  <span>Agreements &amp; Documents ({documents.length})</span>
                </h2>
                <p className="mt-0.5 text-[12.5px] text-muted">
                  Scope agreements and kickoff proposals created with the AI
                  assistant.
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  onAskAiDoubt(
                    'Draft a Client Agreement PDF before we start based on our current scope, timeline, and budget.',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-[12.5px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
              >
                <Sparkles
                  className="h-3.5 w-3.5 text-indigo-500"
                  aria-hidden="true"
                />
                <span>Draft Agreement PDF</span>
              </button>
            </div>

            {documents.length === 0 ? (
              <p className="mt-4 text-[13px] text-muted">
                No documents generated yet. Ask the AI assistant to prepare a
                Scope Agreement or Client Proposal anytime.
              </p>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {documents.map((doc) => {
                  const isTampered = doc.integrityStatus === 'tampered';
                  const isUnsealed = doc.integrityStatus === 'unsealed';
                  const isExportBlocked = !isDocumentExportAllowed(
                    doc.integrityStatus,
                  );
                  return (
                    <li
                      key={doc.id}
                      className="bg-subtle/70 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-[14px] font-semibold">
                            {doc.title}
                          </p>
                          {isTampered && (
                            <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              Integrity Check Failed &mdash; Export Blocked
                            </span>
                          )}
                          {doc.integrityStatus === 'verified' && (
                            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              Verified Seal
                            </span>
                          )}
                          {isUnsealed && (
                            <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              Unsealed Record &mdash; Export Blocked
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[12px] text-muted">
                          {doc.docType === 'agreement'
                            ? 'Scope Agreement'
                            : doc.docType === 'proposal'
                              ? 'Client Proposal'
                              : 'Scope Summary'}
                          {doc.subtitle ? ` · ${doc.subtitle}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isExportBlocked}
                        onClick={() => {
                          if (isExportBlocked) return;
                          downloadProjectDocumentPdf({
                            docType: doc.docType,
                            title: doc.title,
                            subtitle: doc.subtitle,
                            projectTitle: project.title,
                            clientName: project.clientName,
                            sections: doc.sectionsJson,
                            disclaimer: doc.disclaimer,
                          });
                        }}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isExportBlocked ? 'Export Blocked' : 'Download PDF'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
