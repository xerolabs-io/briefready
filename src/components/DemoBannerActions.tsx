'use client';

import { Loader2, LogOut, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function DemoBannerActions() {
  const router = useRouter();
  const [busy, setBusy] = useState<'reset' | 'exit' | null>(null);

  async function handleReset() {
    setBusy('reset');
    try {
      const res = await fetch('/api/demo/reset', { method: 'POST' });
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
      router.push('/');
      router.refresh();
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
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
      >
        {busy === 'reset' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>Reset Demo Data</span>
      </button>

      <button
        type="button"
        onClick={handleExit}
        disabled={busy !== null}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
      >
        {busy === 'exit' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>Exit Demo</span>
      </button>
    </div>
  );
}
