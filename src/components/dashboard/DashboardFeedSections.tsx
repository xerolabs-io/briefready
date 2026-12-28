'use client';

import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import {
  formatRelativeTime,
  getEventBadge,
  getInitials,
  type ClientFeedItem,
} from './dashboardPagination';
import type { DashboardActivityItem } from './types';

interface CardPaginationFooterProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}

export function CardPaginationFooter({
  currentPage,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  onPageChange,
  itemLabel = 'entries',
}: CardPaginationFooterProps) {
  if (totalPages <= 1) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--t-hairline)] pt-3.5">
      <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
        {startIndex}&ndash;{endIndex} of {totalItems} {itemLabel}
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label={`Previous ${itemLabel} page`}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-text-strong)] transition-colors duration-150 hover:border-[var(--t-control-border)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
          <span>Prev</span>
        </button>

        <span className="home-font-mono px-2 text-[12px] text-[var(--t-text-secondary)] tabular-nums">
          {currentPage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label={`Next ${itemLabel} page`}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-text-strong)] transition-colors duration-150 hover:border-[var(--t-control-border)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

interface ActivityFeedListProps {
  items: readonly DashboardActivityItem[];
  renderedAtIso: string;
  copiedFollowUpId?: string | null;
  onCopyFollowUp?: (event: DashboardActivityItem) => void;
  onNavigate?: () => void;
}

export function ActivityFeedList({
  items,
  renderedAtIso,
  copiedFollowUpId,
  onCopyFollowUp,
  onNavigate,
}: ActivityFeedListProps) {
  return (
    <ul className="divide-y divide-[var(--t-hairline)]">
      {items.map((event) => {
        const isUrgent =
          Boolean(event.isUrgent) || event.eventType === 'link_overdue';
        const badge = getEventBadge(event.eventType);
        const badgeLabel =
          isUrgent && event.overdueHours
            ? `Overdue · ${event.overdueHours}h+`
            : badge.label;
        const isCopied = copiedFollowUpId === event.id;

        if (isUrgent) {
          return (
            <li key={event.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-col gap-2 rounded-xl border border-[var(--t-error)]/45 bg-[var(--t-error-bg)] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--t-error)] text-white">
                      <AlertTriangle
                        className="h-3 w-3"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="text-[15px] font-semibold leading-[1.4] text-[var(--t-on-error-bg)]">
                      {event.title}
                    </span>
                  </div>
                  <span
                    className={`home-font-mono shrink-0 rounded-md px-2.5 py-0.5 text-[11.5px] font-semibold ${badge.classes}`}
                  >
                    {badgeLabel}
                  </span>
                </div>

                {event.detail && (
                  <p className="pl-7.5 text-[13.5px] leading-[1.5] text-[var(--t-on-error-bg)]/90">
                    {event.detail}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pl-7.5 pt-1">
                  <span className="home-font-mono text-[12px] font-medium text-[var(--t-on-error-bg)]/80 tabular-nums">
                    Sent {formatRelativeTime(event.createdAtIso, renderedAtIso)}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {event.linkToken && onCopyFollowUp && (
                      <button
                        type="button"
                        onClick={() => onCopyFollowUp(event)}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-error)]/35 bg-[var(--t-surface-card)] px-2.5 py-1 text-[12px] font-semibold text-[var(--t-on-error-bg)] transition-colors hover:border-[var(--t-error)]"
                      >
                        {isCopied ? (
                          <Check
                            className="h-3.5 w-3.5 text-[var(--t-success)]"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {isCopied ? 'Copied Follow-Up' : 'Copy Follow-Up'}
                        </span>
                      </button>
                    )}

                    {event.projectId && (
                      <Link
                        href={`/projects/${event.projectId}`}
                        onClick={onNavigate}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[var(--t-error)] px-2.5 py-1 text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
                      >
                        <span>Review &amp; Nudge</span>
                        <ArrowUpRight
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        }

        return (
          <li
            key={event.id}
            className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="text-[15px] font-medium leading-[1.45] text-[var(--t-text-strong)]">
                {event.title}
              </span>
              <span
                className={`home-font-mono shrink-0 rounded-md px-2.5 py-0.5 text-[11.5px] font-medium ${badge.classes}`}
              >
                {badgeLabel}
              </span>
            </div>

            {event.detail && (
              <p className="text-[13.5px] leading-[1.5] text-[var(--t-text-secondary)]">
                {event.detail}
              </p>
            )}

            <div className="flex items-center gap-3 pt-0.5">
              <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                {formatRelativeTime(event.createdAtIso, renderedAtIso)}
              </span>
              {event.projectId && (
                <Link
                  href={`/projects/${event.projectId}`}
                  onClick={onNavigate}
                  className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--t-accent)] hover:underline"
                >
                  <span>Open</span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

interface ClientFeedListProps {
  items: readonly ClientFeedItem[];
  renderedAtIso: string;
  copiedToken: string | null;
  onCopyLink: (token: string) => void;
  maxAnswersPerReply?: number;
  onNavigate?: () => void;
}

export function ClientFeedList({
  items,
  renderedAtIso,
  copiedToken,
  onCopyLink,
  maxAnswersPerReply,
  onNavigate,
}: ClientFeedListProps) {
  return (
    <div className="flex flex-col gap-3.5">
      {items.map((item) => {
        if (item.kind === 'answered') {
          const { reply } = item;
          const visibleAnswers =
            typeof maxAnswersPerReply === 'number'
              ? reply.answers.slice(0, maxAnswersPerReply)
              : reply.answers;
          const hiddenAnswerCount = reply.answers.length - visibleAnswers.length;

          return (
            <div
              key={`reply-${reply.linkId}`}
              className="flex flex-col gap-4 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="home-font-mono flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--t-primary)] text-[12px] font-medium text-[var(--t-on-primary)]">
                    {getInitials(reply.clientName)}
                  </span>
                  <div className="flex flex-col">
                    <span className="home-font-display text-[16px] font-semibold text-[var(--t-text-strong)]">
                      {reply.clientName}
                    </span>
                    <span className="text-[13px] text-[var(--t-text-muted)]">
                      {reply.projectTitle}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                    {formatRelativeTime(reply.submittedAtIso, renderedAtIso)}
                  </span>
                  <span className="home-font-mono rounded-md bg-[var(--t-success-bg)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--t-on-success-bg)]">
                    Answered
                  </span>
                </div>
              </div>

              {reply.clientNote && (
                <div className="rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-3.5 py-2.5">
                  <span className="text-[13.5px] text-[var(--t-text-secondary)]">
                    &ldquo;{reply.clientNote}&rdquo;
                  </span>
                </div>
              )}

              <ul className="flex flex-col gap-3 border-t border-[var(--t-hairline)] pt-3">
                {visibleAnswers.map((answer) => (
                  <li key={answer.id} className="flex flex-col gap-0.5">
                    <span className="text-[13px] text-[var(--t-text-muted)]">
                      {answer.questionText}
                    </span>
                    <span className="text-[14.5px] font-medium leading-[1.45] text-[var(--t-text-strong)]">
                      {answer.answerText || 'No response entered'}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {hiddenAnswerCount > 0 ? (
                  <span className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                    +{hiddenAnswerCount} more answers
                  </span>
                ) : (
                  <span />
                )}

                <Link
                  href={`/projects/${reply.projectId}`}
                  onClick={onNavigate}
                  className="inline-flex items-center gap-1 text-[13.5px] font-medium text-[var(--t-accent)] hover:underline"
                >
                  <span>Review project brief</span>
                  <ArrowRight
                    className="h-3.5 w-3.5"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          );
        }

        const { project } = item;
        return (
          <div
            key={`waiting-${project.id}`}
            className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="home-font-mono flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--t-surface-high)] text-[12px] font-medium text-[var(--t-text-strong)]">
                {getInitials(project.clientName)}
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="home-font-display truncate text-[15.5px] font-semibold text-[var(--t-text-strong)]">
                  {project.clientName}
                </span>
                <span className="truncate text-[13px] text-[var(--t-text-muted)] tabular-nums">
                  {project.title} &middot; {project.activeLinkQuestionCount}{' '}
                  questions awaiting reply
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {project.activeLinkToken && (
                <button
                  type="button"
                  onClick={() => onCopyLink(project.activeLinkToken!)}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] transition-colors duration-150 hover:border-[var(--t-control-border)]"
                >
                  {copiedToken === project.activeLinkToken ? (
                    <>
                      <Check
                        className="h-3.5 w-3.5 text-[var(--t-success)]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span aria-live="polite">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy
                        className="h-3.5 w-3.5 text-[var(--t-text-muted)]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              )}

              <Link
                href={`/projects/${project.id}`}
                onClick={onNavigate}
                className="inline-flex min-h-9 items-center rounded-lg bg-[var(--t-primary)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--t-on-primary)] transition-colors duration-150 hover:bg-[var(--t-primary-hover)]"
              >
                Open
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface DashboardListDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  size?: 'md' | 'lg';
  headerControls?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export function DashboardListDialog({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  headerControls,
  footer,
  children,
}: DashboardListDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      if (!dialog.open) {
        dialog.showModal();
      }
      return () => {
        document.body.style.overflow = prevOverflow;
        if (dialog.open) {
          dialog.close();
        }
      };
    }

    if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className={`m-auto max-h-[min(86vh,48rem)] max-w-none overflow-hidden rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-0 text-[var(--t-text)] shadow-2xl backdrop:bg-[#091426]/55 backdrop:backdrop-blur-xs dark:backdrop:bg-black/70 ${
        size === 'lg'
          ? 'w-[min(56rem,calc(100vw-1.5rem))]'
          : 'w-[min(46rem,calc(100vw-1.5rem))]'
      }`}
    >
      <div className="flex max-h-[min(86vh,48rem)] flex-col">
        <div className="flex flex-col gap-3 border-b border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2
                id={headingId}
                className="home-font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]"
              >
                {title}
              </h2>
              <p className="text-[13.5px] text-[var(--t-text-secondary)]">
                {subtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title} dialog`}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)] transition-colors duration-150 hover:border-[var(--t-control-border)] hover:text-[var(--t-text-strong)]"
            >
              <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          {headerControls}
        </div>

        <div className="subtle-scrollbar flex-1 overflow-y-auto overscroll-contain px-6 py-5">
          {children}
        </div>

        {footer && (
          <div className="bg-[var(--t-surface-card)] px-6 pb-4">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
