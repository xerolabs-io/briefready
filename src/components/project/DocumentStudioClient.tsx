'use client';

import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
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
import { markWorkspaceMutated } from '@/lib/client-cache';
import {
  buildDefaultDeliverablesFromBrief,
  buildDefaultMilestonesFromProject,
} from '@/lib/contracts/contract-helpers';
import { downloadProjectDocumentPdf } from '@/lib/pdf/export-document-pdf';
import { isDocumentExportAllowed } from '@/lib/security/integrity-views';
import { signedFetch } from '@/lib/security/signed-fetch';

type StudioSectionTab =
  | 'details'
  | 'deliverables'
  | 'milestones'
  | 'clauses'
  | 'signatures';

interface DocumentStudioClientProps {
  project: {
    id: string;
    title: string;
    clientName: string;
    budgetText: string;
    deadlineText: string;
  };
  items: RoomItem[];
  initialDoc: RoomDocument;
}

interface EditableSection extends DocumentSection {
  _cid: string;
  _bulletIds: string[];
}

export function DocumentStudioClient({
  project,
  items,
  initialDoc,
}: DocumentStudioClientProps) {
  const router = useRouter();
  const nextCidRef = useRef(0);
  const allocCid = (prefix: string) => {
    nextCidRef.current += 1;
    return `${prefix}-${nextCidRef.current}`;
  };
  const [doc, setDoc] = useState<RoomDocument>(initialDoc);
  const [activePanel, setActivePanel] = useState<StudioSectionTab>('details');

  const [docType, setDocType] = useState<RoomDocument['docType']>(
    initialDoc.docType,
  );
  const [title, setTitle] = useState(initialDoc.title);
  const [subtitle, setSubtitle] = useState(initialDoc.subtitle ?? '');
  const [disclaimer, setDisclaimer] = useState(initialDoc.disclaimer ?? '');
  const [sections, setSections] = useState<EditableSection[]>(() =>
    initialDoc.sectionsJson.map((s, sIdx) => ({
      _cid: `init-sec-${sIdx}`,
      _bulletIds: (s.bullets ?? []).map((_, bIdx) => `init-bul-${sIdx}-${bIdx}`),
      heading: s.heading,
      body: s.body,
      bullets: s.bullets ? [...s.bullets] : [],
    })),
  );
  const [deliverables, setDeliverables] = useState<ContractDeliverable[]>(() =>
    Array.isArray(initialDoc.deliverablesJson)
      ? initialDoc.deliverablesJson.map((d) => ({ ...d }))
      : [],
  );
  const [milestones, setMilestones] = useState<PaymentMilestone[]>(() =>
    Array.isArray(initialDoc.milestonesJson)
      ? initialDoc.milestonesJson.map((m) => ({ ...m }))
      : [],
  );

  const [saving, setSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isScopeLocked = Boolean(doc.isScopeLocked);
  const isExportBlocked = !isDocumentExportAllowed(doc.integrityStatus);

  function getNormalizedSections(): DocumentSection[] | null {
    const cleaned = sections
      .map((s) => ({
        heading: s.heading.trim(),
        body: s.body.trim(),
        bullets: (s.bullets ?? []).map((b) => b.trim()).filter(Boolean),
      }))
      .filter((s) => s.heading.length > 0 && s.body.length > 0);
    return cleaned.length > 0 ? cleaned : null;
  }

  function getNormalizedDeliverables(): ContractDeliverable[] {
    return deliverables
      .map((d, idx) => ({
        id: d.id || `del-${idx + 1}`,
        title: d.title.trim(),
        included: Boolean(d.included),
      }))
      .filter((d) => d.title.length > 0);
  }

  function getNormalizedMilestones(): PaymentMilestone[] {
    return milestones
      .map((m, idx) => ({
        id: m.id || `ms-${idx + 1}`,
        title: m.title.trim(),
        dueTrigger: m.dueTrigger.trim() || 'Upon milestone completion',
        amountLabel: m.amountLabel.trim() || 'TBD',
      }))
      .filter((m) => m.title.length > 0);
  }

  async function copyClientUrl(token: string) {
    const url = `${window.location.origin}/q/${token}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  }

  async function persistDocument(options: {
    publishApprovalLink?: boolean;
    signatureAction: 'keep' | 'sign' | 'clear';
    signatureDataUrl?: string | null;
    signedByName?: string | null;
    signedByRole?: string | null;
  }) {
    if (isScopeLocked) {
      setError('Locked contracts cannot be edited after client sign-off.');
      return;
    }

    setError(null);
    setNotice(null);

    if (title.trim().length < 2) {
      setError('Document title must be at least 2 characters.');
      setActivePanel('details');
      return;
    }

    const cleanSections = getNormalizedSections();
    if (!cleanSections) {
      setError('Keep at least one clause with both heading and body text.');
      setActivePanel('clauses');
      return;
    }

    setSaving(true);
    try {
      const res = await signedFetch(
        `/api/projects/${project.id}?action=document_edit`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            docId: doc.id,
            docType,
            title: title.trim(),
            subtitle: subtitle.trim() || null,
            disclaimer: disclaimer.trim() || null,
            sections: cleanSections,
            deliverables: getNormalizedDeliverables(),
            milestones: getNormalizedMilestones(),
            publishApprovalLink: Boolean(options.publishApprovalLink),
            signatureAction: options.signatureAction,
            signatureDataUrl: options.signatureDataUrl,
            signedByName: options.signedByName,
            signedByRole: options.signedByRole,
          }),
        },
      );

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        documents?: RoomDocument[];
      };

      if (!res.ok) {
        setError(data.error || 'Could not save document changes.');
        return;
      }

      const updatedDoc = data.documents?.find((d) => d.id === doc.id);
      if (updatedDoc) {
        setDoc(updatedDoc);
      }

      if (options.publishApprovalLink && updatedDoc?.clientApprovalToken) {
        void copyClientUrl(updatedDoc.clientApprovalToken);
        setNotice('Saved and copied client approval link.');
      } else if (options.signatureAction === 'sign') {
        setNotice('Freelancer signature applied and document saved.');
      } else if (options.signatureAction === 'clear') {
        setNotice('Freelancer signature removed.');
      } else {
        setNotice('Contract saved and verified.');
      }

      markWorkspaceMutated();
      router.refresh();
    } catch {
      setError('Network error while saving contract.');
    } finally {
      setSaving(false);
    }
  }

  const hasUnsavedChanges =
    docType !== doc.docType ||
    (title.trim() || doc.title) !== doc.title ||
    (subtitle.trim() || null) !== (doc.subtitle ?? null) ||
    (disclaimer.trim() || null) !== (doc.disclaimer ?? null) ||
    JSON.stringify(getNormalizedSections() ?? doc.sectionsJson) !==
      JSON.stringify(doc.sectionsJson) ||
    JSON.stringify(getNormalizedDeliverables()) !==
      JSON.stringify(doc.deliverablesJson ?? []) ||
    JSON.stringify(getNormalizedMilestones()) !==
      JSON.stringify(doc.milestonesJson ?? []);

  function handleDownloadPdf() {
    if (isExportBlocked) return;
    if (
      hasUnsavedChanges &&
      (doc.signatureDataUrl || doc.clientSignatureDataUrl)
    ) {
      setError(
        'Save your edits first so the exported PDF matches the signed document.',
      );
      return;
    }
    downloadProjectDocumentPdf({
      docType,
      title: title.trim() || doc.title,
      subtitle: subtitle.trim() || null,
      projectTitle: project.title,
      clientName: project.clientName,
      sections: getNormalizedSections() ?? doc.sectionsJson,
      deliverables: getNormalizedDeliverables(),
      milestones: getNormalizedMilestones(),
      disclaimer: disclaimer.trim() || null,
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

  const liveSections = getNormalizedSections() ?? doc.sectionsJson;
  const liveDeliverables = deliverables;
  const liveMilestones = milestones;

  const panelTabs: Array<{ id: StudioSectionTab; label: string }> = [
    { id: 'details', label: 'Details' },
    { id: 'deliverables', label: `Deliverables (${deliverables.length})` },
    { id: 'milestones', label: `Milestones (${milestones.length})` },
    { id: 'clauses', label: `Clauses (${sections.length})` },
    { id: 'signatures', label: 'E-Sign & Link' },
  ];

  return (
    <div className="home-enter space-y-5">
      {/* Top Studio Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-5 py-4 shadow-[var(--t-shadow-card)] sm:px-6">
        <div className="flex min-w-0 flex-col gap-1">
          <Link
            href={`/projects/${project.id}`}
            className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-[var(--t-text-muted)] transition-colors hover:text-[var(--t-text-strong)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Back to {project.title}</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="home-font-display truncate text-[22px] font-semibold tracking-tight text-[var(--t-text-strong)] sm:text-[26px]">
              {title || doc.title}
            </h1>
            {isScopeLocked && (
              <span className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--t-success-bg)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--t-on-success-bg)]">
                <Lock className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                Client signed &amp; locked
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isScopeLocked && docType === 'agreement' && (
            doc.clientApprovalToken ? (
              <>
                <button
                  type="button"
                  onClick={() => void copyClientUrl(doc.clientApprovalToken!)}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-2 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
                >
                  {copiedLink ? (
                    <Check className="h-4 w-4 text-[var(--t-success)]" strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4 text-[var(--t-text-muted)]" strokeWidth={1.5} aria-hidden="true" />
                  )}
                  <span>{copiedLink ? 'Copied link' : 'Copy client link'}</span>
                </button>
                <a
                  href={`/q/${doc.clientApprovalToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-2 text-[13px] font-medium text-[var(--t-accent)] transition-colors hover:border-[var(--t-accent)]"
                >
                  <span>Client view</span>
                  <ExternalLink className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                </a>
              </>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void persistDocument({
                    publishApprovalLink: true,
                    signatureAction: 'keep',
                  })
                }
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-2 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)] disabled:opacity-50"
              >
                <Link2 className="h-4 w-4 text-[var(--t-accent)]" strokeWidth={1.5} aria-hidden="true" />
                <span>Send for client sign-off</span>
              </button>
            )
          )}

          {!isScopeLocked && (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void persistDocument({ signatureAction: 'keep' })
              }
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-4 py-2 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-accent)] disabled:opacity-55"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4 text-[var(--t-accent)]" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>{saving ? 'Saving…' : 'Save changes'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={isExportBlocked}
            onClick={handleDownloadPdf}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[10px] bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Download PDF</span>
          </button>
        </div>
      </section>

      {/* Banners */}
      {isScopeLocked && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--t-success)]/35 bg-[var(--t-success-bg)] px-5 py-3 text-[13.5px] text-[var(--t-on-success-bg)]">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>
              <strong>Signed &amp; locked by {doc.clientSignedByName || project.clientName}</strong>
              {doc.clientSignedAt
                ? ` on ${new Date(doc.clientSignedAt).toLocaleDateString()}`
                : ''}
              . Editing is locked to preserve the signed audit trail.
            </span>
          </div>
          <span className="home-font-mono text-[12px] font-medium">Read-only record</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[14px] border border-[var(--t-error)]/35 bg-[var(--t-error-bg)] px-5 py-3 text-[13.5px] font-medium text-[var(--t-on-error-bg)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[14px] border border-[var(--t-success)]/35 bg-[var(--t-success-bg)] px-5 py-3 text-[13.5px] font-medium text-[var(--t-on-success-bg)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Split-Pane Workbench + Live Sticky Paper Preview */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Structured Authoring Workbench */}
        <section className="flex flex-col gap-5 rounded-[16px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-5 shadow-[var(--t-shadow-card)] sm:p-6 lg:col-span-5">
          <div
            role="tablist"
            aria-label="Contract sections"
            className="flex flex-wrap gap-1.5 rounded-[12px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1.5"
          >
            {panelTabs.map((tab) => {
              const active = activePanel === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`studio-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`studio-panel-${tab.id}`}
                  onClick={() => setActivePanel(tab.id)}
                  className={`min-h-8 cursor-pointer rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                      : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activePanel === 'details' && (
            <div
              id="studio-panel-details"
              role="tabpanel"
              aria-labelledby="studio-tab-details"
              className="space-y-4"
            >
              <div>
                <span className="mb-2 block text-[13px] font-medium text-[var(--t-text-secondary)]">
                  Document type
                </span>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'agreement', label: 'Scope agreement' },
                      { id: 'proposal', label: 'Client proposal' },
                      { id: 'scope_summary', label: 'Scope summary' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isScopeLocked}
                      onClick={() => setDocType(opt.id)}
                      className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-55 ${
                        docType === opt.id
                          ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                          : 'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="studio-doc-title"
                  className="mb-1.5 block text-[13px] font-medium text-[var(--t-text-secondary)]"
                >
                  Document title
                </label>
                <input
                  id="studio-doc-title"
                  type="text"
                  disabled={isScopeLocked}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="studio-doc-subtitle"
                  className="mb-1.5 block text-[13px] font-medium text-[var(--t-text-secondary)]"
                >
                  Subtitle
                </label>
                <input
                  id="studio-doc-subtitle"
                  type="text"
                  disabled={isScopeLocked}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Optional scope or billing period subtitle"
                  className="w-full rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="studio-doc-disclaimer"
                  className="mb-1.5 block text-[13px] font-medium text-[var(--t-text-secondary)]"
                >
                  Footer disclaimer
                </label>
                <textarea
                  id="studio-doc-disclaimer"
                  rows={2}
                  disabled={isScopeLocked}
                  value={disclaimer}
                  onChange={(e) => setDisclaimer(e.target.value)}
                  placeholder="Review deliverables and milestone schedule before signing."
                  className="w-full rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] p-3 text-[13.5px] leading-relaxed text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>
          )}

          {activePanel === 'deliverables' && (
            <div
              id="studio-panel-deliverables"
              role="tabpanel"
              aria-labelledby="studio-tab-deliverables"
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-[var(--t-text-secondary)]">
                  Checked items appear in the PDF and lock upon client sign-off.
                </p>
                {!isScopeLocked && (
                  <div className="flex flex-wrap gap-2">
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeliverables(
                            buildDefaultDeliverablesFromBrief(
                              items,
                              project.title,
                            ),
                          )
                        }
                        className="cursor-pointer rounded-[8px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]"
                      >
                        Import brief items
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setDeliverables((prev) => [
                          ...prev,
                          {
                            id: `del-${Date.now()}-${prev.length + 1}`,
                            title: '',
                            included: true,
                          },
                        ])
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] hover:border-[var(--t-accent)]"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Add deliverable</span>
                    </button>
                  </div>
                )}
              </div>

              {deliverables.length === 0 ? (
                <div className="rounded-[12px] border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-6 text-center text-[13px] text-[var(--t-text-muted)]">
                  No structured deliverables added yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {deliverables.map((del, idx) => (
                    <div key={del.id} className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        disabled={isScopeLocked}
                        checked={del.included}
                        aria-label={`Include deliverable ${idx + 1}`}
                        onChange={(e) =>
                          setDeliverables((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, included: e.target.checked }
                                : item,
                            ),
                          )
                        }
                        className="h-4 w-4 shrink-0"
                      />
                      <input
                        type="text"
                        disabled={isScopeLocked}
                        value={del.title}
                        placeholder="Deliverable description"
                        onChange={(e) =>
                          setDeliverables((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, title: e.target.value }
                                : item,
                            ),
                          )
                        }
                        className="flex-1 rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3 py-2 text-[13.5px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none disabled:opacity-60"
                      />
                      {!isScopeLocked && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeliverables((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label="Remove deliverable"
                          className="cursor-pointer rounded-[8px] p-2 text-[var(--t-text-muted)] hover:text-[var(--t-error)]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activePanel === 'milestones' && (
            <div
              id="studio-panel-milestones"
              role="tabpanel"
              aria-labelledby="studio-tab-milestones"
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-[var(--t-text-secondary)]">
                  Clear payment triggers prevent launch-week billing disputes.
                </p>
                {!isScopeLocked && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setMilestones(
                          buildDefaultMilestonesFromProject({
                            budgetText: project.budgetText,
                            deadlineText: project.deadlineText,
                          }),
                        )
                      }
                      className="cursor-pointer rounded-[8px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]"
                    >
                      Auto 50/50 split
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setMilestones((prev) => [
                          ...prev,
                          {
                            id: `ms-${Date.now()}-${prev.length + 1}`,
                            title: 'Milestone',
                            dueTrigger: 'Upon approval',
                            amountLabel: '$0',
                          },
                        ])
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] hover:border-[var(--t-accent)]"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Add milestone</span>
                    </button>
                  </div>
                )}
              </div>

              {milestones.length === 0 ? (
                <div className="rounded-[12px] border border-dashed border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-6 text-center text-[13px] text-[var(--t-text-muted)]">
                  No payment milestones defined yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {milestones.map((ms, idx) => (
                    <div
                      key={ms.id}
                      className="space-y-2.5 rounded-[12px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)] tabular-nums">
                          Milestone {idx + 1}
                        </span>
                        {!isScopeLocked && (
                          <button
                            type="button"
                            onClick={() =>
                              setMilestones((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            aria-label="Delete milestone"
                            className="cursor-pointer rounded-[6px] p-1 text-[var(--t-text-muted)] hover:text-[var(--t-error)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_130px]">
                        <input
                          type="text"
                          disabled={isScopeLocked}
                          value={ms.title}
                          placeholder="Milestone title"
                          onChange={(e) =>
                            setMilestones((prev) =>
                              prev.map((m, i) =>
                                i === idx ? { ...m, title: e.target.value } : m,
                              ),
                            )
                          }
                          className="rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[13.5px] font-medium text-[var(--t-text-strong)]"
                        />
                        <input
                          type="text"
                          disabled={isScopeLocked}
                          value={ms.amountLabel}
                          placeholder="$600"
                          onChange={(e) =>
                            setMilestones((prev) =>
                              prev.map((m, i) =>
                                i === idx
                                  ? { ...m, amountLabel: e.target.value }
                                  : m,
                              ),
                            )
                          }
                          className="home-font-mono rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[13.5px] font-medium text-[var(--t-text-strong)] tabular-nums"
                        />
                      </div>

                      <input
                        type="text"
                        disabled={isScopeLocked}
                        value={ms.dueTrigger}
                        placeholder="Trigger condition (e.g., Upon sign-off)"
                        onChange={(e) =>
                          setMilestones((prev) =>
                            prev.map((m, i) =>
                              i === idx
                                ? { ...m, dueTrigger: e.target.value }
                                : m,
                            ),
                          )
                        }
                        className="w-full rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[13px] text-[var(--t-text-secondary)]"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activePanel === 'clauses' && (
            <div
              id="studio-panel-clauses"
              role="tabpanel"
              aria-labelledby="studio-tab-clauses"
              className="space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] text-[var(--t-text-secondary)]">
                  Edit terms, scope boundaries, and bullet lists.
                </p>
                {!isScopeLocked && (
                  <button
                    type="button"
                    onClick={() =>
                      setSections((prev) => [
                        ...prev,
                        {
                          _cid: allocCid('sec'),
                          _bulletIds: [],
                          heading: 'New clause',
                          body: 'Add scope terms here.',
                          bullets: [],
                        },
                      ])
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] hover:border-[var(--t-accent)]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Add clause</span>
                  </button>
                )}
              </div>

              <div className="space-y-3.5">
                {sections.map((sec, sIdx) => (
                  <div
                    key={sec._cid}
                    className="space-y-3 rounded-[12px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)] tabular-nums">
                        Clause {sIdx + 1}
                      </span>
                      {!isScopeLocked && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={sIdx === 0}
                            onClick={() => {
                              setSections((prev) => {
                                const next = [...prev];
                                const [item] = next.splice(sIdx, 1);
                                next.splice(sIdx - 1, 0, item);
                                return next;
                              });
                            }}
                            aria-label="Move clause up"
                            className="cursor-pointer rounded-[6px] p-1.5 text-[var(--t-text-muted)] hover:bg-[var(--t-surface-card)] hover:text-[var(--t-text-strong)] disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={sIdx === sections.length - 1}
                            onClick={() => {
                              setSections((prev) => {
                                const next = [...prev];
                                const [item] = next.splice(sIdx, 1);
                                next.splice(sIdx + 1, 0, item);
                                return next;
                              });
                            }}
                            aria-label="Move clause down"
                            className="cursor-pointer rounded-[6px] p-1.5 text-[var(--t-text-muted)] hover:bg-[var(--t-surface-card)] hover:text-[var(--t-text-strong)] disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={sections.length <= 1}
                            onClick={() =>
                              setSections((prev) =>
                                prev.filter((_, i) => i !== sIdx),
                              )
                            }
                            aria-label="Remove clause"
                            className="cursor-pointer rounded-[6px] p-1.5 text-[var(--t-text-muted)] hover:text-[var(--t-error)] disabled:opacity-35"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    <input
                      type="text"
                      disabled={isScopeLocked}
                      value={sec.heading}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((s, i) =>
                            i === sIdx ? { ...s, heading: e.target.value } : s,
                          ),
                        )
                      }
                      className="w-full rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-2 text-[14px] font-medium text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                    />

                    <textarea
                      rows={3}
                      disabled={isScopeLocked}
                      value={sec.body}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((s, i) =>
                            i === sIdx ? { ...s, body: e.target.value } : s,
                          ),
                        )
                      }
                      className="w-full rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] p-3 text-[13.5px] leading-relaxed text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                    />

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-medium text-[var(--t-text-muted)]">
                          Bullets
                        </span>
                        {!isScopeLocked && (
                          <button
                            type="button"
                            onClick={() =>
                              setSections((prev) =>
                                prev.map((s, i) =>
                                  i === sIdx
                                    ? {
                                        ...s,
                                        _bulletIds: [
                                          ...s._bulletIds,
                                          allocCid('bul'),
                                        ],
                                        bullets: [...(s.bullets ?? []), ''],
                                      }
                                    : s,
                                ),
                              )
                            }
                            className="cursor-pointer text-[12px] font-medium text-[var(--t-accent)] hover:underline"
                          >
                            + Add bullet
                          </button>
                        )}
                      </div>
                      {(sec.bullets ?? []).map((bullet, bIdx) => (
                        <div
                          key={sec._bulletIds[bIdx] ?? `${sec._cid}-b-${bIdx}`}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            disabled={isScopeLocked}
                            value={bullet}
                            onChange={(e) =>
                              setSections((prev) =>
                                prev.map((s, i) => {
                                  if (i !== sIdx) return s;
                                  const nextBullets = [...(s.bullets ?? [])];
                                  nextBullets[bIdx] = e.target.value;
                                  return { ...s, bullets: nextBullets };
                                }),
                              )
                            }
                            className="flex-1 rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[13px] text-[var(--t-text-strong)]"
                          />
                          {!isScopeLocked && (
                            <button
                              type="button"
                              onClick={() =>
                                setSections((prev) =>
                                  prev.map((s, i) =>
                                    i === sIdx
                                      ? {
                                          ...s,
                                          _bulletIds: s._bulletIds.filter(
                                            (_, bi) => bi !== bIdx,
                                          ),
                                          bullets: (s.bullets ?? []).filter(
                                            (_, bi) => bi !== bIdx,
                                          ),
                                        }
                                      : s,
                                  ),
                                )
                              }
                              aria-label="Delete bullet"
                              className="cursor-pointer rounded-[6px] p-1.5 text-[var(--t-text-muted)] hover:text-[var(--t-error)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activePanel === 'signatures' && (
            <div
              id="studio-panel-signatures"
              role="tabpanel"
              aria-labelledby="studio-tab-signatures"
              className="space-y-6"
            >
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--t-text-strong)]">
                  Freelancer counter-signature
                </h2>
                <p className="mt-0.5 text-[13px] text-[var(--t-text-muted)]">
                  Sign before sending so your client sees your verified counter-signature when reviewing the agreement.
                </p>
                <div className="mt-4">
                  <SignaturePadControl
                    initialName={doc.signedByName ?? ''}
                    initialRole={doc.signedByRole ?? 'Freelancer'}
                    existingSignatureUrl={doc.signatureDataUrl ?? null}
                    existingSignedByName={doc.signedByName ?? null}
                    existingSignedByRole={doc.signedByRole ?? null}
                    existingSignedAt={doc.signedAt ?? null}
                    disabled={isScopeLocked}
                    busy={saving}
                    submitLabel="Apply e-signature & save"
                    onApplySignature={(sig: SignatureDraftResult) =>
                      persistDocument({
                        signatureAction: 'sign',
                        signatureDataUrl: sig.signatureDataUrl,
                        signedByName: sig.signedByName,
                        signedByRole: sig.signedByRole,
                      })
                    }
                    onClearExisting={
                      doc.signedAt && !isScopeLocked
                        ? () => persistDocument({ signatureAction: 'clear' })
                        : undefined
                    }
                  />
                </div>
              </div>

              <div className="border-t border-[var(--t-hairline)] pt-5">
                <h2 className="text-[15px] font-semibold text-[var(--t-text-strong)]">
                  Client approval &amp; scope lock
                </h2>
                {doc.clientSignedAt ? (
                  <div className="mt-3 rounded-[12px] border border-[var(--t-success)]/35 bg-[var(--t-success-bg)] p-4 text-[13px] text-[var(--t-on-success-bg)]">
                    Signed and locked by{' '}
                    <strong>{doc.clientSignedByName || project.clientName}</strong>{' '}
                    on {new Date(doc.clientSignedAt).toLocaleDateString()}.
                  </div>
                ) : doc.clientApprovalToken ? (
                  <div className="mt-3 space-y-3 rounded-[12px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4">
                    <p className="text-[13px] text-[var(--t-text-secondary)]">
                      Client approval link is active. Share this link with{' '}
                      <strong>{project.clientName}</strong> so they can review,
                      sign, and lock scope.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void copyClientUrl(doc.clientApprovalToken!)
                        }
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)]"
                      >
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span>{copiedLink ? 'Copied URL' : 'Copy sign-off URL'}</span>
                      </button>
                      <a
                        href={`/q/${doc.clientApprovalToken}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] bg-[var(--t-primary)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-on-primary)]"
                      >
                        <span>Open client view</span>
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 rounded-[12px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4">
                    <p className="text-[13px] text-[var(--t-text-secondary)]">
                      Generate a one-time client approval link for{' '}
                      <strong>{project.clientName}</strong>.
                    </p>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persistDocument({
                          publishApprovalLink: true,
                          signatureAction: 'keep',
                        })
                      }
                      className="mt-3 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[8px] bg-[var(--t-primary)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--t-on-primary)]"
                    >
                      <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>Generate client sign-off link</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Right: Sticky Live Paper Sheet Preview */}
        <aside className="lg:sticky lg:top-24 lg:col-span-7">
          <div className="overflow-hidden rounded-[16px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] shadow-[var(--t-shadow-card)] dark:bg-[#0c1012]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-5 py-3 text-[12.5px] text-[var(--t-text-muted)]">
              <span className="font-medium text-[var(--t-text-strong)]">
                Live PDF sheet preview
              </span>
              <span>Updates automatically while editing</span>
            </div>

            <div className="p-4 sm:p-7">
              <DocumentPaperSheet
                docType={docType}
                title={title || doc.title}
                subtitle={subtitle || null}
                projectTitle={project.title}
                clientName={project.clientName}
                sections={liveSections}
                deliverables={liveDeliverables}
                milestones={liveMilestones}
                disclaimer={disclaimer || null}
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
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
