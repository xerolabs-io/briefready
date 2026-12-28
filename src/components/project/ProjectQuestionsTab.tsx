'use client';

import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  ExternalLink,
  MessageSquare,
  MessageSquarePlus,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { RoomLink, RoomProject } from '@/components/project/types';

interface ProjectQuestionsTabProps {
  project: RoomProject;
  links: RoomLink[];
  busyAction: string | null;
  copiedLinkId: string | null;
  onCopyClientMessage: (link: RoomLink) => void;
  onOpenChatTab: () => void;
  onCreateDraftRound: () => Promise<void>;
  onOpenPasteReplyForRound: (link: RoomLink) => void;
}

function getRoundBadge(status: string) {
  if (status === 'submitted') {
    return {
      label: 'Client replied',
      classes: 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]',
      dotClass: 'bg-[var(--t-success)]',
    };
  }
  if (status === 'active') {
    return {
      label: 'Awaiting reply',
      classes: 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]',
      dotClass: 'bg-[var(--t-accent)]',
    };
  }
  if (status === 'draft') {
    return {
      label: 'Draft — needs approval',
      classes: 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]',
      dotClass: 'bg-[var(--t-warning)]',
    };
  }
  return {
    label: status,
    classes:
      'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)]',
    dotClass: 'bg-[var(--t-text-muted)]',
  };
}

export function ProjectQuestionsTab({
  project,
  links,
  busyAction,
  copiedLinkId,
  onCopyClientMessage,
  onOpenChatTab,
  onCreateDraftRound,
  onOpenPasteReplyForRound,
}: ProjectQuestionsTabProps) {
  const orderedRounds = useMemo(
    () => [...links].sort((a, b) => a.roundNumber - b.roundNumber),
    [links],
  );

  const latestRound = orderedRounds[orderedRounds.length - 1] ?? null;
  const [selectedRoundId, setSelectedRoundId] = useState<string | null>(null);

  const activeRound = useMemo(
    () =>
      orderedRounds.find((r) => r.id === selectedRoundId) ?? latestRound ?? null,
    [orderedRounds, selectedRoundId, latestRound],
  );

  const hasOpenRound = links.some(
    (l) => l.status === 'draft' || l.status === 'active',
  );

  const totalQuestions = links.reduce((sum, l) => sum + l.questions.length, 0);
  const confirmedQuestions = links.reduce(
    (sum, l) =>
      sum + l.questions.filter((q) => q.answerClarity === 'confirmed').length,
    0,
  );

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <h2 className="home-font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]">
              Client Questions &amp; Replies
            </h2>
            <p className="text-[14px] text-[var(--t-text-secondary)]">
              Every question sent to {project.clientName} paired directly with
              the answers they submitted.
            </p>
            {links.length > 0 && (
              <p className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                {links.length} round{links.length === 1 ? '' : 's'} &middot;{' '}
                {confirmedQuestions} of {totalQuestions} answered
              </p>
            )}
          </div>

          {!hasOpenRound && (
            <button
              type="button"
              disabled={busyAction === 'new-round'}
              onClick={async () => {
                await onCreateDraftRound();
                onOpenChatTab();
              }}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:opacity-60"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Start Follow-Up Round</span>
            </button>
          )}
        </div>

        {orderedRounds.length > 0 && (
          <div className="mt-5 border-t border-[var(--t-hairline)] pt-4">
            <div
              role="tablist"
              aria-label="Clarification rounds"
              className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1"
            >
              {orderedRounds.map((round) => {
                const isSelected = activeRound?.id === round.id;
                const badge = getRoundBadge(round.status);

                return (
                  <button
                    key={round.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedRoundId(round.id)}
                    className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                        : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${badge.dotClass}`}
                      aria-hidden="true"
                    />
                    <span>Round {round.roundNumber}</span>
                    <span className="home-font-mono text-[11px] opacity-75">
                      ({round.questions.length})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {!activeRound ? (
        <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-10 text-center shadow-[var(--t-shadow-card)]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-accent)]">
            <MessageSquare
              className="h-5 w-5"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
          <h3 className="home-font-display mt-3 text-[18px] font-semibold text-[var(--t-text-strong)]">
            No clarification rounds yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-[14px] text-[var(--t-text-secondary)]">
            Use the AI Assistant tab to draft questions and approve a shareable
            client link.
          </p>
          <button
            type="button"
            onClick={onOpenChatTab}
            className="mt-5 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Open AI Assistant</span>
          </button>
        </section>
      ) : (
        (() => {
          const badge = getRoundBadge(activeRound.status);

          return (
            <section
              key={activeRound.id}
              role="tabpanel"
              aria-label={`Round ${activeRound.roundNumber}`}
              className="flex flex-col gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--t-hairline)] pb-4">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="home-font-display text-[18px] font-semibold text-[var(--t-text-strong)] tabular-nums">
                    Round {activeRound.roundNumber}
                  </h3>
                  <span
                    className={`home-font-mono rounded-md px-2.5 py-0.5 text-[12px] font-medium ${badge.classes}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {activeRound.status === 'active' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onCopyClientMessage(activeRound)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
                      >
                        {copiedLinkId === activeRound.id ? (
                          <Check
                            className="h-4 w-4 text-[var(--t-success)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <ClipboardCopy
                            className="h-4 w-4"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {copiedLinkId === activeRound.id
                            ? 'Copied! Ready to Paste'
                            : 'Copy Pre-Written Message + Link'}
                        </span>
                      </button>
                      <a
                        href={`/q/${activeRound.token}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
                      >
                        <ExternalLink
                          className="h-3.5 w-3.5 text-[var(--t-accent)]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>Open Link</span>
                      </a>
                    </>
                  )}

                  {activeRound.status === 'draft' && (
                    <button
                      type="button"
                      onClick={onOpenChatTab}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
                    >
                      <Sparkles
                        className="h-3.5 w-3.5 text-[var(--t-accent)]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>Edit &amp; Approve in AI Assistant</span>
                    </button>
                  )}

                  {(activeRound.status === 'draft' ||
                    activeRound.status === 'active' ||
                    activeRound.questions.some(
                      (q) => q.answerClarity !== 'confirmed',
                    )) && (
                    <button
                      type="button"
                      onClick={() => onOpenPasteReplyForRound(activeRound)}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)] hover:bg-[var(--t-surface-high)]"
                    >
                      <MessageSquarePlus
                        className="h-3.5 w-3.5 text-[var(--t-accent)]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>Paste Reply</span>
                    </button>
                  )}
                </div>
              </div>

              {activeRound.clientNote && (
                <div className="rounded-xl border border-[var(--t-hairline)] border-l-2 border-l-[var(--t-success)] bg-[var(--t-surface-low)] px-4 py-3">
                  <p className="home-font-mono text-[12px] font-medium text-[var(--t-success)]">
                    Client note
                  </p>
                  <p className="mt-1 text-[14px] leading-[1.55] text-[var(--t-text-strong)]">
                    &ldquo;{activeRound.clientNote}&rdquo;
                  </p>
                </div>
              )}

              <ol className="divide-y divide-[var(--t-hairline)]">
                {activeRound.questions.map((q) => (
                  <li
                    key={q.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="home-font-mono inline-flex items-center rounded-md bg-[var(--t-accent-soft)] px-2 py-0.5 text-[12px] font-medium text-[var(--t-on-accent-soft)] tabular-nums">
                        Q{q.priorityOrder}
                      </span>

                      <span
                        className={`home-font-mono inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[12px] font-medium ${
                          q.answerClarity === 'confirmed'
                            ? 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]'
                            : q.answerClarity === 'still_unclear'
                              ? 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]'
                              : 'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)]'
                        }`}
                      >
                        {q.answerClarity === 'confirmed' ? (
                          <CheckCircle2
                            className="h-3 w-3"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <Clock
                            className="h-3 w-3"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                        {q.answerClarity === 'confirmed'
                          ? 'Confirmed'
                          : q.answerClarity === 'still_unclear'
                            ? 'Needs follow-up'
                            : activeRound.status === 'draft'
                              ? 'Not sent yet'
                              : 'Awaiting reply'}
                      </span>
                    </div>

                    <div>
                      <p className="text-[15px] font-medium leading-[1.45] text-[var(--t-text-strong)]">
                        {q.questionText}
                      </p>
                      {q.whyItMatters && (
                        <p className="mt-1 text-[13px] leading-[1.5] text-[var(--t-text-secondary)]">
                          {q.whyItMatters}
                        </p>
                      )}
                    </div>

                    <div
                      className={`rounded-xl border border-[var(--t-hairline)] border-l-2 bg-[var(--t-surface-low)] px-4 py-3 ${
                        q.answerText
                          ? 'border-l-[var(--t-success)]'
                          : 'border-l-[var(--t-control-border)]'
                      }`}
                    >
                      <p className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
                        Client reply
                      </p>
                      <p
                        className={`mt-1 text-[14px] leading-[1.55] ${
                          q.answerText
                            ? 'font-medium text-[var(--t-text-strong)]'
                            : 'text-[var(--t-text-muted)]'
                        }`}
                      >
                        {q.answerText ??
                          (activeRound.status === 'draft'
                            ? 'Waiting for you to approve and send the link.'
                            : 'No reply submitted yet.')}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
        })()
      )}
    </div>
  );
}
