'use client';

import {
  BellRing,
  CheckCircle2,
  Circle,
  CircleDot,
  Coins,
  Compass,
  FileEdit,
  FileSignature,
  Globe,
  Layers,
  Mail,
  Mic,
  Search,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

type RoadmapStatus = 'In Progress' | 'Planned' | 'Research' | 'Shipped';
type RoadmapFilter = 'All' | RoadmapStatus;
type StageState = 'done' | 'active' | 'next';

interface MilestoneStage {
  label: string;
  state: StageState;
}

interface RoadmapMilestone {
  id: string;
  title: string;
  status: RoadmapStatus;
  eta: string;
  category: string;
  desc: string;
  highlights: string[];
  stages?: MilestoneStage[];
  icon: LucideIcon;
}

const ROADMAP_ITEMS: RoadmapMilestone[] = [
  {
    id: 'gmail-slack-intake',
    title: 'Gmail, Slack & WhatsApp Live Thread Sync',
    status: 'In Progress',
    eta: 'Q1 2027',
    category: 'Integrations',
    desc: 'Automatically stream incoming client emails and chat threads into projects alongside the existing manual Paste Client Reply resolver.',
    highlights: [],
    stages: [
      { label: 'Pasted client reply AI diff & task unblocking', state: 'done' },
      { label: '48h unanswered-link overdue surfacing', state: 'done' },
      { label: 'Two-way Gmail & Slack webhook intake', state: 'active' },
    ],
    icon: Mail,
  },
  {
    id: 'live-billing-webhooks',
    title: 'Live Payment Gateway & Deposit Payouts',
    status: 'In Progress',
    eta: 'Q1 2027',
    category: 'Billing',
    desc: 'Connect test-card checkout, signed workspace invoices, and locked milestone schedules to live Stripe & Razorpay payment links.',
    highlights: [],
    stages: [
      { label: 'Plan catalog, test-card checkout & PDF receipts', state: 'done' },
      { label: 'Client milestone schedules & scope locking', state: 'done' },
      { label: 'Live Stripe / Razorpay milestone webhooks', state: 'next' },
    ],
    icon: BellRing,
  },
  {
    id: 'voice-call-capture',
    title: 'Discovery Call & Loom Brief Capture',
    status: 'Planned',
    eta: 'Q2 2027',
    category: 'AI Intake',
    desc: 'Upload call recordings or Loom links to pull out verbal promises, detect contradictions early, and prepare follow-up questions.',
    highlights: [
      'Speaker-attributed requirement quotes',
      'Instant vague-commitment detection',
      'Auto-generated kickoff summary notes',
    ],
    icon: Mic,
  },
  {
    id: 'branded-client-portal',
    title: 'Branded Client Clarification Portal',
    status: 'Planned',
    eta: 'Q3 2027',
    category: 'Client Experience',
    desc: 'Deliver custom-domain clarification portals featuring embedded Figma prototypes, milestone timelines, and multi-round change logs.',
    highlights: [
      'Custom studio domain & branding',
      'Interactive Figma & Loom embeds',
      'Unified client approval history',
    ],
    icon: Globe,
  },
  {
    id: 'multi-currency-tax-quotes',
    title: 'Multi-Currency Quotes & Tax Splits',
    status: 'Research',
    eta: 'Q4 2027',
    category: 'Billing',
    desc: 'Convert confirmed scope estimates into localized USD, EUR, GBP, or INR proposals with regional GST and VAT calculations.',
    highlights: [
      'Currency-aware effort & fee templates',
      'GST / VAT line-item breakdown',
      'Export-ready client quote summaries',
    ],
    icon: Coins,
  },
  {
    id: 'shipped-pasted-reply-and-reminders',
    title: 'Paste Client Reply & 48h Overdue Alerts',
    status: 'Shipped',
    eta: 'Live Now',
    category: 'Client Follow-Up',
    desc: 'Paste raw email, WhatsApp, or Slack replies straight into any project for automatic brief diffs and task unblocking, with urgent 48h overdue surfacing.',
    highlights: [
      'One-click Paste Client Reply resolver',
      'Version diffs & automatic task unblocking',
      'Urgent 48h overdue alerts & follow-up copy',
    ],
    icon: FileEdit,
  },
  {
    id: 'shipped-document-studio-esign',
    title: 'Document Studio, Contracts & Dual E-Signature',
    status: 'Shipped',
    eta: 'Live Now',
    category: 'Contracts',
    desc: 'Edit structured deliverables, payment milestones, and terms in split-pane Document Studio, collect client e-signatures, lock scope, and export multi-page PDFs.',
    highlights: [
      'Split-pane Document Studio & live paper preview',
      'Deliverables, milestones & dual e-signatures',
      'Scope locking & multi-page PDF export',
    ],
    icon: FileSignature,
  },
  {
    id: 'shipped-team-capacity-balancer',
    title: 'Team Workspaces, Roles & Capacity Balancer',
    status: 'Shipped',
    eta: 'Live Now',
    category: 'Collaboration',
    desc: 'Invite developers and designers with role permissions, assign projects and tasks, and catch overbooked teammates before accepting new client briefs.',
    highlights: [
      'Shareable team invites & Owner/Admin/Member roles',
      'Agency-wide weekly capacity balancer',
      'Pre-accept overload warnings in New Project',
    ],
    icon: Users,
  },
  {
    id: 'shipped-dynamic-links',
    title: 'No-Login Client Links & Auto-Resolution',
    status: 'Shipped',
    eta: 'Live Now',
    category: 'Core Workflow',
    desc: 'Share one-time clarification links that collect client answers without logins, update brief versions, and unblock tasks automatically.',
    highlights: [
      'One-time verified client links',
      'Anti-vague reply verification',
      'Automatic task & version diff updates',
    ],
    icon: Layers,
  },
  {
    id: 'shipped-ai-copilot-pdfs',
    title: 'AI Project Assistant & Agreement PDFs',
    status: 'Shipped',
    eta: 'Live Now',
    category: 'AI Assistant',
    desc: 'Clarify ambiguous technical phrases, refine client questions, draft formal emails, and download Client Agreement PDFs inside each project.',
    highlights: [
      'Full-height interactive chat workspace',
      'Resizable floating questions review pad',
      'Multi-page PDF preview & Document Studio',
    ],
    icon: Sparkles,
  },
  {
    id: 'shipped-tasks-notes',
    title: 'To-Do List, Kanban Board & Workspace Notes',
    status: 'Shipped',
    eta: 'Live Now',
    category: 'Execution',
    desc: 'Manage clear vs. client-blocked deliverables across grouped lists, drag-and-drop boards, action checklists, and scratchpad pages.',
    highlights: [
      'Grouped List, Kanban Board & Notes views',
      'Side-peek task notes & sub-checklists',
      'Pinned project & workspace docs',
    ],
    icon: StickyNote,
  },
  {
    id: 'shipped-risk-analyzer',
    title: 'Anti-Assumption Brief & Conflict Analyzer',
    status: 'Shipped',
    eta: 'Live Now',
    category: 'Protection',
    desc: 'Quote-verify extracted requirements, highlight vague timelines like ASAP, flag budget mismatches, and protect your weekly capacity.',
    highlights: [
      'Verbatim source-quote highlighting',
      'Scope vs. budget conflict alerts',
      'Weekly capacity guardrail tracking',
    ],
    icon: ShieldCheck,
  },
];

const STATUS_BADGE: Record<
  RoadmapStatus,
  { pill: string; iconWrap: string }
> = {
  'In Progress': {
    pill: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
    iconWrap: 'bg-indigo-500/12 text-indigo-500',
  },
  Planned: {
    pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    iconWrap: 'bg-sky-500/12 text-sky-500',
  },
  Research: {
    pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    iconWrap: 'bg-amber-500/12 text-amber-500',
  },
  Shipped: {
    pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    iconWrap: 'bg-emerald-500/12 text-emerald-500',
  },
};

const FILTER_OPTIONS: RoadmapFilter[] = [
  'All',
  'In Progress',
  'Planned',
  'Research',
  'Shipped',
];

function MilestoneCard({ item }: { item: RoadmapMilestone }) {
  const Icon = item.icon;
  const style = STATUS_BADGE[item.status];

  return (
    <article className="bento-card flex flex-col justify-between gap-4 rounded-[24px] p-5 transition-colors hover:border-indigo-500/35 sm:p-6">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${style.iconWrap}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <span className="block font-mono text-[11px] uppercase tracking-wider text-muted">
                {item.category}
              </span>
              <span className="font-mono text-[11.5px] font-medium text-[var(--text-main)]">
                {item.eta}
              </span>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${style.pill}`}
          >
            {item.status === 'Shipped' && (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            )}
            {item.status}
          </span>
        </div>

        <h3 className="mt-4 text-[18px] font-semibold tracking-tight">
          {item.title}
        </h3>
        <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
          {item.desc}
        </p>

        {item.stages && item.stages.length > 0 ? (
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-3.5">
            <div className="mb-2.5 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-muted">
              <span>Build Milestones</span>
              <span>
                {item.stages.filter((s) => s.state === 'done').length} of{' '}
                {item.stages.length} complete
              </span>
            </div>
            <ul className="space-y-2 text-[13px]">
              {item.stages.map((stage) => (
                <li
                  key={stage.label}
                  className="flex items-center justify-between gap-2.5"
                >
                  <span
                    className={`flex min-w-0 items-center gap-2 ${
                      stage.state === 'done'
                        ? 'text-muted line-through'
                        : stage.state === 'active'
                          ? 'font-medium text-[var(--text-main)]'
                          : 'text-muted'
                    }`}
                  >
                    {stage.state === 'done' ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-500"
                        aria-hidden="true"
                      />
                    ) : stage.state === 'active' ? (
                      <CircleDot
                        className="h-4 w-4 shrink-0 text-indigo-500"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-4 w-4 shrink-0 text-muted/50"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{stage.label}</span>
                  </span>

                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                      stage.state === 'done'
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                        : stage.state === 'active'
                          ? 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300'
                          : 'bg-[var(--bg-subtle)] text-muted'
                    }`}
                  >
                    {stage.state === 'done'
                      ? 'Done'
                      : stage.state === 'active'
                        ? 'Building'
                        : 'Next'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ul className="mt-4 space-y-1.5 border-t border-[var(--border-subtle)] pt-3.5 text-[13px] text-muted">
            {item.highlights.map((point) => (
              <li key={point} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500/70" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

export function RoadmapView() {
  const [statusFilter, setStatusFilter] = useState<RoadmapFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ROADMAP_ITEMS.filter((item) => {
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (q) {
        const stagesText = item.stages?.map((s) => s.label).join(' ') ?? '';
        const hay = `${item.title} ${item.desc} ${item.category} ${item.eta} ${item.highlights.join(' ')} ${stagesText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [statusFilter, searchQuery]);

  const inProgressItems = useMemo(
    () => filteredItems.filter((i) => i.status === 'In Progress'),
    [filteredItems],
  );
  const upcomingItems = useMemo(
    () =>
      filteredItems.filter(
        (i) => i.status === 'Planned' || i.status === 'Research',
      ),
    [filteredItems],
  );
  const shippedItems = useMemo(
    () => filteredItems.filter((i) => i.status === 'Shipped'),
    [filteredItems],
  );

  const countByStatus = {
    inProgress: ROADMAP_ITEMS.filter((i) => i.status === 'In Progress').length,
    upcoming: ROADMAP_ITEMS.filter(
      (i) => i.status === 'Planned' || i.status === 'Research',
    ).length,
    shipped: ROADMAP_ITEMS.filter((i) => i.status === 'Shipped').length,
  };

  return (
    <section className="animate-fade-in space-y-5">
      {/* Header Bento Card */}
      <div className="bento-card flex flex-col justify-between gap-6 rounded-[28px] p-6 sm:p-8 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Product Direction</span>
          </span>
          <h1 className="mt-1.5 text-[28px] font-semibold tracking-tight sm:text-[36px]">
            Product Roadmap
          </h1>
          <p className="mt-2 text-[14.5px] leading-relaxed text-muted">
            What is already live in BriefReady today, what is actively in build
            right now, and where we are expanding next to remove scope risk from
            freelance delivery.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:flex sm:items-center sm:gap-3">
          <div className="bg-subtle rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5">
            <span className="block font-mono text-[10.5px] uppercase tracking-wider text-muted">
              Building
            </span>
            <span className="text-[20px] font-semibold text-indigo-500">
              {countByStatus.inProgress}
            </span>
          </div>
          <div className="bg-subtle rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5">
            <span className="block font-mono text-[10.5px] uppercase tracking-wider text-muted">
              Upcoming
            </span>
            <span className="text-[20px] font-semibold">
              {countByStatus.upcoming}
            </span>
          </div>
          <div className="bg-subtle rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5">
            <span className="block font-mono text-[10.5px] uppercase tracking-wider text-muted">
              Live Now
            </span>
            <span className="text-[20px] font-semibold text-emerald-500">
              {countByStatus.shipped}
            </span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bento-card flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-3.5 sm:px-6">
        <div
          role="tablist"
          aria-label="Filter roadmap by stage"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTER_OPTIONS.map((option) => {
            const active = statusFilter === option;
            return (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(option)}
                className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[#18181b] text-white dark:bg-white dark:text-[#0b0b0f]'
                    : 'border border-[var(--border-subtle)] text-muted hover:border-indigo-500/40 hover:text-[var(--text-main)]'
                }`}
              >
                {option}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search milestones…"
              aria-label="Search roadmap milestones"
              className="bg-subtle w-52 rounded-full border border-[var(--border-subtle)] py-1.5 pr-4 pl-9 text-[13px] placeholder:text-muted focus:border-indigo-500/50 focus:outline-none sm:w-64"
            />
          </div>

          <Link
            href="/dashboard"
            className="bg-subtle hidden items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-1.5 text-[13px] font-medium transition hover:border-indigo-500/40 sm:inline-flex"
          >
            <Sparkles
              className="h-3.5 w-3.5 text-indigo-500"
              aria-hidden="true"
            />
            <span>Open Workspace</span>
          </Link>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="bento-card rounded-[28px] p-10 text-center">
          <p className="text-[16px] font-semibold">No matching milestones</p>
          <p className="mt-1 text-[13.5px] text-muted">
            Try clearing your search or switching back to All stages.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Build Horizon */}
          {inProgressItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
                  <h2 className="text-[17px] font-semibold tracking-tight">
                    Currently In Progress
                  </h2>
                </div>
                <span className="font-mono text-[12px] text-muted">
                  Next release wave
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 sm:gap-5">
                {inProgressItems.map((item) => (
                  <MilestoneCard key={item.id} item={item} />
                ))}
              </div>
            </div>
          )}

          {/* Planned & Exploring Horizon */}
          {upcomingItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                  <h2 className="text-[17px] font-semibold tracking-tight">
                    Planned &amp; Exploring
                  </h2>
                </div>
                <span className="font-mono text-[12px] text-muted">
                  2027 Expansion
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 sm:gap-5">
                {upcomingItems.map((item) => (
                  <MilestoneCard key={item.id} item={item} />
                ))}
              </div>
            </div>
          )}

          {/* Live Shipped Foundation */}
          {shippedItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  <h2 className="text-[17px] font-semibold tracking-tight">
                    Already Live in BriefReady
                  </h2>
                </div>
                <span className="font-mono text-[12px] text-muted">
                  Available today
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 sm:gap-5">
                {shippedItems.map((item) => (
                  <MilestoneCard key={item.id} item={item} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
