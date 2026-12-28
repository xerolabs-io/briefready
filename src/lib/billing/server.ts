import { and, count, desc, eq, ne } from 'drizzle-orm';
import { getDb, getReadDb } from '@/db';
import {
  billingInvoices,
  projects,
  type BillingInterval,
  type BillingInvoice,
  type PlanTier,
  type Workspace,
} from '@/db/schema';
import {
  type IntegrityStatus,
  verifyBillingInvoice,
} from '@/lib/security/integrity';

export interface SerializedBillingInvoice {
  id: string;
  invoiceNumber: string;
  planTier: PlanTier;
  billingInterval: BillingInterval;
  amountCents: number;
  currency: string;
  cardBrand: string | null;
  cardLast4: string | null;
  billingName: string;
  billingEmail: string;
  status: 'paid' | 'free_switch';
  deliveryMode: 'in_app_receipt' | 'email_sent';
  integrityStatus: IntegrityStatus;
  createdAt: string;
}

export interface WorkspaceBillingSummary {
  workspaceId: string;
  isDemo: boolean;
  displayName: string;
  accountEmail: string | null;
  billingEmail: string | null;
  planTier: PlanTier;
  billingInterval: BillingInterval;
  planStatus: 'active';
  planUpdatedAt: string;
  activeProjectCount: number;
}

export interface WorkspaceBillingData {
  summary: WorkspaceBillingSummary;
  invoices: SerializedBillingInvoice[];
}

function normalizePlanTier(raw: string | null | undefined): PlanTier {
  if (raw === 'pro' || raw === 'studio') return raw;
  return 'starter';
}

function normalizeInterval(raw: string | null | undefined): BillingInterval {
  return raw === 'annual' ? 'annual' : 'monthly';
}

export function serializeBillingInvoice(
  row: BillingInvoice,
): SerializedBillingInvoice {
  const integrityStatus = verifyBillingInvoice({
    id: row.id,
    workspaceId: row.workspaceId,
    invoiceNumber: row.invoiceNumber,
    planTier: row.planTier,
    billingInterval: row.billingInterval,
    amountCents: row.amountCents,
    currency: row.currency,
    cardBrand: row.cardBrand,
    cardLast4: row.cardLast4,
    billingName: row.billingName,
    billingEmail: row.billingEmail,
    status: row.status,
    integritySig: row.integritySig,
  });

  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    planTier: normalizePlanTier(row.planTier),
    billingInterval: normalizeInterval(row.billingInterval),
    amountCents: row.amountCents,
    currency: row.currency,
    cardBrand: row.cardBrand,
    cardLast4: row.cardLast4,
    billingName: row.billingName,
    billingEmail: row.billingEmail,
    status: row.status === 'free_switch' ? 'free_switch' : 'paid',
    deliveryMode:
      row.deliveryMode === 'email_sent' ? 'email_sent' : 'in_app_receipt',
    integrityStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function loadWorkspaceBillingData(
  workspace: Workspace,
  options?: { preferReadHttp?: boolean },
): Promise<WorkspaceBillingData> {
  const reader = options?.preferReadHttp ? getReadDb() : getDb();

  const [countRows, invoiceRows] = await Promise.all([
    reader
      .select({ total: count() })
      .from(projects)
      .where(
        and(
          eq(projects.workspaceId, workspace.id),
          ne(projects.triageStatus, 'archived'),
        ),
      ),
    reader
      .select()
      .from(billingInvoices)
      .where(eq(billingInvoices.workspaceId, workspace.id))
      .orderBy(desc(billingInvoices.createdAt))
      .limit(30),
  ]);

  const activeProjectCount = Number(countRows[0]?.total ?? 0);

  return {
    summary: {
      workspaceId: workspace.id,
      isDemo: workspace.isDemo,
      displayName: workspace.displayName,
      accountEmail: workspace.email ?? null,
      billingEmail: workspace.billingEmail ?? workspace.email ?? null,
      planTier: normalizePlanTier(workspace.planTier),
      billingInterval: normalizeInterval(workspace.billingInterval),
      planStatus: 'active',
      planUpdatedAt: workspace.planUpdatedAt.toISOString(),
      activeProjectCount,
    },
    invoices: invoiceRows.map(serializeBillingInvoice),
  };
}
