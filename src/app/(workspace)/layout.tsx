import { Suspense, type ReactNode } from 'react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { WorkspaceCacheSync } from '@/components/WorkspaceCacheSync';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="dashboard-page-shell min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4 sm:gap-5">
        <SiteHeader clerkEnabled={clerkEnabled} defaultSignedIn />
        <Suspense fallback={null}>
          <WorkspaceCacheSync />
        </Suspense>
        <main className="flex-1 space-y-4 sm:space-y-5">{children}</main>
        <SiteFooter clerkEnabled={clerkEnabled} defaultSignedIn />
      </div>
    </div>
  );
}
