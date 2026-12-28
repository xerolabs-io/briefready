'use client';

import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  HelpCircle,
  History,
  Loader2,
  Lock,
  MessageSquarePlus,
  PenTool,
  Quote,
  ShieldAlert,
  Sparkles,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { DashboardListDialog } from '@/components/dashboard/DashboardFeedSections';
import type {
  RoomDocument,
  RoomItem,
  RoomMessage,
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
  messages?: RoomMessage[];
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
  onOpenPasteReply: () => void;
  onOpenDocumentEditor: (
    doc: RoomDocument,
    mode?: 'preview' | 'edit' | 'sign',
  ) => void;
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

const BRIEF_PREVIEW_LIMIT = 5;

export function ProjectBriefTab({
  project,
  items,
  versions,
  tasks,
  documents,
  messages = [],
  weeklyCapacityHours,
  committedHoursElsewhere,
  busyAction,
  onSaveItemEdit,
  onSaveEstimatedEffort,
  onToggleTask,
  onAskAiDoubt,
  onOpenPasteReply,
  onOpenDocumentEditor,
}: ProjectBriefTabProps) {
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [itemFilter, setItemFilter] = useState<'all' | 'open' | 'confirmed'>(
    'all',
  );
  const [fullBriefOpen, setFullBriefOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editStatus, setEditStatus] = useState<
    'confirmed' | 'unclear' | 'missing'
  >('confirmed');
  const [editingEffort, setEditingEffort] = useState(false);
  const [effortMinDraft, setEffortMinDraft] = useState('');
  const [effortMaxDraft, setEffortMaxDraft] = useState('');

  const pastedReplies = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.messageKind === 'intake_note' &&
          m.metadataJson?.sourceType === 'pasted_reply',
      ),
    [messages],
  );

  const segments = useMemo(
    () => buildHighlightedSegments(project.rawMessage, items, activeItemId),
    [project.rawMessage, items, activeItemId],
  );

  const confirmedCount = items.filter((i) => i.status === 'confirmed').length;
  const unresolvedCount = items.length - confirmedCount;
  const contradictionsCount = items.filter(
    (i) => i.category === 'contradiction' && i.status !== 'confirmed',
  ).length;

  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        if (itemFilter === 'open') return item.status !== 'confirmed';
        if (itemFilter === 'confirmed') return item.status === 'confirmed';
        return true;
      }),
    [items, itemFilter],
  );

  const projectHoursMax =
    project.estimatedHoursMax ?? project.estimatedHoursMin ?? 0;
  const hypotheticalIfCommitted = committedHoursElsewhere + projectHoursMax;
  const wouldOvercommit = hypotheticalIfCommitted > weeklyCapacityHours;
  const capacityPct = Math.min(
    100,
    Math.round(
      (hypotheticalIfCommitted / Math.max(1, weeklyCapacityHours)) * 100,
    ),
  );

  function focusQuoteInSource(itemId: string) {
    setActiveItemId(itemId);
    const el = document.getElementById(`quote-span-${itemId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  const previewItems = useMemo(
    () => filteredItems.slice(0, BRIEF_PREVIEW_LIMIT),
    [filteredItems],
  );
  const hiddenCount = filteredItems.length - previewItems.length;

  function renderBriefFilterTabs() {
    return (
      <div
        role="group"
        aria-label="Filter brief requirements"
        className="inline-flex w-fit items-center gap-1 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1"
      >
        {(
          [
            { id: 'all', label: `All (${items.length})` },
            { id: 'open', label: `Open (${unresolvedCount})` },
            { id: 'confirmed', label: `Confirmed (${confirmedCount})` },
          ] as const
        ).map((tab) => {
          const isActive = itemFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setItemFilter(tab.id)}
              className={`min-h-8 cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-medium tabular-nums transition-colors ${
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
    );
  }

  function renderRequirementRow(item: RoomItem, insideModal: boolean) {
    const isEditing = editingItemId === item.id;
    const isSelected = activeItemId === item.id;
    const isContradiction = item.category === 'contradiction';

    return (
      <li
        key={item.id}
        className={`py-4 first:pt-0 last:pb-0 transition-colors ${
          isSelected
            ? '-mx-3 rounded-xl bg-[var(--t-accent-soft)]/35 px-3'
            : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`home-font-mono inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium ${
                isContradiction
                  ? 'bg-[var(--t-error-bg)] text-[var(--t-on-error-bg)]'
                  : item.status === 'confirmed'
                    ? 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]'
                    : item.status === 'unclear'
                      ? 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]'
                      : 'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)]'
              }`}
            >
              {isContradiction ? (
                <ShieldAlert
                  className="h-3 w-3"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              ) : item.status === 'confirmed' ? (
                <CheckCircle2
                  className="h-3 w-3"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              ) : item.status === 'unclear' ? (
                <Clock className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <AlertTriangle
                  className="h-3 w-3"
                  strokeWidth={1.5}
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
              <span className="home-font-mono inline-flex items-center gap-1 rounded-md bg-[var(--t-accent-soft)] px-2 py-0.5 text-[12px] font-medium text-[var(--t-on-accent-soft)]">
                <Lock className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                Locked
              </span>
            )}
          </div>

          {!isEditing && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (insideModal) setFullBriefOpen(false);
                  onAskAiDoubt(
                    `Clarify what "${item.label}" (${item.value}) means in practice for this project—including technical scope, effort, and anything else I should ask ${project.clientName}.`,
                  );
                }}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-accent)] transition-colors hover:border-[var(--t-accent)]"
              >
                <HelpCircle
                  className="h-3 w-3"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>Ask AI</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingItemId(item.id);
                  setEditValue(item.value);
                  setEditStatus(item.status);
                }}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-text-secondary)] transition-colors hover:border-[var(--t-control-border)] hover:text-[var(--t-text-strong)]"
              >
                <Edit3
                  className="h-3 w-3"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>Edit</span>
              </button>
            </div>
          )}
        </div>

        <h3 className="mt-2.5 text-[15px] font-semibold text-[var(--t-text-strong)]">
          {item.label}
        </h3>

        {isEditing ? (
          <div className="mt-3 space-y-2.5">
            <input
              type="text"
              aria-label={`Edit value for ${item.label}`}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                aria-label={`Status for ${item.label}`}
                value={editStatus}
                onChange={(e) =>
                  setEditStatus(
                    e.target.value as 'confirmed' | 'unclear' | 'missing',
                  )
                }
                className="min-h-9 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)]"
              >
                <option value="confirmed">Confirmed</option>
                <option value="unclear">Needs clarity</option>
                <option value="missing">Missing</option>
              </select>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingItemId(null)}
                  className="min-h-9 cursor-pointer rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-secondary)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction === `item-${item.id}`}
                  onClick={async () => {
                    await onSaveItemEdit(item.id, editValue, editStatus);
                    setEditingItemId(null);
                  }}
                  className="min-h-9 cursor-pointer rounded-xl bg-[var(--t-primary)] px-4 py-1.5 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
                >
                  Save &amp; Lock
                </button>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-[14px] leading-[1.55] text-[var(--t-text-secondary)]">
            {item.value}
          </p>
        )}

        {item.verbatimQuote && (
          <button
            type="button"
            onClick={() => {
              if (insideModal) {
                setFullBriefOpen(false);
                window.setTimeout(() => focusQuoteInSource(item.id), 40);
                return;
              }
              focusQuoteInSource(item.id);
            }}
            className="mt-2.5 inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-left text-[12px] text-[var(--t-text-muted)] transition-colors hover:border-[var(--t-accent)] hover:text-[var(--t-text-strong)]"
          >
            <Quote
              className="h-3 w-3 shrink-0 text-[var(--t-accent)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span className="truncate">&ldquo;{item.verbatimQuote}&rdquo;</span>
          </button>
        )}
      </li>
    );
  }

  return (
    <div className="space-y-5">
      {/* 4-Card Key Snapshot Strip */}
      <section
        aria-label="Project overview snapshot"
        className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-5 shadow-[var(--t-shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
              Timeline
            </span>
            <Calendar
              className="h-4 w-4 text-[var(--t-accent)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
          <p className="home-font-display text-[19px] font-semibold leading-[1.3] text-[var(--t-text-strong)]">
            {project.deadlineText}
          </p>
        </div>

        <div className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-5 shadow-[var(--t-shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
              Budget
            </span>
            <Wallet
              className="h-4 w-4 text-[var(--t-success)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
          <p className="home-font-display text-[19px] font-semibold leading-[1.3] text-[var(--t-text-strong)]">
            {project.budgetText}
          </p>
        </div>

        <div className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-5 shadow-[var(--t-shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock
                className="h-4 w-4 text-[var(--t-accent)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
                Estimated effort
              </span>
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
                className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-[var(--t-accent)] hover:underline"
              >
                <Edit3 className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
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
              className="space-y-2.5"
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
                  className="min-h-8 w-16 rounded-lg border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[13px] font-semibold text-[var(--t-text-strong)] tabular-nums focus:border-[var(--t-accent)] focus:outline-none"
                />
                <span className="text-[13px] text-[var(--t-text-muted)]">&ndash;</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  aria-label="Maximum estimated hours"
                  value={effortMaxDraft}
                  onChange={(e) => setEffortMaxDraft(e.target.value)}
                  className="min-h-8 w-16 rounded-lg border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[13px] font-semibold text-[var(--t-text-strong)] tabular-nums focus:border-[var(--t-accent)] focus:outline-none"
                />
                <span className="home-font-mono text-[12px] text-[var(--t-text-muted)]">
                  hrs
                </span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busyAction === 'effort'}
                  onClick={() => setEditingEffort(false)}
                  className="cursor-pointer rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1 text-[12px] font-medium text-[var(--t-text-secondary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction === 'effort'}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--t-primary)] px-3 py-1 text-[12px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:opacity-60"
                >
                  {busyAction === 'effort' && (
                    <Loader2
                      className="h-3 w-3 animate-spin"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  )}
                  <span>Save</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col gap-1">
              <p className="home-font-display text-[19px] font-semibold leading-[1.3] text-[var(--t-text-strong)] tabular-nums">
                {project.estimatedHoursMin !== null &&
                project.estimatedHoursMin === project.estimatedHoursMax
                  ? `${project.estimatedHoursMin} hrs`
                  : `${project.estimatedHoursMin ?? '?'}–${project.estimatedHoursMax ?? '?'} hrs`}
              </p>
              <p className="home-font-mono text-[12px] text-[var(--t-text-muted)]">
                Verify before locking quote
              </p>
            </div>
          )}
        </div>

        <div
          className={`flex h-full flex-col justify-between gap-3 rounded-2xl border bg-[var(--t-surface-card)] p-5 shadow-[var(--t-shadow-card)] ${
            wouldOvercommit
              ? 'border-[var(--t-error)]'
              : 'border-[var(--t-hairline)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
              Schedule fit
            </span>
            <span
              className={`home-font-mono text-[12px] font-medium tabular-nums ${
                wouldOvercommit
                  ? 'text-[var(--t-error)]'
                  : 'text-[var(--t-success)]'
              }`}
            >
              {hypotheticalIfCommitted}/{weeklyCapacityHours}h
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <p className="home-font-display text-[19px] font-semibold leading-[1.3] text-[var(--t-text-strong)] tabular-nums">
              {unresolvedCount} open detail{unresolvedCount === 1 ? '' : 's'}
              {contradictionsCount > 0
                ? ` · ${contradictionsCount} conflict`
                : ''}
            </p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--t-surface-high)]">
              <div
                className={`h-full rounded-full transition-[width,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  wouldOvercommit
                    ? 'bg-[var(--t-error)]'
                    : 'bg-[var(--t-success)]'
                }`}
                style={{ width: `${capacityPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Side-by-Side Evidence & Brief Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Original Client Message + Doubt Clarifier */}
        <section
          aria-labelledby="raw-message-heading"
          className="flex flex-col gap-4 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] lg:sticky lg:top-24 lg:col-span-5 lg:self-start"
        >
          <div>
            <h2
              id="raw-message-heading"
              className="home-font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]"
            >
              Original Client Message
            </h2>
            <p className="mt-1 text-[13px] text-[var(--t-text-secondary)]">
              Every brief point traces back to what {project.clientName} wrote.
            </p>
          </div>

          <div className="subtle-scrollbar max-h-[460px] overflow-y-auto rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 text-[14px] leading-[1.7] text-[var(--t-text)] whitespace-pre-wrap">
            {segments.map((seg, idx) => {
              if (!seg.itemId) {
                return <span key={idx}>{seg.text}</span>;
              }
              const isSelected = seg.itemId === activeItemId;
              const tone = seg.isContradiction
                ? 'bg-[var(--t-error-bg)] text-[var(--t-on-error-bg)] border-b-2 border-[var(--t-error)]'
                : seg.status === 'confirmed'
                  ? 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)] border-b-2 border-[var(--t-success)]'
                  : 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)] border-b-2 border-[var(--t-warning)]';

              return (
                <mark
                  key={`${seg.itemId}-${idx}`}
                  id={`quote-span-${seg.itemId}`}
                  onClick={() => setActiveItemId(seg.itemId)}
                  className={`cursor-pointer rounded px-1 py-0.5 transition-all ${tone} ${
                    isSelected ? 'ring-2 ring-[var(--t-accent)] ring-offset-1' : ''
                  }`}
                >
                  {seg.text}
                </mark>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12px] text-[var(--t-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--t-success)]" />
              Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--t-warning)]" />
              Needs clarity
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--t-error)]" />
              Conflict
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--t-hairline)] pt-4">
            <span className="text-[13px] text-[var(--t-text-muted)]">
              Got a client reply or need clarity?
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenPasteReply}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--t-primary)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
              >
                <MessageSquarePlus
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>Paste Client Reply</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onAskAiDoubt(
                    `Can you break down the technical requirements in ${project.clientName}'s original message in plain terms, and highlight anything subtle I might overlook?`,
                  )
                }
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
              >
                <HelpCircle
                  className="h-3.5 w-3.5 text-[var(--t-accent)]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>Ask AI to explain</span>
              </button>
            </div>
          </div>

          {pastedReplies.length > 0 && (
            <div className="space-y-2 border-t border-[var(--t-hairline)] pt-4">
              <p className="home-font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--t-text-muted)]">
                Follow-up Replies Added ({pastedReplies.length})
              </p>
              <div className="space-y-2">
                {pastedReplies.slice(-3).map((reply) => {
                  const ch =
                    typeof reply.metadataJson?.channel === 'string'
                      ? reply.metadataJson.channel
                      : 'follow-up';
                  return (
                    <div
                      key={reply.id}
                      className="rounded-xl border border-[var(--t-hairline)] border-l-2 border-l-[var(--t-accent)] bg-[var(--t-surface-low)] px-3.5 py-2.5 text-[13px] text-[var(--t-text-secondary)]"
                    >
                      <span className="home-font-mono mr-2 text-[11px] font-semibold uppercase text-[var(--t-accent)]">
                        {ch}
                      </span>
                      <span>{reply.content}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Structured Brief Breakdown */}
        <div className="space-y-5 lg:col-span-7">
          <section
            aria-labelledby="brief-items-heading"
            className="flex flex-col gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)]"
          >
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2
                  id="brief-items-heading"
                  className="home-font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]"
                >
                  Brief Overview
                </h2>
                <p className="home-font-mono mt-0.5 text-[12px] text-[var(--t-text-muted)] tabular-nums">
                  {confirmedCount} confirmed &middot; {unresolvedCount} needing
                  clarification
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {renderBriefFilterTabs()}
                {items.length > BRIEF_PREVIEW_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setFullBriefOpen(true)}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1 text-[12px] font-medium text-[var(--t-accent)] tabular-nums transition-colors hover:border-[var(--t-accent)]"
                  >
                    <span>View full ({items.length})</span>
                    <ArrowUpRight
                      className="h-3.5 w-3.5"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            </div>

            {project.summary && (
              <p className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 text-[14px] leading-[1.6] text-[var(--t-text)]">
                {project.summary}
              </p>
            )}

            {filteredItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-6 text-center">
                <p className="text-[14px] font-medium text-[var(--t-text-strong)]">
                  No requirements in this filter
                </p>
                <p className="mt-1 text-[13px] text-[var(--t-text-muted)]">
                  Switch filters above to view the rest of the brief.
                </p>
              </div>
            ) : (
              <>
                <ul className="divide-y divide-[var(--t-hairline)]">
                  {previewItems.map((item) => renderRequirementRow(item, false))}
                </ul>

                {hiddenCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--t-hairline)] pt-3.5">
                    <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                      Showing {previewItems.length} of {filteredItems.length}{' '}
                      requirements
                    </span>
                    <button
                      type="button"
                      onClick={() => setFullBriefOpen(true)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-medium text-[var(--t-accent)] hover:underline"
                    >
                      <span>View all {filteredItems.length} details</span>
                      <ArrowUpRight
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Bottom Tasks & Revision Log */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <section className="flex flex-col gap-4 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)]">
              <h2 className="home-font-display text-[17px] font-semibold tracking-[-0.015em] text-[var(--t-text-strong)] tabular-nums">
                Project Tasks ({tasks.length})
              </h2>
              {tasks.length === 0 ? (
                <p className="text-[13px] text-[var(--t-text-muted)]">
                  No tasks created for this project yet.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--t-hairline)]">
                  {tasks.map((task) => {
                    const isBlocked =
                      task.status === 'blocked_waiting_on_client';
                    const isDone = task.status === 'done';

                    return (
                      <li
                        key={task.id}
                        className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <button
                            type="button"
                            disabled={
                              isBlocked || busyAction === `task-${task.id}`
                            }
                            onClick={() => void onToggleTask(task)}
                            aria-label={task.title}
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                              isBlocked
                                ? 'cursor-not-allowed border-[var(--t-warning)]/40 bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]'
                                : isDone
                                  ? 'cursor-pointer border-[var(--t-accent)] bg-[var(--t-accent)] text-[var(--t-on-accent)]'
                                  : 'cursor-pointer border-[var(--t-control-border)] bg-[var(--t-surface-card)] hover:border-[var(--t-accent)]'
                            }`}
                          >
                            {busyAction === `task-${task.id}` ? (
                              <Loader2
                                className="h-3 w-3 animate-spin"
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                            ) : isDone ? (
                              <Check
                                className="h-3 w-3"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                            ) : isBlocked ? (
                              <Clock
                                className="h-3 w-3"
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                            ) : null}
                          </button>
                          <p
                            className={`text-[13px] font-medium leading-[1.45] ${
                              isDone
                                ? 'text-[var(--t-text-muted)] line-through'
                                : 'text-[var(--t-text-strong)]'
                            }`}
                          >
                            {task.title}
                          </p>
                        </div>
                        <span className="home-font-mono shrink-0 text-[12px] text-[var(--t-text-muted)] tabular-nums">
                          {task.estimatedHours}h
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="flex flex-col gap-4 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)]">
              <h2 className="home-font-display inline-flex items-center gap-2 text-[17px] font-semibold tracking-[-0.015em] text-[var(--t-text-strong)]">
                <History
                  className="h-4 w-4 text-[var(--t-accent)]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>Brief Updates</span>
              </h2>
              <ul className="divide-y divide-[var(--t-hairline)]">
                {versions.map((ver) => (
                  <li key={ver.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-[var(--t-text-strong)]">
                        {formatVersionSource(ver.sourceType)}
                      </span>
                      <div className="flex items-center gap-2">
                        {ver.integrityStatus === 'tampered' && (
                          <span className="home-font-mono rounded-md bg-[var(--t-error-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-error-bg)]">
                            Needs re-check
                          </span>
                        )}
                        {ver.integrityStatus === 'verified' && (
                          <span className="home-font-mono rounded-md bg-[var(--t-success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-success-bg)]">
                            Verified
                          </span>
                        )}
                        {ver.integrityStatus === 'unsealed' && (
                          <span className="home-font-mono rounded-md bg-[var(--t-warning-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-warning-bg)]">
                            Draft
                          </span>
                        )}
                        <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                          Rev {ver.versionNumber}
                        </span>
                      </div>
                    </div>
                    {ver.diffJson &&
                      ver.diffJson.flippedToConfirmed.length > 0 && (
                        <p className="mt-1.5 text-[12px] font-medium text-[var(--t-success)]">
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
          <section className="flex flex-col gap-4 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="home-font-display inline-flex items-center gap-2 text-[17px] font-semibold tracking-[-0.015em] text-[var(--t-text-strong)] tabular-nums">
                  <FileText
                    className="h-4 w-4 text-[var(--t-accent)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>Agreements &amp; Documents ({documents.length})</span>
                </h2>
                <p className="mt-1 text-[13px] text-[var(--t-text-secondary)]">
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
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
              >
                <Sparkles
                  className="h-3.5 w-3.5 text-[var(--t-accent)]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>Draft Agreement PDF</span>
              </button>
            </div>

            {documents.length === 0 ? (
              <p className="text-[13px] text-[var(--t-text-muted)]">
                No documents generated yet. Ask the AI assistant to prepare a
                Scope Agreement or Client Proposal anytime.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--t-hairline)]">
                {documents.map((doc) => {
                  const isTampered = doc.integrityStatus === 'tampered';
                  const isUnsealed = doc.integrityStatus === 'unsealed';
                  const isExportBlocked = !isDocumentExportAllowed(
                    doc.integrityStatus,
                  );
                  return (
                    <li
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-[14px] font-semibold text-[var(--t-text-strong)]">
                            {doc.title}
                          </p>
                          {isTampered && (
                            <span className="home-font-mono rounded-md bg-[var(--t-error-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-error-bg)]">
                              Needs review &mdash; Export disabled
                            </span>
                          )}
                          {doc.integrityStatus === 'verified' && (
                            <span className="home-font-mono rounded-md bg-[var(--t-success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-success-bg)]">
                              {doc.isScopeLocked
                                ? 'Client Signed & Locked'
                                : doc.signedAt
                                  ? 'Freelancer Signed'
                                  : 'Ready to export'}
                            </span>
                          )}
                          {!doc.isScopeLocked && doc.clientApprovalToken && (
                            <span className="home-font-mono rounded-md bg-[var(--t-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-accent-soft)]">
                              Sign-off link live
                            </span>
                          )}
                          {isUnsealed && (
                            <span className="home-font-mono rounded-md bg-[var(--t-warning-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-warning-bg)]">
                              Regenerate to export
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[12px] text-[var(--t-text-muted)]">
                          {doc.docType === 'agreement'
                            ? 'Scope Agreement'
                            : doc.docType === 'proposal'
                              ? 'Client Proposal'
                              : 'Scope Summary'}
                          {doc.subtitle ? ` · ${doc.subtitle}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenDocumentEditor(doc, 'preview')}
                          className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
                        >
                          <Eye
                            className="h-3.5 w-3.5 text-[var(--t-text-muted)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>Preview</span>
                        </button>

                        <Link
                          href={`/projects/${project.id}/documents/${doc.id}`}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
                        >
                          {doc.isScopeLocked ? (
                            <Lock
                              className="h-3.5 w-3.5 text-emerald-500"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          ) : (
                            <PenTool
                              className="h-3.5 w-3.5 text-[var(--t-accent)]"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {doc.isScopeLocked ? 'Open studio' : 'Edit & sign'}
                          </span>
                        </Link>

                        {!doc.isScopeLocked && doc.clientApprovalToken && (
                          <a
                            href={`/q/${doc.clientApprovalToken}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12px] font-medium text-[var(--t-accent)] transition-colors hover:border-[var(--t-accent)]"
                          >
                            <span>Client link</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}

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
                              deliverables: doc.deliverablesJson,
                              milestones: doc.milestonesJson,
                              disclaimer: doc.disclaimer,
                              isScopeLocked: doc.isScopeLocked,
                              signature:
                                doc.signatureDataUrl && doc.signedByName
                                  ? {
                                      dataUrl: doc.signatureDataUrl,
                                      signedByName: doc.signedByName,
                                      signedByRole: doc.signedByRole,
                                      signedAtIso: doc.signedAt,
                                    }
                                  : null,
                              clientSignature:
                                doc.clientSignatureDataUrl &&
                                doc.clientSignedByName
                                  ? {
                                      dataUrl: doc.clientSignatureDataUrl,
                                      signedByName: doc.clientSignedByName,
                                      signedAtIso: doc.clientSignedAt,
                                    }
                                  : null,
                            });
                          }}
                          className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--t-primary)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Download
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>
                            {isExportBlocked ? 'Export Blocked' : 'Download PDF'}
                          </span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
      <DashboardListDialog
        open={fullBriefOpen}
        onClose={() => setFullBriefOpen(false)}
        title="Full Brief Overview"
        subtitle={`${project.title} · ${confirmedCount} confirmed, ${unresolvedCount} needing clarification`}
        size="lg"
        headerControls={renderBriefFilterTabs()}
      >
        <div className="space-y-5">
          {project.summary && (
            <p className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 text-[14px] leading-[1.6] text-[var(--t-text)]">
              {project.summary}
            </p>
          )}

          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-8 text-center">
              <p className="text-[14px] font-medium text-[var(--t-text-strong)]">
                No requirements in this filter
              </p>
              <p className="mt-1 text-[13px] text-[var(--t-text-muted)]">
                Switch filters above to view the rest of the brief.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--t-hairline)]">
              {filteredItems.map((item) => renderRequirementRow(item, true))}
            </ul>
          )}
        </div>
      </DashboardListDialog>
    </div>
  );
}
