'use client';

import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Lock,
  PenTool,
  X,
} from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { DocumentPaperSheet } from '@/components/project/DocumentPaperSheet';
import {
  SignaturePadControl,
  type SignatureDraftResult,
} from '@/components/project/SignaturePadControl';
import type { RoomDocument, RoomItem } from '@/components/project/types';
import type {
  ContractDeliverable,
  DocumentSection,
  PaymentMilestone,
} from '@/db/schema';
import { downloadProjectDocumentPdf } from '@/lib/pdf/export-document-pdf';
import { isDocumentExportAllowed } from '@/lib/security/integrity-views';

export type DocumentModalMode = 'preview' | 'edit' | 'sign';

export interface SaveDocumentPayload {
  docId: string;
  docType: 'agreement' | 'proposal' | 'scope_summary';
  title: string;
  subtitle: string | null;
  disclaimer: string | null;
  sections: DocumentSection[];
  deliverables?: ContractDeliverable[];
  milestones?: PaymentMilestone[];
  publishApprovalLink?: boolean;
  signatureAction: 'keep' | 'sign' | 'clear';
  signatureDataUrl?: string | null;
  signedByName?: string | null;
  signedByRole?: string | null;
}

interface DocumentEditorModalProps {
  doc: RoomDocument | null;
  projectId?: string;
  projectTitle: string;
  clientName: string;
  items?: RoomItem[];
  budgetText?: string;
  deadlineText?: string;
  initialMode?: DocumentModalMode;
  onClose: () => void;
  onSaveDocument: (
    payload: SaveDocumentPayload,
  ) => Promise<{ ok: boolean; error?: string; updatedDoc?: RoomDocument }>;
}

const subscribeNoop = () => () => {};

function DocumentPreviewDialogInner({
  doc,
  projectId,
  projectTitle,
  clientName,
  initialMode = 'preview',
  onClose,
  onSaveDocument,
}: Omit<DocumentEditorModalProps, 'doc'> & { doc: RoomDocument }) {
  const isScopeLocked = Boolean(doc.isScopeLocked);
  const [quickSignOpen, setQuickSignOpen] = useState(
    !isScopeLocked && initialMode === 'sign',
  );
  const [saving, setSaving] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedApprovalUrl, setCopiedApprovalUrl] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [saving, onClose]);

  const isTampered = doc.integrityStatus === 'tampered';
  const isUnsealed = doc.integrityStatus === 'unsealed';
  const isExportBlocked = !isDocumentExportAllowed(doc.integrityStatus);
  const studioHref =
    projectId && !doc.id.startsWith('ephemeral-')
      ? `/projects/${projectId}/documents/${doc.id}`
      : null;

  async function copyApprovalUrl(token: string) {
    const url = `${window.location.origin}/q/${token}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopiedApprovalUrl(true);
    window.setTimeout(() => setCopiedApprovalUrl(false), 2200);
  }

  async function handlePublishApprovalLink() {
    if (isScopeLocked || saving) return;
    setError(null);
    setStatusNotice(null);
    setSaving(true);
    const res = await onSaveDocument({
      docId: doc.id,
      docType: doc.docType,
      title: doc.title,
      subtitle: doc.subtitle,
      disclaimer: doc.disclaimer,
      sections: doc.sectionsJson,
      deliverables: doc.deliverablesJson ?? [],
      milestones: doc.milestonesJson ?? [],
      publishApprovalLink: true,
      signatureAction: 'keep',
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || 'Could not generate client sign-off link.');
      return;
    }
    if (res.updatedDoc?.clientApprovalToken) {
      void copyApprovalUrl(res.updatedDoc.clientApprovalToken);
    }
    setStatusNotice('Client sign-off link generated and copied.');
  }

  async function handleApplyQuickSignature(sig: SignatureDraftResult) {
    if (isScopeLocked || saving) return;
    setError(null);
    setStatusNotice(null);
    setSaving(true);
    const res = await onSaveDocument({
      docId: doc.id,
      docType: doc.docType,
      title: doc.title,
      subtitle: doc.subtitle,
      disclaimer: doc.disclaimer,
      sections: doc.sectionsJson,
      deliverables: doc.deliverablesJson ?? [],
      milestones: doc.milestonesJson ?? [],
      signatureAction: 'sign',
      signatureDataUrl: sig.signatureDataUrl,
      signedByName: sig.signedByName,
      signedByRole: sig.signedByRole,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || 'Could not apply e-signature.');
      return;
    }
    setQuickSignOpen(false);
    setStatusNotice('Signature applied and document saved.');
  }

  async function handleClearSignature() {
    if (isScopeLocked || saving) return;
    setError(null);
    setStatusNotice(null);
    setSaving(true);
    const res = await onSaveDocument({
      docId: doc.id,
      docType: doc.docType,
      title: doc.title,
      subtitle: doc.subtitle,
      disclaimer: doc.disclaimer,
      sections: doc.sectionsJson,
      deliverables: doc.deliverablesJson ?? [],
      milestones: doc.milestonesJson ?? [],
      signatureAction: 'clear',
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || 'Could not remove signature.');
      return;
    }
    setStatusNotice('Freelancer signature removed.');
  }

  async function handleCopyText() {
    const deliverables = (doc.deliverablesJson ?? []).filter((d) => d.included);
    const milestones = doc.milestonesJson ?? [];
    const lines = [
      doc.title,
      doc.subtitle ?? '',
      '',
      ...(deliverables.length > 0
        ? ['Deliverables:', ...deliverables.map((d) => `- ${d.title}`), '']
        : []),
      ...(milestones.length > 0
        ? [
            'Payment Milestones:',
            ...milestones.map(
              (m) => `- ${m.title}: ${m.amountLabel} (${m.dueTrigger})`,
            ),
            '',
          ]
        : []),
      ...doc.sectionsJson.flatMap((s, idx) => [
        `${idx + 1}. ${s.heading}`,
        s.body,
        ...(s.bullets ?? []).map((b) => `- ${b}`),
        '',
      ]),
      doc.clientSignedByName
        ? `Client signed: ${doc.clientSignedByName}`
        : '',
      doc.signedByName
        ? `Freelancer signed: ${doc.signedByName}${doc.signedByRole ? ` (${doc.signedByRole})` : ''}`
        : '',
      doc.disclaimer ?? '',
    ]
      .filter(Boolean)
      .join('\n');

    await navigator.clipboard.writeText(lines).catch(() => undefined);
    setCopiedText(true);
    window.setTimeout(() => setCopiedText(false), 2000);
  }

  function handleDownloadPdf() {
    if (isExportBlocked) return;
    downloadProjectDocumentPdf({
      docType: doc.docType,
      title: doc.title,
      subtitle: doc.subtitle,
      projectTitle,
      clientName,
      sections: doc.sectionsJson,
      deliverables: doc.deliverablesJson,
      milestones: doc.milestonesJson,
      disclaimer: doc.disclaimer,
      isScopeLocked: doc.isScopeLocked,
      signature:
        doc.signatureDataUrl && doc.signedByName
          ? {
              dataUrl: doc.signatureDataUrl,
              signedByName: doc.signedByName,
              signedByRole: doc.signedByRole,
              signedAtIso: doc.signedAt,
            }
          : null,
      clientSignature:
        doc.clientSignatureDataUrl && doc.clientSignedByName
          ? {
              dataUrl: doc.clientSignatureDataUrl,
              signedByName: doc.clientSignedByName,
              signedAtIso: doc.clientSignedAt,
            }
          : null,
    });
  }

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-preview-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="animate-modal-in flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[20px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] text-[var(--t-text)] shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--t-hairline)] px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)]">
              <FileText className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3
                id="doc-preview-modal-title"
                className="home-font-display truncate text-[16px] font-semibold tracking-tight text-[var(--t-text-strong)]"
              >
                {doc.title}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[var(--t-text-muted)]">
                <span>PDF paper preview</span>
                {isScopeLocked && (
                  <span className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--t-success-bg)] px-2 py-0.5 font-medium text-[var(--t-on-success-bg)]">
                    <Lock className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                    Client signed &amp; locked
                  </span>
                )}
                {!isScopeLocked && doc.clientApprovalToken && (
                  <span className="rounded-[4px] bg-[var(--t-accent-soft)] px-2 py-0.5 font-medium text-[var(--t-on-accent-soft)]">
                    Client sign-off link active
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {studioHref && (
              <Link
                href={studioHref}
                onClick={onClose}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
              >
                <span>{isScopeLocked ? 'Open Studio' : 'Edit in Studio'}</span>
                <ArrowUpRight className="h-4 w-4 text-[var(--t-text-muted)]" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close document preview"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)] transition-colors hover:text-[var(--t-text-strong)] disabled:opacity-50"
            >
              <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Center Drafting Desk + Paper Sheet */}
        <div className="subtle-scrollbar flex-1 space-y-5 overflow-y-auto bg-[var(--t-surface-low)] px-4 py-6 sm:px-8 sm:py-8 dark:bg-[#0c1012]">
          {(isTampered || isUnsealed) && (
            <div
              role="alert"
              className="mx-auto flex max-w-[740px] items-start gap-2.5 rounded-[12px] border border-[var(--t-warning)]/40 bg-[var(--t-warning-bg)] px-4 py-3 text-[13px] text-[var(--t-on-warning-bg)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <p>
                {isTampered
                  ? 'Verification failed for this stored document. Review and re-save it in the studio before exporting.'
                  : 'Save this document once in the studio before exporting to PDF.'}
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mx-auto max-w-[740px] rounded-[12px] border border-[var(--t-error)]/35 bg-[var(--t-error-bg)] px-4 py-3 text-[13px] font-medium text-[var(--t-on-error-bg)]"
            >
              {error}
            </div>
          )}

          {statusNotice && (
            <div className="mx-auto flex max-w-[740px] items-center gap-2 rounded-[12px] border border-[var(--t-success)]/35 bg-[var(--t-success-bg)] px-4 py-3 text-[13px] font-medium text-[var(--t-on-success-bg)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>{statusNotice}</span>
            </div>
          )}

          <DocumentPaperSheet
            docType={doc.docType}
            title={doc.title}
            subtitle={doc.subtitle}
            projectTitle={projectTitle}
            clientName={clientName}
            sections={doc.sectionsJson}
            deliverables={doc.deliverablesJson}
            milestones={doc.milestonesJson}
            disclaimer={doc.disclaimer}
            isScopeLocked={doc.isScopeLocked}
            signature={{
              dataUrl: doc.signatureDataUrl ?? null,
              signedByName: doc.signedByName ?? null,
              signedByRole: doc.signedByRole ?? null,
              signedAtIso: doc.signedAt ?? null,
            }}
            clientSignature={{
              dataUrl: doc.clientSignatureDataUrl ?? null,
              signedByName: doc.clientSignedByName ?? null,
              signedAtIso: doc.clientSignedAt ?? null,
            }}
          />

          {/* Compact Inline Quick E-Sign Strip when toggled */}
          {quickSignOpen && !isScopeLocked && (
            <div className="mx-auto max-w-[740px] rounded-[16px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-5 shadow-md">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-[15px] font-semibold text-[var(--t-text-strong)]">
                    Quick freelancer counter-signature
                  </h4>
                  <p className="text-[13px] text-[var(--t-text-muted)]">
                    Need to edit clauses or payment milestones too? Open the full studio instead.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickSignOpen(false)}
                  className="cursor-pointer rounded-[8px] px-2.5 py-1 text-[12.5px] font-medium text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]"
                >
                  Close
                </button>
              </div>

              <SignaturePadControl
                initialName={doc.signedByName ?? ''}
                initialRole={doc.signedByRole ?? 'Freelancer'}
                existingSignatureUrl={doc.signatureDataUrl ?? null}
                existingSignedByName={doc.signedByName ?? null}
                existingSignedByRole={doc.signedByRole ?? null}
                existingSignedAt={doc.signedAt ?? null}
                submitLabel="Save signature"
                busy={saving}
                onApplySignature={handleApplyQuickSignature}
                onClearExisting={doc.signedAt ? handleClearSignature : undefined}
              />
            </div>
          )}
        </div>

        {/* Bottom Focused Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
            >
              {copiedText ? (
                <Check className="h-3.5 w-3.5 text-[var(--t-success)]" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[var(--t-text-muted)]" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>{copiedText ? 'Copied text' : 'Copy text'}</span>
            </button>

            {!isScopeLocked && doc.docType === 'agreement' && (
              doc.clientApprovalToken ? (
                <>
                  <button
                    type="button"
                    onClick={() => void copyApprovalUrl(doc.clientApprovalToken!)}
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
                  >
                    {copiedApprovalUrl ? (
                      <Check className="h-3.5 w-3.5 text-[var(--t-success)]" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5 text-[var(--t-accent)]" strokeWidth={1.5} aria-hidden="true" />
                    )}
                    <span>
                      {copiedApprovalUrl ? 'Copied client link' : 'Copy client link'}
                    </span>
                  </button>
                  <a
                    href={`/q/${doc.clientApprovalToken}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-accent)] transition-colors hover:border-[var(--t-accent)]"
                  >
                    <span>Client view</span>
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </a>
                </>
              ) : (
                !doc.id.startsWith('ephemeral-') && (
                  <button
                    type="button"
                    disabled={saving || isExportBlocked}
                    onClick={() => void handlePublishApprovalLink()}
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)] disabled:opacity-50"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5 text-[var(--t-accent)]" strokeWidth={1.5} aria-hidden="true" />
                    )}
                    <span>Send for client sign-off</span>
                  </button>
                )
              )
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isScopeLocked && !doc.id.startsWith('ephemeral-') && (
              <button
                type="button"
                onClick={() => setQuickSignOpen((p) => !p)}
                className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  quickSignOpen
                    ? 'border-[var(--t-accent)] bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]'
                    : 'border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-strong)] hover:border-[var(--t-control-border)]'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>{doc.signedAt ? 'Update signature' : 'Quick e-sign'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isExportBlocked}
              onClick={handleDownloadPdf}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[10px] bg-[var(--t-primary)] px-4 py-1.5 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{isExportBlocked ? 'Export blocked' : 'Download PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function DocumentEditorModal(props: DocumentEditorModalProps) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  if (!isClient || !props.doc) return null;

  return (
    <DocumentPreviewDialogInner
      key={`${props.doc.id}-${props.initialMode ?? 'preview'}-${props.doc.signedAt ?? 'unsigned'}-${props.doc.clientApprovalToken ?? 'nolink'}-${props.doc.isScopeLocked ? 'locked' : 'open'}`}
      doc={props.doc}
      projectId={props.projectId}
      projectTitle={props.projectTitle}
      clientName={props.clientName}
      items={props.items}
      budgetText={props.budgetText}
      deadlineText={props.deadlineText}
      initialMode={props.initialMode}
      onClose={props.onClose}
      onSaveDocument={props.onSaveDocument}
    />
  );
}
