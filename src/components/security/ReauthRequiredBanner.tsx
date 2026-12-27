'use client';

import { useClerk } from '@clerk/nextjs';
import { Loader2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { clearLocalSigningKey } from '@/lib/security/browser-signer';
import {
  SECURITY_EVENT_NAME,
  type SecurityStateEventDetail,
} from '@/lib/security/signed-fetch';

interface ReauthRequiredBannerProps {
  isSignedIn: boolean;
  isClerkSignedIn: boolean;
  clerkEnabled: boolean;
}

interface ReauthAlertState {
  code: string;
  message: string;
}

function ClerkSignInAgainButton({
  disabled,
  onStart,
  onError,
}: {
  disabled: boolean;
  onStart: () => void;
  onError: (msg: string) => void;
}) {
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);

  async function handleReauth() {
    if (busy || disabled) return;
    setBusy(true);
    onStart();
    try {
      await clearLocalSigningKey().catch(() => undefined);
      await signOut({ redirectUrl: '/sign-in' });
    } catch {
      onError('Could not reset session automatically. Please sign out and sign in again.');
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleReauth()}
      disabled={busy || disabled}
      className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[#18181b] px-4 py-1.5 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{busy ? 'Redirecting…' : 'Sign in again (new session)'}</span>
    </button>
  );
}

export function ReauthRequiredBanner({
  isSignedIn,
  isClerkSignedIn,
  clerkEnabled,
}: ReauthRequiredBannerProps) {
  const [alert, setAlert] = useState<ReauthAlertState | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSignedIn) {
      return;
    }

    function onSecurityEvent(event: Event) {
      const custom = event as CustomEvent<SecurityStateEventDetail>;
      if (custom.detail?.type === 'reauth_required') {
        setActionError(null);
        setAlert({
          code: custom.detail.code,
          message: custom.detail.message,
        });
      }
    }

    window.addEventListener(SECURITY_EVENT_NAME, onSecurityEvent);
    return () => {
      window.removeEventListener(SECURITY_EVENT_NAME, onSecurityEvent);
    };
  }, [isSignedIn]);

  if (!isSignedIn || !alert) {
    return null;
  }

  async function handleDemoRestart() {
    if (demoBusy) return;
    setDemoBusy(true);
    setActionError(null);
    try {
      await clearLocalSigningKey().catch(() => undefined);
      const res = await fetch('/api/demo/start', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };
      if (!res.ok) {
        setActionError(data.error || 'Could not start a new demo session.');
        setDemoBusy(false);
        return;
      }
      window.location.assign(data.redirectTo || '/dashboard');
    } catch {
      setActionError('Network error while refreshing demo session.');
      setDemoBusy(false);
    }
  }

  return (
    <div
      role="alert"
      className="animate-modal-in mt-3 rounded-[22px] border border-rose-500/35 bg-[var(--bg-card)]/95 px-5 py-4 shadow-lg backdrop-blur-md"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
            <ShieldAlert className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[14px] font-semibold text-rose-700 dark:text-rose-300">
              Session re-authentication required
            </p>
            <p className="text-[13px] leading-relaxed text-muted">
              {alert.message}{' '}
              {clerkEnabled && isClerkSignedIn
                ? 'Your account, projects, and tasks stay unchanged — a fresh sign-in issues a new browser key.'
                : 'Start a fresh sandbox session to generate a new browser key.'}
            </p>
            {actionError && (
              <p className="text-[12.5px] font-medium text-rose-600 dark:text-rose-400">
                {actionError}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
          {clerkEnabled && isClerkSignedIn ? (
            <ClerkSignInAgainButton
              disabled={demoBusy}
              onStart={() => setActionError(null)}
              onError={(msg) => setActionError(msg)}
            />
          ) : (
            <button
              type="button"
              onClick={() => void handleDemoRestart()}
              disabled={demoBusy}
              className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[#18181b] px-4 py-1.5 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              {demoBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{demoBusy ? 'Starting…' : 'Start new demo session'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setAlert(null)}
            aria-label="Dismiss security alert"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:text-[var(--text-main)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
