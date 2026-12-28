'use client';

import type {
  ContractDeliverable,
  DocumentSection,
  PaymentMilestone,
} from '@/db/schema';

interface DocumentPaperSheetProps {
  docType: 'agreement' | 'proposal' | 'scope_summary';
  title: string;
  subtitle?: string | null;
  projectTitle: string;
  clientName: string;
  sections: DocumentSection[];
  deliverables?: ContractDeliverable[];
  milestones?: PaymentMilestone[];
  disclaimer?: string | null;
  isScopeLocked?: boolean;
  signature?: {
    dataUrl: string | null;
    signedByName: string | null;
    signedByRole?: string | null;
    signedAtIso?: string | null;
  } | null;
  clientSignature?: {
    dataUrl: string | null;
    signedByName: string | null;
    signedAtIso?: string | null;
  } | null;
}

function formatPaperDate(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return 'Pending';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function DocumentPaperSheet({
  docType,
  title,
  subtitle,
  projectTitle,
  clientName,
  sections,
  deliverables = [],
  milestones = [],
  disclaimer,
  isScopeLocked = false,
  signature,
  clientSignature,
}: DocumentPaperSheetProps) {
  const includedDeliverables = deliverables.filter((d) => d.included);
  const typeLabel =
    docType === 'agreement'
      ? isScopeLocked
        ? 'Locked scope agreement'
        : 'Project scope agreement'
      : docType === 'proposal'
        ? 'Client proposal'
        : 'Project scope summary';

  const showAcceptanceBlock =
    docType === 'agreement' ||
    Boolean(signature?.signedByName) ||
    Boolean(clientSignature?.signedByName);

  return (
    <article
      aria-label="Printable PDF sheet preview"
      className="mx-auto w-full max-w-[740px] rounded-[6px] border border-[#e3e5ea] bg-[#fcfbf8] px-7 py-8 text-[#111827] shadow-[0_18px_42px_-16px_rgba(9,20,38,0.22)] sm:px-12 sm:py-11 dark:border-white/10 dark:shadow-[0_22px_54px_-16px_rgba(0,0,0,0.7)]"
    >
      {/* Signature 4px indigo accent bar matching PDF export */}
      <div className="h-1 w-11 bg-[#4f46e5]" aria-hidden="true" />

      {/* Document Kind + Lock Status */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="home-font-mono text-[12px] font-medium text-[#4f46e5]">
          {typeLabel}
        </span>
        {isScopeLocked && (
          <span className="home-font-mono rounded-[4px] bg-[#dcfce7] px-2.5 py-0.5 text-[11px] font-medium text-[#15803d]">
            Scope locked
          </span>
        )}
      </div>

      {/* Title & Subtitle */}
      <h2 className="home-font-display mt-2.5 text-[22px] leading-[1.2] font-semibold tracking-[-0.02em] text-[#0b0f17] sm:text-[26px]">
        {title || 'Untitled Agreement'}
      </h2>
      {subtitle && (
        <p className="mt-1.5 text-[13.5px] leading-[1.45] text-[#5c6270]">
          {subtitle}
        </p>
      )}

      {/* 3-Column Metadata Summary Box */}
      <div className="mt-6 grid grid-cols-1 gap-4 rounded-[8px] border border-[#e5e7eb] bg-[#f4f5f8] px-4 py-3.5 sm:grid-cols-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-[#6b7280]">Client</div>
          <div className="mt-0.5 truncate text-[13.5px] font-medium text-[#111827]">
            {clientName || 'Client'}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-[#6b7280]">Project</div>
          <div className="mt-0.5 truncate text-[13.5px] font-medium text-[#111827]">
            {projectTitle || 'Project'}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-[#6b7280]">Date</div>
          <div className="mt-0.5 text-[13.5px] font-medium text-[#111827] tabular-nums">
            {formatPaperDate(clientSignature?.signedAtIso ?? signature?.signedAtIso)}
          </div>
        </div>
      </div>

      {/* Deliverables List */}
      {includedDeliverables.length > 0 && (
        <section className="mt-7">
          <h3 className="text-[14.5px] font-semibold text-[#111827]">
            Agreed deliverables ({includedDeliverables.length})
          </h3>
          <ul className="mt-2.5 space-y-2">
            {includedDeliverables.map((item) => (
              <li
                key={item.id}
                className="flex items-start gap-2.5 text-[13px] leading-[1.5] text-[#374151]"
              >
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#16a34a]"
                  aria-hidden="true"
                />
                <span>{item.title}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Payment Milestones Table */}
      {milestones.length > 0 && (
        <section className="mt-7">
          <h3 className="text-[14.5px] font-semibold text-[#111827]">
            Payment milestones
          </h3>
          <div className="mt-2.5 overflow-hidden rounded-[6px] border border-[#e5e7eb]">
            <div className="grid grid-cols-[1fr_1.2fr_auto] gap-3 border-b border-[#e5e7eb] bg-[#f4f5f8] px-3.5 py-2 text-[11px] font-medium text-[#6b7280]">
              <span>Milestone</span>
              <span>Trigger</span>
              <span className="text-right">Amount</span>
            </div>
            <div className="divide-y divide-[#e5e7eb] bg-white">
              {milestones.map((ms) => (
                <div
                  key={ms.id}
                  className="grid grid-cols-[1fr_1.2fr_auto] items-center gap-3 px-3.5 py-2.5 text-[13px]"
                >
                  <span className="font-medium text-[#111827]">{ms.title}</span>
                  <span className="text-[#4b5563]">{ms.dueTrigger}</span>
                  <span className="home-font-mono text-right font-medium text-[#111827] tabular-nums">
                    {ms.amountLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Clauses & Sections */}
      <div className="mt-7 space-y-6">
        {sections.map((sec, idx) => (
          <section key={`${sec.heading}-${idx}`}>
            <h3 className="text-[14.5px] font-semibold text-[#111827]">
              {idx + 1}. {sec.heading}
            </h3>
            <p className="mt-1.5 text-[13px] leading-[1.6] text-[#374151] whitespace-pre-wrap">
              {sec.body}
            </p>
            {sec.bullets && sec.bullets.length > 0 && (
              <ul className="mt-2 space-y-1.5 pl-4">
                {sec.bullets.map((bullet, bIdx) => (
                  <li
                    key={`${bIdx}-${bullet}`}
                    className="relative pl-3 text-[12.5px] leading-[1.5] text-[#4b5563]"
                  >
                    <span
                      className="absolute top-[7px] left-0 h-1.5 w-1.5 rounded-full bg-[#4f46e5]"
                      aria-hidden="true"
                    />
                    {bullet}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {/* Acceptance & Dual Signature Block */}
      {showAcceptanceBlock && (
        <section className="mt-9 border-t border-[#e5e7eb] pt-6">
          <h3 className="text-[13px] font-semibold text-[#111827]">
            Acceptance &amp; authorization
          </h3>

          <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
            {/* Client Signature Slot */}
            <div>
              <div className="flex h-12 items-end border-b border-[#9ca3af] pb-1">
                {clientSignature?.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={clientSignature.dataUrl}
                    alt={`Signature of ${clientSignature.signedByName ?? clientName}`}
                    className="max-h-10 max-w-[190px] object-contain"
                  />
                ) : null}
              </div>
              {clientSignature?.signedByName ? (
                <div className="mt-2">
                  <p className="text-[12.5px] font-semibold text-[#111827]">
                    {clientSignature.signedByName} (Client)
                  </p>
                  <p className="text-[11.5px] text-[#6b7280] tabular-nums">
                    Signed &amp; locked {formatPaperDate(clientSignature.signedAtIso)}
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-[12px] text-[#6b7280]">
                  {clientName} &middot; Pending client sign-off
                </p>
              )}
            </div>

            {/* Freelancer Signature Slot */}
            <div>
              <div className="flex h-12 items-end border-b border-[#9ca3af] pb-1">
                {signature?.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={signature.dataUrl}
                    alt={`Signature of ${signature.signedByName ?? 'Freelancer'}`}
                    className="max-h-10 max-w-[190px] object-contain"
                  />
                ) : null}
              </div>
              {signature?.signedByName ? (
                <div className="mt-2">
                  <p className="text-[12.5px] font-semibold text-[#111827]">
                    {signature.signedByName}
                    {signature.signedByRole ? ` (${signature.signedByRole})` : ''}
                  </p>
                  <p className="text-[11.5px] text-[#6b7280] tabular-nums">
                    E-signed {formatPaperDate(signature.signedAtIso)}
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-[12px] text-[#6b7280]">
                  Freelancer &middot; Signature &amp; date
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Footer Disclaimer */}
      <footer className="mt-9 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e7eb] pt-4 text-[11px] text-[#6b7280]">
        <span>
          {disclaimer ||
            'Prepared with BriefReady — please review all deliverables, payment milestones, and terms carefully before signing.'}
        </span>
        <span className="home-font-mono shrink-0 tabular-nums">Page 1 preview</span>
      </footer>
    </article>
  );
}
