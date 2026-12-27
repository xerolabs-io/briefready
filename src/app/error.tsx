'use client';

import Link from 'next/link';
import { useEffect } from 'react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Application error boundary caught:', error.message);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center p-4 sm:p-6">
      <div className="bento-card w-full max-w-lg rounded-[28px] p-7 sm:p-9">
        <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-amber-500">
          Connection Interrupted
        </span>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-main)]">
          We couldn&apos;t load your workspace
        </h1>
        <p className="mt-3 text-[14.5px] leading-relaxed text-muted">
          {error.message ||
            'A temporary connection error prevented BriefReady from loading workspace data.'}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-black"
          >
            Try again
          </button>
          <Link
            href="/"
            className="bg-subtle inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--border-subtle)] px-5 py-2 text-[13.5px] font-medium text-[var(--text-main)] transition hover:border-indigo-500/40"
          >
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
