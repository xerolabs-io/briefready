'use client';

import { useState } from 'react';
import { PlanCardsGrid } from '@/components/billing/PlanCardsGrid';
import { LandingDemoStartButton } from '@/components/landing/LandingActionButtons';
import type { BillingInterval } from '@/db/schema';

export function LandingPricingSection() {
  const [billing, setBilling] = useState<BillingInterval>('monthly');

  return (
    <section
      id="pricing"
      className="scroll-mt-28 border-t border-[var(--t-hairline)] bg-[var(--t-bg)] px-4 py-20 sm:px-6 md:py-24 lg:px-8"
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-12">
        <PlanCardsGrid
          interval={billing}
          onIntervalChange={setBilling}
          isSignedIn={false}
        />

        <div className="flex flex-col justify-between gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] sm:flex-row sm:items-center sm:p-7">
          <div className="flex flex-col gap-1">
            <span className="home-font-display text-[18px] font-semibold text-[var(--t-text-strong)]">
              Explore BriefReady in an isolated sandbox
            </span>
            <span className="text-[14.5px] text-[var(--t-text-secondary)]">
              Pre-loaded with 3 realistic client projects, live clarification rounds,
              and Kanban tasks.
            </span>
          </div>

          <LandingDemoStartButton label="Launch live demo" variant="primary" />
        </div>
      </div>
    </section>
  );
}
