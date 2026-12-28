'use client';

import {
  Loader2,
  Mail,
  MessageSquare,
  MessageSquarePlus,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { RoomLink } from '@/components/project/types';

export type PastedReplyChannel = 'email' | 'whatsapp' | 'slack' | 'other';

interface PasteClientReplyModalProps {
  open: boolean;
  clientName: string;
  projectTitle: string;
  targetLink: RoomLink | null;
  onClose: () => void;
  onSubmit: (payload: {
    replyText: string;
    channel: PastedReplyChannel;
    targetLinkId: string | null;
    markLinkSubmitted: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const CHANNELS: Array<{ id: PastedReplyChannel; label: string }> = [
  { id: 'email', label: 'Email' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'slack', label: 'Slack' },
  { id: 'other', label: 'Other' },
];

const subscribeNoop = () => () => {};

function PasteClientReplyInner({
  clientName,
  projectTitle,
  targetLink,
  onClose,
  onSubmit,
}: Omit<PasteClientReplyModalProps, 'open'>) {
  const [channel, setChannel] = useState<PastedReplyChannel>('email');
  const [replyText, setReplyText] = useState('');
  const [markLinkSubmitted, setMarkLinkSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [submitting, onClose]);

  const openQuestions = targetLink
    ? targetLink.questions.filter((q) => q.answerClarity !== 'confirmed')
    : [];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = replyText.trim();
    if (clean.length < 5) {
      setError('Paste at least a short follow-up message from your client.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await onSubmit({
        replyText: clean,
        channel,
        targetLinkId: targetLink?.id ?? null,
        markLinkSubmitted:
          targetLink?.status === 'active' ? markLinkSubmitted : false,
      });
      if (!res.ok) {
        setError(res.error || 'Could not process reply. Please try again.');
        setSubmitting(false);
        return;
      }
      onClose();
    } catch {
      setError('Network error while analyzing client reply.');
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pt-24 pb-8 backdrop-blur-md sm:pt-28"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-reply-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="animate-modal-in bento-card relative w-full max-w-2xl rounded-[28px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <span className="home-font-mono inline-flex items-center gap-1.5 rounded-full bg-[var(--t-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--t-on-accent-soft)]">
              <MessageSquarePlus className="h-3 w-3" aria-hidden="true" />
              Automated Reply Diff
            </span>
            <h2
              id="paste-reply-modal-title"
              className="home-font-display mt-2 text-xl font-semibold tracking-tight text-[var(--t-text-strong)]"
            >
              Paste {clientName}&rsquo;s follow-up reply
            </h2>
            <p className="mt-1 text-[13.5px] text-[var(--t-text-secondary)]">
              Paste a reply from email, WhatsApp, or Slack for{' '}
              <strong className="font-medium text-[var(--t-text-strong)]">
                {projectTitle}
              </strong>
              . BriefReady will extract confirmed specifics, unblock tasks, and
              save a new brief version diff.
            </p>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close paste reply dialog"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)] transition-colors hover:text-[var(--t-text-strong)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Reply source channel"
              className="inline-flex flex-wrap items-center gap-1.5"
            >
              {CHANNELS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setChannel(c.id)}
                  className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
                    channel === c.id
                      ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                      : 'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
                  }`}
                >
                  {c.id === 'email' ? (
                    <Mail className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{c.label}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setChannel('email');
                  setReplyText(
                    'Confirmed launch deadline is Feb 20, 2027 and approved fixed budget is $2,400. We already have Figma wireframes and final brand copy ready to share.',
                  );
                }}
                className="home-font-mono cursor-pointer rounded-full border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1 text-[11px] font-medium text-[var(--t-text-secondary)] transition-colors hover:border-[var(--t-accent)] hover:text-[var(--t-text-strong)]"
              >
                Sample Full Reply
              </button>
              <button
                type="button"
                onClick={() => {
                  setChannel('whatsapp');
                  setReplyText(
                    'Hey! Launch deadline is confirmed for March 5, 2027. Still checking internally on the final budget cap and Figma brand kit—will update shortly.',
                  );
                }}
                className="home-font-mono cursor-pointer rounded-full border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1 text-[11px] font-medium text-[var(--t-text-secondary)] transition-colors hover:border-[var(--t-accent)] hover:text-[var(--t-text-strong)]"
              >
                Sample Partial WhatsApp
              </button>
            </div>
          </div>

          {targetLink && (
            <div className="space-y-2 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="home-font-mono text-[11.5px] font-semibold text-[var(--t-accent)]">
                  Evaluating against Round {targetLink.roundNumber} ·{' '}
                  {openQuestions.length} unanswered{' '}
                  {openQuestions.length === 1 ? 'question' : 'questions'}
                </span>
                <span className="home-font-mono text-[11px] text-[var(--t-text-muted)]">
                  Partial replies leave unmentioned questions pending
                </span>
              </div>

              {openQuestions.length > 0 && (
                <ul className="space-y-1 text-[12.5px] text-[var(--t-text-secondary)]">
                  {openQuestions.slice(0, 3).map((q) => (
                    <li key={q.id} className="truncate">
                      <span className="home-font-mono mr-1.5 font-semibold text-[var(--t-text-strong)]">
                        Q{q.priorityOrder}:
                      </span>
                      {q.questionText}
                    </li>
                  ))}
                  {openQuestions.length > 3 && (
                    <li className="home-font-mono text-[11.5px] text-[var(--t-text-muted)]">
                      +{openQuestions.length - 3} more open{' '}
                      {openQuestions.length - 3 === 1 ? 'question' : 'questions'}
                    </li>
                  )}
                </ul>
              )}

              {targetLink.status === 'active' && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 border-t border-[var(--t-hairline)] pt-2.5 text-[12.5px] text-[var(--t-text-strong)]">
                  <input
                    type="checkbox"
                    checked={markLinkSubmitted}
                    onChange={(e) => setMarkLinkSubmitted(e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--t-control-border)] accent-[var(--t-accent)]"
                  />
                  <span>
                    Mark Round {targetLink.roundNumber} clarification link as
                    answered &amp; close it
                  </span>
                </label>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="pasted-client-reply-textarea"
              className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
            >
              Client Reply Text
            </label>
            <textarea
              id="pasted-client-reply-textarea"
              required
              autoFocus
              rows={6}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={`Paste ${clientName}'s reply message here...\nExample: "Launch date is March 15, 2027 and approved budget is $2,500 fixed. We have Figma screens ready."`}
              className="w-full rounded-2xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] p-4 text-[14px] leading-relaxed text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:border-[var(--t-accent)] focus:outline-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-[13px] font-medium text-rose-600 dark:text-rose-400"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-4 py-2 text-[13.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:bg-[var(--t-surface-high)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-5 py-2 text-[13.5px] font-semibold text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Analyzing Reply &amp; Diff…</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Analyze Reply &amp; Update Brief</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

export function PasteClientReplyModal(props: PasteClientReplyModalProps) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  if (!isClient || !props.open) return null;

  return (
    <PasteClientReplyInner
      key={props.targetLink?.id ?? 'general'}
      clientName={props.clientName}
      projectTitle={props.projectTitle}
      targetLink={props.targetLink}
      onClose={props.onClose}
      onSubmit={props.onSubmit}
    />
  );
}
