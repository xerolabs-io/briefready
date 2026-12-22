'use client';

import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Edit3,
  History,
  Link2,
  Loader2,
  Lock,
  Quote,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import type { BriefDiff, BriefSnapshot } from '@/db/schema';

export interface WorkbenchItem {
  id: string;
  category: string;
  fieldKey: string | null;
  label: string;
  value: string;
  status: 'confirmed' | 'unclear' | 'missing';
  verbatimQuote: string | null;
  quoteStart: number | null;
  quoteEnd: number | null;
  isLockedByFreelancer: boolean;
  resolvedInVersion: number | null;
}

export interface WorkbenchQuestion {
  id: string;
  priorityOrder: number;
  questionText: string;
  whyItMatters: string | null;
  answerText: string | null;
  answerClarity: string;
}

export interface WorkbenchLink {
  id: string;
  token: string;
  roundNumber: number;
  status: string;
  introMessage: string;
  questions: WorkbenchQuestion[];
}

export interface WorkbenchVersion {
  id: string;
  versionNumber: number;
  sourceType: string;
  snapshotJson: BriefSnapshot;
  diffJson: BriefDiff | null;
  createdAt: string;
}

export interface WorkbenchTask {
  id: string;
  title: string;
  status: string;
  estimatedHours: number;
}

export interface WorkbenchProject {
  id: string;
  title: string;
  clientName: string;
  rawMessage: string;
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
}

interface ProjectWorkbenchProps {
  initialProject: WorkbenchProject;
  initialItems: WorkbenchItem[];
  initialLinks: WorkbenchLink[];
  initialVersions: WorkbenchVersion[];
  initialTasks: WorkbenchTask[];
  weeklyCapacityHours: number;
  committedHoursElsewhere: number;
}

interface MessageSegment {
  text: string;
  itemId: string | null;
  status: 'confirmed' | 'unclear' | 'missing' | null;
  isContradiction: boolean;
}

function buildHighlightedSegments(
  rawMessage: string,
  items: WorkbenchItem[],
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

  // Prioritize activeItemId so clicking any item always highlights its full span
  const prioritized = [...withOffsets].sort((a, b) => {
    if (a.id === activeItemId) return -1;
    if (b.id === activeItemId) return 1;
    return (a.quoteStart ?? 0) - (b.quoteStart ?? 0);
  });

  const accepted: WorkbenchItem[] = [];
  for (const candidate of prioritized) {
    const start = candidate.quoteStart!;
    const end = candidate.quoteEnd!;
    const overlaps = accepted.some(
      (existing) =>
        start < existing.quoteEnd! && end > existing.quoteStart!,
    );
    if (!overlaps) {
      accepted.push(candidate);
    }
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

export function ProjectWorkbench({
  initialProject,
  initialItems,
  initialLinks,
  initialVersions,
  initialTasks,
  weeklyCapacityHours,
  committedHoursElsewhere,
}: ProjectWorkbenchProps) {
  const router = useRouter();
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const [project, setProject] = useState(initialProject);
  const [items, setItems] = useState(initialItems);
  const [links, setLinks] = useState(initialLinks);
  const [versions, setVersions] = useState(initialVersions);
  const [tasksList, setTasksList] = useState(initialTasks);

  const [activeItemId, setActiveItemId] = useState<string | null>(
    initialItems.find((i) => i.quoteStart !== null)?.id ?? null,
  );
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editStatus, setEditStatus] = useState<'confirmed' | 'unclear' | 'missing'>('confirmed');

  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editQuestionText, setEditQuestionText] = useState('');

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeLink = useMemo(
    () => links.find((l) => l.status === 'active') ?? links[0] ?? null,
    [links],
  );

  const projectEstimateMax =
    project.estimatedHoursMax ?? project.estimatedHoursMin ?? 0;
  const projectedTotalHours =
    committedHoursElsewhere + (project.isCommitted ? projectEstimateMax : 0);
  const hypotheticalIfCommitted = committedHoursElsewhere + projectEstimateMax;
  const wouldOvercommit = hypotheticalIfCommitted > weeklyCapacityHours;

  const segments = useMemo(
    () => buildHighlightedSegments(project.rawMessage, items, activeItemId),
    [project.rawMessage, items, activeItemId],
  );

  function focusQuoteInSource(itemId: string) {
    setActiveItemId(itemId);
    const el = document.getElementById(`quote-span-${itemId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  async function applyPatch(payload: Record<string, unknown>, label: string) {
    setBusyAction(label);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        setFeedback('Could not save update. Please try again.');
        return false;
      }
      const data = (await res.json()) as {
        project: WorkbenchProject;
        items: WorkbenchItem[];
        links: WorkbenchLink[];
        versions: WorkbenchVersion[];
        tasks: WorkbenchTask[];
      };
      setProject(data.project);
      setItems(data.items);
      setLinks(data.links);
      setVersions(data.versions);
      setTasksList(data.tasks);
      router.refresh();
      return true;
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveItemEdit(itemId: string) {
    const ok = await applyPatch(
      {
        itemEdit: {
          itemId,
          value: editValue.trim(),
          status: editStatus,
          lock: true,
        },
      },
      `item-${itemId}`,
    );
    if (ok) {
      setEditingItemId(null);
      setFeedback('Item updated, locked against auto-overwrite, and saved as a new brief snapshot.');
    }
  }

  async function handleSaveQuestionEdit(questionId: string) {
    const ok = await applyPatch(
      {
        questionEdit: {
          questionId,
          questionText: editQuestionText.trim(),
        },
      },
      `q-${questionId}`,
    );
    if (ok) {
      setEditingQuestionId(null);
      setFeedback('Clarification question updated.');
    }
  }

  async function handleCopyQuestions() {
    if (!activeLink) return;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const linkUrl = `${origin}/q/${activeLink.token}`;
    const numbered = activeLink.questions
      .map((q) => `${q.priorityOrder}. ${q.questionText}`)
      .join('\n');

    const text = `${activeLink.introMessage}\n\n${numbered}\n\nAnswer directly here (no login needed): ${linkUrl}`;
    await navigator.clipboard.writeText(text);
    setCopiedMsg(true);
    window.setTimeout(() => setCopiedMsg(false), 2500);
  }

  async function handleDeleteConfirmed() {
    setBusyAction('delete');
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        router.push('/dashboard');
        router.refresh();
      }
    } finally {
      setBusyAction(null);
    }
  }

  const contradictions = items.filter((i) => i.category === 'contradiction');
  const confirmedItems = items.filter((i) => i.status === 'confirmed');
  const unresolvedItems = items.filter((i) => i.status !== 'confirmed');

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="bento-card flex flex-wrap items-center justify-between gap-4 rounded-[26px] p-5 sm:p-6">
        <div className="space-y-1.5">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-500 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Triage Queue</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">
              {project.title}
            </h1>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 font-mono text-xs font-semibold ${
                project.riskLevel === 'high'
                  ? 'bg-rose-500/15 text-rose-500'
                  : project.riskLevel === 'medium'
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-emerald-500/15 text-emerald-500'
              }`}
            >
              {project.riskLevel.toUpperCase()} RISK &middot;{' '}
              {project.priorityScore}/100
            </span>
            <span className="bg-subtle rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-xs text-muted">
              v{project.currentVersion}
            </span>
          </div>
          <p className="font-mono text-xs text-muted">
            Client: {project.clientName} &bull; Status:{' '}
            {project.triageStatus.replace(/_/g, ' ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyAction === 'commit'}
            onClick={() =>
              applyPatch({ isCommitted: !project.isCommitted }, 'commit')
            }
            className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
              project.isCommitted
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : wouldOvercommit
                  ? 'border border-rose-500/40 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-300'
                  : 'bg-[#18181b] text-white hover:opacity-90 dark:bg-white dark:text-[#0b0b0f]'
            }`}
          >
            {busyAction === 'commit' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {project.isCommitted
                ? `Committed (${projectedTotalHours}/${weeklyCapacityHours}h)`
                : wouldOvercommit
                  ? `Commit Warning (${hypotheticalIfCommitted}/${weeklyCapacityHours}h)`
                  : `Commit to Capacity (+${projectEstimateMax}h)`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => deleteDialogRef.current?.showModal()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-rose-500 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete Project</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="bento-card rounded-2xl border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          {feedback}
        </div>
      )}

      {/* Project Risk Radar + Reality Check */}
      <section
        aria-label="Project Risk Radar"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="bento-card rounded-[22px] p-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted">
            Deadline
          </p>
          <p className="mt-1.5 text-sm font-semibold">{project.deadlineText}</p>
        </div>
        <div className="bento-card rounded-[22px] p-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted">
            Budget
          </p>
          <p className="mt-1.5 text-sm font-semibold">{project.budgetText}</p>
        </div>
        <div className="bento-card rounded-[22px] p-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted">
            Effort Range (Estimate)
          </p>
          <p className="mt-1.5 text-sm font-semibold">
            {project.estimatedHoursMin ?? '?'}&ndash;
            {project.estimatedHoursMax ?? '?'} hrs
          </p>
          <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
            Estimate &mdash; verify before quoting
          </p>
        </div>
        <div className="bento-card rounded-[22px] p-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted">
            Scope &amp; Capacity Check
          </p>
          <p className="mt-1.5 text-sm font-semibold">
            {contradictions.length} Contradiction
            {contradictions.length === 1 ? '' : 's'} &bull;{' '}
            {unresolvedItems.length} Open
          </p>
          <p
            className={`mt-0.5 text-[11px] ${
              wouldOvercommit
                ? 'text-rose-500'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {wouldOvercommit
              ? `Accepting puts week at ${hypotheticalIfCommitted}/${weeklyCapacityHours}h`
              : `Fits weekly capacity (${hypotheticalIfCommitted}/${weeklyCapacityHours}h)`}
          </p>
        </div>
      </section>

      {/* Side-by-Side Workbench */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT PANE: Original Raw Client Message with Pinned Quote Highlights */}
        <section
          aria-labelledby="raw-message-heading"
          className="bento-card flex flex-col rounded-[28px] p-6 lg:sticky lg:top-20 lg:col-span-5 lg:self-start"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
                Evidence Receipts
              </span>
              <h2
                id="raw-message-heading"
                className="mt-0.5 text-lg font-semibold tracking-tight"
              >
                Original Client Message
              </h2>
            </div>
            <span className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1 font-mono text-[11px] text-muted">
              Verbatim Grounded
            </span>
          </div>

          <p className="mt-2 text-xs text-muted">
            Click any quote badge on the right to jump to the exact highlighted
            phrase below. Unverified AI guesses are blocked.
          </p>

          <div className="bg-subtle mt-4 max-h-[520px] overflow-y-auto rounded-2xl border border-[var(--border-subtle)] p-4 text-sm leading-7 whitespace-pre-wrap">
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

          <div className="mt-4 flex flex-wrap gap-3 font-mono text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Confirmed Quote
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              Unclear / Vague
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Contradiction
            </span>
          </div>
        </section>

        {/* RIGHT PANE: Structured Brief + Top-5 Questions + Tasks + Snapshots */}
        <div className="space-y-4 lg:col-span-7">
          {/* Structured Brief Items */}
          <section
            aria-labelledby="brief-items-heading"
            className="bento-card rounded-[28px] p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-500">
                  Strict Anti-Assumption Brief
                </span>
                <h2
                  id="brief-items-heading"
                  className="mt-0.5 text-lg font-semibold tracking-tight"
                >
                  Confirmed ({confirmedItems.length}) vs. Unresolved (
                  {unresolvedItems.length})
                </h2>
              </div>
            </div>

            {project.summary && (
              <p className="bg-subtle mt-3 rounded-2xl border border-[var(--border-subtle)] p-3.5 text-sm leading-relaxed text-muted">
                {project.summary}
              </p>
            )}

            <ul className="mt-4 space-y-3">
              {items.map((item) => {
                const isEditing = editingItemId === item.id;
                const isSelected = activeItemId === item.id;
                const isContradiction = item.category === 'contradiction';

                return (
                  <li
                    key={item.id}
                    className={`bg-subtle rounded-2xl border p-4 transition-all ${
                      isSelected
                        ? 'border-indigo-500 ring-1 ring-indigo-500/30'
                        : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                            isContradiction
                              ? 'bg-rose-500/15 text-rose-500'
                              : item.status === 'confirmed'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : item.status === 'unclear'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isContradiction ? (
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          ) : item.status === 'confirmed' ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : item.status === 'unclear' ? (
                            <Clock className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {isContradiction
                            ? 'CONTRADICTION'
                            : item.status.toUpperCase()}
                        </span>

                        <span className="font-mono text-[11px] uppercase text-muted">
                          {item.category.replace(/_/g, ' ')}
                        </span>

                        {item.isLockedByFreelancer && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-indigo-500">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Locked
                          </span>
                        )}
                      </div>

                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItemId(item.id);
                            setEditValue(item.value);
                            setEditStatus(item.status);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      )}
                    </div>

                    <h3 className="mt-2 text-sm font-semibold">{item.label}</h3>

                    {isEditing ? (
                      <div className="mt-3 space-y-2.5">
                        <input
                          type="text"
                          aria-label={`Edit value for ${item.label}`}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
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
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium"
                          >
                            <option value="confirmed">Confirmed</option>
                            <option value="unclear">Unclear</option>
                            <option value="missing">
                              Missing (To be confirmed)
                            </option>
                          </select>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingItemId(null)}
                              className="rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-muted cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busyAction === `item-${item.id}`}
                              onClick={() => handleSaveItemEdit(item.id)}
                              className="rounded-full bg-[#18181b] px-4 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-black cursor-pointer"
                            >
                              Save &amp; Lock
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 text-sm text-muted">{item.value}</p>
                    )}

                    {item.verbatimQuote && (
                      <button
                        type="button"
                        onClick={() => focusQuoteInSource(item.id)}
                        className="mt-2.5 inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-left font-mono text-[11.5px] text-muted transition-colors hover:border-indigo-500/50 hover:text-[var(--text-main)] cursor-pointer"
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

          {/* Top-5 Prioritized Clarification Questions */}
          <section
            aria-labelledby="questions-heading"
            className="bento-card rounded-[28px] p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
                  Capped at 5 High-Impact Questions
                </span>
                <h2
                  id="questions-heading"
                  className="mt-0.5 text-lg font-semibold tracking-tight"
                >
                  Clarification Questions &amp; Client Link
                </h2>
              </div>

              {activeLink && (
                <button
                  type="button"
                  onClick={handleCopyQuestions}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#18181b] px-4 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                >
                  {copiedMsg ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {copiedMsg ? 'Copied Message + Link!' : 'Copy Questions + Link'}
                  </span>
                </button>
              )}
            </div>

            {!activeLink || activeLink.questions.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No clarification questions required — scope looks confirmed.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="bg-subtle flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-500/25 px-4 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-mono text-indigo-600 dark:text-indigo-300">
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <code>/q/{activeLink.token}</code>
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    Round {activeLink.roundNumber} &bull; {activeLink.status}
                  </span>
                </div>

                <ol className="space-y-2.5">
                  {activeLink.questions.map((q) => {
                    const isEditingQ = editingQuestionId === q.id;
                    return (
                      <li
                        key={q.id}
                        className="bg-subtle rounded-2xl border border-[var(--border-subtle)] p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-indigo-500">
                            Q{q.priorityOrder}
                          </span>
                          {!isEditingQ && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingQuestionId(q.id);
                                setEditQuestionText(q.questionText);
                              }}
                              className="text-xs font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
                            >
                              Edit
                            </button>
                          )}
                        </div>

                        {isEditingQ ? (
                          <div className="mt-2 space-y-2">
                            <textarea
                              rows={2}
                              aria-label={`Edit question ${q.priorityOrder}`}
                              value={editQuestionText}
                              onChange={(e) => setEditQuestionText(e.target.value)}
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-sm"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingQuestionId(null)}
                                className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveQuestionEdit(q.id)}
                                className="rounded-full bg-[#18181b] px-3.5 py-1 text-xs font-semibold text-white dark:bg-white dark:text-black cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="mt-1 text-sm font-medium">
                              {q.questionText}
                            </p>
                            {q.whyItMatters && (
                              <p className="mt-1 text-xs text-muted">
                                Why it matters: {q.whyItMatters}
                              </p>
                            )}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </section>

          {/* Linked Tasks & Scope Version History */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section className="bento-card rounded-[24px] p-5">
              <h2 className="text-base font-semibold tracking-tight">
                Clarity-Linked Tasks ({tasksList.length})
              </h2>
              <ul className="mt-3 space-y-2">
                {tasksList.map((task) => (
                  <li
                    key={task.id}
                    className="bg-subtle rounded-xl border border-[var(--border-subtle)] p-3 text-xs"
                  >
                    <p className="font-medium">{task.title}</p>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px]">
                      <span
                        className={
                          task.status === 'ready_to_start'
                            ? 'text-emerald-500'
                            : task.status === 'done'
                              ? 'text-indigo-500'
                              : 'text-amber-500'
                        }
                      >
                        {task.status.replace(/_/g, ' ')}
                      </span>
                      <span className="text-muted">{task.estimatedHours}h</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="bento-card rounded-[24px] p-5">
              <h2 className="inline-flex items-center gap-1.5 text-base font-semibold tracking-tight">
                <History className="h-4 w-4 text-indigo-500" aria-hidden="true" />
                <span>Scope Version History</span>
              </h2>
              <ul className="mt-3 space-y-2">
                {versions.map((ver) => (
                  <li
                    key={ver.id}
                    className="bg-subtle rounded-xl border border-[var(--border-subtle)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-semibold">v{ver.versionNumber}</span>
                      <span className="text-muted">
                        {ver.sourceType.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {ver.diffJson &&
                      ver.diffJson.flippedToConfirmed.length > 0 && (
                        <p className="mt-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Flipped to Confirmed:{' '}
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
        </div>
      </div>

      {/* Native <dialog> Confirmation for Project Deletion */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-dialog-title"
        className="bento-card m-auto w-full max-w-md rounded-[28px] p-6 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs"
      >
        <h2 id="delete-dialog-title" className="text-lg font-bold">
          Delete project &amp; client data?
        </h2>
        <p className="mt-2 text-sm text-muted">
          This permanently removes <strong>{project.title}</strong>, its raw
          client message, clarification links, and tasks from Neon DB.
        </p>
        <form method="dialog" className="mt-6 flex justify-end gap-2.5">
          <button
            type="submit"
            className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busyAction === 'delete'}
            onClick={handleDeleteConfirmed}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
          >
            {busyAction === 'delete' && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            <span>Delete Permanently</span>
          </button>
        </form>
      </dialog>
    </div>
  );
}
