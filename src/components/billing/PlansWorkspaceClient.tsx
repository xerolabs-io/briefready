'use client';

import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Receipt,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BillingCheckoutModal,
  type BillingSubscribeSuccessResult,
} from '@/components/billing/BillingCheckoutModal';
import { InvoiceReceiptModal } from '@/components/billing/InvoiceReceiptModal';
import { PlanCardsGrid } from '@/components/billing/PlanCardsGrid';
import { LandingDemoStartButton } from '@/components/landing/LandingActionButtons';
import type { BillingInterval, PlanTier } from '@/db/schema';
import { downloadBillingInvoicePdf } from '@/lib/billing/invoice-pdf';
import { formatUsdCents, getPlanDefinition } from '@/lib/billing/plans';
import type {
  SerializedBillingInvoice,
  WorkspaceBillingSummary,
} from '@/lib/billing/server';
import { markWorkspaceMutated } from '@/lib/client-cache';

interface PlansWorkspaceClientProps {
  isSignedIn: boolean;
  initialBilling: WorkspaceBillingSummary | null;
  initialInvoices: SerializedBillingInvoice[];
}

export function PlansWorkspaceClient({
  isSignedIn,
  initialBilling,
  initialInvoices,
}: PlansWorkspaceClientProps) {
  const router = useRouter();
  const [billing, setBilling] = useState<WorkspaceBillingSummary | null>(
    initialBilling,
  );
  const [invoices, setInvoices] =
    useState<SerializedBillingInvoice[]>(initialInvoices);
  const [interval, setInterval] = useState<BillingInterval>(
    initialBilling?.billingInterval ?? 'monthly',
  );
  const [checkoutPlanTier, setCheckoutPlanTier] = useState<PlanTier | null>(
    null,
  );
  const [viewingInvoice, setViewingInvoice] =
    useState<SerializedBillingInvoice | null>(null);

  const currentPlan = billing ? getPlanDefinition(billing.planTier) : null;

  function handleSubscribed(result: BillingSubscribeSuccessResult) {
    setBilling((prev) =>
      prev
        ? {
            ...prev,
            planTier: result.subscription.planTier,
            billingInterval: result.subscription.billingInterval,
            planStatus: result.subscription.planStatus,
            billingEmail: result.subscription.billingEmail,
            planUpdatedAt: result.subscription.planUpdatedAt,
          }
        : prev,
    );
    setInvoices((prev) => [
      result.invoice,
      ...prev.filter((inv) => inv.id !== result.invoice.id),
    ]);
    markWorkspaceMutated();
    router.refresh();
  }

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8">
      {isSignedIn && billing && currentPlan && (
        <section className="flex flex-col justify-between gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="home-font-mono inline-flex items-center gap-1.5 rounded-lg bg-[var(--t-accent-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--t-on-accent-soft)]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {currentPlan.name} Plan ·{' '}
                {billing.billingInterval === 'annual' ? 'Annual' : 'Monthly'}
              </span>
              {billing.isDemo && (
                <span className="home-font-mono rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] text-[var(--t-text-muted)]">
                  Sandbox Demo Workspace
                </span>
              )}
            </div>

            <h1 className="home-font-display text-2xl font-semibold tracking-tight text-[var(--t-text-strong)] sm:text-[28px]">
              Workspace Plan &amp; Billing
            </h1>

            <p className="text-[14px] text-[var(--t-text-secondary)]">
              <span className="font-medium text-[var(--t-text-strong)] tabular-nums">
                {billing.activeProjectCount}
              </span>{' '}
              active {billing.activeProjectCount === 1 ? 'project' : 'projects'}
              {billing.billingEmail
                ? ` · Billing receipt email: ${billing.billingEmail}`
                : ' · Test card checkout & instant downloadable PDF bills enabled'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-4 py-2 text-[13.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:bg-[var(--t-surface-high)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Dashboard</span>
            </Link>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] sm:p-8">
        <PlanCardsGrid
          interval={interval}
          onIntervalChange={setInterval}
          isSignedIn={isSignedIn}
          currentPlanTier={billing?.planTier ?? null}
          currentBillingInterval={billing?.billingInterval ?? null}
          onSelectPlan={(tier) => setCheckoutPlanTier(tier)}
          headerEyebrow={isSignedIn ? 'Subscription tiers' : 'Plans & pricing'}
          headerTitle={
            isSignedIn
              ? 'Switch plans or test billing anytime'
              : 'Transparent plans, built to scale'
          }
          headerSubtitle={
            isSignedIn
              ? 'All workspace tools remain unrestricted across every tier. Test upgrades, downgrades, and downloadable invoice bills using the 4242 test Visa card.'
              : 'Sign in with Google or try the live demo to test upgrading plans, generating signed bills, and downloading invoice PDFs.'
          }
        />
      </section>

      {isSignedIn && billing ? (
        <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--t-hairline)] pb-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--t-surface-low)] text-[var(--t-accent)]">
                <Receipt className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="home-font-display text-lg font-semibold text-[var(--t-text-strong)]">
                  Billing History &amp; Bills
                </h2>
                <p className="text-[13px] text-[var(--t-text-muted)]">
                  View email-formatted receipts or export signed PDF invoices.
                </p>
              </div>
            </div>
            <span className="home-font-mono rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-2.5 py-1 text-[12px] text-[var(--t-text-muted)] tabular-nums">
              {invoices.length} {invoices.length === 1 ? 'bill' : 'bills'}
            </span>
          </div>

          {invoices.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-6 text-center text-[14px] text-[var(--t-text-secondary)]">
              No bills generated yet. Click{' '}
              <strong className="font-semibold text-[var(--t-text-strong)]">
                Subscribe to Pro
              </strong>{' '}
              or{' '}
              <strong className="font-semibold text-[var(--t-text-strong)]">
                Subscribe to Studio
              </strong>{' '}
              above to complete a test-card checkout and download an invoice.
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[var(--t-hairline)]">
              {invoices.map((inv) => {
                const invPlan = getPlanDefinition(inv.planTier);
                const dateLabel = new Date(inv.createdAt).toLocaleDateString(
                  'en-US',
                  { month: 'short', day: 'numeric', year: 'numeric' },
                );

                return (
                  <div
                    key={inv.id}
                    className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="home-font-mono text-[13.5px] font-semibold text-[var(--t-text-strong)]">
                          {inv.invoiceNumber}
                        </span>
                        <span className="home-font-mono rounded-md bg-[var(--t-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-accent-soft)]">
                          {invPlan.name} ·{' '}
                          {inv.billingInterval === 'annual'
                            ? 'Annual'
                            : 'Monthly'}
                        </span>
                        {inv.integrityStatus === 'verified' && (
                          <span className="home-font-mono inline-flex items-center gap-1 rounded-md bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            Verified
                          </span>
                        )}
                      </div>

                      <p className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--t-text-muted)]">
                        <span>{dateLabel}</span>
                        <span>·</span>
                        <span>{inv.billingEmail}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                          {inv.cardBrand && inv.cardLast4
                            ? `${inv.cardBrand} •••• ${inv.cardLast4}`
                            : 'Free switch ($0)'}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
                      <span className="home-font-display mr-1 text-[16px] font-semibold text-[var(--t-text-strong)] tabular-nums">
                        {formatUsdCents(inv.amountCents)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setViewingInvoice(inv)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:bg-[var(--t-surface-high)]"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View Bill</span>
                      </button>
                      <button
                        type="button"
                        disabled={inv.integrityStatus !== 'verified'}
                        onClick={() => downloadBillingInvoicePdf(inv)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--t-primary)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="flex flex-col justify-between gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] sm:flex-row sm:items-center sm:p-7">
          <div className="space-y-1">
            <h2 className="home-font-display text-[18px] font-semibold text-[var(--t-text-strong)]">
              Want to test checkout without creating an account?
            </h2>
            <p className="text-[14.5px] text-[var(--t-text-secondary)]">
              Launch an isolated sandbox demo workspace and test switching plans
              and downloading PDF bills immediately.
            </p>
          </div>
          <LandingDemoStartButton
            label="Launch live demo"
            variant="primary"
            redirectTo="/plans"
          />
        </section>
      )}

      {billing && (
        <BillingCheckoutModal
          open={checkoutPlanTier !== null}
          planTier={checkoutPlanTier ?? 'pro'}
          initialInterval={interval}
          defaultName={billing.displayName}
          defaultEmail={billing.billingEmail ?? billing.accountEmail ?? ''}
          isDemo={billing.isDemo}
          onClose={() => setCheckoutPlanTier(null)}
          onSubscribed={handleSubscribed}
          onOpenReceipt={(inv) => {
            setCheckoutPlanTier(null);
            setViewingInvoice(inv);
          }}
        />
      )}

      <InvoiceReceiptModal
        open={viewingInvoice !== null}
        invoice={viewingInvoice}
        onClose={() => setViewingInvoice(null)}
      />
    </div>
  );
}
