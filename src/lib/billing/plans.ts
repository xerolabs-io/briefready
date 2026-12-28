import type { BillingInterval, PlanTier } from '@/db/schema';

export interface PlanFeatureItem {
  label: string;
  upcoming?: boolean;
}

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  badge?: string;
  monthlyCents: number;
  annualMonthlyEquivalentCents: number;
  annualBilledCents: number;
  monthlyDisplay: string;
  annualDisplay: string;
  annualTotalDisplay: string;
  description: string;
  features: PlanFeatureItem[];
  ctaLabel: string;
  featured?: boolean;
}

export const PLAN_CATALOG: readonly PlanDefinition[] = [
  {
    id: 'starter',
    name: 'Starter',
    monthlyCents: 0,
    annualMonthlyEquivalentCents: 0,
    annualBilledCents: 0,
    monthlyDisplay: '$0',
    annualDisplay: '$0',
    annualTotalDisplay: '$0.00',
    description:
      'For solo freelancers turning messy client messages into clear briefs.',
    features: [
      { label: 'Active client briefs & scope workspace' },
      { label: 'Hybrid AI & verbatim quote receipts' },
      { label: 'One-time /q/<token> clarification links' },
      { label: 'List & Kanban tasks + Workspace Notes' },
    ],
    ctaLabel: 'Start free',
  },
  {
    id: 'pro',
    name: 'Pro',
    badge: 'Popular',
    monthlyCents: 199,
    annualMonthlyEquivalentCents: 149,
    annualBilledCents: 1788,
    monthlyDisplay: '$1.99',
    annualDisplay: '$1.49',
    annualTotalDisplay: '$17.88',
    description:
      'Full AI copilot, batch intake, and client-ready agreements for busy freelancers.',
    features: [
      { label: 'Unlimited active client projects' },
      { label: 'Batch multi-paste & CSV triage import' },
      { label: 'AI Assistant with Agreement & Proposal PDFs' },
      { label: 'Weekly Schedule Fit & brief version diffs' },
    ],
    ctaLabel: 'Get started with Pro',
    featured: true,
  },
  {
    id: 'studio',
    name: 'Studio',
    badge: 'Round 3',
    monthlyCents: 1200,
    annualMonthlyEquivalentCents: 1000,
    annualBilledCents: 12000,
    monthlyDisplay: '$12',
    annualDisplay: '$10',
    annualTotalDisplay: '$120.00',
    description:
      'Built for small dev teams and multi-seat agencies balancing shared capacity.',
    features: [
      { label: 'Multi-seat agency workspaces & roles', upcoming: true },
      { label: 'Team workload & capacity delegation', upcoming: true },
      { label: 'In-app agreement editor & client e-sign', upcoming: true },
      { label: 'Pasted-reply diffs & 48h auto follow-ups', upcoming: true },
    ],
    ctaLabel: 'Choose Studio',
  },
] as const;

export function getPlanDefinition(tier: PlanTier): PlanDefinition {
  return PLAN_CATALOG.find((p) => p.id === tier) ?? PLAN_CATALOG[0];
}

export function getPlanPriceCents(
  tier: PlanTier,
  interval: BillingInterval,
): number {
  const plan = getPlanDefinition(tier);
  return interval === 'annual' ? plan.annualBilledCents : plan.monthlyCents;
}

export function formatUsdCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function isPaidPlanTier(tier: PlanTier): boolean {
  return tier !== 'starter';
}

export function generateInvoiceNumber(now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, '0');
  return `INV-${yyyy}${mm}${dd}-${suffix}`;
}
