'use client';

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eraser,
  Eye,
  FileText,
  Loader2,
  PenTool,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { DocumentSection } from '@/db/schema';
import type { RoomDocument } from '@/components/project/types';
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
  signatureAction: 'keep' | 'sign' | 'clear';
  signatureDataUrl?: string | null;
  signedByName?: string | null;
  signedByRole?: string | null;
}

interface DocumentEditorModalProps {
  doc: RoomDocument | null;
  projectTitle: string;
  clientName: string;
  initialMode?: DocumentModalMode;
  onClose: () => void;
  onSaveDocument: (
    payload: SaveDocumentPayload,
  ) => Promise<{ ok: boolean; error?: string; updatedDoc?: RoomDocument }>;
}

const subscribeNoop = () => () => {};

function renderTypedSignaturePng(name: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111827';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 44px Georgia, "Times New Roman", serif';
  ctx.fillText(name.trim().slice(0, 36), 16, 66);
  return canvas.toDataURL('image/png');
}

function DocumentEditorDrawerInner({
  doc,
  projectTitle,
  clientName,
  initialMode = 'preview',
  onClose,
  onSaveDocument,
}: Omit<DocumentEditorModalProps, 'doc'> & { doc: RoomDocument }) {
  const [mode, setMode] = useState<DocumentModalMode>(initialMode);
  const [docType, setDocType] = useState<RoomDocument['docType']>(doc.docType);
  const [title, setTitle] = useState(doc.title);
  const [subtitle, setSubtitle] = useState(doc.subtitle ?? '');
  const [disclaimer, setDisclaimer] = useState(doc.disclaimer ?? '');
  const [sections, setSections] = useState<DocumentSection[]>(() =>
    doc.sectionsJson.map((s) => ({
      heading: s.heading,
      body: s.body,
      bullets: s.bullets ? [...s.bullets] : [],
    })),
  );

  // E-Sign state
  const [signMethod, setSignMethod] = useState<'draw' | 'type'>('draw');
  const [signerName, setSignerName] = useState(doc.signedByName ?? '');
  const [signerRole, setSignerRole] = useState(
    doc.signedByRole ?? 'Freelancer',
  );
  const [typedPreviewText, setTypedPreviewText] = useState(
    doc.signedByName ?? '',
  );
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const [saving, setSaving] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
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

  function updateSection(index: number, patch: Partial<DocumentSection>) {
    setSections((prev) =>
      prev.map((sec, idx) => (idx === index ? { ...sec, ...patch } : sec)),
    );
  }

  function moveSection(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= sections.length) return;
    setSections((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function addSection() {
    setSections((prev) => [
      ...prev,
      { heading: 'New Section', body: 'Describe scope or terms here.', bullets: [] },
    ]);
  }

  function removeSection(index: number) {
    if (sections.length <= 1) return;
    setSections((prev) => prev.filter((_, idx) => idx !== index));
  }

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

  // Canvas drawing handlers
  function getCanvasCoords(e: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = getCanvasCoords(e);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasDrawnStroke) setHasDrawnStroke(true);
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
  }

  function clearCanvasPad() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStroke(false);
  }

  async function handleSaveFields() {
    setError(null);
    setStatusNotice(null);

    if (title.trim().length < 2) {
      setError('Document title must be at least 2 characters.');
      return;
    }
    const cleanSections = getNormalizedSections();
    if (!cleanSections) {
      setError('Keep at least one section with both a heading and body text.');
      return;
    }

    setSaving(true);
    const res = await onSaveDocument({
      docId: doc.id,
      docType,
      title: title.trim(),
      subtitle: subtitle.trim() || null,
      disclaimer: disclaimer.trim() || null,
      sections: cleanSections,
      signatureAction: 'keep',
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || 'Could not save document changes.');
      return;
    }
    setStatusNotice('Document saved & HMAC integrity seal updated.');
    setMode('preview');
  }

  async function handleApplySignature() {
    setError(null);
    setStatusNotice(null);

    const cleanName = signerName.trim();
    if (cleanName.length < 2) {
      setError('Enter your full name to sign this document.');
      return;
    }

    let sigDataUrl = '';
    if (signMethod === 'draw') {
      if (!hasDrawnStroke || !canvasRef.current) {
        setError('Draw your signature inside the pad or switch to Type mode.');
        return;
      }
      sigDataUrl = canvasRef.current.toDataURL('image/png');
    } else {
      const typed = (typedPreviewText || cleanName).trim();
      if (typed.length < 2) {
        setError('Type a signature name first.');
        return;
      }
      sigDataUrl = renderTypedSignaturePng(typed);
    }

    const cleanSections = getNormalizedSections();
    if (!cleanSections) {
      setError('Document must have at least one valid section before signing.');
      return;
    }

    setSaving(true);
    const res = await onSaveDocument({
      docId: doc.id,
      docType,
      title: title.trim() || doc.title,
      subtitle: subtitle.trim() || null,
      disclaimer: disclaimer.trim() || null,
      sections: cleanSections,
      signatureAction: 'sign',
      signatureDataUrl: sigDataUrl,
      signedByName: cleanName,
      signedByRole: signerRole.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || 'Could not apply signature.');
      return;
    }
    setStatusNotice('Document e-signed & sealed. Ready for PDF export.');
    setMode('preview');
  }

  async function handleClearStoredSignature() {
    const cleanSections = getNormalizedSections();
    if (!cleanSections) return;
    setError(null);
    setSaving(true);
    const res = await onSaveDocument({
      docId: doc.id,
      docType,
      title: title.trim() || doc.title,
      subtitle: subtitle.trim() || null,
      disclaimer: disclaimer.trim() || null,
      sections: cleanSections,
      signatureAction: 'clear',
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Could not remove signature.');
      return;
    }
    setStatusNotice('Signature removed.');
  }

  async function handleCopyText() {
    const lines = [
      doc.title,
      doc.subtitle ?? '',
      '',
      ...doc.sectionsJson.flatMap((s, idx) => [
        `${idx + 1}. ${s.heading}`,
        s.body,
        ...(s.bullets ?? []).map((b) => `- ${b}`),
        '',
      ]),
      doc.signedByName
        ? `Signed by: ${doc.signedByName}${doc.signedByRole ? ` (${doc.signedByRole})` : ''}`
        : '',
      doc.disclaimer ?? '',
    ]
      .filter(Boolean)
      .join('\n');

    await navigator.clipboard.writeText(lines).catch(() => undefined);
    setCopiedText(true);
    window.setTimeout(() => setCopiedText(false), 2000);
  }

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex justify-end bg-black/55 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-editor-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="animate-drawer-in subtle-scrollbar flex h-full w-full max-w-3xl flex-col justify-between overflow-y-auto border-l border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 text-[var(--t-text)] shadow-2xl sm:p-8">
        <div>
          {/* Top Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[var(--t-hairline)] pb-5">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--t-accent-soft)] text-[var(--t-accent)]">
                <FileText className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="home-font-mono text-[12px] font-medium text-[var(--t-accent)]">
                    {doc.docType === 'agreement'
                      ? 'Project Scope Agreement'
                      : doc.docType === 'proposal'
                        ? 'Client Proposal'
                        : 'Scope Summary'}
                  </span>
                  {doc.signedAt && (
                    <span className="home-font-mono inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      E-Signed
                    </span>
                  )}
                </div>
                <h3
                  id="doc-editor-drawer-title"
                  className="home-font-display mt-0.5 truncate text-xl font-semibold tracking-tight text-[var(--t-text-strong)] sm:text-2xl"
                >
                  {mode === 'preview' ? doc.title : title || doc.title}
                </h3>
                {(mode === 'preview' ? doc.subtitle : subtitle) && (
                  <p className="mt-0.5 truncate text-[13.5px] text-muted">
                    {mode === 'preview' ? doc.subtitle : subtitle}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close document editor"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:text-[var(--text-main)] disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Drawer Mode Switcher */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Document workspace modes"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'preview'}
                onClick={() => {
                  setError(null);
                  setMode('preview');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  mode === 'preview'
                    ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                    : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'edit'}
                onClick={() => {
                  setError(null);
                  setStatusNotice(null);
                  setMode('edit');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  mode === 'edit'
                    ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                    : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                }`}
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit Fields</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'sign'}
                onClick={() => {
                  setError(null);
                  setStatusNotice(null);
                  setMode('sign');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  mode === 'sign'
                    ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                    : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{doc.signedAt ? 'Manage Signature' : 'E-Sign'}</span>
              </button>
            </div>

            {statusNotice && (
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {statusNotice}
              </span>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-[13px] font-medium text-rose-600 dark:text-rose-400"
            >
              {error}
            </div>
          )}

          {/* MODE 1: PREVIEW */}
          {mode === 'preview' && (
            <div>
              {(isTampered || isUnsealed) && (
                <div
                  className={`mt-5 flex items-start gap-2.5 rounded-2xl border p-3.5 text-[13px] ${
                    isTampered
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <p>
                    {isTampered
                      ? 'Integrity verification failed for this stored document. Save edits below or regenerate before exporting.'
                      : 'This document record lacks a verified integrity seal. Save changes in Edit Fields to seal before exporting.'}
                  </p>
                </div>
              )}

              <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 sm:grid-cols-2">
                <div>
                  <p className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
                    Client
                  </p>
                  <p className="mt-0.5 text-[14px] font-medium text-[var(--t-text-strong)]">
                    {clientName}
                  </p>
                </div>
                <div>
                  <p className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
                    Project
                  </p>
                  <p className="mt-0.5 text-[14px] font-medium text-[var(--t-text-strong)]">
                    {projectTitle}
                  </p>
                </div>
              </div>

              <div className="mt-6 space-y-6">
                {doc.sectionsJson.map((sec, idx) => (
                  <section key={`${sec.heading}-${idx}`} className="space-y-2">
                    <h4 className="text-[16px] font-semibold tracking-tight text-[var(--t-text-strong)]">
                      {idx + 1}. {sec.heading}
                    </h4>
                    <p className="text-[14.5px] leading-relaxed text-[var(--t-text-secondary)]">
                      {sec.body}
                    </p>
                    {sec.bullets && sec.bullets.length > 0 && (
                      <ul className="list-disc space-y-1.5 pl-5 text-[14px] text-[var(--t-text-secondary)] marker:text-indigo-500">
                        {sec.bullets.map((bullet, bIdx) => (
                          <li key={`${bIdx}-${bullet}`}>{bullet}</li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>

              {(doc.docType === 'agreement' || doc.signedAt) && (
                <div className="mt-8 grid grid-cols-1 gap-6 border-t border-[var(--border-subtle)] pt-6 sm:grid-cols-2">
                  <div>
                    <div className="h-14 border-b border-[var(--border-subtle)]" />
                    <p className="mt-2 text-[12px] text-muted">
                      {clientName} &middot; Signature &amp; Date
                    </p>
                  </div>

                  <div>
                    <div className="flex h-14 items-end border-b border-[var(--border-subtle)] pb-1">
                      {doc.signatureDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={doc.signatureDataUrl}
                          alt={`Signature of ${doc.signedByName ?? 'Freelancer'}`}
                          className="max-h-12 max-w-[200px] rounded bg-white/95 px-2 py-0.5 object-contain"
                        />
                      ) : null}
                    </div>
                    {doc.signedByName ? (
                      <p className="mt-2 text-[12px] font-medium text-[var(--t-text-strong)]">
                        {doc.signedByName}
                        {doc.signedByRole ? ` (${doc.signedByRole})` : ''}
                        {doc.signedAt
                          ? ` · E-signed ${new Date(doc.signedAt).toLocaleDateString()}`
                          : ''}
                      </p>
                    ) : (
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-[12px] text-muted">
                          Freelancer &middot; Signature &amp; Date
                        </span>
                        <button
                          type="button"
                          onClick={() => setMode('sign')}
                          className="home-font-mono cursor-pointer text-[11.5px] font-semibold text-[var(--t-accent)] hover:underline"
                        >
                          Sign now
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <p className="mt-6 text-[12px] italic text-muted">
                {doc.disclaimer ||
                  'Draft prepared with BriefReady — please review all scope, payment, and legal terms before signing.'}
              </p>
            </div>
          )}

          {/* MODE 2: VISUAL FIELD-BY-FIELD EDITOR */}
          {mode === 'edit' && (
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-[11.5px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]">
                    Document Type
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'agreement', label: 'Scope Agreement' },
                        { id: 'proposal', label: 'Client Proposal' },
                        { id: 'scope_summary', label: 'Scope Summary' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDocType(opt.id)}
                        className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                          docType === opt.id
                            ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                            : 'border border-[var(--t-hairline)] bg-[var(--t-surface-card)] text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="doc-edit-title"
                    className="mb-1 block text-[11.5px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                  >
                    Title
                  </label>
                  <input
                    id="doc-edit-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="doc-edit-subtitle"
                    className="mb-1 block text-[11.5px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                  >
                    Subtitle
                  </label>
                  <input
                    id="doc-edit-subtitle"
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="Optional subtitle or milestone summary"
                    className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="home-font-mono text-[12px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]">
                    Document Sections ({sections.length})
                  </h4>
                  <button
                    type="button"
                    onClick={addSection}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-strong)] hover:border-[var(--t-accent)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Section</span>
                  </button>
                </div>

                {sections.map((sec, sIdx) => (
                  <div
                    key={sIdx}
                    className="space-y-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="home-font-mono text-[11.5px] font-semibold text-[var(--t-accent)]">
                        Section {sIdx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={sIdx === 0}
                          onClick={() => moveSection(sIdx, -1)}
                          aria-label="Move section up"
                          className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-[var(--t-surface-card)] hover:text-[var(--t-text-strong)] disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={sIdx === sections.length - 1}
                          onClick={() => moveSection(sIdx, 1)}
                          aria-label="Move section down"
                          className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-[var(--t-surface-card)] hover:text-[var(--t-text-strong)] disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={sections.length <= 1}
                          onClick={() => removeSection(sIdx)}
                          aria-label="Remove section"
                          className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-35"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      aria-label={`Section ${sIdx + 1} heading`}
                      value={sec.heading}
                      onChange={(e) =>
                        updateSection(sIdx, { heading: e.target.value })
                      }
                      placeholder="Section heading"
                      className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-2 text-[14px] font-medium text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                    />

                    <textarea
                      rows={3}
                      aria-label={`Section ${sIdx + 1} body`}
                      value={sec.body}
                      onChange={(e) =>
                        updateSection(sIdx, { body: e.target.value })
                      }
                      placeholder="Clause or section details"
                      className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-card)] p-3 text-[13.5px] leading-relaxed text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                    />

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11.5px] font-medium text-[var(--t-text-muted)]">
                          Bullet Points
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateSection(sIdx, {
                              bullets: [...(sec.bullets ?? []), 'New deliverable'],
                            })
                          }
                          className="home-font-mono cursor-pointer text-[11px] font-semibold text-[var(--t-accent)] hover:underline"
                        >
                          + Add bullet
                        </button>
                      </div>
                      {(sec.bullets ?? []).map((bullet, bIdx) => (
                        <div key={bIdx} className="flex items-center gap-2">
                          <input
                            type="text"
                            aria-label={`Section ${sIdx + 1} bullet ${bIdx + 1}`}
                            value={bullet}
                            onChange={(e) => {
                              const nextBullets = [...(sec.bullets ?? [])];
                              nextBullets[bIdx] = e.target.value;
                              updateSection(sIdx, { bullets: nextBullets });
                            }}
                            className="flex-1 rounded-lg border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[13px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextBullets = (sec.bullets ?? []).filter(
                                (_, idx) => idx !== bIdx,
                              );
                              updateSection(sIdx, { bullets: nextBullets });
                            }}
                            aria-label="Delete bullet"
                            className="cursor-pointer rounded-lg p-1.5 text-muted hover:text-rose-500"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label
                  htmlFor="doc-edit-disclaimer"
                  className="mb-1 block text-[11.5px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                >
                  Footer Disclaimer
                </label>
                <input
                  id="doc-edit-disclaimer"
                  type="text"
                  value={disclaimer}
                  onChange={(e) => setDisclaimer(e.target.value)}
                  placeholder="Optional legal or scope disclaimer"
                  className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2 text-[13.5px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* MODE 3: BROWSER E-SIGNING */}
          {mode === 'sign' && (
            <div className="mt-5 space-y-5">
              {doc.signatureDataUrl && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-4">
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={doc.signatureDataUrl}
                      alt="Current saved signature"
                      className="h-11 rounded-lg border border-black/10 bg-white px-2.5 py-1 object-contain"
                    />
                    <div className="text-[13px]">
                      <p className="font-semibold text-[var(--t-text-strong)]">
                        Signed by {doc.signedByName}
                      </p>
                      <p className="text-[12px] text-[var(--t-text-muted)]">
                        {doc.signedByRole ? `${doc.signedByRole} · ` : ''}
                        {doc.signedAt
                          ? new Date(doc.signedAt).toLocaleString()
                          : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleClearStoredSignature()}
                    className="cursor-pointer rounded-xl border border-rose-500/30 px-3 py-1.5 text-[12px] font-medium text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400"
                  >
                    Remove Signature
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="doc-signer-name"
                    className="mb-1.5 block text-[11.5px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                  >
                    Signer Full Name
                  </label>
                  <input
                    id="doc-signer-name"
                    type="text"
                    value={signerName}
                    onChange={(e) => {
                      setSignerName(e.target.value);
                      if (!typedPreviewText || typedPreviewText === signerName) {
                        setTypedPreviewText(e.target.value);
                      }
                    }}
                    placeholder="Your full name"
                    className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2.5 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="doc-signer-role"
                    className="mb-1.5 block text-[11.5px] font-semibold uppercase tracking-wider text-[var(--t-text-muted)]"
                  >
                    Role / Title
                  </label>
                  <input
                    id="doc-signer-role"
                    type="text"
                    value={signerRole}
                    onChange={(e) => setSignerRole(e.target.value)}
                    placeholder="Freelancer / Agency Lead"
                    className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-3.5 py-2.5 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-1">
                    <button
                      type="button"
                      onClick={() => setSignMethod('draw')}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1 text-[12.5px] font-medium transition-colors ${
                        signMethod === 'draw'
                          ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                          : 'text-[var(--t-text-secondary)]'
                      }`}
                    >
                      <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Draw</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSignMethod('type')}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1 text-[12.5px] font-medium transition-colors ${
                        signMethod === 'type'
                          ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                          : 'text-[var(--t-text-secondary)]'
                      }`}
                    >
                      <Type className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Type</span>
                    </button>
                  </div>

                  {signMethod === 'draw' && (
                    <button
                      type="button"
                      onClick={clearCanvasPad}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-3 py-1 text-[12px] font-medium text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]"
                    >
                      <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear Pad</span>
                    </button>
                  )}
                </div>

                {signMethod === 'draw' ? (
                  <div>
                    <canvas
                      ref={canvasRef}
                      width={520}
                      height={150}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      className="h-36 w-full touch-none cursor-crosshair rounded-xl border border-dashed border-[var(--t-control-border)] bg-white"
                    />
                    <p className="mt-1.5 text-[12px] text-[var(--t-text-muted)]">
                      Draw your signature above with mouse, trackpad, or touch.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      aria-label="Typed signature text"
                      value={typedPreviewText}
                      onChange={(e) => setTypedPreviewText(e.target.value)}
                      placeholder="Type your signature"
                      className="w-full rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
                    />
                    <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-[var(--t-control-border)] bg-white px-4">
                      <span className="font-serif text-3xl italic text-[#111827]">
                        {(typedPreviewText || signerName || 'Your Signature').trim()}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] pt-5">
          {mode === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13px] font-medium transition hover:bg-[var(--bg-subtle)]"
              >
                {copiedText ? (
                  <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{copiedText ? 'Copied Text' : 'Copy Text'}</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('sign')}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--t-control-border)] bg-[var(--t-surface-low)] px-4 py-2 text-[13px] font-medium text-[var(--t-text-strong)] transition hover:border-[var(--t-accent)]"
              >
                <PenTool className="h-3.5 w-3.5 text-[var(--t-accent)]" aria-hidden="true" />
                <span>{doc.signedAt ? 'Re-Sign' : 'E-Sign'}</span>
              </button>

              <button
                type="button"
                disabled={isExportBlocked}
                onClick={() => {
                  if (isExportBlocked) return;
                  downloadProjectDocumentPdf({
                    docType: doc.docType,
                    title: doc.title,
                    subtitle: doc.subtitle,
                    projectTitle,
                    clientName,
                    sections: doc.sectionsJson,
                    disclaimer: doc.disclaimer,
                    signature:
                      doc.signatureDataUrl && doc.signedByName
                        ? {
                            dataUrl: doc.signatureDataUrl,
                            signedByName: doc.signedByName,
                            signedByRole: doc.signedByRole,
                            signedAtIso: doc.signedAt,
                          }
                        : null,
                  });
                }}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-[#0b0b0f]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isExportBlocked ? 'Export Blocked' : 'Download PDF'}
                </span>
              </button>
            </>
          )}

          {mode === 'edit' && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => setMode('preview')}
                className="inline-flex min-h-10 cursor-pointer items-center rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13px] font-medium transition hover:bg-[var(--bg-subtle)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveFields()}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--t-primary)] px-5 py-2 text-[13.5px] font-semibold text-[var(--t-on-primary)] transition hover:bg-[var(--t-primary-hover)] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{saving ? 'Saving & Sealing…' : 'Save & Seal Changes'}</span>
              </button>
            </>
          )}

          {mode === 'sign' && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => setMode('preview')}
                className="inline-flex min-h-10 cursor-pointer items-center rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13px] font-medium transition hover:bg-[var(--bg-subtle)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleApplySignature()}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--t-primary)] px-5 py-2 text-[13.5px] font-semibold text-[var(--t-on-primary)] transition hover:bg-[var(--t-primary-hover)] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <PenTool className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{saving ? 'Applying Signature…' : 'Apply E-Signature & Save'}</span>
              </button>
            </>
          )}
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
    <DocumentEditorDrawerInner
      key={`${props.doc.id}-${props.initialMode ?? 'preview'}-${props.doc.signedAt ?? 'unsigned'}`}
      doc={props.doc}
      projectTitle={props.projectTitle}
      clientName={props.clientName}
      initialMode={props.initialMode}
      onClose={props.onClose}
      onSaveDocument={props.onSaveDocument}
    />
  );
}
