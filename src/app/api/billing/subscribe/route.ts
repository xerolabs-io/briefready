import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, isDatabaseConfigured } from '@/db';
import {
  BILLING_INTERVALS,
  PLAN_TIERS,
  billingInvoices,
  workspaces,
} from '@/db/schema';
import {
  parseCardExpiry,
  validateCvc,
  validateTestCardNumber,
} from '@/lib/billing/card';
import { tryDispatchInvoiceEmail } from '@/lib/billing/invoice-mailer';
import {
  generateInvoiceNumber,
  getPlanPriceCents,
  isPaidPlanTier,
} from '@/lib/billing/plans';
import { serializeBillingInvoice } from '@/lib/billing/server';
import { newId } from '@/lib/ids';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import { signBillingInvoice } from '@/lib/security/integrity';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';
import { canManageBilling } from '@/lib/team/rbac';

const subscribeBodySchema = z.object({
  planTier: z.enum(PLAN_TIERS),
  billingInterval: z.enum(BILLING_INTERVALS),
  billingName: z
    .string()
    .trim()
    .min(2, 'Enter a billing name (at least 2 characters).')
    .max(100, 'Billing name is too long.'),
  billingEmail: z
    .string()
    .trim()
    .email('Enter a valid billing email address.')
    .max(160, 'Billing email is too long.'),
  cardNumber: z.string().optional(),
  cardExpiry: z.string().optional(),
  cardCvc: z.string().optional(),
});

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'billing_write',
    readJsonBody: true,
    maxBodyBytes: 16 * 1024,
  });
  if (!guard.ok) return guard.response;

  if (!canManageBilling(guard.ctx.role)) {
    return withRateLimitHeaders(
      NextResponse.json(
        { error: 'Only workspace owners can update workspace billing plans.' },
        { status: 403 },
      ),
      guard.rateLimit,
    );
  }

  const parsed = subscribeBodySchema.safeParse(guard.parsed);
  if (!parsed.success) {
    return withRateLimitHeaders(
      NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid checkout input.' },
        { status: 400 },
      ),
      guard.rateLimit,
    );
  }

  const { planTier, billingInterval, billingName, billingEmail } = parsed.data;
  const requiresCard = isPaidPlanTier(planTier);

  let derivedCardBrand: string | null = null;
  let derivedCardLast4: string | null = null;

  if (requiresCard) {
    const cardRes = validateTestCardNumber(parsed.data.cardNumber ?? '');
    if (!cardRes.valid || !cardRes.brand || !cardRes.last4) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: cardRes.error || 'Enter a valid test card number.' },
          { status: 400 },
        ),
        guard.rateLimit,
      );
    }

    const expiryRes = parseCardExpiry(parsed.data.cardExpiry ?? '');
    if (!expiryRes.valid) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: expiryRes.error || 'Enter a valid expiry date (MM/YY).' },
          { status: 400 },
        ),
        guard.rateLimit,
      );
    }

    const cvcRes = validateCvc(parsed.data.cardCvc ?? '', cardRes.brand);
    if (!cvcRes.valid) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: cvcRes.error || 'Enter a valid CVC security code.' },
          { status: 400 },
        ),
        guard.rateLimit,
      );
    }

    derivedCardBrand = cardRes.brand;
    derivedCardLast4 = cardRes.last4;
  }

  const amountCents = getPlanPriceCents(planTier, billingInterval);
  const invoiceStatus = requiresCard ? 'paid' : 'free_switch';
  const now = new Date();
  const db = getDb();

  try {
    const invoiceId = newId();
    const invoiceNumber = generateInvoiceNumber(now);
    const currency = 'USD';

    const integritySig = signBillingInvoice({
      id: invoiceId,
      workspaceId: guard.ctx.workspace.id,
      invoiceNumber,
      planTier,
      billingInterval,
      amountCents,
      currency,
      cardBrand: derivedCardBrand,
      cardLast4: derivedCardLast4,
      billingName,
      billingEmail,
      status: invoiceStatus,
    });

    const createdInvoiceRow = await db.transaction(async (tx) => {
      const [lockedWs] = await tx
        .select({
          planTier: workspaces.planTier,
          billingInterval: workspaces.billingInterval,
        })
        .from(workspaces)
        .where(eq(workspaces.id, guard.ctx.workspace.id))
        .for('update')
        .limit(1);

      if (
        lockedWs &&
        lockedWs.planTier === planTier &&
        lockedWs.billingInterval === billingInterval
      ) {
        return null;
      }

      await tx
        .update(workspaces)
        .set({
          planTier,
          billingInterval,
          planStatus: 'active',
          billingEmail,
          planUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(workspaces.id, guard.ctx.workspace.id));

      const [inserted] = await tx
        .insert(billingInvoices)
        .values({
          id: invoiceId,
          workspaceId: guard.ctx.workspace.id,
          invoiceNumber,
          planTier,
          billingInterval,
          amountCents,
          currency,
          cardBrand: derivedCardBrand,
          cardLast4: derivedCardLast4,
          billingName,
          billingEmail,
          status: invoiceStatus,
          deliveryMode: 'in_app_receipt',
          integritySig,
          createdAt: now,
        })
        .returning();

      return inserted;
    });

    if (!createdInvoiceRow) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'This workspace is already subscribed to the selected plan and cycle.' },
          { status: 409 },
        ),
        guard.rateLimit,
      );
    }

    const delivery =
      guard.ctx.mode === 'demo'
        ? {
            dispatched: false,
            deliveryMode: 'in_app_receipt' as const,
            reason: 'Demo mode uses in-app receipts only.',
          }
        : await tryDispatchInvoiceEmail({
            invoiceNumber: createdInvoiceRow.invoiceNumber,
            planTier,
            billingInterval,
            amountCents,
            currency,
            cardBrand: derivedCardBrand,
            cardLast4: derivedCardLast4,
            billingName,
            billingEmail,
            status: invoiceStatus,
            createdAt: createdInvoiceRow.createdAt.toISOString(),
          });

    let finalRow = createdInvoiceRow;
    if (delivery.deliveryMode === 'email_sent') {
      const [updated] = await db
        .update(billingInvoices)
        .set({ deliveryMode: 'email_sent' })
        .where(eq(billingInvoices.id, createdInvoiceRow.id))
        .returning();
      if (updated) finalRow = updated;
    }

    return withRateLimitHeaders(
      NextResponse.json({
        ok: true,
        subscription: {
          planTier,
          billingInterval,
          planStatus: 'active' as const,
          billingEmail,
          planUpdatedAt: now.toISOString(),
        },
        invoice: serializeBillingInvoice(finalRow),
        delivery,
      }),
      guard.rateLimit,
    );
  } catch (error) {
    console.error('Failed to process billing subscription:', error);
    return withRateLimitHeaders(
      NextResponse.json(
        { error: 'Unable to activate plan right now. Please try again.' },
        { status: 500 },
      ),
      guard.rateLimit,
    );
  }
}
