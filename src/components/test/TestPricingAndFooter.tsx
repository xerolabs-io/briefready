'use client';

import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { TestDemoStartButton } from '@/components/test/TestActionButtons';

type BillingCycle = 'monthly' | 'annual';

interface PlanTier {
  id: string;
  name: string;
  badge?: string;
  monthlyPrice: string;
  annualPrice: string;
  description: string;
  features: string[];
  ctaLabel: string;
  ctaHref: string;
  featured?: boolean;
}

const REAL_PLANS: PlanTier[] = [
  {
    id: 'starter',
    name: 'Starter',
    monthlyPrice: '$0',
    annualPrice: '$0',
    description:
      'For solo freelancers turning messy client messages into clear briefs.',
    features: [
      'Up to 3 active client projects',
      'Hybrid AI & verbatim quote receipts',
      'One-time /q/<token> clarification links',
      'List & Kanban tasks + Workspace Notes',
    ],
    ctaLabel: 'Start free',
    ctaHref: '/sign-up',
  },
  {
    id: 'pro',
    name: 'Pro',
    badge: 'Popular',
    monthlyPrice: '$1.99',
    annualPrice: '$1.49',
    description:
      'Full AI copilot, batch intake, and client-ready agreements for busy freelancers.',
    features: [
      'Unlimited active client projects',
      'Batch multi-paste & CSV triage import',
      'AI Assistant with Agreement & Proposal PDFs',
      'Weekly Schedule Fit & brief version diffs',
    ],
    ctaLabel: 'Get started with Pro',
    ctaHref: '/sign-up',
    featured: true,
  },
  {
    id: 'studio',
    name: 'Studio',
    badge: 'Round 3',
    monthlyPrice: '$12',
    annualPrice: '$10',
    description:
      'Built for small dev teams and multi-seat agencies balancing shared capacity.',
    features: [
      'Multi-seat agency workspaces & roles',
      'Team workload & capacity delegation',
      'In-app agreement editor & client e-sign',
      'Pasted-reply diffs & 48h auto follow-ups',
    ],
    ctaLabel: 'View on Roadmap',
    ctaHref: '/roadmap',
  },
];

export function TestPricingSection() {
  const [billing, setBilling] = useState<BillingCycle>('monthly');

  return (
    <section
      id="pricing"
      className="scroll-mt-28 border-t border-[var(--t-hairline)] bg-[var(--t-bg)] px-4 py-20 sm:px-6 md:py-24 lg:px-8"
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-12">
        {/* Pricing Header */}
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="flex flex-col gap-3">
            <span className="test-font-mono text-[13px] font-medium text-[var(--t-accent)]">
              Plans &amp; pricing
            </span>
            <h2 className="test-font-display text-[clamp(1.75rem,1.35rem+1.6vw,2.5rem)] leading-[1.12] font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] text-balance">
              Transparent plans, built to scale
            </h2>
            <p className="max-w-xl text-[15.5px] leading-[1.55] text-[var(--t-text-secondary)]">
              Start free on real client briefs, or unlock unlimited projects and
              AI-drafted scope agreements as your workload grows.
            </p>
          </div>

          {/* Billing Interval Toggle */}
          <div
            role="group"
            aria-label="Billing cycle"
            className="inline-flex items-center self-start rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1 md:self-auto"
          >
            <button
              type="button"
              aria-pressed={billing === 'monthly'}
              onClick={() => setBilling('monthly')}
              className={`cursor-pointer rounded-lg px-4 py-2 text-[14px] font-medium transition-colors duration-150 ${
                billing === 'monthly'
                  ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                  : 'text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={billing === 'annual'}
              onClick={() => setBilling('annual')}
              className={`cursor-pointer rounded-lg px-4 py-2 text-[14px] font-medium transition-colors duration-150 ${
                billing === 'annual'
                  ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                  : 'text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
              }`}
            >
              Annual{' '}
              <span
                className={
                  billing === 'annual'
                    ? 'font-semibold'
                    : 'font-semibold text-[var(--t-success)]'
                }
              >
                -25%
              </span>
            </button>
          </div>
        </div>

        {/* 3-Tier Real Pricing Grid */}
        <div className="grid grid-cols-1 items-stretch gap-6 md:grid-cols-3">
          {REAL_PLANS.map((plan) => {
            const price =
              billing === 'monthly' ? plan.monthlyPrice : plan.annualPrice;

            return (
              <article
                key={plan.id}
                className={`flex h-full flex-col justify-between gap-8 rounded-2xl bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] sm:p-8 ${
                  plan.featured
                    ? 'border-2 border-[var(--t-accent)]'
                    : 'border border-[var(--t-hairline)]'
                }`}
              >
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="test-font-display text-[22px] font-semibold tracking-[-0.015em] text-[var(--t-text-strong)]">
                      {plan.name}
                    </h3>
                    {plan.badge && (
                      <span
                        className={`test-font-mono rounded-lg px-2.5 py-1 text-[12px] font-medium ${
                          plan.featured
                            ? 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]'
                            : 'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)]'
                        }`}
                      >
                        {plan.badge}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <span className="test-font-display text-[42px] leading-none font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] tabular-nums">
                      {price}
                    </span>
                    <span className="text-[15px] text-[var(--t-text-muted)]">
                      /mo
                    </span>
                  </div>

                  <p className="text-[15px] leading-[1.55] text-[var(--t-text-secondary)]">
                    {plan.description}
                  </p>

                  <ul className="mt-2 flex flex-col gap-3 text-[14.5px] text-[var(--t-text)]">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--t-success)]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <footer>
                  <Link
                    href={plan.ctaHref}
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
                </footer>
              </article>
            );
          })}
        </div>

        {/* Instant Sandbox Demo Callout */}
        <div className="flex flex-col justify-between gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] sm:flex-row sm:items-center sm:p-7">
          <div className="flex flex-col gap-1">
            <span className="test-font-display text-[18px] font-semibold text-[var(--t-text-strong)]">
              Explore BriefReady in an isolated sandbox
            </span>
            <span className="text-[14.5px] text-[var(--t-text-secondary)]">
              Pre-loaded with 3 realistic client projects, live /q/ link rounds,
              and Kanban tasks.
            </span>
          </div>

          <TestDemoStartButton label="Launch live demo" variant="primary" />
        </div>
      </div>
    </section>
  );
}

export function TestSiteFooter() {
  return (
    <footer className="border-t border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-6 md:flex-row md:items-center">
        <span className="text-[14px] text-[var(--t-text-muted)]">
          &copy; 2026 BriefReady by Team 8 Bits &bull; Clarify Before You Commit
        </span>

        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px] font-medium text-[var(--t-text-secondary)]"
        >
          <Link
            href="/test"
            className="transition-colors hover:text-[var(--t-text-strong)]"
          >
            Home
          </Link>
          <Link
            href="/test#who-needs"
            className="transition-colors hover:text-[var(--t-text-strong)]"
          >
            Who It Helps
          </Link>
          <Link
            href="/test#pricing"
            className="transition-colors hover:text-[var(--t-text-strong)]"
          >
            Plans
          </Link>
          <Link
            href="/privacy-policy"
            className="transition-colors hover:text-[var(--t-text-strong)]"
          >
            Privacy Policy
          </Link>
          <Link
            href="/roadmap"
            className="transition-colors hover:text-[var(--t-text-strong)]"
          >
            Roadmap
          </Link>
          <Link
            href="/dashboard"
            className="transition-colors hover:text-[var(--t-text-strong)]"
          >
            Dashboard
          </Link>
          <Link
            href="/sign-in"
            className="transition-colors hover:text-[var(--t-text-strong)]"
          >
            Sign In
          </Link>
        </nav>
      </div>
    </footer>
  );
}
