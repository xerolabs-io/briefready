'use client';

import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  ExternalLink,
  MessageSquare,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { RoomLink, RoomProject } from '@/components/project/types';

interface ProjectQuestionsTabProps {
  project: RoomProject;
  links: RoomLink[];
  busyAction: string | null;
  copiedLinkId: string | null;
  onCopyClientMessage: (link: RoomLink) => void;
  onOpenChatTab: () => void;
  onCreateDraftRound: () => Promise<void>;
}

function getRoundBadge(status: string) {
  if (status === 'submitted') {
    return {
      label: 'Client replied',
      classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (status === 'active') {
    return {
      label: 'Awaiting reply',
      classes: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    };
  }
  if (status === 'draft') {
    return {
      label: 'Draft — needs approval',
      classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    };
  }
  return {
    label: status,
    classes: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300',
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
}: ProjectQuestionsTabProps) {
  const hasOpenRound = links.some(
    (l) => l.status === 'draft' || l.status === 'active',
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      <section className="bento-card rounded-[28px] p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[20px] font-semibold tracking-tight">
              Client Questions &amp; Replies
            </h2>
            <p className="mt-1 text-[14px] text-muted">
              Every question sent to {project.clientName} paired directly with
              the answers they submitted.
            </p>
          </div>

          {!hasOpenRound && (
            <button
              type="button"
              disabled={busyAction === 'new-round'}
              onClick={async () => {
                await onCreateDraftRound();
                onOpenChatTab();
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Start Follow-Up Round</span>
            </button>
          )}
        </div>
      </section>

      {links.length === 0 ? (
        <section className="bento-card rounded-[28px] p-10 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/12 text-indigo-500">
            <MessageSquare className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-[18px] font-semibold">
            No clarification rounds yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-[14px] text-muted">
            Use the AI Assistant tab to draft questions and approve a shareable
            client link.
          </p>
          <button
            type="button"
            onClick={onOpenChatTab}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#18181b] px-5 py-2.5 text-[13.5px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Open AI Assistant</span>
          </button>
        </section>
      ) : (
        <div className="space-y-4">
          {links.map((round) => {
            const badge = getRoundBadge(round.status);

            return (
              <section
                key={round.id}
                className="bento-card rounded-[28px] p-6 sm:p-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-[18px] font-semibold">
                      Round {round.roundNumber}
                    </h3>
                    <span
                      className={`rounded-full px-3 py-1 text-[12px] font-medium ${badge.classes}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {round.status === 'active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => onCopyClientMessage(round)}
                          className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#18181b] px-4 py-2 text-[13px] font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                        >
                          {copiedLinkId === round.id ? (
                            <Check
                              className="h-4 w-4 text-emerald-400"
                              aria-hidden="true"
                            />
                          ) : (
                            <ClipboardCopy
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {copiedLinkId === round.id
                              ? 'Copied! Ready to Paste'
                              : 'Copy Pre-Written Message + Link'}
                          </span>
                        </button>
                        <a
                          href={`/q/${round.token}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-[13px] font-medium transition hover:border-indigo-500/40"
                        >
                          <ExternalLink
                            className="h-3.5 w-3.5 text-indigo-500"
                            aria-hidden="true"
                          />
                          <span>Open Link</span>
                        </a>
                      </>
                    )}

                    {round.status === 'draft' && (
                      <button
                        type="button"
                        onClick={onOpenChatTab}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                        <span>Edit &amp; Approve in AI Assistant</span>
                      </button>
                    )}
                  </div>
                </div>

                {round.clientNote && (
                  <div className="mt-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/8 px-4 py-3">
                    <p className="text-[11.5px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
                      Client Note
                    </p>
                    <p className="mt-1 text-[14px] italic">
                      &ldquo;{round.clientNote}&rdquo;
                    </p>
                  </div>
                )}

                <ol className="mt-5 space-y-3">
                  {round.questions.map((q) => (
                    <li
                      key={q.id}
                      className="bg-subtle/60 rounded-[20px] border border-[var(--border-subtle)] p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="text-[12px] font-semibold text-indigo-500">
                          Question {q.priorityOrder}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
                            q.answerClarity === 'confirmed'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : q.answerClarity === 'still_unclear'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-zinc-500/12 text-muted'
                          }`}
                        >
                          {q.answerClarity === 'confirmed' ? (
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                          ) : (
                            <Clock className="h-3 w-3" aria-hidden="true" />
                          )}
                          {q.answerClarity === 'confirmed'
                            ? 'Confirmed'
                            : q.answerClarity === 'still_unclear'
                              ? 'Needs follow-up'
                              : round.status === 'draft'
                                ? 'Not sent yet'
                                : 'Awaiting reply'}
                        </span>
                      </div>

                      <p className="mt-2 text-[15px] font-medium leading-snug">
                        {q.questionText}
                      </p>

                      {q.whyItMatters && (
                        <p className="mt-1 text-[12.5px] text-muted">
                          {q.whyItMatters}
                        </p>
                      )}

                      <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5">
                        <p className="text-[11.5px] font-medium text-muted">
                          Client Reply
                        </p>
                        <p
                          className={`mt-1 text-[14px] ${
                            q.answerText
                              ? 'font-medium text-[var(--text-main)]'
                              : 'italic text-muted'
                          }`}
                        >
                          {q.answerText ??
                            (round.status === 'draft'
                              ? 'Waiting for you to approve and send the link.'
                              : 'No reply submitted yet.')}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
