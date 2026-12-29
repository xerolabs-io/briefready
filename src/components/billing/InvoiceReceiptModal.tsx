'use client';

import {
  CheckCircle2,
  Download,
  Mail,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { downloadBillingInvoicePdf } from '@/lib/billing/invoice-pdf';
import { formatUsdCents, getPlanDefinition } from '@/lib/billing/plans';
import type { SerializedBillingInvoice } from '@/lib/billing/server';

interface InvoiceReceiptModalProps {
  open: boolean;
  invoice: SerializedBillingInvoice | null;
  onClose: () => void;
}

const subscribeNoop = () => () => {};

export function InvoiceReceiptModal({
  open,
  invoice,
  onClose,
}: InvoiceReceiptModalProps) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!isClient || !open || !invoice) return null;

  const plan = getPlanDefinition(invoice.planTier);
  const formattedTotal = formatUsdCents(invoice.amountCents);
  const issuedDate = new Date(invoice.createdAt).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const paymentMethod =
    invoice.cardBrand && invoice.cardLast4
      ? `${invoice.cardBrand} ending in ${invoice.cardLast4}`
      : 'No card charged ($0.00)';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pt-20 backdrop-blur-md animate-[modalBackdropIn_180ms_ease-out]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-receipt-heading"
    >
      <div className="bento-card relative w-full max-w-2xl overflow-hidden rounded-[28px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] shadow-2xl animate-[modalPopIn_220ms_cubic-bezier(0.16,1,0.3,1)]">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-6 py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="home-font-mono inline-flex items-center gap-1.5 rounded-full bg-[var(--t-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--t-on-accent-soft)]">
                <Mail className="h-3 w-3" aria-hidden="true" />
                Billing Receipt
              </span>
              {invoice.integrityStatus === 'verified' && (
                <span className="home-font-mono inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Verified Receipt
                </span>
              )}
            </div>
            <h2
              id="invoice-receipt-heading"
              className="home-font-display mt-2 text-xl font-semibold tracking-tight text-[var(--t-text-strong)]"
            >
              Invoice {invoice.invoiceNumber}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close invoice receipt"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--t-hairline)] bg-[var(--t-surface-card)] text-[var(--t-text-secondary)] transition-colors hover:text-[var(--t-text-strong)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-3 text-[13px]">
            <div className="space-y-0.5">
              <div className="text-[var(--t-text-muted)]">
                <span className="font-medium text-[var(--t-text-strong)]">
                  To:
                </span>{' '}
                {invoice.billingName} &lt;{invoice.billingEmail}&gt;
              </div>
              <div className="text-[var(--t-text-muted)]">
                <span className="font-medium text-[var(--t-text-strong)]">
                  Subject:
                </span>{' '}
                BriefReady Bill {invoice.invoiceNumber} — {plan.name} (
                {formattedTotal})
              </div>
            </div>

            <span className="home-font-mono inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {invoice.deliveryMode === 'email_sent'
                ? 'Sent to Email'
                : 'Bill Ready'}
            </span>
          </div>

          <div className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-5">
            <div className="grid grid-cols-2 gap-4 border-b border-[var(--t-hairline)] pb-4 text-[13px]">
              <div>
                <p className="home-font-mono text-[11px] uppercase tracking-wider text-[var(--t-text-muted)]">
                  Issued On
                </p>
                <p className="mt-1 font-medium text-[var(--t-text-strong)]">
                  {issuedDate}
                </p>
              </div>
              <div className="text-right">
                <p className="home-font-mono text-[11px] uppercase tracking-wider text-[var(--t-text-muted)]">
                  Payment Method
                </p>
                <p className="mt-1 font-medium text-[var(--t-text-strong)]">
                  {paymentMethod}
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-4 border-b border-[var(--t-hairline)] pb-4">
              <div>
                <p className="font-semibold text-[var(--t-text-strong)]">
                  BriefReady {plan.name} Plan
                </p>
                <p className="text-[13px] text-[var(--t-text-muted)]">
                  {invoice.billingInterval === 'annual'
                    ? 'Annual subscription cycle'
                    : 'Monthly subscription cycle'}
                </p>
              </div>
              <span className="home-font-display text-lg font-semibold text-[var(--t-text-strong)] tabular-nums">
                {formattedTotal}
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="text-[14px] font-semibold text-[var(--t-text-strong)]">
                Total Paid ({invoice.currency})
              </span>
              <span className="home-font-display text-2xl font-bold text-[var(--t-text-strong)] tabular-nums">
                {formattedTotal}
              </span>
            </div>
          </div>

          <p className="text-[12px] leading-relaxed text-[var(--t-text-muted)]">
            Generated in BriefReady test checkout mode. Download the PDF bill for
            your records or print directly from this view.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-6 py-4">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-4 py-2 text-[13.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:bg-[var(--t-surface-high)]"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Print</span>
          </button>
          <button
            type="button"
            disabled={invoice.integrityStatus !== 'verified'}
            onClick={() => downloadBillingInvoicePdf(invoice)}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-5 py-2 text-[13.5px] font-semibold text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download PDF Bill</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
