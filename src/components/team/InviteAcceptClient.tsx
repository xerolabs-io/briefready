'use client';

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { markWorkspaceMutated } from '@/lib/client-cache';
import { clearLocalSigningKey } from '@/lib/security/browser-signer';

export interface InvitePreviewPayload {
  token: string;
  workspaceDisplayName: string;
  role: 'admin' | 'member';
  invitedLabel: string | null;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAtIso: string;
  isDemo: boolean;
  alreadyMember: boolean;
  viewerSignedIn: boolean;
}

interface InviteAcceptClientProps {
  invite: InvitePreviewPayload | null;
}

export function InviteAcceptClient({ invite }: InviteAcceptClientProps) {
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!invite) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-8 text-center shadow-[var(--t-shadow-card)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--t-error-bg)] text-[var(--t-error)]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="home-font-display mt-4 text-[22px] font-semibold text-[var(--t-text-strong)]">
            Invite link not found
          </h1>
          <p className="mt-2 text-[14px] text-[var(--t-text-secondary)]">
            Check with your workspace owner for a fresh shareable invite URL.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--t-primary)] px-5 py-2 text-[14px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
          >
            <span>Return Home</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </main>
    );
  }

  const formattedExpiry = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(invite.expiresAtIso));

  const roleLabel = invite.role === 'admin' ? 'Admin' : 'Member';
  const signInHref = `/sign-in?redirect_url=${encodeURIComponent(`/invite/${invite.token}`)}`;
  const signUpHref = `/sign-up?redirect_url=${encodeURIComponent(`/invite/${invite.token}`)}`;

  async function handleAcceptInvite() {
    if (!invite || joining) return;
    setJoining(true);
    setError(null);
    try {
      const res = await fetch(`/api/invite/${invite.token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Could not accept this invite right now.');
        setJoining(false);
        return;
      }
      await clearLocalSigningKey().catch(() => undefined);
      markWorkspaceMutated();
      window.location.assign(data.redirectTo || '/dashboard');
    } catch {
      setError('Network error while accepting workspace invite.');
      setJoining(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-14 sm:py-20">
      <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-7 shadow-[var(--t-shadow-card)] sm:p-9">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="home-font-mono inline-flex items-center gap-1.5 rounded-md bg-[var(--t-accent-soft)] px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--t-on-accent-soft)]">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            Workspace Invite
          </span>
          <span className="home-font-mono rounded-md border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--t-text-secondary)]">
            Role: {roleLabel}
          </span>
        </div>

        <h1 className="home-font-display mt-5 text-[26px] leading-[1.2] font-semibold tracking-tight text-[var(--t-text-strong)]">
          Join {invite.workspaceDisplayName}
        </h1>

        <p className="mt-2.5 text-[14.5px] leading-relaxed text-[var(--t-text-secondary)]">
          You have been invited as {invite.role === 'admin' ? 'an' : 'a'}{' '}
          <strong className="font-semibold text-[var(--t-text-strong)]">
            {roleLabel}
          </strong>
          {invite.invitedLabel ? ` (${invite.invitedLabel})` : ''} to collaborate
          on client briefs, tasks, and documents in BriefReady.
        </p>

        <div className="mt-5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 text-[13px] text-[var(--t-text-secondary)]">
          <div className="flex items-center justify-between gap-2">
            <span>Workspace</span>
            <strong className="font-medium text-[var(--t-text-strong)]">
              {invite.workspaceDisplayName}
            </strong>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span>Expires</span>
            <span className="home-font-mono text-[12.5px]">
              {formattedExpiry}
            </span>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-[var(--t-error)]/30 bg-[var(--t-error-bg)] px-4 py-3 text-[13px] font-medium text-[var(--t-on-error-bg)]">
            {error}
          </div>
        )}

        {invite.isDemo ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-[var(--t-warning)]/30 bg-[var(--t-warning-bg)] p-4 text-[13.5px] text-[var(--t-on-warning-bg)]">
              <strong className="font-semibold">Demo Preview Link:</strong>{' '}
              Sample demo workspace invites are read-only previews. Sign in to
              create an agency workspace and generate joinable invite links.
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/dashboard"
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[14px] font-medium text-[var(--t-on-primary)]"
              >
                <span>Back to Demo Workspace</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/sign-in"
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[14px] font-medium text-[var(--t-text-strong)]"
              >
                Sign In
              </Link>
            </div>
          </div>
        ) : invite.status === 'revoked' || invite.status === 'expired' ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-[var(--t-error)]/30 bg-[var(--t-error-bg)] p-4 text-[13.5px] text-[var(--t-on-error-bg)]">
              This workspace invite has{' '}
              {invite.status === 'revoked' ? 'been revoked' : 'expired'}. Ask
              the workspace owner or admin for a new invite link.
            </div>
            <Link
              href="/dashboard"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[14px] font-medium text-[var(--t-text-strong)]"
            >
              Go to Workspace
            </Link>
          </div>
        ) : invite.status === 'accepted' && !invite.alreadyMember ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-[var(--t-warning)]/30 bg-[var(--t-warning-bg)] p-4 text-[13.5px] text-[var(--t-on-warning-bg)]">
              This single-use invite link has already been redeemed. Ask the
              workspace owner for another link.
            </div>
            <Link
              href="/dashboard"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[14px] font-medium text-[var(--t-text-strong)]"
            >
              Open BriefReady
            </Link>
          </div>
        ) : invite.alreadyMember ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--t-success)]/30 bg-[var(--t-success-bg)] p-4">
            <div className="flex items-center gap-2.5 text-[13.5px] font-medium text-[var(--t-on-success-bg)]">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>You are already an active member of this workspace.</span>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--t-primary)] px-4 py-1.5 text-[13px] font-medium text-[var(--t-on-primary)]"
            >
              <span>Open Workspace</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : invite.viewerSignedIn ? (
          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={joining}
              onClick={() => void handleAcceptInvite()}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--t-primary)] px-5 py-2.5 text-[14.5px] font-semibold text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:opacity-60"
            >
              {joining ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {joining
                  ? 'Joining workspace…'
                  : 'Accept Invite & Join Workspace'}
              </span>
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <p className="text-[13px] text-[var(--t-text-muted)]">
              Sign in or create a free account to accept your seat in{' '}
              <strong>{invite.workspaceDisplayName}</strong>.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href={signInHref}
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[14px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
              >
                <span>Sign In to Accept Invite</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href={signUpHref}
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[14px] font-medium text-[var(--t-text-strong)]"
              >
                Create Account
              </Link>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
