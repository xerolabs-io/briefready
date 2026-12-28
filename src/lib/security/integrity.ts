import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type {
  BriefDiff,
  BriefSnapshot,
  ContractDeliverable,
  DocumentSection,
  PaymentMilestone,
} from '@/db/schema';

export type IntegrityStatus = 'verified' | 'tampered' | 'unsealed';

function getIntegritySecret(): string {
  const configured = process.env.INTEGRITY_SECRET?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('INTEGRITY_SECRET must be set in production.');
  }

  return 'briefready-local-dev-integrity-secret-change-me';
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

function computeRecordHmac(domain: string, payload: unknown): string {
  const secret = getIntegritySecret();
  return createHmac('sha256', secret)
    .update(`briefready:integrity:${domain}:`)
    .update(stableStringify(payload))
    .digest('base64url');
}

function verifyRecordHmac(
  domain: string,
  payload: unknown,
  integritySig: string | null | undefined,
): IntegrityStatus {
  const sig = integritySig?.trim();
  if (!sig) return 'unsealed';

  const expected = computeRecordHmac(domain, payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return 'tampered';
  return timingSafeEqual(a, b) ? 'verified' : 'tampered';
}

/**
 * Computes a short privacy-preserving HMAC digest of a client IP so raw IP
 * addresses are never stored inside Postgres rate-limit buckets.
 */
export function computeIpHash(ip: string): string {
  const normalized = ip.trim().toLowerCase() || 'unknown';
  return createHmac('sha256', getIntegritySecret())
    .update(`briefready:ip:${normalized}`)
    .digest('hex')
    .slice(0, 24);
}

export interface BriefVersionSealInput {
  projectId: string;
  versionNumber: number;
  sourceType: string;
  snapshotJson: BriefSnapshot;
  diffJson: BriefDiff | null;
}

export function signBriefVersion(input: BriefVersionSealInput): string {
  return computeRecordHmac('brief_version_v1', {
    projectId: input.projectId,
    versionNumber: input.versionNumber,
    sourceType: input.sourceType,
    snapshotJson: input.snapshotJson,
    diffJson: input.diffJson ?? null,
  });
}

export function verifyBriefVersion(
  input: BriefVersionSealInput & { integritySig: string | null | undefined },
): IntegrityStatus {
  return verifyRecordHmac(
    'brief_version_v1',
    {
      projectId: input.projectId,
      versionNumber: input.versionNumber,
      sourceType: input.sourceType,
      snapshotJson: input.snapshotJson,
      diffJson: input.diffJson ?? null,
    },
    input.integritySig,
  );
}

export interface ProjectDocumentSealInput {
  workspaceId: string;
  projectId: string;
  docType: string;
  title: string;
  subtitle: string | null;
  sectionsJson: DocumentSection[];
  deliverablesJson?: ContractDeliverable[];
  milestonesJson?: PaymentMilestone[];
  disclaimer: string | null;
  signedByName?: string | null;
  signedByRole?: string | null;
  signedAtIso?: string | null;
  signatureHash?: string | null;
  clientSignedByName?: string | null;
  clientSignedAtIso?: string | null;
  clientSignatureHash?: string | null;
  isScopeLocked?: boolean;
}

export function computeSignatureDigest(
  dataUrl: string | null | undefined,
): string | null {
  const trimmed = dataUrl?.trim();
  if (!trimmed) return null;
  return createHash('sha256').update(trimmed).digest('hex');
}

function buildDocumentSealPayload(input: ProjectDocumentSealInput) {
  const payload: Record<string, unknown> = {
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    docType: input.docType,
    title: input.title,
    subtitle: input.subtitle ?? null,
    sectionsJson: input.sectionsJson,
    disclaimer: input.disclaimer ?? null,
  };
  if (input.deliverablesJson && input.deliverablesJson.length > 0) {
    payload.deliverablesJson = input.deliverablesJson;
  }
  if (input.milestonesJson && input.milestonesJson.length > 0) {
    payload.milestonesJson = input.milestonesJson;
  }
  if (input.signedAtIso) {
    payload.signedByName = input.signedByName ?? null;
    payload.signedByRole = input.signedByRole ?? null;
    payload.signedAtIso = input.signedAtIso;
    payload.signatureHash = input.signatureHash ?? null;
  }
  if (input.clientSignedAtIso) {
    payload.clientSignedByName = input.clientSignedByName ?? null;
    payload.clientSignedAtIso = input.clientSignedAtIso;
    payload.clientSignatureHash = input.clientSignatureHash ?? null;
  }
  if (input.isScopeLocked) {
    payload.isScopeLocked = true;
  }
  return payload;
}

export function signProjectDocument(input: ProjectDocumentSealInput): string {
  return computeRecordHmac('project_document_v1', buildDocumentSealPayload(input));
}

export function verifyProjectDocument(
  input: ProjectDocumentSealInput & { integritySig: string | null | undefined },
): IntegrityStatus {
  return verifyRecordHmac(
    'project_document_v1',
    buildDocumentSealPayload(input),
    input.integritySig,
  );
}

export interface ClarificationLinkSealInput {
  id: string;
  projectId: string;
  token: string;
  roundNumber: number;
  introMessage: string;
}

export function signClarificationLink(input: ClarificationLinkSealInput): string {
  return computeRecordHmac('clarification_link_v1', {
    id: input.id,
    projectId: input.projectId,
    token: input.token,
    roundNumber: input.roundNumber,
    introMessage: input.introMessage,
  });
}

export function verifyClarificationLink(
  input: ClarificationLinkSealInput & { integritySig: string | null | undefined },
): IntegrityStatus {
  return verifyRecordHmac(
    'clarification_link_v1',
    {
      id: input.id,
      projectId: input.projectId,
      token: input.token,
      roundNumber: input.roundNumber,
      introMessage: input.introMessage,
    },
    input.integritySig,
  );
}

export interface BillingInvoiceSealInput {
  id: string;
  workspaceId: string;
  invoiceNumber: string;
  planTier: string;
  billingInterval: string;
  amountCents: number;
  currency: string;
  cardBrand: string | null;
  cardLast4: string | null;
  billingName: string;
  billingEmail: string;
  status: string;
}

export function signBillingInvoice(input: BillingInvoiceSealInput): string {
  return computeRecordHmac('billing_invoice_v1', {
    id: input.id,
    workspaceId: input.workspaceId,
    invoiceNumber: input.invoiceNumber,
    planTier: input.planTier,
    billingInterval: input.billingInterval,
    amountCents: input.amountCents,
    currency: input.currency,
    cardBrand: input.cardBrand ?? null,
    cardLast4: input.cardLast4 ?? null,
    billingName: input.billingName,
    billingEmail: input.billingEmail,
    status: input.status,
  });
}

export function verifyBillingInvoice(
  input: BillingInvoiceSealInput & { integritySig: string | null | undefined },
): IntegrityStatus {
  return verifyRecordHmac(
    'billing_invoice_v1',
    {
      id: input.id,
      workspaceId: input.workspaceId,
      invoiceNumber: input.invoiceNumber,
      planTier: input.planTier,
      billingInterval: input.billingInterval,
      amountCents: input.amountCents,
      currency: input.currency,
      cardBrand: input.cardBrand ?? null,
      cardLast4: input.cardLast4 ?? null,
      billingName: input.billingName,
      billingEmail: input.billingEmail,
      status: input.status,
    },
    input.integritySig,
  );
}
