'use client';

import { SignIn, SignUp } from '@clerk/nextjs';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { sanitizeRelativeRedirectUrl } from '@/lib/billing/redirect';
import {
  getClerkAuthAppearance,
  useIsDarkTheme,
} from '@/lib/clerk-appearance';

interface ClerkAuthPanelProps {
  mode: 'sign-in' | 'sign-up';
}

export function ClerkAuthPanel({ mode }: ClerkAuthPanelProps) {
  const searchParams = useSearchParams();
  const isDark = useIsDarkTheme();
  const appearance = useMemo(() => getClerkAuthAppearance(isDark), [isDark]);

  const redirectTarget = sanitizeRelativeRedirectUrl(
    searchParams?.get('redirect_url'),
    '/dashboard',
  );

  if (mode === 'sign-in') {
    return (
      <SignIn
        routing="path"
        path="/sign-in"
        appearance={appearance}
        signUpUrl={
          redirectTarget !== '/dashboard'
            ? `/sign-up?redirect_url=${encodeURIComponent(redirectTarget)}`
            : '/sign-up'
        }
        fallbackRedirectUrl={redirectTarget}
      />
    );
  }

  return (
    <SignUp
      routing="path"
      path="/sign-up"
      appearance={appearance}
      signInUrl={
        redirectTarget !== '/dashboard'
          ? `/sign-in?redirect_url=${encodeURIComponent(redirectTarget)}`
          : '/sign-in'
      }
      fallbackRedirectUrl={redirectTarget}
    />
  );
}
