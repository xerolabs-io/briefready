'use client';

import { ClerkProvider } from '@clerk/nextjs';
import { useMemo, type ReactNode } from 'react';
import {
  getClerkAuthAppearance,
  useIsDarkTheme,
} from '@/lib/clerk-appearance';

export function ClerkThemeProvider({
  children,
  proxyUrl,
}: {
  children: ReactNode;
  proxyUrl?: string;
}) {
  const isDark = useIsDarkTheme();
  const appearance = useMemo(() => getClerkAuthAppearance(isDark), [isDark]);

  return (
    <ClerkProvider appearance={appearance} proxyUrl={proxyUrl}>
      {children}
    </ClerkProvider>
  );
}
