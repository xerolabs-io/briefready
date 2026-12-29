'use client';

import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  Send,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CONTACT_LIMITS, type ContactSource } from '@/lib/contact/schema';

interface ContactUsModalProps {
  open: boolean;
  onClose: () => void;
  source?: ContactSource;
}

export function ContactUsModal({
  open,
  onClose,
  source = 'footer',
}: ContactUsModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleClose = useCallback(() => {
    if (submitting) return;
    setError(null);
    onClose();
  }, [onClose, submitting]);

  const handleReset = useCallback(() => {
    setSubject('');
    setMessage('');
    setWebsite('');
    setError(null);
    setSubmitted(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, open]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();

    if (trimmedName.length < CONTACT_LIMITS.nameMin) {
      setError('Please enter your full name.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (trimmedMessage.length < CONTACT_LIMITS.messageMin) {
      setError(
        `Please write at least ${CONTACT_LIMITS.messageMin} characters in your message.`,
      );
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          subject: trimmedSubject,
          message: trimmedMessage,
          source,
          website,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string;
        retryAfterSeconds?: number;
      };

      if (!response.ok) {
        if (response.status === 429) {
          const waitSeconds =
            typeof payload.retryAfterSeconds === 'number' &&
            payload.retryAfterSeconds > 0
              ? payload.retryAfterSeconds
              : 60;
          const waitLabel =
            waitSeconds >= 60
              ? `${Math.ceil(waitSeconds / 60)} minute${Math.ceil(waitSeconds / 60) === 1 ? '' : 's'}`
              : `${waitSeconds} seconds`;
          setError(
            payload.error ||
              `You have reached the message submission limit. Please wait about ${waitLabel} and try again.`,
          );
          return;
        }
        setError(
          payload.error || 'Could not send your message. Please try again.',
        );
        return;
      }

      setSubmitted(true);
    } catch {
      setError(
        'Network error while sending your message. Please check your connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pt-20 pb-8 backdrop-blur-md sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-us-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <div className="animate-modal-in bento-card relative w-full max-w-lg rounded-[28px] bg-white p-6 text-[#111827] shadow-2xl sm:p-7 dark:bg-[#131520] dark:text-[#f5f6fa]">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="contact-us-title"
                className="text-lg font-semibold tracking-tight sm:text-xl"
              >
                Contact Us
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                Questions about privacy, feedback, or support? Send us a direct
                message.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close contact form"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-main)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {submitted ? (
          <div className="mt-6 space-y-5">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="text-[16px] font-semibold">Message received</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
                Thank you for reaching out, {name.trim()}. Our team has received
                your note and will follow up at{' '}
                <span className="font-medium text-[var(--text-main)]">
                  {email.trim()}
                </span>
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleReset}
                className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13.5px] font-medium text-muted transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-main)]"
              >
                Send another message
              </button>
              <button
                type="button"
                onClick={() => {
                  handleReset();
                  onClose();
                }}
                className="rounded-full bg-[var(--text-main)] px-5 py-2 text-[13.5px] font-medium text-[var(--bg-card)] transition-opacity hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Honeypot field hidden from human users */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
            >
              <label htmlFor="contact-company-website">Website</label>
              <input
                id="contact-company-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-700 dark:text-rose-300"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="contact-name"
                  className="block text-[13px] font-medium text-[var(--text-main)]"
                >
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  maxLength={CONTACT_LIMITS.nameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5 text-[14px] text-[var(--text-main)] placeholder:text-muted/70 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="contact-email"
                  className="block text-[13px] font-medium text-[var(--text-main)]"
                >
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  maxLength={CONTACT_LIMITS.emailMax}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@studio.com"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5 text-[14px] text-[var(--text-main)] placeholder:text-muted/70 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="contact-subject"
                className="block text-[13px] font-medium text-[var(--text-main)]"
              >
                Subject{' '}
                <span className="text-[12px] font-normal text-muted">
                  (optional)
                </span>
              </label>
              <input
                id="contact-subject"
                type="text"
                maxLength={CONTACT_LIMITS.subjectMax}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Privacy question, partnership, or product feedback"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5 text-[14px] text-[var(--text-main)] placeholder:text-muted/70 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="contact-message"
                  className="block text-[13px] font-medium text-[var(--text-main)]"
                >
                  Message <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11.5px] text-muted">
                  {message.length}/{CONTACT_LIMITS.messageMax}
                </span>
              </div>
              <textarea
                id="contact-message"
                required
                rows={4}
                maxLength={CONTACT_LIMITS.messageMax}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="How can we help you?"
                className="w-full resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5 text-[14px] leading-relaxed text-[var(--text-main)] placeholder:text-muted/70 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[12px] text-muted">
                Protected by rate limiting against spam.
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={submitting}
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13.5px] font-medium text-muted transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-main)] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--text-main)] px-5 py-2 text-[13.5px] font-medium text-[var(--bg-card)] transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Send Message</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
