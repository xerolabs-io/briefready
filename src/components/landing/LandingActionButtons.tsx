'use client';

import { Show, SignInButton } from '@clerk/nextjs';
import { Loader2, Sparkles, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { clearLocalSigningKey } from '@/lib/security/browser-signer';

interface LandingHeroAuthCtaProps {
  clerkEnabled: boolean;
}

export function LandingHeroAuthCta({ clerkEnabled }: LandingHeroAuthCtaProps) {
  const btnClass =
    'inline-flex min-h-12 items-center justify-center gap-2.5 rounded-xl bg-[var(--t-primary)] px-7 py-3 text-[15.5px] font-medium text-[var(--t-on-primary)] transition-colors duration-150 hover:bg-[var(--t-primary-hover)] active:scale-[0.98] cursor-pointer';

  if (!clerkEnabled) {
    return (
      <Link href="/sign-in" className={btnClass}>
        <span>Get started</span>
        <ArrowRight
          className="h-[18px] w-[18px]"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </Link>
    );
  }

  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="redirect" forceRedirectUrl="/dashboard">
          <button type="button" className={btnClass}>
            <span>Get started</span>
            <ArrowRight
              className="h-[18px] w-[18px]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link href="/dashboard" className={btnClass}>
          <span>Open workspace</span>
          <ArrowRight
            className="h-[18px] w-[18px]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
        </Link>
      </Show>
    </>
  );
}

interface LandingDemoStartButtonProps {
  label?: string;
  variant?: 'primary' | 'secondary';
  redirectTo?: string;
}

export function LandingDemoStartButton({
  label = 'Try the demo',
  variant = 'secondary',
  redirectTo,
}: LandingDemoStartButtonProps) {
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

  const variantClasses =
    variant === 'primary'
      ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)] hover:bg-[var(--t-primary-hover)]'
      : 'border border-[var(--t-control-border)] bg-[var(--t-surface-card)] text-[var(--t-text-strong)] hover:bg-[var(--t-surface-low)]';

  return (
    <div className="inline-flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={handleStartDemo}
        disabled={loading}
        className={`inline-flex min-h-12 items-center justify-center gap-2.5 rounded-xl px-6 py-3 text-[15.5px] font-medium transition-colors duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer ${variantClasses}`}
      >
        {loading ? (
          <Loader2
            className="h-[18px] w-[18px] animate-spin"
            strokeWidth={1.5}
            aria-hidden="true"
          />
        ) : (
          <Sparkles
            className="h-[18px] w-[18px] text-[var(--t-accent)]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
        )}
        <span>{loading ? 'Preparing demo...' : label}</span>
      </button>

      {error && (
        <p role="alert" className="text-[13px] font-medium text-[var(--t-error)]">
          {error}
        </p>
      )}
    </div>
  );
}
