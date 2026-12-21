'use client';

import { Check, Receipt } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { SpotlightCard } from '@/components/SpotlightCard';

type BillingCycle = 'monthly' | 'annual';
type Currency = 'USD' | 'EUR' | 'INR';

const CURRENCY_AMOUNTS: Record<Currency, string> = {
  USD: '$4,200.00',
  EUR: '€3,864.00',
  INR: '₹3,52,800.00',
};

export function PricingSection() {
  const [billing, setBilling] = useState<BillingCycle>('monthly');
  const [currency, setCurrency] = useState<Currency>('USD');

  const proPrice = billing === 'monthly' ? '$19' : '$15';
  const studioPrice = billing === 'monthly' ? '$49' : '$39';

  return (
    <section id="pricing" className="bento-card space-y-8 rounded-[28px] p-6 sm:p-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
            Plans &amp; Scope Protection
          </span>
          <h2 className="mt-0.5 text-[28px] font-semibold tracking-tight sm:text-[34px]">
            Transparent plans, built to scale
          </h2>
        </div>

        <div className="bg-subtle inline-flex items-center self-start rounded-full border border-[var(--border-subtle)] p-1">
          <button
            type="button"
            onClick={() => setBilling('monthly')}
            className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer ${
              billing === 'monthly'
                ? 'bg-white shadow-sm dark:bg-[#1e2030]'
                : 'text-muted'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBilling('annual')}
            className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer ${
              billing === 'annual'
                ? 'bg-white shadow-sm dark:bg-[#1e2030]'
                : 'text-muted'
            }`}
          >
            Annual <span className="font-semibold text-emerald-500">-20%</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SpotlightCard className="bg-subtle/40 flex flex-col justify-between rounded-[24px] border border-[var(--border-subtle)] p-6">
          <div className="relative z-10">
            <div className="text-[14px] font-semibold text-muted">Solo</div>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-[38px] font-semibold tracking-tight">$0</span>
              <span className="text-[14px] text-muted">/mo</span>
            </div>
            <p className="mt-2 text-[13.5px] text-muted">
              For independent builders analyzing their first client briefs.
            </p>
            <ul className="mt-5 space-y-2.5 text-[13.5px]">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Up to 3 active briefs
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Quote-verified extraction
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                One-time /q/ links
              </li>
            </ul>
          </div>
          <Link
            href="/sign-in"
            className="relative z-10 mt-6 block w-full rounded-full border border-[var(--border-subtle)] py-2.5 text-center text-[13.5px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          >
            Start free
          </Link>
        </SpotlightCard>

        <SpotlightCard className="flex flex-col justify-between rounded-[24px] bg-[#12131a] p-6 text-white shadow-xl ring-1 ring-white/10">
          <div className="relative z-10">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-semibold text-indigo-300">Pro</span>
              <span className="rounded-full bg-indigo-500/25 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-indigo-200">
                Popular
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-[38px] font-semibold tracking-tight">
                {proPrice}
              </span>
              <span className="text-[14px] text-white/60">/mo</span>
            </div>
            <p className="mt-2 text-[13.5px] text-white/70">
              Unlimited briefs, Scope-Lock version diffs, and capacity guardrails.
            </p>
            <ul className="mt-5 space-y-2.5 text-[13.5px] text-white/90">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Unlimited briefs &amp; tasks
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                CSV batch triage import
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Auto-resolve &amp; version diff
              </li>
            </ul>
          </div>
          <Link
            href="/sign-in"
            className="relative z-10 mt-6 block w-full rounded-full bg-white py-2.5 text-center text-[13.5px] font-semibold text-black transition-colors hover:bg-indigo-100"
          >
            Get started with Google
          </Link>
        </SpotlightCard>

        <SpotlightCard className="bg-subtle/40 flex flex-col justify-between rounded-[24px] border border-[var(--border-subtle)] p-6">
          <div className="relative z-10">
            <div className="text-[14px] font-semibold text-muted">
              Agency (v2)
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-[38px] font-semibold tracking-tight">
                {studioPrice}
              </span>
              <span className="text-[14px] text-muted">/mo</span>
            </div>
            <p className="mt-2 text-[13.5px] text-muted">
              Built for small dev teams and agencies managing shared queues.
            </p>
            <ul className="mt-5 space-y-2.5 text-[13.5px]">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Up to 12 team seats
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Shared team workload meter
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Custom client link branding
              </li>
            </ul>
          </div>
          <Link
            href="/sign-in"
            className="relative z-10 mt-6 block w-full rounded-full border border-[var(--border-subtle)] py-2.5 text-center text-[13.5px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          >
            Join waitlist
          </Link>
        </SpotlightCard>
      </div>

      <div className="bg-subtle flex flex-col justify-between gap-4 rounded-[22px] border border-[var(--border-subtle)] p-5 md:flex-row md:items-center">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
            <Receipt className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="text-[14.5px] font-semibold">
              Multi-Currency Scope Quote Preview
            </div>
            <div className="text-[12.5px] text-muted">
              Brief #BR-409 &middot; NovaDesk Redesign Retainer
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1">
            {(['USD', 'EUR', 'INR'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setCurrency(code)}
                className={`rounded-full px-3 py-1 font-mono text-[12px] font-semibold transition-all cursor-pointer ${
                  currency === code
                    ? 'bg-[#18181b] text-white dark:bg-white dark:text-black'
                    : 'text-muted'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          <div className="rounded-full bg-emerald-500/10 px-4 py-2 font-mono text-[15px] font-semibold text-emerald-600 dark:text-emerald-400">
            {CURRENCY_AMOUNTS[currency]}
          </div>
        </div>
      </div>
    </section>
  );
}
