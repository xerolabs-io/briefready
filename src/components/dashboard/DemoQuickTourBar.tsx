'use client';

import {
  ArrowUpRight,
  Compass,
  FileSignature,
  ListTodo,
  MessageSquarePlus,
  PlusCircle,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';

const TOUR_STORAGE_KEY = 'briefready-demo-tour-dismissed';
const TOUR_CHANGE_EVENT = 'briefready-demo-tour-change';

function subscribeTourStorage(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener('storage', handler);
  window.addEventListener(TOUR_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(TOUR_CHANGE_EVENT, handler);
  };
}

function getTourDismissedSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function setTourDismissed(dismissed: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (dismissed) {
      window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(TOUR_STORAGE_KEY);
    }
    window.dispatchEvent(new Event(TOUR_CHANGE_EVENT));
  } catch {
    // Ignore storage failures in private browsing.
  }
}

export function useDemoTourVisibility(isDemo: boolean) {
  const isDismissed = useSyncExternalStore(
    subscribeTourStorage,
    getTourDismissedSnapshot,
    () => false,
  );
  return {
    visible: isDemo && !isDismissed,
    isDismissed: isDemo && isDismissed,
    dismiss: () => setTourDismissed(true),
    reopen: () => setTourDismissed(false),
  };
}

interface DemoQuickTourBarProps {
  visible: boolean;
  onDismiss: () => void;
  onOpenNewProject: () => void;
  waitingReplyProjectId: string | null;
  readyContractProjectId: string | null;
}

export function DemoQuickTourBar({
  visible,
  onDismiss,
  onOpenNewProject,
  waitingReplyProjectId,
  readyContractProjectId,
}: DemoQuickTourBarProps) {
  if (!visible) return null;

  const replyHref = waitingReplyProjectId
    ? `/projects/${waitingReplyProjectId}?tab=questions`
    : '/projects';
  const contractHref = readyContractProjectId
    ? `/projects/${readyContractProjectId}?tab=brief`
    : '/projects';

  return (
    <section
      aria-label="3-minute sandbox walkthrough"
      className="rounded-2xl border border-[var(--t-accent)]/30 bg-[var(--t-surface-card)] px-4 py-3.5 shadow-[var(--t-shadow-card)] sm:px-5"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13.5px] font-semibold text-[var(--t-text-strong)]">
                  3-Minute Demo Tour
                </span>
                <span className="home-font-mono rounded-full bg-[var(--t-accent-soft)] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--t-on-accent-soft)]">
                  Sandbox Guide
                </span>
              </div>
              <p className="text-[12.5px] text-[var(--t-text-secondary)]">
                Jump straight to each core workflow with pre-loaded data:
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss demo tour"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--t-hairline)] text-[var(--t-text-muted)] transition-colors hover:text-[var(--t-text-strong)] lg:hidden"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenNewProject}
            className="inline-flex min-h-8.5 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
          >
            <PlusCircle className="h-3.5 w-3.5 text-[var(--t-accent)]" aria-hidden="true" />
            <span>1. Intake &amp; Capacity Check</span>
          </button>

          <Link
            href={replyHref}
            className="inline-flex min-h-8.5 items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--t-accent)]" aria-hidden="true" />
            <span>2. Paste Client Reply</span>
            <ArrowUpRight className="h-3 w-3 text-[var(--t-text-muted)]" aria-hidden="true" />
          </Link>

          <Link
            href={contractHref}
            className="inline-flex min-h-8.5 items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
          >
            <FileSignature className="h-3.5 w-3.5 text-[var(--t-accent)]" aria-hidden="true" />
            <span>3. Contract &amp; E-Sign</span>
            <ArrowUpRight className="h-3 w-3 text-[var(--t-text-muted)]" aria-hidden="true" />
          </Link>

          <Link
            href="/tasks"
            className="inline-flex min-h-8.5 items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)]"
          >
            <ListTodo className="h-3.5 w-3.5 text-[var(--t-accent)]" aria-hidden="true" />
            <span>4. Tasks &amp; Notes</span>
            <ArrowUpRight className="h-3 w-3 text-[var(--t-text-muted)]" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss demo tour"
            className="hidden h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--t-hairline)] text-[var(--t-text-muted)] transition-colors hover:text-[var(--t-text-strong)] lg:inline-flex"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
