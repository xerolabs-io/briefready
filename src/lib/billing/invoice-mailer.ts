import { formatUsdCents, getPlanDefinition } from '@/lib/billing/plans';
import type { BillingInterval, PlanTier } from '@/db/schema';

export interface InvoiceMailPayload {
  invoiceNumber: string;
  planTier: PlanTier;
  billingInterval: BillingInterval;
  amountCents: number;
  currency: string;
  cardBrand: string | null;
  cardLast4: string | null;
  billingName: string;
  billingEmail: string;
  status: string;
  createdAt: string;
}

export interface InvoiceEmailDeliveryResult {
  deliveryMode: 'in_app_receipt' | 'email_sent';
  dispatched: boolean;
  reason: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildInvoiceReceiptHtml(payload: InvoiceMailPayload): string {
  const plan = getPlanDefinition(payload.planTier);
  const formattedTotal = formatUsdCents(payload.amountCents);
  const paymentLine =
    payload.cardBrand && payload.cardLast4
      ? `${escapeHtml(payload.cardBrand)} ending in ${escapeHtml(payload.cardLast4)}`
      : 'Free plan switch ($0.00)';

  return `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #18181b; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 16px; padding: 28px;">
    <div style="font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #6366f1; font-weight: 700;">BriefReady Billing Receipt</div>
    <h1 style="margin: 8px 0 4px; font-size: 22px;">Invoice ${escapeHtml(payload.invoiceNumber)}</h1>
    <p style="margin: 0 0 20px; color: #71717a; font-size: 14px;">Billed to ${escapeHtml(payload.billingName)} (${escapeHtml(payload.billingEmail)})</p>
    <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 18px;">
      <tr style="border-bottom: 1px solid #e4e4e7;">
        <td style="padding: 10px 0;">BriefReady ${escapeHtml(plan.name)} (${escapeHtml(payload.billingInterval)})</td>
        <td style="padding: 10px 0; text-align: right; font-weight: 600;">${formattedTotal}</td>
      </tr>
      <tr>
        <td style="padding: 10px 0; color: #71717a;">Payment method</td>
        <td style="padding: 10px 0; text-align: right;">${paymentLine}</td>
      </tr>
      <tr>
        <td style="padding: 10px 0; font-weight: 700;">Total Paid (${escapeHtml(payload.currency)})</td>
        <td style="padding: 10px 0; text-align: right; font-weight: 700;">${formattedTotal}</td>
      </tr>
    </table>
    <p style="margin: 0; font-size: 12px; color: #71717a;">Issued ${escapeHtml(payload.createdAt)}. Test-mode subscription receipt stored in BriefReady.</p>
  </div>`.trim();
}

export async function tryDispatchInvoiceEmail(
  payload: InvoiceMailPayload,
): Promise<InvoiceEmailDeliveryResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.BRIEFREADY_BILLING_FROM_EMAIL?.trim();
  if (!apiKey || !fromEmail) {
    return {
      deliveryMode: 'in_app_receipt',
      dispatched: false,
      reason: 'mail_provider_not_configured',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const plan = getPlanDefinition(payload.planTier);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.billingEmail],
        subject: `BriefReady Bill ${payload.invoiceNumber} — ${plan.name} (${formatUsdCents(payload.amountCents)})`,
        html: buildInvoiceReceiptHtml(payload),
      }),
    });

    if (!res.ok) {
      return {
        deliveryMode: 'in_app_receipt',
        dispatched: false,
        reason: `provider_http_${res.status}`,
      };
    }

    return {
      deliveryMode: 'email_sent',
      dispatched: true,
      reason: 'sent',
    };
  } catch {
    return {
      deliveryMode: 'in_app_receipt',
      dispatched: false,
      reason: 'dispatch_failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}
