'use client';

import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Layers,
  Mail,
  MessageSquare,
} from 'lucide-react';
import { useState } from 'react';
import type { CopilotArtifact } from '@/components/project/types';
import { downloadProjectDocumentPdf } from '@/lib/pdf/export-document-pdf';
import { isDocumentExportAllowed } from '@/lib/security/integrity-views';

interface ArtifactCardProps {
  artifact: CopilotArtifact;
  projectTitle: string;
  clientName: string;
  integrityStatus?: 'verified' | 'tampered' | 'unsealed';
  onPreviewDocument: (
    doc: Extract<CopilotArtifact, { type: 'document_pdf' }>,
  ) => void;
}

export function ArtifactCard({
  artifact,
  projectTitle,
  clientName,
  integrityStatus,
  onPreviewDocument,
}: ArtifactCardProps) {
  const [copied, setCopied] = useState(false);
  const [editingMsg, setEditingMsg] = useState(false);
  const [editedSubject, setEditedSubject] = useState(
    artifact.type === 'client_message' ? artifact.subject ?? '' : '',
  );
  const [editedBody, setEditedBody] = useState(
    artifact.type === 'client_message' ? artifact.body : '',
  );

  if (artifact.type === 'client_message') {
    const fullCopyText = editedSubject.trim()
      ? `Subject: ${editedSubject.trim()}\n\n${editedBody}`
      : editedBody;

    const handleCopy = async () => {
      await navigator.clipboard.writeText(fullCopyText).catch(() => undefined);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    };

    const mailHref = `mailto:?subject=${encodeURIComponent(editedSubject || `${projectTitle} — Next Steps`)}&body=${encodeURIComponent(editedBody)}`;

    return (
      <div className="mt-3 overflow-hidden rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
              {artifact.channel === 'email' ? (
                <Mail className="h-4 w-4" aria-hidden="true" />
              ) : (
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div>
              <p className="text-[13.5px] font-semibold">{artifact.title}</p>
              <p className="text-[11.5px] text-muted">
                {artifact.channel === 'email'
                  ? 'Email draft'
                  : artifact.channel === 'whatsapp'
                    ? 'WhatsApp draft'
                    : 'Client message'}{' '}
                &middot; {artifact.tone} tone
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingMsg((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[12px] font-medium text-muted transition hover:text-[var(--text-main)] cursor-pointer"
            >
              <Edit3 className="h-3 w-3" aria-hidden="true" />
              <span>{editingMsg ? 'Done' : 'Edit'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Message</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-3 p-4 sm:p-5">
          {editingMsg ? (
            <>
              {(artifact.channel === 'email' || editedSubject) && (
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-muted">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={editedSubject}
                    onChange={(e) => setEditedSubject(e.target.value)}
                    className="bg-subtle w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[13.5px] font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
              )}
              <textarea
                rows={6}
                value={editedBody}
                onChange={(e) => setEditedBody(e.target.value)}
                className="bg-subtle w-full rounded-xl border border-[var(--border-subtle)] p-3 text-[13.5px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </>
          ) : (
            <>
              {editedSubject.trim() && (
                <p className="border-b border-[var(--border-subtle)] pb-2.5 text-[13.5px]">
                  <span className="font-medium text-muted">Subject: </span>
                  <span className="font-semibold">{editedSubject}</span>
                </p>
              )}
              <p className="text-[14px] leading-relaxed whitespace-pre-wrap">
                {editedBody}
              </p>
              {artifact.channel === 'email' && (
                <div className="pt-1">
                  <a
                    href={mailHref}
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-indigo-500 hover:underline"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open in default email app</span>
                  </a>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  if (artifact.type === 'document_pdf') {
    const isTampered = integrityStatus === 'tampered';
    const isUnsealed = integrityStatus === 'unsealed';
    const isExportBlocked = !isDocumentExportAllowed(integrityStatus);
    const typeLabel =
      artifact.docType === 'agreement'
        ? 'Scope Agreement PDF'
        : artifact.docType === 'proposal'
          ? 'Client Proposal PDF'
          : 'Scope Summary PDF';

    return (
      <div className="mt-3 overflow-hidden rounded-[22px] border border-indigo-500/30 bg-[var(--bg-card)] shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-500">
                  {typeLabel}
                </span>
                {isTampered && (
                  <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    Tamper Detected &mdash; Export Blocked
                  </span>
                )}
                {isUnsealed && (
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    Unsealed Record &mdash; Export Blocked
                  </span>
                )}
              </div>
              <h4 className="mt-0.5 text-[15.5px] font-semibold leading-snug">
                {artifact.title}
              </h4>
              {artifact.subtitle && (
                <p className="mt-0.5 text-[12.5px] text-muted">
                  {artifact.subtitle}
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {artifact.sections.slice(0, 4).map((sec, idx) => (
                  <span
                    key={sec.heading}
                    className="bg-subtle rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11.5px] text-muted"
                  >
                    {idx + 1}. {sec.heading}
                  </span>
                ))}
                {artifact.sections.length > 4 && (
                  <span className="text-[11.5px] text-muted">
                    +{artifact.sections.length - 4} more
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onPreviewDocument(artifact)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[12.5px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Preview</span>
            </button>

            <button
              type="button"
              disabled={isExportBlocked}
              onClick={() => {
                if (isExportBlocked) return;
                downloadProjectDocumentPdf({
                  docType: artifact.docType,
                  title: artifact.title,
                  subtitle: artifact.subtitle,
                  projectTitle,
                  clientName,
                  sections: artifact.sections,
                  disclaimer: artifact.disclaimer,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#18181b] px-4 py-2 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isExportBlocked ? 'Export Blocked' : 'Download PDF'}</span>
            </button>
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 px-4 py-2 text-[11.5px] text-muted sm:px-5">
          {artifact.disclaimer ||
            'Draft prepared with BriefReady — review scope and legal terms before signing.'}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 overflow-hidden rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500">
            <Layers className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h4 className="text-[14.5px] font-semibold">{artifact.title}</h4>
            <p className="text-[12.5px] text-muted">{artifact.summary}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-indigo-500/15 px-3 py-1 text-[12px] font-semibold text-indigo-600 dark:text-indigo-300">
            {artifact.totalHoursRange}
          </span>
          {artifact.suggestedBudgetRange && (
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">
              {artifact.suggestedBudgetRange}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {artifact.phases.map((phase) => (
          <div
            key={phase.phase}
            className="bg-subtle/60 rounded-2xl border border-[var(--border-subtle)] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13.5px] font-semibold">{phase.phase}</p>
              <span className="font-mono text-[11.5px] text-muted">
                {phase.hours}
              </span>
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[12.5px] text-muted">
              {phase.deliverables.map((del) => (
                <li key={del}>{del}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {artifact.warnings && artifact.warnings.length > 0 && (
        <div className="mt-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-[12.5px] text-amber-700 dark:text-amber-300">
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <ul className="space-y-0.5">
              {artifact.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
