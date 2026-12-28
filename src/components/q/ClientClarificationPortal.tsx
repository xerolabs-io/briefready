'use client';

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  Send,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ContractApprovalPortalView } from '@/components/q/ContractApprovalPortalView';
import type { PublicClarificationData } from '@/lib/clarification/load-link';

interface ClientClarificationPortalProps {
  state: 'active' | 'submitted' | 'expired' | 'not_found';
  initialData: PublicClarificationData | null;
}

function formatUtcDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function ClientClarificationPortal({
  state,
  initialData,
}: ClientClarificationPortalProps) {
  const [currentState, setCurrentState] = useState(state);
  const [data, setData] = useState<PublicClarificationData | null>(initialData);

  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const q of initialData?.questions ?? []) {
      map[q.id] = q.answerText ?? '';
    }
    return map;
  });
  const [clientNote, setClientNote] = useState(initialData?.clientNote ?? '');
  const [missingIds, setMissingIds] = useState<Set<string>>(new Set());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const totalQuestions = data?.questions.length ?? 0;
  const answeredCount =
    data?.questions.filter((q) => (answers[q.id] ?? '').trim().length >= 2)
      .length ?? 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!data || submitting) return;

    const missing = new Set<string>();
    for (const q of data.questions) {
      if ((answers[q.id] ?? '').trim().length < 2) {
        missing.add(q.id);
      }
    }

    if (missing.size > 0) {
      setMissingIds(missing);
      setErrorMsg(
        `Please add a brief answer to ${missing.size === 1 ? 'the highlighted question' : `all ${missing.size} highlighted questions`} before submitting.`,
      );
      return;
    }

    setMissingIds(new Set());
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch(`/api/q/${encodeURIComponent(data.token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: data.questions.map((q) => ({
            questionId: q.id,
            answerText: (answers[q.id] ?? '').trim(),
          })),
          clientNote: clientNote.trim() || undefined,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        error?: string;
        submitted?: boolean;
        link?: PublicClarificationData | null;
      } | null;

      if (!res.ok) {
        if (res.status === 410) {
          setCurrentState('expired');
        }
        setErrorMsg(
          json?.error ?? 'Could not submit your answers. Please try again.',
        );
        return;
      }

      if (json?.link) {
        setData(json.link);
      }
      setCurrentState('submitted');
    } catch {
      setErrorMsg(
        'Network error while saving your response. Your draft is still here — please retry.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen p-3 sm:p-5 lg:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Minimal Client-Safe Header */}
        <header className="bento-card flex items-center justify-between gap-3 rounded-[24px] px-5 py-3.5 shadow-sm sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111116] text-white dark:bg-white dark:text-[#0b0b0f]"
              aria-label="BriefReady Home"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <circle cx="7.5" cy="7.5" r="3.5" />
                <circle cx="16.5" cy="7.5" r="3.5" />
                <circle cx="7.5" cy="16.5" r="3.5" />
                <circle cx="16.5" cy="16.5" r="3.5" />
                <rect x="8.5" y="10.5" width="7" height="3" rx="1.5" />
                <rect x="10.5" y="8.5" width="3" height="7" rx="1.5" />
              </svg>
            </Link>
            <div className="leading-tight">
              <span className="block text-[15.5px] font-bold tracking-tight">
                BriefReady
              </span>
              <span className="block font-mono text-[10.5px] uppercase tracking-wider text-muted">
                {data?.linkType === 'contract_approval'
                  ? 'Contract Approval'
                  : 'Client Clarification'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="bg-subtle hidden items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-[12px] font-medium text-muted sm:inline-flex">
              <ShieldCheck
                className="h-3.5 w-3.5 text-emerald-500"
                aria-hidden="true"
              />
              <span>No login required</span>
            </span>
            <ThemeToggle />
          </div>
        </header>

        {/* Not Found / Unapproved / Expired States */}
        {(currentState === 'not_found' || currentState === 'expired' || !data) && (
          <main className="animate-fade-in">
            <section className="bento-card rounded-[28px] p-8 text-center sm:p-12">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
                {currentState === 'expired' ? (
                  <Clock className="h-6 w-6" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-6 w-6" aria-hidden="true" />
                )}
              </div>

              <h1 className="mt-4 text-[24px] font-semibold tracking-tight sm:text-[28px]">
                {currentState === 'expired'
                  ? 'This clarification link has expired'
                  : 'Clarification link unavailable'}
              </h1>

              <p className="mx-auto mt-2.5 max-w-md text-[14.5px] leading-relaxed text-muted">
                {currentState === 'expired'
                  ? `This Round ${data?.roundNumber ?? 1} questionnaire for "${data?.projectTitle ?? 'this project'}" is past its active window. Please ask ${data?.freelancerName ?? 'your freelancer'} to send an updated link.`
                  : 'This one-time clarification link may not be activated yet, was removed, or has an incorrect URL. Reach out to your freelancer for a fresh link.'}
              </p>

              <Link
                href="/"
                className="mt-6 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-2.5 text-[13.5px] font-medium transition hover:border-indigo-500/40"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>About BriefReady</span>
              </Link>
            </section>
          </main>
        )}

        {/* Contract Approval & E-Sign Flow */}
        {(currentState === 'active' || currentState === 'submitted') &&
        data?.linkType === 'contract_approval' &&
        data.contractDocument ? (
          <ContractApprovalPortalView
            state={currentState}
            data={data}
            contract={data.contractDocument}
            onApproved={(updated) => {
              setData(updated);
              setCurrentState('submitted');
            }}
            onExpired={() => setCurrentState('expired')}
          />
        ) : (
          <>
            {/* Active Questionnaire State */}
            {currentState === 'active' && data && (
          <main className="animate-fade-in space-y-5">
            <section className="bento-card rounded-[28px] p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-indigo-500/12 px-3 py-1 font-mono text-[11.5px] font-semibold text-indigo-600 dark:text-indigo-400">
                  Round {data.roundNumber}
                </span>
                <span className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] font-medium text-muted">
                  For {data.clientName}
                </span>
                {formatUtcDate(data.expiresAtIso) && (
                  <span className="bg-subtle inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] text-muted">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>Open until {formatUtcDate(data.expiresAtIso)}</span>
                  </span>
                )}
              </div>

              <h1 className="mt-3.5 text-[24px] font-semibold tracking-tight sm:text-[30px]">
                {data.projectTitle}
              </h1>
              <p className="mt-1 text-[14px] text-muted">
                Prepared by{' '}
                <strong className="font-medium text-[var(--text-main)]">
                  {data.freelancerName}
                </strong>{' '}
                &middot; Quick {totalQuestions}-question check-in
              </p>

              <div className="bg-subtle/75 mt-5 rounded-[20px] border border-[var(--border-subtle)] p-4 sm:p-5">
                <p className="text-[15px] leading-relaxed text-[var(--text-main)]">
                  {data.introMessage}
                </p>
                {data.projectSummary && (
                  <p className="mt-3 border-t border-[var(--border-subtle)] pt-3 text-[13px] leading-relaxed text-muted">
                    <span className="font-semibold text-[var(--text-main)]">
                      Brief context:{' '}
                    </span>
                    {data.projectSummary}
                  </p>
                )}
              </div>
            </section>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between px-2">
                <h2 className="text-[16px] font-semibold tracking-tight">
                  Questions ({totalQuestions})
                </h2>
                <span className="text-[13px] font-medium text-muted">
                  {answeredCount} of {totalQuestions} answered
                </span>
              </div>

              <ol className="space-y-4">
                {data.questions.map((q) => {
                  const val = answers[q.id] ?? '';
                  const isAnswered = val.trim().length >= 2;
                  const hasError = missingIds.has(q.id);
                  const inputId = `question-input-${q.id}`;

                  return (
                    <li
                      key={q.id}
                      className={`bento-card rounded-[24px] p-5 transition-colors sm:p-6 ${
                        hasError
                          ? 'border-rose-500/60 ring-1 ring-rose-500/20'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-full bg-indigo-500/12 px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-indigo-600 dark:text-indigo-400">
                          Question {q.priorityOrder}
                        </span>
                        {isAnswered && (
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Answered</span>
                          </span>
                        )}
                      </div>

                      <label
                        htmlFor={inputId}
                        className="mt-3 block text-[16px] font-semibold leading-snug sm:text-[17px]"
                      >
                        {q.questionText}
                      </label>

                      {q.whyItMatters && (
                        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                          Why this helps: {q.whyItMatters}
                        </p>
                      )}

                      <textarea
                        id={inputId}
                        rows={3}
                        maxLength={2000}
                        disabled={submitting}
                        value={val}
                        onChange={(e) => {
                          const next = e.target.value;
                          setAnswers((prev) => ({ ...prev, [q.id]: next }));
                          if (hasError && next.trim().length >= 2) {
                            setMissingIds((prev) => {
                              const copy = new Set(prev);
                              copy.delete(q.id);
                              return copy;
                            });
                          }
                        }}
                        placeholder="Share specific dates, scope details, links, or budget numbers..."
                        className="bg-subtle mt-3.5 w-full rounded-2xl border border-[var(--border-subtle)] p-3.5 text-[14.5px] leading-relaxed text-[var(--text-main)] placeholder:text-muted focus:border-indigo-500/60 focus:outline-none"
                      />

                      {hasError && (
                        <p className="mt-1.5 text-[12.5px] font-medium text-rose-500">
                          Please write a response to continue.
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>

              {/* Optional Extra Notes */}
              <div className="bento-card rounded-[24px] p-5 sm:p-6">
                <label
                  htmlFor="client-extra-note"
                  className="block text-[15px] font-semibold"
                >
                  Anything else to share?{' '}
                  <span className="font-normal text-muted">(Optional)</span>
                </label>
                <p className="mt-1 text-[13px] text-muted">
                  Include reference links, Figma URLs, preferred communication
                  times, or additional context.
                </p>
                <textarea
                  id="client-extra-note"
                  rows={3}
                  maxLength={2000}
                  disabled={submitting}
                  value={clientNote}
                  onChange={(e) => setClientNote(e.target.value)}
                  placeholder="Optional links, references, or notes..."
                  className="bg-subtle mt-3 w-full rounded-2xl border border-[var(--border-subtle)] p-3.5 text-[14.5px] leading-relaxed text-[var(--text-main)] placeholder:text-muted focus:border-indigo-500/60 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13.5px] font-medium text-rose-600 dark:text-rose-300"
                >
                  {errorMsg}
                </div>
              )}

              {/* Submit Footer */}
              <div className="bento-card flex flex-col items-stretch justify-between gap-4 rounded-[24px] p-5 sm:flex-row sm:items-center sm:p-6">
                <p className="text-[13px] leading-relaxed text-muted">
                  One-time response link &middot; Your answers update{' '}
                  <strong className="font-medium text-[var(--text-main)]">
                    {data.freelancerName}&apos;s
                  </strong>{' '}
                  project brief automatically.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#18181b] px-6 py-2.5 text-[14px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Submitting &amp; syncing brief&hellip;</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>Submit Answers</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </main>
        )}

        {/* Submitted Confirmation State */}
        {currentState === 'submitted' && data && (
          <main className="animate-fade-in space-y-5">
            <section className="bento-card rounded-[28px] border-emerald-500/30 p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
                  <FileCheck2 className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-0.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Responses Received
                  </span>
                  <h1 className="mt-2.5 text-[24px] font-semibold tracking-tight sm:text-[28px]">
                    Thanks, {data.clientName}! Your brief is updated.
                  </h1>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">
                    We sent your Round {data.roundNumber} answers for{' '}
                    <strong className="font-medium text-[var(--text-main)]">
                      {data.projectTitle}
                    </strong>{' '}
                    straight to{' '}
                    <strong className="font-medium text-[var(--text-main)]">
                      {data.freelancerName}
                    </strong>
                    , and updated the project checklist automatically.
                  </p>
                  {formatUtcDate(data.submittedAtIso) && (
                    <p className="mt-2 text-[12.5px] text-muted">
                      Submitted on {formatUtcDate(data.submittedAtIso)}
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section className="bento-card rounded-[28px] p-6 sm:p-7">
              <h2 className="text-[18px] font-semibold tracking-tight">
                Submitted Answers
              </h2>

              <ol className="mt-4 space-y-3">
                {data.questions.map((q) => (
                  <li
                    key={q.id}
                    className="bg-subtle/60 rounded-[20px] border border-[var(--border-subtle)] p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11.5px] font-semibold text-indigo-500">
                        Question {q.priorityOrder}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
                          q.answerClarity === 'still_unclear'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {q.answerClarity === 'still_unclear'
                          ? 'Saved · Freelancer may follow up'
                          : 'Verified & synced'}
                      </span>
                    </div>

                    <p className="mt-2 text-[14.5px] font-semibold">
                      {q.questionText}
                    </p>
                    <p className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-[14px] leading-relaxed">
                      {q.answerText || answers[q.id]}
                    </p>
                  </li>
                ))}
              </ol>

              {(data.clientNote || clientNote.trim()) && (
                <div className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3">
                  <p className="text-[11.5px] font-semibold uppercase tracking-wider text-muted">
                    Additional Notes
                  </p>
                  <p className="mt-1 text-[14px] leading-relaxed">
                    {data.clientNote || clientNote.trim()}
                  </p>
                </div>
              )}
            </section>
          </main>
        )}
          </>
        )}

        <footer className="pb-4 text-center text-[12.5px] text-muted">
          Powered by BriefReady &bull; Clear briefs, zero guesswork.
        </footer>
      </div>
    </div>
  );
}
