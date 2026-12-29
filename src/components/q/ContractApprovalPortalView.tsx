'use client';

import {
  CheckCircle2,
  Clock,
  Download,
  Eraser,
  FileCheck2,
  Loader2,
  Lock,
  PenTool,
  ShieldCheck,
  Type,
} from 'lucide-react';
import {
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  PublicClarificationData,
  PublicContractDocument,
} from '@/lib/clarification/load-link';
import { renderTypedSignaturePng } from '@/lib/contracts/contract-helpers';
import { downloadProjectDocumentPdf } from '@/lib/pdf/export-document-pdf';
import { isDocumentExportAllowed } from '@/lib/security/integrity-views';

interface ContractApprovalPortalViewProps {
  state: 'active' | 'submitted' | 'expired';
  data: PublicClarificationData;
  contract: PublicContractDocument;
  onApproved: (updated: PublicClarificationData) => void;
  onExpired: () => void;
}

function formatUtcDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function ContractApprovalPortalView({
  state,
  data,
  contract,
  onApproved,
  onExpired,
}: ContractApprovalPortalViewProps) {
  const [selectedDeliverables, setSelectedDeliverables] = useState<Set<string>>(
    () =>
      new Set(
        contract.deliverables.filter((d) => d.included).map((d) => d.id),
      ),
  );
  const [signMethod, setSignMethod] = useState<'draw' | 'type'>('draw');
  const [signerName, setSignerName] = useState(
    contract.clientSignedByName ?? data.clientName,
  );
  const [typedText, setTypedText] = useState(
    contract.clientSignedByName ?? data.clientName,
  );
  const [consentChecked, setConsentChecked] = useState(false);
  const [clientNote, setClientNote] = useState(data.clientNote ?? '');
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const isLocked = state === 'submitted' || contract.isScopeLocked;
  const isVerifiedSeal = contract.integrityStatus === 'verified';
  const canExportPdf = isDocumentExportAllowed(contract.integrityStatus);

  function getCanvasCoords(e: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / Math.max(1, rect.width)),
      y: (e.clientY - rect.top) * (canvas.height / Math.max(1, rect.height)),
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

  function toggleDeliverable(id: string) {
    if (isLocked) return;
    setSelectedDeliverables((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleDownloadPdf() {
    if (!canExportPdf) return;
    downloadProjectDocumentPdf({
      docType: contract.docType,
      title: contract.title,
      subtitle: contract.subtitle,
      projectTitle: data.projectTitle,
      clientName: data.clientName,
      sections: contract.sections,
      deliverables: contract.deliverables,
      milestones: contract.milestones,
      disclaimer: contract.disclaimer,
      isScopeLocked: contract.isScopeLocked,
      signature:
        contract.signatureDataUrl && contract.signedByName
          ? {
              dataUrl: contract.signatureDataUrl,
              signedByName: contract.signedByName,
              signedByRole: contract.signedByRole,
              signedAtIso: contract.signedAtIso,
            }
          : null,
      clientSignature:
        contract.clientSignatureDataUrl && contract.clientSignedByName
          ? {
              dataUrl: contract.clientSignatureDataUrl,
              signedByName: contract.clientSignedByName,
              signedAtIso: contract.clientSignedAtIso,
            }
          : null,
    });
  }

  async function handleSubmitApproval(e: FormEvent) {
    e.preventDefault();
    if (submitting || isLocked || !isVerifiedSeal) return;

    const cleanName = signerName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Enter your full legal name before signing.');
      return;
    }

    if (!consentChecked) {
      setErrorMsg(
        'Please confirm that you agree to the deliverables and payment milestones.',
      );
      return;
    }

    let sigDataUrl = '';
    if (signMethod === 'draw') {
      if (!hasDrawnStroke || !canvasRef.current) {
        setErrorMsg('Draw your signature inside the pad or switch to Type mode.');
        return;
      }
      sigDataUrl = canvasRef.current.toDataURL('image/png');
    } else {
      const typed = (typedText || cleanName).trim();
      if (typed.length < 2) {
        setErrorMsg('Enter your typed signature.');
        return;
      }
      sigDataUrl = renderTypedSignaturePng(typed);
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/q/${encodeURIComponent(data.token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'approve_contract',
          clientSignedByName: cleanName,
          clientSignatureDataUrl: sigDataUrl,
          acceptedDeliverableIds: [...selectedDeliverables],
          consentConfirmed: true,
          clientNote: clientNote.trim() || undefined,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        error?: string;
        link?: PublicClarificationData | null;
      } | null;

      if (!res.ok) {
        if (res.status === 410) {
          onExpired();
        }
        setErrorMsg(
          json?.error ?? 'Could not record your signature. Please retry.',
        );
        return;
      }

      if (json?.link) {
        onApproved(json.link);
      }
    } catch {
      setErrorMsg('Network error while locking scope. Please retry.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="animate-fade-in space-y-5">
      {/* Header / Confirmation Banner */}
      <section
        className={`bento-card rounded-[28px] p-6 sm:p-8 ${
          isLocked ? 'border-emerald-500/35' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {isLocked ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 font-mono text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Signed &amp; Scope Locked
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/12 px-3 py-1 font-mono text-[11.5px] font-semibold text-indigo-600 dark:text-indigo-400">
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                Scope Contract Review
              </span>
            )}
            <span className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] font-medium text-muted">
              For {data.clientName}
            </span>
            {!isLocked && formatUtcDate(data.expiresAtIso) && (
              <span className="bg-subtle inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] text-muted">
                <Clock className="h-3 w-3" aria-hidden="true" />
                <span>Valid until {formatUtcDate(data.expiresAtIso)}</span>
              </span>
            )}
          </div>

          {isLocked && (
            <button
              type="button"
              disabled={!canExportPdf}
              onClick={handleDownloadPdf}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-[#0b0b0f]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Signed PDF</span>
            </button>
          )}
        </div>

        <h1 className="mt-4 text-[24px] font-semibold tracking-tight sm:text-[30px]">
          {contract.title}
        </h1>
        <p className="mt-1 text-[14px] text-muted">
          Prepared by{' '}
          <strong className="font-medium text-[var(--text-main)]">
            {data.freelancerName}
          </strong>{' '}
          for{' '}
          <strong className="font-medium text-[var(--text-main)]">
            {data.projectTitle}
          </strong>
          {contract.subtitle ? ` · ${contract.subtitle}` : ''}
        </p>

        {!isVerifiedSeal && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-[13.5px] font-medium text-rose-600 dark:text-rose-300"
          >
            This document could not be verified. Signing and PDF download are disabled—please ask {data.freelancerName} to resend a fresh approval link.
          </div>
        )}

        <div className="bg-subtle/75 mt-5 rounded-[20px] border border-[var(--border-subtle)] p-4 sm:p-5">
          <p className="text-[14.5px] leading-relaxed text-[var(--text-main)]">
            {data.introMessage}
          </p>
        </div>
      </section>

      {/* Deliverables & Milestones */}
      <form onSubmit={handleSubmitApproval} className="space-y-5">
        {contract.deliverables.length > 0 && (
          <section className="bento-card rounded-[28px] p-6 sm:p-7">
            <h2 className="text-[17px] font-semibold tracking-tight">
              Agreed Deliverables ({selectedDeliverables.size} of{' '}
              {contract.deliverables.length})
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              {isLocked
                ? 'Confirmed deliverables sealed in this agreement.'
                : 'Review each deliverable included in your scope before signing.'}
            </p>
            <ul className="mt-4 space-y-2.5">
              {contract.deliverables.map((del) => {
                const isExcluded = !del.included;
                const checked = del.included && selectedDeliverables.has(del.id);
                const disabled = isLocked || isExcluded || !isVerifiedSeal;
                return (
                  <li key={del.id}>
                    <label
                      className={`flex items-start gap-3 rounded-2xl border p-3.5 text-[14px] transition ${
                        disabled ? 'cursor-default opacity-75' : 'cursor-pointer'
                      } ${
                        checked
                          ? 'border-emerald-500/35 bg-emerald-500/5'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 text-muted'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => {
                          if (!isExcluded) toggleDeliverable(del.id);
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                      />
                      <span className="leading-relaxed">
                        {del.title}
                        {isExcluded && (
                          <span className="ml-2 font-mono text-[11px] uppercase tracking-wider text-muted">
                            (Excluded)
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {contract.milestones.length > 0 && (
          <section className="bento-card overflow-hidden rounded-[28px]">
            <div className="border-b border-[var(--border-subtle)] p-6 sm:px-7">
              <h2 className="text-[17px] font-semibold tracking-tight">
                Payment Milestones
              </h2>
              <p className="mt-1 text-[13px] text-muted">
                Milestone amounts and trigger dates locked upon agreement.
              </p>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {contract.milestones.map((ms) => (
                <div
                  key={ms.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-7"
                >
                  <div>
                    <p className="text-[14.5px] font-semibold">{ms.title}</p>
                    <p className="text-[13px] text-muted">{ms.dueTrigger}</p>
                  </div>
                  <span className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5 font-mono text-[13.5px] font-semibold">
                    {ms.amountLabel}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Agreement Terms & Clauses */}
        <section className="bento-card rounded-[28px] p-6 sm:p-7 space-y-5">
          <h2 className="text-[17px] font-semibold tracking-tight">
            Terms &amp; Scope Clauses
          </h2>
          <div className="space-y-4">
            {contract.sections.map((sec, idx) => (
              <div
                key={`${sec.heading}-${idx}`}
                className="border-b border-[var(--border-subtle)] pb-4 last:border-b-0 last:pb-0"
              >
                <h3 className="text-[15px] font-semibold">
                  {idx + 1}. {sec.heading}
                </h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
                  {sec.body}
                </p>
                {sec.bullets && sec.bullets.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] text-muted">
                    {sec.bullets.map((b, bIdx) => (
                      <li key={`${bIdx}-${b}`}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          {contract.signatureDataUrl && contract.signedByName && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Freelancer Counter-Signature on File
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={contract.signatureDataUrl}
                  alt={`Signature of ${contract.signedByName}`}
                  className="h-11 rounded-lg border border-black/10 bg-white px-2.5 py-1 object-contain"
                />
                <div className="text-[13px]">
                  <p className="font-semibold">
                    {contract.signedByName}
                    {contract.signedByRole ? ` (${contract.signedByRole})` : ''}
                  </p>
                  {formatUtcDate(contract.signedAtIso) && (
                    <p className="text-[12px] text-muted">
                      E-signed {formatUtcDate(contract.signedAtIso)}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Client Signature Section or Locked Confirmation */}
        {isLocked ? (
          <section className="bento-card rounded-[28px] border-emerald-500/35 p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[17px] font-semibold">
                    Signed &amp; Locked by {contract.clientSignedByName}
                  </h2>
                  <p className="text-[13px] text-muted">
                    {formatUtcDate(contract.clientSignedAtIso)
                      ? `Sealed on ${formatUtcDate(contract.clientSignedAtIso)}`
                      : 'Contract verified and locked'}
                  </p>
                </div>
              </div>

              {contract.clientSignatureDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={contract.clientSignatureDataUrl}
                  alt={`Client signature of ${contract.clientSignedByName ?? data.clientName}`}
                  className="h-12 rounded-xl border border-black/10 bg-white px-3 py-1 object-contain"
                />
              )}
            </div>
          </section>
        ) : (
          <>
            <section className="bento-card rounded-[28px] p-6 sm:p-7 space-y-4">
              <h2 className="text-[17px] font-semibold tracking-tight">
                Sign &amp; Lock Scope Agreement
              </h2>

              <div>
                <label
                  htmlFor="client-legal-name"
                  className="block text-[13px] font-medium text-muted"
                >
                  Your Full Legal Name
                </label>
                <input
                  id="client-legal-name"
                  type="text"
                  required
                  value={signerName}
                  onChange={(e) => {
                    setSignerName(e.target.value);
                    if (!typedText || typedText === signerName) {
                      setTypedText(e.target.value);
                    }
                  }}
                  placeholder="Enter your full name"
                  className="bg-subtle mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-[14.5px] focus:border-indigo-500/60 focus:outline-none"
                />
              </div>

              <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1">
                    <button
                      type="button"
                      onClick={() => setSignMethod('draw')}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1 text-[12.5px] font-medium ${
                        signMethod === 'draw'
                          ? 'bg-[#18181b] text-white dark:bg-white dark:text-[#0b0b0f]'
                          : 'text-muted'
                      }`}
                    >
                      <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Draw</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSignMethod('type')}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1 text-[12.5px] font-medium ${
                        signMethod === 'type'
                          ? 'bg-[#18181b] text-white dark:bg-white dark:text-[#0b0b0f]'
                          : 'text-muted'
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
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[12px] font-medium text-muted hover:text-[var(--text-main)]"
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
                      className="h-36 w-full touch-none cursor-crosshair rounded-xl border border-dashed border-[var(--border-subtle)] bg-white"
                    />
                    <p className="mt-1.5 text-[12px] text-muted">
                      Draw your signature above with mouse, trackpad, or touch.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      aria-label="Typed client signature"
                      value={typedText}
                      onChange={(e) => setTypedText(e.target.value)}
                      placeholder="Type your signature"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-[14px]"
                    />
                    <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-white px-4">
                      <span className="font-serif text-3xl italic text-[#111827]">
                        {(typedText || signerName || 'Your Signature').trim()}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="contract-client-note"
                  className="block text-[13px] font-medium text-muted"
                >
                  Optional Kickoff Note for {data.freelancerName}
                </label>
                <textarea
                  id="contract-client-note"
                  rows={2}
                  value={clientNote}
                  onChange={(e) => setClientNote(e.target.value)}
                  placeholder="Billing contact email, PO number, or kickoff notes..."
                  className="bg-subtle mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] p-3 text-[13.5px]"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-3.5 text-[13.5px]">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
                />
                <span>
                  I have reviewed the selected deliverables, payment milestones,
                  and terms above and authorize locking this scope contract.
                </span>
              </label>
            </section>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13.5px] font-medium text-rose-600 dark:text-rose-300"
              >
                {errorMsg}
              </div>
            )}

            <div className="bento-card flex flex-col items-stretch justify-between gap-4 rounded-[24px] p-5 sm:flex-row sm:items-center sm:p-6">
              <p className="text-[13px] leading-relaxed text-muted">
                Signing seals deliverables &amp; payment milestones with a
                verified timestamp for both parties.
              </p>
              <button
                type="submit"
                disabled={submitting || !isVerifiedSeal}
                className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#18181b] px-6 py-2.5 text-[14px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Signing &amp; Locking Scope&hellip;</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Sign &amp; Lock Scope</span>
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </form>
    </main>
  );
}
