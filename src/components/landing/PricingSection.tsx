'use client';

import { PricingTable } from '@clerk/nextjs';
import { CreditCard } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import {
  getClerkThemeVariables,
  useIsDarkTheme,
} from '@/lib/clerk-appearance';

interface PricingSectionProps {
  clerkEnabled: boolean;
}

export function PricingSection({ clerkEnabled }: PricingSectionProps) {
  const isDark = useIsDarkTheme();

  const appearance = useMemo(() => {
    const variables = getClerkThemeVariables(isDark, 'contrast');

    const ctaClasses =
      'w-full rounded-full bg-[#18181b] text-white hover:bg-black dark:bg-white dark:text-[#0b0b0f] dark:hover:bg-zinc-200 font-semibold text-[13.5px] py-2.5 shadow-none transition-all cursor-pointer';

    return {
      variables,
      elements: {
        rootBox: 'w-full',
        pricingTable: 'gap-4',
        pricingTableCard:
          'rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-main)] shadow-none transition-all duration-300 hover:border-indigo-500/40',
        pricingTableCardHeader:
          'border-b border-[var(--border-subtle)] bg-transparent px-6 pt-6 pb-4 text-[var(--text-main)]',
        pricingTableCardTitle:
          'text-[16px] font-semibold tracking-tight text-[var(--text-main)]',
        pricingTableCardDescription:
          'text-[13.5px] leading-relaxed text-[var(--text-muted)]',
        pricingTableCardFee:
          'text-[36px] font-semibold tracking-tight text-[var(--text-main)]',
        pricingTableCardFeePeriod:
          'font-mono text-[13px] text-[var(--text-muted)]',
        pricingTableCardBody: 'px-6 py-5 text-[var(--text-main)]',
        pricingTableCardFeatures: 'space-y-2.5 text-[var(--text-main)]',
        pricingTableCardFeaturesListItem:
          'text-[13.5px] text-[var(--text-main)]',
        pricingTableCardFooter:
          'border-t border-[var(--border-subtle)] bg-transparent px-6 pt-4 pb-6',
        pricingTableCardActionButton: ctaClasses,
        pricingTableCardButton: ctaClasses,
        badge:
          'rounded-full border border-indigo-500/25 bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300',
      },
      checkoutVariables: variables,
    };
  }, [isDark]);

  return (
    <section
      id="pricing"
      className="bento-card scroll-mt-28 space-y-8 rounded-[28px] p-6 sm:p-10"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
            Plans &amp; Billing
          </span>
          <h2 className="mt-0.5 text-[28px] font-semibold tracking-tight sm:text-[34px]">
            Transparent plans, built to scale
          </h2>
          <p className="mt-1.5 max-w-xl text-[14px] leading-relaxed text-muted">
            Subscribe, switch billing cycles, or upgrade your workspace capacity
            instantly via Clerk Billing.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 self-start rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5">
          <CreditCard className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
            Powered by Clerk Billing
          </span>
        </div>
      </div>

      {clerkEnabled ? (
        <div className="briefready-clerk-pricing">
          <PricingTable
            newSubscriptionRedirectUrl="/dashboard"
            ctaPosition="bottom"
            appearance={{
              variables: appearance.variables,
              elements: appearance.elements,
            }}
            checkoutProps={{
              appearance: {
                variables: appearance.checkoutVariables,
                elements: {
                  drawerContent:
                    'border-l border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-main)]',
                  card: 'rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-main)] shadow-xl',
                  formButtonPrimary:
                    'rounded-full bg-[#18181b] font-semibold text-white hover:bg-black dark:bg-white dark:text-[#0b0b0f] dark:hover:bg-zinc-200 shadow-none',
                },
              },
            }}
          />
        </div>
      ) : (
        <div className="bg-subtle flex flex-col items-start justify-between gap-4 rounded-[22px] border border-[var(--border-subtle)] p-6 sm:flex-row sm:items-center">
          <div>
            <div className="text-[15px] font-semibold">
              Clerk Billing is ready once keys are connected
            </div>
            <p className="mt-1 text-[13px] text-muted">
              Add your Clerk publishable &amp; secret keys and enable Billing in the
              Clerk Dashboard to render live subscription plans here.
            </p>
          </div>
          <Link
            href="/sign-in"
            className="shrink-0 rounded-full bg-[#18181b] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-black dark:bg-white dark:text-[#0b0b0f] dark:hover:bg-zinc-200"
          >
            Get started
          </Link>
        </div>
      )}
    </section>
  );
}
