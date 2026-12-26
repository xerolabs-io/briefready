'use client';

import {
  ArrowRight,
  CheckSquare,
  FileText,
  GitCompare,
  Link2,
  Quote,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';

interface WorkflowStep {
  num: string;
  title: string;
  summary: string;
  detailLabel: string;
  detailText: string;
}

const SAFEGUARDS = [
  { label: 'Verbatim quote receipts', icon: Quote },
  { label: 'Zero silent assumptions', icon: ShieldCheck },
  { label: 'One-time /q/ client links', icon: Link2 },
  { label: 'Capacity-linked tasks', icon: CheckSquare },
];

const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    num: '01',
    title: 'Paste request',
    summary:
      'Drop in a raw WhatsApp thread, email, or batch-import up to 12 briefs via CSV.',
    detailLabel: 'Intake channel',
    detailText:
      'Single paste, multi-paste (---), or CSV upload scored highest-risk first.',
  },
  {
    num: '02',
    title: 'Verify quotes & risks',
    summary:
      'Extract confirmed, unclear, and missing details anchored to verbatim quotes.',
    detailLabel: 'Anti-assumption check',
    detailText:
      'Unstated timelines or budgets stay marked "To be confirmed" — never guessed.',
  },
  {
    num: '03',
    title: 'Send /q/ link',
    summary:
      'Approve focused questions and send a one-time link with no client login required.',
    detailLabel: 'Client link guard',
    detailText:
      '7-day signed token stays hidden until you click Approve & Generate Link.',
  },
  {
    num: '04',
    title: 'Auto-resolve & diff',
    summary:
      'Client replies update the brief version, log diffs, and unblock waiting tasks.',
    detailLabel: 'Version v1 -> v2',
    detailText:
      'Locked freelancer items stay untouched while open items flip to Confirmed.',
  },
  {
    num: '05',
    title: 'Track & export',
    summary:
      'Manage List and Kanban tasks, Workspace Notes, and Agreement PDFs in one room.',
    detailLabel: 'Execution room',
    detailText:
      'Check weekly hour capacity fit and export Client Agreement or Proposal PDFs.',
  },
];

export function TestWorkflowSection() {
  const [activeIndex, setActiveIndex] = useState(1);
  const activeStep = WORKFLOW_STEPS[activeIndex] ?? WORKFLOW_STEPS[0];

  return (
    <>
      {/* Verifiable Product Safeguards Strip */}
      <section
        aria-label="Core brief safeguards"
        className="border-y border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-5 md:flex-row md:items-center">
          <p className="test-font-mono text-[13px] font-medium text-[var(--t-text-secondary)]">
            Built for scope clarity before commitment
          </p>
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-[14.5px] font-medium text-[var(--t-text-secondary)]">
            {SAFEGUARDS.map((item) => {
              const Icon = item.icon;
              return (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-2.5"
                >
                  <Icon
                    className="h-[18px] w-[18px] text-[var(--t-accent)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5-Step Interactive Workflow Pipeline */}
      <section
        id="workflow"
        className="scroll-mt-28 px-4 py-20 sm:px-6 md:py-24 lg:px-8"
      >
        <div className="mx-auto flex max-w-[1280px] flex-col gap-10">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="flex max-w-2xl flex-col gap-3">
              <span className="test-font-mono text-[13px] font-medium text-[var(--t-accent)]">
                BriefReady workflow
              </span>
              <h2 className="test-font-display text-[clamp(1.75rem,1.35rem+1.6vw,2.5rem)] leading-[1.12] font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] text-balance">
                From messy client message to clear execution
              </h2>
            </div>
            <a
              href="#workbench"
              className="inline-flex shrink-0 items-center gap-2 text-[15px] font-medium text-[var(--t-accent)] hover:underline"
            >
              <span>Inspect live sample</span>
              <ArrowRight
                className="h-4 w-4"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </a>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] shadow-[var(--t-shadow-card)]">
            <div className="grid grid-cols-1 divide-y divide-[var(--t-hairline)] md:grid-cols-5 md:divide-x md:divide-y-0">
              {WORKFLOW_STEPS.map((step, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={step.num}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActiveIndex(idx)}
                    className={`relative flex cursor-pointer flex-col gap-3 p-6 text-left transition-colors duration-150 sm:p-7 ${
                      isActive
                        ? 'bg-[var(--t-surface-low)] after:absolute after:inset-x-0 after:top-0 after:border-t-2 after:border-[var(--t-accent)] after:content-[""]'
                        : 'hover:bg-[var(--t-surface-low)]/60'
                    }`}
                  >
                    <span
                      className={`test-font-mono text-[13.5px] tabular-nums ${
                        isActive
                          ? 'font-medium text-[var(--t-accent)]'
                          : 'text-[var(--t-text-muted)]'
                      }`}
                    >
                      {step.num}
                    </span>
                    <h3 className="test-font-display text-[17.5px] font-semibold tracking-[-0.015em] text-[var(--t-text-strong)]">
                      {step.title}
                    </h3>
                    <p className="text-[14.5px] leading-[1.55] text-[var(--t-text-secondary)]">
                      {step.summary}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-6 py-4 sm:px-7">
              <div className="flex items-center gap-3.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]">
                  {activeIndex === 3 ? (
                    <GitCompare
                      className="h-4 w-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  ) : (
                    <FileText
                      className="h-4 w-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  )}
                </span>
                <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2.5">
                  <span className="test-font-mono text-[12.5px] font-medium text-[var(--t-text-strong)]">
                    Step {activeStep.num} &middot; {activeStep.detailLabel}:
                  </span>
                  <span className="text-[14.5px] text-[var(--t-text-secondary)]">
                    {activeStep.detailText}
                  </span>
                </div>
              </div>
              <span className="test-font-mono text-[12.5px] text-[var(--t-text-muted)] tabular-nums">
                Click any stage to inspect
              </span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
