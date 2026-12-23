'use client';

import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { SpotlightCard } from '@/components/SpotlightCard';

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

const PLANS: PlanTier[] = [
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

export function PricingSection() {
  const [billing, setBilling] = useState<BillingCycle>('monthly');

  return (
    <section
      id="pricing"
      className="bento-card scroll-mt-28 space-y-8 rounded-[28px] p-6 sm:p-10"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
            Plans &amp; Pricing
          </span>
          <h2 className="mt-0.5 text-[28px] font-semibold tracking-tight sm:text-[34px]">
            Transparent plans, built to scale
          </h2>
          <p className="mt-1.5 max-w-xl text-[14px] leading-relaxed text-muted">
            Start free on real client briefs, or unlock unlimited projects and
            AI-drafted scope agreements as your workload grows.
          </p>
        </div>

        <div
          role="group"
          aria-label="Billing cycle"
          className="bg-subtle inline-flex items-center self-start rounded-full border border-[var(--border-subtle)] p-1"
        >
          <button
            type="button"
            onClick={() => setBilling('monthly')}
            className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer ${
              billing === 'monthly'
                ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1e2030]'
                : 'text-muted hover:text-[var(--text-main)]'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBilling('annual')}
            className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer ${
              billing === 'annual'
                ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1e2030]'
                : 'text-muted hover:text-[var(--text-main)]'
            }`}
          >
            Annual{' '}
            <span className="font-semibold text-emerald-500">-25%</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {PLANS.map((plan) => {
          const price =
            billing === 'monthly' ? plan.monthlyPrice : plan.annualPrice;

          if (plan.featured) {
            return (
              <SpotlightCard
                key={plan.id}
                className="flex flex-col justify-between rounded-[24px] bg-[#12131a] p-6 text-white shadow-xl ring-1 ring-white/10"
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-indigo-300">
                      {plan.name}
                    </span>
                    {plan.badge && (
                      <span className="rounded-full bg-indigo-500/25 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-indigo-200">
                        {plan.badge}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-[38px] font-semibold tracking-tight">
                      {price}
                    </span>
                    <span className="text-[14px] text-white/60">/mo</span>
                  </div>

                  <p className="mt-2 text-[13.5px] leading-relaxed text-white/75">
                    {plan.description}
                  </p>

                  <ul className="mt-5 space-y-2.5 text-[13.5px] text-white/90">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={plan.ctaHref}
                  className="relative z-10 mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-white py-2.5 text-[13.5px] font-semibold text-[#0b0b0f] transition-colors hover:bg-zinc-200"
                >
                  <span>{plan.ctaLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </SpotlightCard>
            );
          }

          return (
            <SpotlightCard
              key={plan.id}
              className="bg-subtle/40 flex flex-col justify-between rounded-[24px] border border-[var(--border-subtle)] p-6"
            >
              <div className="relative z-10">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-muted">
                    {plan.name}
                  </span>
                  {plan.badge && (
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                      {plan.badge}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-[38px] font-semibold tracking-tight">
                    {price}
                  </span>
                  <span className="text-[14px] text-muted">/mo</span>
                </div>

                <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
                  {plan.description}
                </p>

                <ul className="mt-5 space-y-2.5 text-[13.5px]">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
                        aria-hidden="true"
                      />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                href={plan.ctaHref}
                className="relative z-10 mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2.5 text-[13.5px] font-semibold text-[var(--text-main)] transition-colors hover:border-indigo-500/40"
              >
                <span>{plan.ctaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </SpotlightCard>
          );
        })}
      </div>
    </section>
  );
}
