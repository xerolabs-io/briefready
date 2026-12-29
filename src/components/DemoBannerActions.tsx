'use client';

import { Loader2, LogOut, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { clearLocalSigningKey } from '@/lib/security/browser-signer';
import { signedFetch } from '@/lib/security/signed-fetch';

export function DemoBannerActions() {
  const router = useRouter();
  const [busy, setBusy] = useState<'reset' | 'exit' | null>(null);

  async function handleReset() {
    setBusy('reset');
    try {
      const res = await signedFetch('/api/demo/reset', { method: 'POST' });
      if (res.ok) {
        window.location.reload();
      } else {
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleExit() {
    setBusy('exit');
    try {
      await fetch('/api/demo/exit', { method: 'POST' });
      await clearLocalSigningKey().catch(() => undefined);
      // Full reload clears Next.js Client Router Cache for private workspace routes.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleReset}
        disabled={busy !== null}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-medium transition hover:border-indigo-500/40 disabled:opacity-60 cursor-pointer"
      >
        {busy === 'reset' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>Reset demo</span>
      </button>

      <button
        type="button"
        onClick={handleExit}
        disabled={busy !== null}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-medium text-muted transition hover:text-[var(--text-main)] disabled:opacity-60 cursor-pointer"
      >
        {busy === 'exit' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>Exit</span>
      </button>
    </div>
  );
}
