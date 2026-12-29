import { auth } from '@clerk/nextjs/server';
import { cacheLife } from 'next/cache';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import {
  SiteFooterClient,
  SiteFooterFallback,
} from '@/components/SiteFooterClient';
import { hasClerkPublicConfig, hasClerkServerConfig } from '@/lib/clerk-config';
import { DEMO_COOKIE_NAME, verifyDemoCookieValue } from '@/lib/demo-cookie';

interface SiteFooterProps {
  clerkEnabled?: boolean;
  defaultSignedIn?: boolean;
}

async function ResolvedSiteFooter({ clerkEnabled }: { clerkEnabled: boolean }) {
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
    <SiteFooterClient
      clerkEnabled={clerkEnabled}
      initialClerkSignedIn={clerkSignedIn}
      isDemoSignedIn={Boolean(demoVerified)}
    />
  );
}

export function SiteFooter({
  clerkEnabled = hasClerkPublicConfig(),
  defaultSignedIn = false,
}: SiteFooterProps = {}) {
  return (
    <Suspense
      fallback={<SiteFooterFallback defaultSignedIn={defaultSignedIn} />}
    >
      <ResolvedSiteFooter clerkEnabled={clerkEnabled} />
    </Suspense>
  );
}
