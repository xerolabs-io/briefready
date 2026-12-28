'use client';

import { ArrowRight, Check, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { SpotlightCard } from '@/components/SpotlightCard';
import type { BillingInterval, PlanTier } from '@/db/schema';
import { PLAN_CATALOG } from '@/lib/billing/plans';

interface PlanCardsGridProps {
  interval: BillingInterval;
  onIntervalChange: (next: BillingInterval) => void;
  isSignedIn: boolean;
  currentPlanTier?: PlanTier | null;
  currentBillingInterval?: BillingInterval | null;
  onSelectPlan?: (planTier: PlanTier) => void;
  headerEyebrow?: string;
  headerTitle?: string;
  headerSubtitle?: string;
}

export function PlanCardsGrid({
  interval,
  onIntervalChange,
  isSignedIn,
  currentPlanTier = null,
  currentBillingInterval = null,
  onSelectPlan,
  headerEyebrow = 'Plans & pricing',
  headerTitle = 'Transparent plans, built to scale',
  headerSubtitle = 'Start free on real client briefs, or unlock pro workflows and interactive billing as your freelance pipeline grows.',
}: PlanCardsGridProps) {
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="flex flex-col gap-3">
          <span className="home-font-mono text-[13px] font-medium text-[var(--t-accent)]">
            {headerEyebrow}
          </span>
          <h2 className="home-font-display text-[clamp(1.75rem,1.35rem+1.6vw,2.5rem)] leading-[1.12] font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] text-balance">
            {headerTitle}
          </h2>
          <p className="max-w-xl text-[15.5px] leading-[1.55] text-[var(--t-text-secondary)]">
            {headerSubtitle}
          </p>
        </div>

        <div
          role="group"
          aria-label="Billing cycle"
          className="inline-flex items-center self-start rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1 md:self-auto"
        >
          <button
            type="button"
            aria-pressed={interval === 'monthly'}
            onClick={() => onIntervalChange('monthly')}
            className={`cursor-pointer rounded-lg px-4 py-2 text-[14px] font-medium transition-colors duration-150 ${
              interval === 'monthly'
                ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                : 'text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            aria-pressed={interval === 'annual'}
            onClick={() => onIntervalChange('annual')}
            className={`cursor-pointer rounded-lg px-4 py-2 text-[14px] font-medium transition-colors duration-150 ${
              interval === 'annual'
                ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                : 'text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
            }`}
          >
            Annual{' '}
            <span
              className={
                interval === 'annual'
                  ? 'font-semibold'
                  : 'font-semibold text-[var(--t-success)]'
              }
            >
              -25%
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-6 md:grid-cols-3">
        {PLAN_CATALOG.map((plan) => {
          const price =
            interval === 'monthly' ? plan.monthlyDisplay : plan.annualDisplay;
          const isExactActivePlan =
            isSignedIn &&
            currentPlanTier === plan.id &&
            (plan.id === 'starter' || currentBillingInterval === interval);
          const isSameTierDifferentCycle =
            isSignedIn &&
            currentPlanTier === plan.id &&
            plan.id !== 'starter' &&
            currentBillingInterval !== interval;

          let actionLabel = plan.ctaLabel;
          if (isSignedIn) {
            if (isExactActivePlan) {
              actionLabel = 'Current Plan';
            } else if (isSameTierDifferentCycle) {
              actionLabel =
                interval === 'annual' ? 'Switch to Annual' : 'Switch to Monthly';
            } else if (plan.id === 'starter') {
              actionLabel = 'Switch to Starter';
            } else if (plan.id === 'pro') {
              actionLabel = 'Subscribe to Pro';
            } else {
              actionLabel = 'Subscribe to Studio';
            }
          }

          const signedOutHref =
            plan.id === 'starter' ? '/sign-up' : '/sign-in?redirect_url=/plans';

          return (
            <article key={plan.id} className="h-full">
              <SpotlightCard
                className={`flex h-full flex-col justify-between gap-8 rounded-2xl bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] transition-colors duration-200 sm:p-8 ${
                  isExactActivePlan || plan.featured
                    ? 'border-2 border-[var(--t-accent)]'
                    : 'border border-[var(--t-hairline)] hover:border-[var(--t-control-border)]'
                }`}
              >
                <div className="relative z-10 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="home-font-display text-[22px] font-semibold tracking-[-0.015em] text-[var(--t-text-strong)]">
                      {plan.name}
                    </h3>
                    {isSignedIn && currentPlanTier === plan.id ? (
                      <span className="home-font-mono inline-flex items-center gap-1 rounded-lg bg-[var(--t-accent-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--t-on-accent-soft)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Active
                      </span>
                    ) : (
                      plan.badge && (
                        <span
                          className={`home-font-mono rounded-lg px-2.5 py-1 text-[12px] font-medium ${
                            plan.featured
                              ? 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]'
                              : 'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)]'
                          }`}
                        >
                          {plan.badge}
                        </span>
                      )
                    )}
                  </div>

                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="home-font-display text-[42px] leading-none font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] tabular-nums">
                        {price}
                      </span>
                      <span className="text-[15px] text-[var(--t-text-muted)]">
                        /mo
                      </span>
                    </div>
                    {interval === 'annual' && plan.annualBilledCents > 0 && (
                      <p className="home-font-mono mt-1.5 text-[12px] text-[var(--t-text-muted)]">
                        Billed {plan.annualTotalDisplay} yearly
                      </p>
                    )}
                  </div>

                  <p className="text-[15px] leading-[1.55] text-[var(--t-text-secondary)]">
                    {plan.description}
                  </p>

                  <ul className="mt-2 flex flex-col gap-3 text-[14.5px] text-[var(--t-text)]">
                    {plan.features.map((feature) => (
                      <li
                        key={feature.label}
                        className="flex items-start justify-between gap-2"
                      >
                        <span className="flex items-start gap-2.5">
                          <Check
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--t-success)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>{feature.label}</span>
                        </span>
                        {feature.upcoming && (
                          <span className="home-font-mono shrink-0 rounded-md border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-1.5 py-0.5 text-[10.5px] text-[var(--t-text-muted)]">
                            Upcoming
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <footer className="relative z-10">
                  {isSignedIn && onSelectPlan ? (
                    <button
                      type="button"
                      disabled={isExactActivePlan}
                      onClick={() => onSelectPlan(plan.id)}
                      className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-[15px] font-medium transition-colors duration-150 ${
                        isExactActivePlan
                          ? 'cursor-default border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)] opacity-80'
                          : plan.featured
                            ? 'cursor-pointer bg-[var(--t-primary)] text-[var(--t-on-primary)] hover:bg-[var(--t-primary-hover)]'
                            : 'cursor-pointer border border-[var(--t-control-border)] bg-[var(--t-surface-low)] text-[var(--t-text-strong)] hover:bg-[var(--t-surface-high)]'
                      }`}
                    >
                      <span>{actionLabel}</span>
                      {!isExactActivePlan && (
                        <ArrowRight
                          className="h-4 w-4"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  ) : (
                    <Link
                      href={signedOutHref}
                      className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-[15px] font-medium transition-colors duration-150 ${
                        plan.featured
                          ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)] hover:bg-[var(--t-primary-hover)]'
                          : 'border border-[var(--t-control-border)] bg-[var(--t-surface-low)] text-[var(--t-text-strong)] hover:bg-[var(--t-surface-high)]'
                      }`}
                    >
                      <span>{plan.ctaLabel}</span>
                      <ArrowRight
                        className="h-4 w-4"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    </Link>
                  )}
                </footer>
              </SpotlightCard>
            </article>
          );
        })}
      </div>
    </div>
  );
}
