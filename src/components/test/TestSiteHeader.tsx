import { auth } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import type { NavActiveRoute } from '@/components/SiteHeaderClient';
import { TestSiteHeaderClient } from '@/components/test/TestSiteHeaderClient';
import { hasClerkServerConfig } from '@/lib/clerk-config';
import { DEMO_COOKIE_NAME, verifyDemoCookieValue } from '@/lib/demo-cookie';

interface TestSiteHeaderProps {
  clerkEnabled: boolean;
  activeRoute?: NavActiveRoute;
}

async function ResolvedTestSiteHeader({
  clerkEnabled,
  activeRoute,
}: TestSiteHeaderProps) {
  let clerkSignedIn = false;
  if (clerkEnabled && hasClerkServerConfig()) {
    const { userId } = await auth();
    clerkSignedIn = Boolean(userId);
  }

  const cookieStore = await cookies();
  const demoCookie = cookieStore.get(DEMO_COOKIE_NAME)?.value;
  const demoVerified = await verifyDemoCookieValue(demoCookie);

  return (
    <TestSiteHeaderClient
      activeRoute={activeRoute}
      clerkEnabled={clerkEnabled}
      initialClerkSignedIn={clerkSignedIn}
      isDemoSignedIn={Boolean(demoVerified)}
    />
  );
}

export function TestSiteHeader({
  clerkEnabled,
  activeRoute = 'home',
}: TestSiteHeaderProps) {
  return (
    <Suspense
      fallback={
        <TestSiteHeaderClient
          activeRoute={activeRoute}
          clerkEnabled={false}
          initialClerkSignedIn={false}
          isDemoSignedIn={false}
        />
      }
    >
      <ResolvedTestSiteHeader
        clerkEnabled={clerkEnabled}
        activeRoute={activeRoute}
      />
    </Suspense>
  );
}
