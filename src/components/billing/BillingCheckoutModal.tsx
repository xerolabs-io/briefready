'use client';

import {
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Loader2,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { BillingInterval, PlanTier } from '@/db/schema';
import {
  detectCardBrand,
  formatCardNumberInput,
  formatExpiryInput,
  normalizeCardDigits,
  parseCardExpiry,
  validateCvc,
  validateTestCardNumber,
} from '@/lib/billing/card';
import { downloadBillingInvoicePdf } from '@/lib/billing/invoice-pdf';
import {
  formatUsdCents,
  getPlanDefinition,
  getPlanPriceCents,
  isPaidPlanTier,
} from '@/lib/billing/plans';
import type { SerializedBillingInvoice } from '@/lib/billing/server';
import { signedFetch } from '@/lib/security/signed-fetch';

export interface BillingSubscribeSuccessResult {
  subscription: {
    planTier: PlanTier;
    billingInterval: BillingInterval;
    planStatus: 'active';
    billingEmail: string;
    planUpdatedAt: string;
  };
  invoice: SerializedBillingInvoice;
  delivery: {
    deliveryMode: 'in_app_receipt' | 'email_sent';
    dispatched: boolean;
    reason: string;
  };
}

interface BillingCheckoutModalProps {
  open: boolean;
  planTier: PlanTier;
  initialInterval: BillingInterval;
  defaultName: string;
  defaultEmail: string;
  isDemo: boolean;
  onClose: () => void;
  onSubscribed: (result: BillingSubscribeSuccessResult) => void;
  onOpenReceipt: (invoice: SerializedBillingInvoice) => void;
}

const subscribeNoop = () => () => {};

function BillingCheckoutDialogInner({
  planTier,
  initialInterval,
  defaultName,
  defaultEmail,
  isDemo,
  onClose,
  onSubscribed,
  onOpenReceipt,
}: Omit<BillingCheckoutModalProps, 'open'>) {
  const [interval, setInterval] = useState<BillingInterval>(initialInterval);
  const [billingName, setBillingName] = useState(defaultName || 'Freelancer');
  const [billingEmail, setBillingEmail] = useState(
    defaultEmail || (isDemo ? 'demo@briefready.app' : ''),
  );
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedResult, setConfirmedResult] =
    useState<BillingSubscribeSuccessResult | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submitting, onClose]);

  const plan = getPlanDefinition(planTier);
  const requiresCard = isPaidPlanTier(planTier);
  const totalCents = getPlanPriceCents(planTier, interval);
  const formattedTotal = formatUsdCents(totalCents);
  const cardDigits = normalizeCardDigits(cardNumber);
  const detectedBrand = cardDigits.length >= 4 ? detectCardBrand(cardDigits) : null;

  function fillTestVisaCard() {
    setCardNumber('4242 4242 4242 4242');
    setCardExpiry('12/28');
    setCardCvc('424');
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (billingName.trim().length < 2) {
      setError('Enter a billing name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail.trim())) {
      setError('Enter a valid email address for your bill receipt.');
      return;
    }

    if (requiresCard) {
      const cardCheck = validateTestCardNumber(cardNumber);
      if (!cardCheck.valid) {
        setError(cardCheck.error || 'Enter a valid test card number.');
        return;
      }
      const expiryCheck = parseCardExpiry(cardExpiry);
      if (!expiryCheck.valid) {
        setError(expiryCheck.error || 'Enter a valid expiry (MM/YY).');
        return;
      }
      const cvcCheck = validateCvc(cardCvc, cardCheck.brand);
      if (!cvcCheck.valid) {
        setError(cvcCheck.error || 'Enter a valid CVC.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await signedFetch('/api/billing/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planTier,
          billingInterval: interval,
          billingName: billingName.trim(),
          billingEmail: billingEmail.trim(),
          cardNumber: requiresCard ? cardNumber : undefined,
          cardExpiry: requiresCard ? cardExpiry : undefined,
          cardCvc: requiresCard ? cardCvc : undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as
        | (BillingSubscribeSuccessResult & { error?: string })
        | { error?: string };

      if (!res.ok || !('invoice' in data)) {
        setError(data.error || 'Unable to process checkout right now.');
        setSubmitting(false);
        return;
      }

      setConfirmedResult(data);
      onSubscribed(data);
    } catch {
      setError('Network error while activating plan. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4 pt-20 backdrop-blur-md animate-[modalBackdropIn_180ms_ease-out]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-heading"
    >
      <div className="bento-card relative my-auto w-full max-w-3xl overflow-hidden rounded-[28px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] shadow-2xl animate-[modalPopIn_220ms_cubic-bezier(0.16,1,0.3,1)]">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--t-hairline)] px-6 py-4 sm:px-8">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--t-accent-soft)] text-[var(--t-accent)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="checkout-modal-heading"
                className="home-font-display text-lg font-semibold text-[var(--t-text-strong)]"
              >
                {confirmedResult
                  ? 'Subscription Active & Bill Ready'
                  : `Subscribe to BriefReady ${plan.name}`}
              </h2>
              <p className="home-font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--t-text-muted)]">
                Test Billing Mode · Instant Activation
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close checkout dialog"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)] transition-colors hover:text-[var(--t-text-strong)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {confirmedResult ? (
          <div className="space-y-6 p-6 sm:p-8">
            <div className="flex flex-col items-start gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 h-6 w-6 shrink-0 text-emerald-500"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="text-[16px] font-semibold text-[var(--t-text-strong)]">
                    BriefReady {plan.name} is now active
                  </h3>
                  <p className="mt-0.5 text-[13.5px] text-[var(--t-text-secondary)]">
                    Invoice{' '}
                    <span className="home-font-mono font-semibold text-[var(--t-text-strong)]">
                      {confirmedResult.invoice.invoiceNumber}
                    </span>{' '}
                    for{' '}
                    <span className="font-semibold text-[var(--t-text-strong)]">
                      {formatUsdCents(confirmedResult.invoice.amountCents)}
                    </span>{' '}
                    generated for{' '}
                    <span className="font-medium text-[var(--t-text-strong)]">
                      {confirmedResult.invoice.billingEmail}
                    </span>
                    .
                  </p>
                </div>
              </div>

              <span className="home-font-mono shrink-0 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                {confirmedResult.delivery.deliveryMode === 'email_sent'
                  ? 'Bill Emailed'
                  : 'Bill Generated'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5 text-[13.5px] sm:grid-cols-3">
              <div>
                <p className="home-font-mono text-[11px] uppercase tracking-wider text-[var(--t-text-muted)]">
                  Plan &amp; Cycle
                </p>
                <p className="mt-1 font-semibold text-[var(--t-text-strong)]">
                  {plan.name} ·{' '}
                  {confirmedResult.invoice.billingInterval === 'annual'
                    ? 'Annual'
                    : 'Monthly'}
                </p>
              </div>
              <div>
                <p className="home-font-mono text-[11px] uppercase tracking-wider text-[var(--t-text-muted)]">
                  Payment Method
                </p>
                <p className="mt-1 font-semibold text-[var(--t-text-strong)]">
                  {confirmedResult.invoice.cardBrand &&
                  confirmedResult.invoice.cardLast4
                    ? `${confirmedResult.invoice.cardBrand} •••• ${confirmedResult.invoice.cardLast4}`
                    : 'No card charged ($0)'}
                </p>
              </div>
              <div>
                <p className="home-font-mono text-[11px] uppercase tracking-wider text-[var(--t-text-muted)]">
                  Receipt Status
                </p>
                <p className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  Signed &amp; Saved
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => onOpenReceipt(confirmedResult.invoice)}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-4 py-2 text-[13.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:bg-[var(--t-surface-high)]"
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>View Email Bill</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadBillingInvoicePdf(confirmedResult.invoice)
                }
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-4 py-2 text-[13.5px] font-medium text-[var(--t-text-strong)] transition-colors hover:bg-[var(--t-surface-high)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download PDF Bill</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-6 py-2 text-[13.5px] font-semibold text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
              >
                <span>Done</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="flex flex-col justify-between gap-6 border-b border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-6 md:col-span-5 md:border-r md:border-b-0 sm:p-7">
              <div className="space-y-5">
                <div>
                  <span className="home-font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--t-accent)]">
                    Order Summary
                  </span>
                  <h3 className="home-font-display mt-1.5 text-2xl font-semibold text-[var(--t-text-strong)]">
                    {plan.name}
                  </h3>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--t-text-secondary)]">
                    {plan.description}
                  </p>
                </div>

                {requiresCard && (
                  <div
                    role="group"
                    aria-label="Checkout billing interval"
                    className="grid grid-cols-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-1"
                  >
                    <button
                      type="button"
                      onClick={() => setInterval('monthly')}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                        interval === 'monthly'
                          ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                          : 'text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
                      }`}
                    >
                      Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setInterval('annual')}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                        interval === 'annual'
                          ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                          : 'text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
                      }`}
                    >
                      Annual (-25%)
                    </button>
                  </div>
                )}

                <div className="space-y-2.5 border-t border-[var(--t-hairline)] pt-4 text-[13.5px]">
                  <div className="flex items-center justify-between text-[var(--t-text-secondary)]">
                    <span>
                      {plan.name} ({interval === 'annual' ? 'Yearly' : 'Monthly'})
                    </span>
                    <span className="font-medium text-[var(--t-text-strong)] tabular-nums">
                      {formattedTotal}
                    </span>
                  </div>
                  {interval === 'annual' && requiresCard && (
                    <div className="flex items-center justify-between text-[12px] text-[var(--t-text-muted)]">
                      <span>Effective monthly rate</span>
                      <span>{plan.annualDisplay}/mo</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t border-[var(--t-hairline)] pt-3 text-[15px] font-semibold text-[var(--t-text-strong)]">
                    <span>Due today</span>
                    <span className="home-font-display text-xl tabular-nums">
                      {formattedTotal}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-3.5 text-[12px] leading-relaxed text-[var(--t-text-muted)]">
                <div className="flex items-center gap-1.5 font-medium text-[var(--t-text-strong)]">
                  <Lock className="h-3.5 w-3.5 text-[var(--t-accent)]" aria-hidden="true" />
                  Sandbox Test Card Checkout
                </div>
                <p className="mt-1">
                  Updates your workspace subscription in Postgres and creates an
                  HMAC-signed PDF bill without real bank charges.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-4 p-6 md:col-span-7 sm:p-7"
            >
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="checkout-billing-name"
                    className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                  >
                    Billing Name
                  </label>
                  <input
                    id="checkout-billing-name"
                    type="text"
                    required
                    value={billingName}
                    onChange={(e) => setBillingName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2.5 text-[14px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:border-[var(--t-accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-billing-email"
                    className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                  >
                    Receipt Email
                  </label>
                  <input
                    id="checkout-billing-email"
                    type="email"
                    required
                    value={billingEmail}
                    onChange={(e) => setBillingEmail(e.target.value)}
                    placeholder="you@studio.com"
                    className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2.5 text-[14px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:border-[var(--t-accent)] focus:outline-none"
                  />
                </div>
              </div>

              {requiresCard ? (
                <div className="space-y-3.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]">
                      <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                      Card Details
                    </span>
                    <button
                      type="button"
                      onClick={fillTestVisaCard}
                      className="home-font-mono inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--t-accent)]/30 bg-[var(--t-accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--t-on-accent-soft)] transition-opacity hover:opacity-85"
                    >
                      Use Test Visa 4242
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      aria-label="Test card number"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      required
                      value={cardNumber}
                      onChange={(e) =>
                        setCardNumber(formatCardNumberInput(e.target.value))
                      }
                      placeholder="4242 4242 4242 4242"
                      className="home-font-mono w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2.5 pr-24 text-[14px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:border-[var(--t-accent)] focus:outline-none"
                    />
                    {detectedBrand && (
                      <span className="home-font-mono absolute top-1/2 right-3 -translate-y-1/2 rounded-md border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2 py-0.5 text-[11px] font-semibold text-[var(--t-text-secondary)]">
                        {detectedBrand}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="checkout-card-expiry"
                        className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                      >
                        Expiry (MM/YY)
                      </label>
                      <input
                        id="checkout-card-expiry"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        required
                        value={cardExpiry}
                        onChange={(e) =>
                          setCardExpiry(formatExpiryInput(e.target.value))
                        }
                        placeholder="12/28"
                        className="home-font-mono w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2.5 text-[14px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:border-[var(--t-accent)] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="checkout-card-cvc"
                        className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                      >
                        CVC
                      </label>
                      <input
                        id="checkout-card-cvc"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={4}
                        required
                        value={cardCvc}
                        onChange={(e) =>
                          setCardCvc(normalizeCardDigits(e.target.value).slice(0, 4))
                        }
                        placeholder="424"
                        className="home-font-mono w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2.5 text-[14px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] focus:border-[var(--t-accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 text-[13.5px] leading-relaxed text-[var(--t-text-secondary)]">
                  Switching to <strong className="text-[var(--t-text-strong)]">Starter ($0)</strong>{' '}
                  requires no card and immediately updates your workspace while
                  saving a $0 confirmation receipt.
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-[13px] font-medium text-rose-600 dark:text-rose-400"
                >
                  {error}
                </p>
              )}

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--t-primary)] px-6 py-3 text-[15px] font-semibold text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Confirming Subscription…</span>
                    </>
                  ) : requiresCard ? (
                    <span>Pay {formattedTotal} &amp; Generate Bill</span>
                  ) : (
                    <span>Switch to Starter ($0)</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function BillingCheckoutModal(props: BillingCheckoutModalProps) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  if (!isClient || !props.open) return null;

  return (
    <BillingCheckoutDialogInner
      key={`${props.planTier}-${props.initialInterval}`}
      planTier={props.planTier}
      initialInterval={props.initialInterval}
      defaultName={props.defaultName}
      defaultEmail={props.defaultEmail}
      isDemo={props.isDemo}
      onClose={props.onClose}
      onSubscribed={props.onSubscribed}
      onOpenReceipt={props.onOpenReceipt}
    />
  );
}
