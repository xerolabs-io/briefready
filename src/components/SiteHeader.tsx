import { auth } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import {
  SiteHeaderClient,
  type NavActiveRoute,
} from '@/components/SiteHeaderClient';
import { hasClerkServerConfig } from '@/lib/clerk-config';
import { DEMO_COOKIE_NAME, verifyDemoCookieValue } from '@/lib/demo-cookie';

interface SiteHeaderProps {
  clerkEnabled: boolean;
  activeRoute?: NavActiveRoute;
}

async function ResolvedSiteHeader({
  clerkEnabled,
  activeRoute,
}: SiteHeaderProps) {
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

export function SiteHeader({ clerkEnabled, activeRoute }: SiteHeaderProps) {
  const initialFallbackSignedIn =
    activeRoute === 'dashboard' ||
    activeRoute === 'projects' ||
    activeRoute === 'tasks' ||
    activeRoute === 'profile';

  return (
    <Suspense
      fallback={
        <SiteHeaderClient
          activeRoute={activeRoute}
          clerkEnabled={false}
          initialClerkSignedIn={false}
          isDemoSignedIn={initialFallbackSignedIn}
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
