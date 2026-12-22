'use client';

import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Link2,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { SpotlightCard } from '@/components/SpotlightCard';

export interface DashboardProjectRow {
  id: string;
  title: string;
  clientName: string;
  rawMessage: string;
  triageStatus: string;
  riskLevel: string;
  priorityScore: number;
  summary: string | null;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  isCommitted: boolean;
  currentVersion: number;
  confirmedCount: number;
  unresolvedCount: number;
  contradictionCount: number;
  activeLinkToken: string | null;
}

interface DashboardWorkspaceProps {
  initialProjects: DashboardProjectRow[];
  weeklyCapacityHours: number;
  committedHours: number;
  readyTasksCount: number;
  blockedTasksCount: number;
}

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

export function DashboardWorkspace({
  initialProjects,
  weeklyCapacityHours,
  committedHours,
  readyTasksCount,
  blockedTasksCount,
}: DashboardWorkspaceProps) {
  const router = useRouter();
  const [projectsList, setProjectsList] =
    useState<DashboardProjectRow[]>(initialProjects);
  const [intakeTab, setIntakeTab] = useState<'single' | 'batch'>('single');

  // Single intake state
  const [clientName, setClientName] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [rawMessage, setRawMessage] = useState('');
  const [submittingSingle, setSubmittingSingle] = useState(false);

  // Batch intake state
  const [batchMode, setBatchMode] = useState<'multi_paste' | 'csv'>('csv');
  const [batchContent, setBatchContent] = useState('');
  const [submittingBatch, setSubmittingBatch] = useState(false);

  // Triage filter state
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'needs_reply' | 'ready_to_build'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const capacityPct = Math.min(
    100,
    Math.round((committedHours / Math.max(1, weeklyCapacityHours)) * 100),
  );
  const isOverCapacity = committedHours > weeklyCapacityHours;

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projectsList.filter((p) => {
      if (statusFilter !== 'all' && p.triageStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${p.title} ${p.clientName} ${p.rawMessage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projectsList, statusFilter, searchQuery]);

  async function handleSingleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingSingle) return;
    setFeedback(null);
    setSubmittingSingle(true);

    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawMessage,
          clientName: clientName.trim() || undefined,
          title: projectTitle.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        project?: { id: string };
      };

      if (!res.ok || !data.project) {
        setFeedback({
          type: 'error',
          text: data.error || 'Failed to analyze client brief.',
        });
        setSubmittingSingle(false);
        return;
      }

      router.push(`/projects/${data.project.id}`);
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error while analyzing brief.',
      });
      setSubmittingSingle(false);
    }
  }

  async function handleBatchSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingBatch) return;
    setFeedback(null);
    setSubmittingBatch(true);

    try {
      const res = await fetch('/api/projects/batch', {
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
        setFeedback({
          type: 'error',
          text: data.error || 'Failed to import batch.',
        });
        setSubmittingBatch(false);
        return;
      }

      setBatchContent('');
      setFeedback({
        type: 'success',
        text: `Analyzed and prioritized ${data.createdCount ?? 0} client requests (Highest Risk First).`,
      });
      const listRes = await fetch('/api/projects');
      if (listRes.ok) {
        const listData = (await listRes.json()) as {
          projects: Array<{
            id: string;
            title: string;
            clientName: string;
            rawMessage: string;
            triageStatus: string;
            riskLevel: string;
            priorityScore: number;
            summary: string | null;
            deadlineText: string;
            budgetText: string;
            estimatedHoursMin: number | null;
            estimatedHoursMax: number | null;
            isCommitted: boolean;
            currentVersion: number;
            counts: {
              confirmed: number;
              unclear: number;
              missing: number;
              contradictions: number;
            };
            activeLinkToken: string | null;
          }>;
        };
        setProjectsList(
          listData.projects.map((p) => ({
            id: p.id,
            title: p.title,
            clientName: p.clientName,
            rawMessage: p.rawMessage,
            triageStatus: p.triageStatus,
            riskLevel: p.riskLevel,
            priorityScore: p.priorityScore,
            summary: p.summary,
            deadlineText: p.deadlineText,
            budgetText: p.budgetText,
            estimatedHoursMin: p.estimatedHoursMin,
            estimatedHoursMax: p.estimatedHoursMax,
            isCommitted: p.isCommitted,
            currentVersion: p.currentVersion,
            confirmedCount: p.counts.confirmed,
            unresolvedCount: p.counts.unclear + p.counts.missing,
            contradictionCount: p.counts.contradictions,
            activeLinkToken: p.activeLinkToken,
          })),
        );
      }
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error during batch triage.',
      });
    } finally {
      setSubmittingBatch(false);
    }
  }

  async function handleCsvFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBatchMode('csv');
    setBatchContent(text);
  }

  async function handleDeleteProject(projectId: string, title: string) {
    setDeletingId(projectId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: `Failed to delete "${title}".` });
        return;
      }
      setProjectsList((prev) => prev.filter((p) => p.id !== projectId));
      setFeedback({
        type: 'success',
        text: `Deleted "${title}" and its client data from Neon DB.`,
      });
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Capacity & KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
          <p className="font-mono text-xs font-semibold uppercase tracking-wide text-muted">
            Active Briefs
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight">
            {projectsList.length}
          </p>
        </SpotlightCard>

        <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
          <p className="font-mono text-xs font-semibold uppercase tracking-wide text-muted">
            Ready to Start Tasks
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-emerald-500">
            {readyTasksCount}
          </p>
        </SpotlightCard>

        <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm">
          <p className="font-mono text-xs font-semibold uppercase tracking-wide text-muted">
            Blocked on Client
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-amber-500">
            {blockedTasksCount}
          </p>
        </SpotlightCard>

        <section
          aria-label="Weekly capacity"
          className={`glass-card rounded-[24px] p-5 shadow-sm ${
            isOverCapacity ? 'ring-1 ring-rose-500/50' : ''
          }`}
        >
          <div className="flex items-center justify-between font-mono text-xs font-semibold">
            <span className="text-muted">Weekly Capacity</span>
            <span className={isOverCapacity ? 'text-rose-500' : ''}>
              {committedHours}/{weeklyCapacityHours} hrs ({capacityPct}%)
            </span>
          </div>
          <div className="bg-subtle mt-3 h-2.5 w-full overflow-hidden rounded-full">
            <div
              className={`h-full rounded-full transition-all ${
                isOverCapacity
                  ? 'bg-rose-500'
                  : 'bg-gradient-to-r from-indigo-500 to-sky-500'
              }`}
              style={{ width: `${capacityPct}%` }}
            />
          </div>
          <p className="mt-2 text-[11.5px] text-muted">
            {isOverCapacity
              ? 'Overcommitted! Clarify deadlines before accepting more.'
              : `${Math.max(0, weeklyCapacityHours - committedHours)} hrs buffer remaining this week.`}
          </p>
        </section>
      </div>

      {/* Intake Panel: Single Paste OR Batch / CSV Import */}
      <section
        aria-labelledby="intake-heading"
        className="bento-card rounded-[28px] p-5 sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
              Standalone Client Intake
            </span>
            <h2
              id="intake-heading"
              className="mt-0.5 text-xl font-semibold tracking-tight"
            >
              Paste Client Message &amp; Flag Missing Details
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Intake mode"
            className="bg-subtle inline-flex items-center rounded-full border border-[var(--border-subtle)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={intakeTab === 'single'}
              onClick={() => setIntakeTab('single')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                intakeTab === 'single'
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
              aria-selected={intakeTab === 'batch'}
              onClick={() => setIntakeTab('batch')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                intakeTab === 'batch'
                  ? 'bg-white shadow-sm dark:bg-[#1e2030]'
                  : 'text-muted'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Batch / CSV Triage</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`mt-4 rounded-2xl border px-4 py-3 text-sm font-medium ${
              feedback.type === 'error'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {intakeTab === 'single' ? (
          <form onSubmit={handleSingleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="client-name-input"
                  className="mb-1.5 block text-xs font-semibold text-muted"
                >
                  Client Name (optional)
                </label>
                <input
                  id="client-name-input"
                  name="clientName"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Rohan Kapoor"
                  className="bg-subtle min-h-11 w-full rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              <div>
                <label
                  htmlFor="project-title-input"
                  className="mb-1.5 block text-xs font-semibold text-muted"
                >
                  Project Title (optional — AI suggests one if blank)
                </label>
                <input
                  id="project-title-input"
                  name="title"
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="e.g. Startup Marketing Website"
                  className="bg-subtle min-h-11 w-full rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="raw-message-input"
                className="mb-1.5 block text-xs font-semibold text-muted"
              >
                Raw Client Email / Chat Message{' '}
                <span aria-hidden="true" className="text-rose-500">
                  *
                </span>
              </label>
              <textarea
                id="raw-message-input"
                name="rawMessage"
                required
                minLength={12}
                rows={4}
                value={rawMessage}
                onChange={(e) => setRawMessage(e.target.value)}
                placeholder='Paste the raw message here (e.g., "Hey, build us a modern site ASAP with dashboard...")'
                className="bg-subtle w-full rounded-2xl border border-[var(--border-subtle)] p-4 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted">
                  Try sample:
                </span>
                {PRESET_MESSAGES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setClientName(preset.clientName);
                      setProjectTitle(preset.title);
                      setRawMessage(preset.message);
                    }}
                    className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium transition-colors hover:border-indigo-500/50 cursor-pointer"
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
                    ? 'Analyzing & Verifying Quotes…'
                    : 'Analyze & Flag Gaps'}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleBatchSubmit} className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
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

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBatchMode('csv');
                    setBatchContent(SAMPLE_BATCH_CSV);
                  }}
                  className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:border-indigo-500/50 cursor-pointer"
                >
                  Load Sample 3-Client CSV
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

            <div>
              <label
                htmlFor="batch-content-input"
                className="mb-1.5 block text-xs font-semibold text-muted"
              >
                {batchMode === 'csv'
                  ? 'CSV Content (columns: client_name, title, message)'
                  : 'Multiple Client Messages (separate each request with --- on a new line)'}
              </label>
              <textarea
                id="batch-content-input"
                required
                rows={5}
                value={batchContent}
                onChange={(e) => setBatchContent(e.target.value)}
                placeholder={
                  batchMode === 'csv'
                    ? 'client_name,title,message\n"Alex","Landing Page","Need a modern site ASAP..."'
                    : 'First client message here...\n---\nSecond client message here...'
                }
                className="bg-subtle w-full rounded-2xl border border-[var(--border-subtle)] p-4 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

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
                    ? 'Batch Scoring Queue…'
                    : 'Analyze & Auto-Sort Queue'}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Priority Triage Queue */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Triage Queue (Highest Risk First)
            </h2>
            <p className="text-xs text-muted">
              Click any brief to inspect pinned quotes, risk radar, and edit
              locked scope items.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <search>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search briefs"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search client or brief..."
                  className="bg-[var(--bg-card)] min-h-10 w-52 rounded-full border border-[var(--border-subtle)] pr-4 pl-9 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            </search>

            <div className="bg-subtle inline-flex items-center rounded-full border border-[var(--border-subtle)] p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'needs_reply', label: 'Needs Reply Now' },
                  { id: 'ready_to_build', label: 'Ready to Build' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-full px-3.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white shadow-sm dark:bg-[#1e2030]'
                      : 'text-muted'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="bento-card rounded-[24px] border-dashed p-10 text-center">
            <p className="text-sm font-medium">
              No matching briefs in this view.
            </p>
            <p className="mt-1 text-xs text-muted">
              Paste a client message above or adjust your filter.
            </p>
          </div>
        ) : (
          <ul className="space-y-3.5">
            {filteredProjects.map((project) => (
              <li key={project.id}>
                <SpotlightCard className="glass-card rounded-[24px] p-5 shadow-sm transition-transform hover:-translate-y-0.5">
                  <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/projects/${project.id}`}
                          className="inline-flex items-center gap-1.5 text-base font-semibold hover:text-indigo-500"
                        >
                          <span>{project.title}</span>
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                            project.riskLevel === 'high'
                              ? 'bg-rose-500/15 text-rose-500'
                              : project.riskLevel === 'medium'
                                ? 'bg-amber-500/15 text-amber-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                          }`}
                        >
                          {project.riskLevel === 'high' && (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {project.riskLevel === 'medium' && (
                            <Clock className="h-3 w-3" aria-hidden="true" />
                          )}
                          {project.riskLevel === 'low' && (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          {project.riskLevel.toUpperCase()} RISK &middot;{' '}
                          {project.priorityScore}
                        </span>
                        {project.isCommitted && (
                          <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-500">
                            Committed ({project.estimatedHoursMax ?? project.estimatedHoursMin ?? 0}h est.)
                          </span>
                        )}
                      </div>

                      <p className="mt-1 font-mono text-xs text-muted">
                        {project.clientName} &bull; Deadline:{' '}
                        {project.deadlineText} &bull; Budget:{' '}
                        {project.budgetText}
                        {project.estimatedHoursMin && project.estimatedHoursMax
                          ? ` • Est: ${project.estimatedHoursMin}–${project.estimatedHoursMax}h`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-600 dark:text-emerald-400">
                        {project.confirmedCount} Confirmed
                      </span>
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-600 dark:text-amber-400">
                        {project.unresolvedCount} Unresolved
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteProject(project.id, project.title)
                        }
                        disabled={deletingId === project.id}
                        aria-label={`Delete ${project.title}`}
                        className="rounded-full border border-[var(--border-subtle)] p-2 text-muted transition-colors hover:border-rose-500/40 hover:text-rose-500 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === project.id ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {project.summary && (
                    <p className="relative z-10 mt-3 text-sm text-muted">
                      {project.summary}
                    </p>
                  )}

                  <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {project.activeLinkToken && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 font-mono text-xs font-medium text-indigo-600 dark:text-indigo-300">
                          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <code>/q/{project.activeLinkToken}</code>
                        </span>
                      )}
                      {project.contradictionCount > 0 && (
                        <span className="rounded-full bg-rose-500/15 px-3 py-1 font-mono text-xs font-semibold text-rose-500">
                          {project.contradictionCount} Contradiction Flagged
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/projects/${project.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      <span>Open Side-by-Side Workbench</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </SpotlightCard>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
