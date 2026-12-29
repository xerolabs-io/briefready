import type { Metadata } from 'next';
import { io } from 'next/cache';
import { Suspense } from 'react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { PlansWorkspaceClient } from '@/components/billing/PlansWorkspaceClient';
import { PlansSkeleton } from '@/components/skeletons/PageSkeletons';
import { isDatabaseConfigured } from '@/db';
import { loadWorkspaceBillingData } from '@/lib/billing/server';
import { hasClerkPublicConfig } from '@/lib/clerk-config';
import { canManageBilling } from '@/lib/team/rbac';
import { getWorkspaceContext } from '@/lib/workspace';

export const metadata: Metadata = {
  title: 'Plans & Billing',
  description:
    'Compare BriefReady Starter, Pro, and Studio plans, activate test billing, and download workspace invoice bills.',
  alternates: { canonical: '/plans' },
  openGraph: {
    title: 'Plans & Billing | BriefReady',
    description:
      'Transparent pricing and instant test-card workspace billing for BriefReady.',
    url: '/plans',
  },
  twitter: {
    card: 'summary',
    title: 'Plans & Billing | BriefReady',
    description:
      'Transparent pricing and instant test-card workspace billing for BriefReady.',
  },
};

async function PlansContent() {
  await io();

  const ctx = isDatabaseConfigured() ? await getWorkspaceContext() : null;
  if (!ctx || !canManageBilling(ctx.role)) {
    return (
      <PlansWorkspaceClient
        isSignedIn={Boolean(ctx)}
        initialBilling={null}
        initialInvoices={[]}
      />
    );
  }

  const data = await loadWorkspaceBillingData(ctx.workspace, {
    preferReadHttp: true,
  });

  return (
    <PlansWorkspaceClient
      isSignedIn
      initialBilling={data.summary}
      initialInvoices={data.invoices}
    />
  );
}

export default function PlansPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="dashboard-page-shell min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4 sm:gap-5">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="plans" />

        <main className="flex-1">
          <Suspense fallback={<PlansSkeleton />}>
            <PlansContent />
          </Suspense>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
