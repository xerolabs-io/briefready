import { auth } from '@clerk/nextjs/server';
import { cacheLife } from 'next/cache';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import {
  SiteHeaderClient,
  SiteHeaderFallback,
  type NavActiveRoute,
} from '@/components/SiteHeaderClient';
import { hasClerkServerConfig } from '@/lib/clerk-config';
import { DEMO_COOKIE_NAME, verifyDemoCookieValue } from '@/lib/demo-cookie';

interface SiteHeaderProps {
  clerkEnabled: boolean;
  activeRoute?: NavActiveRoute;
  defaultSignedIn?: boolean;
}

async function ResolvedSiteHeader({
  clerkEnabled,
  activeRoute,
}: SiteHeaderProps) {
  'use cache: private';
  cacheLife({ stale: 60, revalidate: 120 });

  let clerkSignedIn = false;
  if (clerkEnabled && hasClerkServerConfig()) {
    const { userId } = await auth();
    clerkSignedIn = Boolean(userId);
  }

  const cookieStore = await cookies();
  const demoCookie = cookieStore.get(DEMO_COOKIE_NAME)?.value;
  const demoVerified = await verifyDemoCookieValue(demoCookie);

  return (
    <SiteHeaderClient
      activeRoute={activeRoute}
      clerkEnabled={clerkEnabled}
      initialClerkSignedIn={clerkSignedIn}
      isDemoSignedIn={Boolean(demoVerified)}
    />
  );
}

export function SiteHeader({
  clerkEnabled,
  activeRoute,
  defaultSignedIn = false,
}: SiteHeaderProps) {
  const initialFallbackSignedIn =
    defaultSignedIn ||
    activeRoute === 'dashboard' ||
    activeRoute === 'projects' ||
    activeRoute === 'tasks';

  return (
    <Suspense
      fallback={
        <SiteHeaderFallback
          activeRoute={activeRoute}
          defaultSignedIn={initialFallbackSignedIn}
        />
      }
    >
      <ResolvedSiteHeader
        clerkEnabled={clerkEnabled}
        activeRoute={activeRoute}
      />
    </Suspense>
  );
}
