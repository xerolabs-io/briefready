'use client';

import {
  AlertTriangle,
  FileSpreadsheet,
  Loader2,
  Plus,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { signedFetch } from '@/lib/security/signed-fetch';
import {
  formatMemberLoadLabel,
  simulateBriefImpact,
  type AgencyCapacitySummary,
} from '@/lib/team/capacity';

const PRESET_MESSAGES = [
  {
    label: 'Vague Rush Website',
    clientName: 'Rohan Kapoor',
    title: 'Company Website Refresh',
    message:
      'Hi! Can you build a modern clean website for our startup quickly? Need a few pages, contact form, and maybe blog + login. We want it ASAP, budget is tight so keep it simple. We will figure out text and images later.',
  },
  {
    label: 'Scope vs Budget Clash',
    clientName: 'Maya Lin',
    title: 'Marketplace MVP + Mobile App',
    message:
      'Looking for an Airbnb-style multi-vendor booking marketplace with Stripe Connect payouts, real-time chat, admin analytics, and iOS/Android app by next Friday. Budget is $350 total.',
  },
  {
    label: 'Clear Detailed Spec',
    clientName: 'David Park',
    title: 'SaaS Pricing Page Rebuild',
    message:
      'We need a responsive Next.js pricing page with monthly/annual toggle, 3 plan comparison table, and FAQ accordion. Deadline is Feb 14, approved budget $900 fixed. Figma designs and final copy are already in our shared folder.',
  },
];

const SAMPLE_BATCH_CSV = `client_name,title,message
"Priya Nair","E-commerce Redesign","Need a modern ecommerce site built ASAP with custom dashboard and payment gateway. Budget is tight, assets TBD."
"Liam O'Connor","Analytics Bugfix","Fix hydration error and slow SQL query on /reports page by Jan 20. Budget $450 fixed, repo access ready today."
"Sara Kim","Portfolio Site","Want something clean and awesome like Apple.com quickly, maybe 5 or 10 pages, let us figure out copy later."`;

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onBatchComplete?: (summary: string) => void;
  teamCapacity?: AgencyCapacitySummary | null;
}

export function NewProjectModal({
  open,
  onClose,
  onBatchComplete,
  teamCapacity = null,
}: NewProjectModalProps) {
  const router = useRouter();
  const [tab, setTab] = useState<'single' | 'batch'>('single');
  const [clientName, setClientName] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [leadMemberId, setLeadMemberId] = useState('');
  const [rawMessage, setRawMessage] = useState('');
  const [submittingSingle, setSubmittingSingle] = useState(false);

  const [batchMode, setBatchMode] = useState<'csv' | 'multi_paste'>('csv');
  const [batchContent, setBatchContent] = useState('');
  const [submittingBatch, setSubmittingBatch] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const capacityImpact = teamCapacity
    ? simulateBriefImpact(teamCapacity, 12, leadMemberId || null)
    : null;

  function resetForm() {
    setTab('single');
    setClientName('');
    setProjectTitle('');
    setLeadMemberId('');
    setRawMessage('');
    setSubmittingSingle(false);
    setBatchMode('csv');
    setBatchContent('');
    setSubmittingBatch(false);
    setError(null);
  }

  function handleClose() {
    resetForm();
    onClose();
  }

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        resetForm();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  async function handleSingleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingSingle) return;
    setError(null);
    setSubmittingSingle(true);

    try {
      const res = await signedFetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawMessage,
          clientName: clientName.trim() || undefined,
          title: projectTitle.trim() || undefined,
          leadMemberId: leadMemberId || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        project?: { id: string };
      };

      if (!res.ok || !data.project) {
        setError(data.error || 'Failed to analyze client brief.');
        setSubmittingSingle(false);
        return;
      }

      resetForm();
      onClose();
      router.push(`/projects/${data.project.id}`);
      router.refresh();
    } catch {
      setError('Network error while creating project.');
      setSubmittingSingle(false);
    }
  }

  async function handleBatchSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingBatch) return;
    setError(null);
    setSubmittingBatch(true);

    try {
      const res = await signedFetch('/api/projects/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: batchMode,
          content: batchContent,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        createdCount?: number;
      };

      if (!res.ok) {
        setError(data.error || 'Failed to analyze batch.');
        setSubmittingBatch(false);
        return;
      }

      resetForm();
      onBatchComplete?.(
        `Analyzed and prioritized ${data.createdCount ?? 0} client brief(s).`,
      );
      onClose();
      router.refresh();
    } catch {
      setError('Network error while importing batch.');
      setSubmittingBatch(false);
    }
  }

  function handleCsvFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBatchMode('csv');
        setBatchContent(reader.result);
      }
    };
    reader.readAsText(file);
  }

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/50 px-4 pt-24 pb-8 backdrop-blur-md sm:pt-28"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="animate-modal-in bento-card relative w-full max-w-2xl rounded-[28px] bg-white p-6 text-[var(--text-main)] shadow-2xl sm:p-8 dark:bg-[#131520]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2
              id="new-project-modal-title"
              className="text-xl font-semibold tracking-tight sm:text-2xl"
            >
              New Project
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Paste a client message to check for missing details and prepare
              follow-up questions.
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-main)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Project creation mode"
            className="bg-subtle inline-flex items-center rounded-full border border-[var(--border-subtle)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'single'}
              onClick={() => {
                setTab('single');
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                tab === 'single'
                  ? 'bg-white shadow-sm dark:bg-[#1e2030]'
                  : 'text-muted'
              }`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Single Message</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'batch'}
              onClick={() => {
                setTab('batch');
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                tab === 'batch'
                  ? 'bg-white shadow-sm dark:bg-[#1e2030]'
                  : 'text-muted'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Batch / CSV Triage</span>
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {tab === 'single' ? (
          <form onSubmit={handleSingleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="modal-client-name"
                  className="mb-1.5 block text-xs font-semibold text-muted"
                >
                  Client Name (optional)
                </label>
                <input
                  id="modal-client-name"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Rohan Kapoor"
                  className="bg-subtle min-h-11 w-full rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              <div>
                <label
                  htmlFor="modal-project-title"
                  className="mb-1.5 block text-xs font-semibold text-muted"
                >
                  Project Title (optional)
                </label>
                <input
                  id="modal-project-title"
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="AI infers if left blank"
                  className="bg-subtle min-h-11 w-full rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="modal-raw-message"
                className="mb-1.5 block text-xs font-semibold text-muted"
              >
                Client Message / Brief{' '}
                <span aria-hidden="true" className="text-rose-500">
                  *
                </span>
              </label>
              <textarea
                id="modal-raw-message"
                required
                minLength={12}
                rows={4}
                value={rawMessage}
                onChange={(e) => setRawMessage(e.target.value)}
                placeholder='Paste what your client sent (e.g., "Need a modern store built ASAP, budget is tight...")'
                className="bg-subtle w-full rounded-2xl border border-[var(--border-subtle)] p-4 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            {teamCapacity && teamCapacity.members.length > 0 && capacityImpact && (
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-main)]">
                    <Users className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                    <span>Team capacity check</span>
                  </span>
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    Agency: {teamCapacity.totalAssignedHours}/{teamCapacity.totalTeamCapacityHours}h ({teamCapacity.totalAgencyLoadPct}%)
                  </span>
                </div>

                {capacityImpact.overloadedMembers.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        <strong>Overloaded now:</strong>{' '}
                        {capacityImpact.overloadedMembers
                          .map(
                            (m) =>
                              `${m.displayName} (${m.totalCommittedHours}/${m.weeklyCapacityHours}h)`,
                          )
                          .join(', ')}
                      </span>
                    </div>
                    {leadMemberId !== capacityImpact.overloadedMembers[0].memberId && (
                      <button
                        type="button"
                        onClick={() =>
                          setLeadMemberId(
                            capacityImpact.overloadedMembers[0].memberId,
                          )
                        }
                        className="cursor-pointer rounded-full border border-rose-500/40 bg-white/70 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-white dark:bg-rose-950/50 dark:text-rose-200"
                      >
                        Test warning ({capacityImpact.overloadedMembers[0].displayName.split(' ')[0]})
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[130px_1fr] sm:items-center">
                  <label
                    htmlFor="modal-lead-select"
                    className="font-medium text-muted"
                  >
                    Assign lead (optional)
                  </label>
                  <select
                    id="modal-lead-select"
                    value={leadMemberId}
                    onChange={(e) => setLeadMemberId(e.target.value)}
                    className="min-h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-main)] focus:outline-none"
                  >
                    <option value="">Decide later (Unassigned)</option>
                    {teamCapacity.members.map((m) => (
                      <option key={m.memberId} value={m.memberId}>
                        {formatMemberLoadLabel(m)}
                      </option>
                    ))}
                  </select>
                </div>

                {capacityImpact.targetMemberBefore && capacityImpact.targetWillOverload && (
                  <p className="font-medium text-amber-700 dark:text-amber-300">
                    Heads up: {capacityImpact.targetMemberBefore.displayName} is at{' '}
                    {capacityImpact.targetMemberBefore.totalCommittedHours}/
                    {capacityImpact.targetMemberBefore.weeklyCapacityHours}h — assigning this brief may overbook them.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted">Sample:</span>
                {PRESET_MESSAGES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setClientName(preset.clientName);
                      setProjectTitle(preset.title);
                      setRawMessage(preset.message);
                    }}
                    className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[11.5px] font-medium transition-colors hover:border-indigo-500/50 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={submittingSingle}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#18181b] px-6 py-2.5 text-sm font-semibold text-white transition-all hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
              >
                {submittingSingle ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {submittingSingle
                    ? 'Creating Project…'
                    : 'Analyze & Create Project'}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleBatchSubmit} className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBatchMode('csv')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    batchMode === 'csv'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-subtle text-muted'
                  }`}
                >
                  CSV Format
                </button>
                <button
                  type="button"
                  onClick={() => setBatchMode('multi_paste')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    batchMode === 'multi_paste'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-subtle text-muted'
                  }`}
                >
                  Multi-Paste (---)
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBatchMode('csv');
                    setBatchContent(SAMPLE_BATCH_CSV);
                  }}
                  className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:border-indigo-500/50 cursor-pointer"
                >
                  Load Sample CSV
                </button>
                <label className="bg-subtle inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:border-indigo-500/50">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload .CSV</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <textarea
              required
              rows={5}
              value={batchContent}
              onChange={(e) => setBatchContent(e.target.value)}
              placeholder={
                batchMode === 'csv'
                  ? 'client_name,title,message\n"Alex","Landing Page","Need a modern site ASAP..."'
                  : 'First client brief...\n---\nSecond client brief...'
              }
              className="bg-subtle w-full rounded-2xl border border-[var(--border-subtle)] p-4 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />

            {teamCapacity && teamCapacity.overloadedCount > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <strong>Team capacity alert:</strong>{' '}
                  {teamCapacity.members
                    .filter((m) => m.status === 'overloaded')
                    .map(
                      (m) =>
                        `${m.displayName} (${m.totalCommittedHours}/${m.weeklyCapacityHours}h)`,
                    )
                    .join(', ')}{' '}
                  already over weekly capacity.
                </span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submittingBatch}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#18181b] px-6 py-2.5 text-sm font-semibold text-white transition-all hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
              >
                {submittingBatch ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {submittingBatch
                    ? 'Analyzing Queue…'
                    : 'Import & Analyze Queue'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
