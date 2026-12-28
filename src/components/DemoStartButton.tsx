'use client';

import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { clearLocalSigningKey } from '@/lib/security/browser-signer';

interface DemoStartButtonProps {
  label?: string;
  variant?: 'primary' | 'secondary' | 'nav';
  disabled?: boolean;
  redirectTo?: string;
}

export function DemoStartButton({
  label = 'Try the demo',
  variant = 'secondary',
  disabled = false,
  redirectTo,
}: DemoStartButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStartDemo() {
    setLoading(true);
    setError(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 20_000);

    try {
      await clearLocalSigningKey().catch(() => undefined);
      const res = await fetch('/api/demo/start', {
        method: 'POST',
        headers: redirectTo ? { 'Content-Type': 'application/json' } : undefined,
        body: redirectTo ? JSON.stringify({ redirectTo }) : undefined,
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };

      if (!res.ok) {
        setError(data.error || 'Could not start demo workspace.');
        setLoading(false);
        return;
      }

      // Full navigation ensures the newly set HttpOnly demo cookie bypasses
      // any pre-auth Next.js Router Cache prefetch for /dashboard.
      window.location.assign(data.redirectTo || '/dashboard');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Request timed out. Check your connection and try again.');
      } else {
        setError('Network error while starting demo workspace.');
      }
      setLoading(false);
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  const baseStyles =
    variant === 'nav'
      ? 'inline-flex min-h-10 items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2 text-[13px] font-semibold text-indigo-600 dark:text-indigo-300 transition hover:bg-indigo-500/20 disabled:opacity-60 cursor-pointer'
      : variant === 'primary'
        ? 'inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-indigo-600 px-7 py-3.5 text-[15px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 cursor-pointer'
        : 'inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-[var(--border-subtle)] px-7 py-3.5 text-[15px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-60 cursor-pointer';

  return (
    <div className="inline-flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={handleStartDemo}
        disabled={loading || disabled}
        className={`${baseStyles} disabled:cursor-not-allowed`}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{loading ? 'Preparing Demo…' : label}</span>
        {variant !== 'nav' && !loading && (
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        )}
      </button>

      {error && (
        <p role="alert" className="text-xs font-medium text-rose-500">
          {error}
        </p>
      )}
    </div>
  );
}
