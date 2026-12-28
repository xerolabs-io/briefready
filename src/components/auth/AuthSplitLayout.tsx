'use client';

import { ClerkLoaded, ClerkLoading, useAuth } from '@clerk/nextjs';
import { Loader2 } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { DemoAccessCard } from '@/components/DemoAccessCard';
import { sanitizeRelativeRedirectUrl } from '@/lib/billing/redirect';

interface AuthSplitLayoutProps {
  mode: 'sign-in' | 'sign-up';
  clerkEnabled: boolean;
  children: ReactNode;
}

function ClerkAuthSplitInner({
  mode,
  redirectTo,
  children,
}: Omit<AuthSplitLayoutProps, 'clerkEnabled'> & { redirectTo: string }) {
  const pathname = usePathname() ?? '';
  const { isSignedIn } = useAuth();
  const [authStarted, setAuthStarted] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  const isAutoRedirectStep =
    /\/sso-callback(?:\/|$)/i.test(pathname) || Boolean(isSignedIn);
  const isActiveAuthStep =
    /\/(?:factor-one|factor-two|verify|continue)(?:\/|$)/i.test(pathname);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  function handleClerkActionCapture(e: MouseEvent<HTMLDivElement>) {
    const target = e.target;
    if (!(target instanceof Element)) return;

    const btn = target.closest('button');
    if (!btn) return;

    // Ignore password show/hide eye toggle clicks so users aren't locked out while typing
    const aria = (btn.getAttribute('aria-label') ?? '').toLowerCase();
    if (aria.includes('password')) return;

    setAuthStarted(true);
    if (resetTimerRef.current) {
      window.clearTimeout(resetTimerRef.current);
    }
    // Safety reset if the user cancels a popup or hits a local form validation error
    resetTimerRef.current = window.setTimeout(() => {
      setAuthStarted(false);
    }, 10_000);
  }

  function handleClerkSubmitCapture() {
    setAuthStarted(true);
  }

  const hideDemoCard = isAutoRedirectStep || isActiveAuthStep || authStarted;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-8 py-8 lg:flex-row lg:items-start">
      <div
        onClickCapture={handleClerkActionCapture}
        onSubmitCapture={handleClerkSubmitCapture}
        className="flex w-full max-w-md flex-col items-center"
      >
        <ClerkLoading>
          <div className="bento-card flex min-h-[380px] w-full flex-col items-center justify-center gap-3 rounded-[28px] p-8 text-center">
            <Loader2
              className="h-6 w-6 animate-spin text-indigo-500"
              aria-hidden="true"
            />
            <p className="text-[15px] font-semibold">
              {isAutoRedirectStep
                ? 'Completing sign-in…'
                : mode === 'sign-in'
                  ? 'Loading sign-in…'
                  : 'Loading account setup…'}
            </p>
            <p className="max-w-xs text-[13px] text-muted">
              {isAutoRedirectStep
                ? 'Redirecting you to your BriefReady dashboard.'
                : 'Connecting securely to authentication.'}
            </p>
          </div>
        </ClerkLoading>

        <ClerkLoaded>
          {isAutoRedirectStep ? (
            <div className="bento-card flex min-h-[380px] w-full flex-col items-center justify-center gap-3 rounded-[28px] p-8 text-center">
              <Loader2
                className="h-6 w-6 animate-spin text-indigo-500"
                aria-hidden="true"
              />
              <p className="text-[15px] font-semibold">
                {isSignedIn
                  ? 'Signed in! Opening dashboard…'
                  : 'Finishing Google sign-in…'}
              </p>
              <p className="max-w-xs text-[13px] text-muted">
                Please wait a moment while we prepare your workspace.
              </p>
              <div className="sr-only">{children}</div>
            </div>
          ) : (
            <div className="w-full">{children}</div>
          )}
        </ClerkLoaded>
      </div>

      {!hideDemoCard && (
        <DemoAccessCard mode={mode} disabled={authStarted} redirectTo={redirectTo} />
      )}
    </main>
  );
}

export function AuthSplitLayout({
  mode,
  clerkEnabled,
  children,
}: AuthSplitLayoutProps) {
  const searchParams = useSearchParams();
  const redirectTo = sanitizeRelativeRedirectUrl(
    searchParams?.get('redirect_url'),
    '/dashboard',
  );

  if (clerkEnabled) {
    return (
      <ClerkAuthSplitInner mode={mode} redirectTo={redirectTo}>
        {children}
      </ClerkAuthSplitInner>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-8 py-8 lg:flex-row lg:items-start">
      <div className="flex w-full max-w-md flex-col items-center">
        {children}
      </div>
      <DemoAccessCard mode={mode} redirectTo={redirectTo} />
    </main>
  );
}
