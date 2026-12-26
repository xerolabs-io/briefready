'use client';

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  GitCompare,
  HelpCircle,
  Link2,
  RotateCcw,
} from 'lucide-react';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  TestDemoStartButton,
  TestHeroAuthCta,
} from '@/components/test/TestActionButtons';
import {
  buildRuleOnlyAnalysis,
  scanMessageSignals,
} from '@/lib/analyzer/rules';

interface TestHeroAndWorkbenchProps {
  clerkEnabled: boolean;
}

type SampleKey = 'ecom' | 'business' | 'saas' | 'custom';
type BriefStage = 'v1' | 'v2';

interface WorkbenchFinding {
  id: string;
  label: string;
  status: 'confirmed' | 'unclear' | 'missing';
  quote?: string;
}

interface PresetSample {
  key: Exclude<SampleKey, 'custom'>;
  tabLabel: string;
  title: string;
  channel: string;
  raw: string;
  category: string;
  budget: string;
  timeline: string;
  readiness: string;
  riskLabel: string;
  riskTone: 'warning' | 'error' | 'success';
  ambiguitiesCount: number;
  findings: WorkbenchFinding[];
  questions: string[];
  v2ReplySummary: string;
  v2Timeline: string;
  v2Budget: string;
  v2Tasks: string[];
}

const DEFAULT_CUSTOM_MESSAGE =
  'Hey! Need a modern responsive booking site with customer login and payment integration ASAP. Budget is tight (~$500) so let us launch by this Friday. We will figure out the logo and copy later.';

const PRESET_SAMPLES: PresetSample[] = [
  {
    key: 'ecom',
    tabLabel: 'E-commerce',
    title: 'Apparel e-commerce site',
    channel: 'WhatsApp',
    raw: 'Hey, we need an e-commerce site for our apparel line. Around 5–6 pages with cart & checkout. Budget is $800. Can we launch next month? Let me know what you need from us.',
    category: 'Needs reply',
    budget: '$800',
    timeline: 'Next month (unconfirmed)',
    readiness: '50%',
    riskLabel: '4 risks flagged',
    riskTone: 'warning',
    ambiguitiesCount: 4,
    findings: [
      {
        id: 'ecom-scope',
        label: '5–6 pages with cart & checkout',
        status: 'confirmed',
        quote: '5–6 pages with cart & checkout',
      },
      {
        id: 'ecom-budget',
        label: 'Fixed $800 budget stated',
        status: 'confirmed',
        quote: 'Budget is $800',
      },
      {
        id: 'ecom-launch',
        label: 'Exact launch date unclear ("next month")',
        status: 'unclear',
        quote: 'launch next month',
      },
      {
        id: 'ecom-assets',
        label: 'Product SKUs & media owner missing',
        status: 'missing',
        quote: 'what you need from us',
      },
    ],
    questions: [
      'Total product SKUs and size or color variants needed?',
      'Preferred payment gateway (Stripe, Razorpay, or PayPal)?',
      'Who supplies product photography and copy before kickoff?',
      'Revision limit and target calendar launch date?',
    ],
    v2ReplySummary:
      '42 apparel SKUs (S–XL), Stripe checkout only, client delivering product photos & copy by Monday, launch locked for 24 Nov, 2 revision rounds included.',
    v2Timeline: '24 Nov',
    v2Budget: '$800 (Deposit 50%)',
    v2Tasks: [
      'Import 42 SKUs and S–XL variant matrix',
      'Connect Stripe checkout & webhook confirmation',
      'Build 6 storefront pages once Monday assets arrive',
      'Staging review & 2 revision cycles before 24 Nov',
    ],
  },
  {
    key: 'business',
    tabLabel: 'Business + Stripe',
    title: 'Modern business site + payments',
    channel: 'Email',
    raw: 'Hey! Need a modern responsive website with client login, admin dashboard, and Stripe payment integration built ASAP. Budget is tight (~$400) so let us launch by this Friday. We will figure out the logo and page copy later.',
    category: 'High risk',
    budget: '~$400 (conflict)',
    timeline: 'ASAP / This Friday',
    readiness: '34%',
    riskLabel: 'High risk · 4 flags',
    riskTone: 'error',
    ambiguitiesCount: 4,
    findings: [
      {
        id: 'biz-deliverable',
        label: 'Client login, admin dashboard & Stripe',
        status: 'confirmed',
        quote: 'client login, admin dashboard, and Stripe payment integration',
      },
      {
        id: 'biz-urgency',
        label: 'Vague urgency ("built ASAP")',
        status: 'unclear',
        quote: 'built ASAP',
      },
      {
        id: 'biz-conflict',
        label: 'Full-stack scope vs ~$400 budget by Friday',
        status: 'unclear',
        quote: 'Budget is tight (~$400) so let us launch by this Friday',
      },
      {
        id: 'biz-assets',
        label: 'Logo and page copy deferred',
        status: 'missing',
        quote: 'figure out the logo and page copy later',
      },
    ],
    questions: [
      'Can we phase client login and admin roles into v2 to fit ~$400?',
      'What exact calendar date is required for the v1 launch?',
      'Which admin actions and user permissions are mandatory at launch?',
      'When will final logo files and page copy be delivered?',
    ],
    v2ReplySummary:
      'Agreed to phase admin dashboard into Phase 2. Phase 1 ships responsive site + Stripe checkout for $450 by next Friday with logo and copy supplied tomorrow.',
    v2Timeline: 'Next Friday',
    v2Budget: '$450 (Phase 1)',
    v2Tasks: [
      'Build 4 responsive marketing pages using supplied copy',
      'Integrate Stripe one-time checkout link',
      'Defer multi-role admin dashboard to Phase 2 backlog',
      'Final responsive QA & staging sign-off',
    ],
  },
  {
    key: 'saas',
    tabLabel: 'SaaS Dashboard',
    title: 'B2B analytics dashboard redesign',
    channel: 'Slack',
    raw: 'Looking to overhaul our SaaS reporting dashboard. Need dark/light mode, role-based access views, and CSV exports. Budget around $2,400, hoping for handoff in 3 weeks.',
    category: 'Needs reply',
    budget: '~$2,400',
    timeline: '3 weeks (target)',
    readiness: '68%',
    riskLabel: '3 risks flagged',
    riskTone: 'warning',
    ambiguitiesCount: 3,
    findings: [
      {
        id: 'saas-features',
        label: 'Dark/light mode, RBAC views & CSV exports',
        status: 'confirmed',
        quote: 'dark/light mode, role-based access views, and CSV exports',
      },
      {
        id: 'saas-handoff',
        label: 'Handoff format unspecified (Figma vs React)',
        status: 'unclear',
        quote: 'hoping for handoff in 3 weeks',
      },
      {
        id: 'saas-roles',
        label: 'Role count & design system status missing',
        status: 'missing',
      },
    ],
    questions: [
      'Are we extending an existing design system or starting fresh?',
      'How many user roles and permission views are included?',
      'Is final handoff Figma prototypes only or production React code?',
      'Can you share anonymized sample CSV data for table states?',
    ],
    v2ReplySummary:
      'Extending existing Figma token kit, 3 RBAC roles (Admin, Analyst, Viewer), Figma + annotated spec handoff in 3 weeks, anonymized CSV schema attached.',
    v2Timeline: '3 weeks (confirmed)',
    v2Budget: '$2,400',
    v2Tasks: [
      'Audit existing Figma tokens for light and dark parity',
      'Design Admin, Analyst, and Viewer dashboard views',
      'Specify CSV export states and empty-table edge cases',
      'Deliver annotated Figma component handoff in week 3',
    ],
  },
];

interface ClocksState {
  sfo: string;
  lon: string;
  blr: string;
}

function getFormattedClocks(): ClocksState {
  const now = new Date();
  const fmt = (timeZone: string) =>
    new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(now);

  return {
    sfo: fmt('America/Los_Angeles'),
    lon: fmt('Europe/London'),
    blr: fmt('Asia/Kolkata'),
  };
}

function HighlightedRawText({
  text,
  findings,
  activeId,
  onHoverId,
}: {
  text: string;
  findings: WorkbenchFinding[];
  activeId: string | null;
  onHoverId: (id: string | null) => void;
}) {
  const segments = useMemo(() => {
    const spans: Array<{ start: number; end: number; id: string }> = [];
    for (const f of findings) {
      if (!f.quote) continue;
      const idx = text.indexOf(f.quote);
      if (idx !== -1) {
        spans.push({ start: idx, end: idx + f.quote.length, id: f.id });
      }
    }
    spans.sort((a, b) => a.start - b.start);

    const out: Array<{ text: string; id?: string }> = [];
    let cursor = 0;
    for (const span of spans) {
      if (span.start < cursor) continue;
      if (span.start > cursor) {
        out.push({ text: text.slice(cursor, span.start) });
      }
      out.push({ text: text.slice(span.start, span.end), id: span.id });
      cursor = span.end;
    }
    if (cursor < text.length) {
      out.push({ text: text.slice(cursor) });
    }
    return out;
  }, [text, findings]);

  return (
    <p className="text-[15.5px] leading-[1.68] text-[var(--t-text)] text-pretty">
      &ldquo;
      {segments.map((seg, i) =>
        seg.id ? (
          <mark
            key={`${seg.id}-${i}`}
            onMouseEnter={() => onHoverId(seg.id ?? null)}
            onMouseLeave={() => onHoverId(null)}
            className={`cursor-pointer rounded-sm px-1 py-0.5 text-inherit transition-colors duration-150 ${
              activeId === seg.id
                ? 'bg-[var(--t-quote-active-bg)] underline decoration-[var(--t-accent)] decoration-2 underline-offset-4'
                : 'bg-[var(--t-quote-bg)] underline decoration-[var(--t-accent)]/50 decoration-1 underline-offset-4'
            }`}
          >
            {seg.text}
          </mark>
        ) : (
          <Fragment key={i}>{seg.text}</Fragment>
        ),
      )}
      &rdquo;
    </p>
  );
}

export function TestHeroAndWorkbench({
  clerkEnabled,
}: TestHeroAndWorkbenchProps) {
  const [selectedKey, setSelectedKey] = useState<SampleKey>('ecom');
  const [briefStage, setBriefStage] = useState<BriefStage>('v1');
  const [customText, setCustomText] = useState(DEFAULT_CUSTOM_MESSAGE);
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [clocks, setClocks] = useState<ClocksState>({
    sfo: '--:--',
    lon: '--:--',
    blr: '--:--',
  });
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const sync = () => setClocks(getFormattedClocks());
    const initial = window.setTimeout(sync, 0);
    const interval = window.setInterval(sync, 15_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, []);

  const customAnalysis = useMemo(() => {
    const safeInput =
      customText.trim().length >= 12
        ? customText
        : 'Paste at least 12 characters of a client note to scan signals.';
    const signals = scanMessageSignals(safeInput);
    const result = buildRuleOnlyAnalysis(safeInput, signals, {
      title: 'Live scanned message',
    });

    const findings: WorkbenchFinding[] = result.items
      .slice(0, 4)
      .map((item, idx) => ({
        id: `custom-${item.fieldKey}-${idx}`,
        label: item.label,
        status: item.status,
        quote: item.verbatimQuote ?? undefined,
      }));

    const confirmedCount = result.items.filter(
      (i) => i.status === 'confirmed',
    ).length;
    const totalCount = Math.max(1, result.items.length);
    const readinessPct = Math.round((confirmedCount / totalCount) * 100);
    const riskCount = result.items.filter(
      (i) => i.status !== 'confirmed',
    ).length;

    return {
      title: result.title,
      channel: 'Live scan',
      raw: customText,
      category:
        result.triageStatus === 'ready_to_build' ? 'Clear' : 'Needs reply',
      budget: result.budgetText,
      timeline: result.deadlineText,
      readiness: `${readinessPct}%`,
      riskLabel:
        result.riskLevel === 'high'
          ? `High risk · ${riskCount} flags`
          : result.riskLevel === 'medium'
            ? `${riskCount} risks flagged`
            : 'Low risk',
      riskTone:
        result.riskLevel === 'high'
          ? ('error' as const)
          : result.riskLevel === 'medium'
            ? ('warning' as const)
            : ('success' as const),
      ambiguitiesCount: riskCount,
      findings,
      questions: result.questions.slice(0, 4).map((q) => q.questionText),
    };
  }, [customText]);

  const presetMatch = PRESET_SAMPLES.find((s) => s.key === selectedKey);
  const activeData = selectedKey === 'custom' ? customAnalysis : (presetMatch ?? PRESET_SAMPLES[0]);
  const isResolvedPreview = selectedKey !== 'custom' && briefStage === 'v2' && presetMatch;

  const tabOptions: Array<{ key: SampleKey; label: string }> = [
    ...PRESET_SAMPLES.map((s) => ({ key: s.key, label: s.tabLabel })),
    { key: 'custom', label: 'Test your own' },
  ];

  function selectTab(nextKey: SampleKey) {
    setSelectedKey(nextKey);
    setBriefStage('v1');
    setActiveFindingId(null);
  }

  function handleTabKeyDown(
    e: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const nextIndex =
      e.key === 'ArrowRight'
        ? (index + 1) % tabOptions.length
        : (index - 1 + tabOptions.length) % tabOptions.length;
    selectTab(tabOptions[nextIndex].key);
    tabRefs.current[nextIndex]?.focus();
  }

  async function handleCopyQuestions() {
    const payload = activeData.questions
      .map((q, i) => `${i + 1}. ${q}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const riskBadgeStyle = isResolvedPreview
    ? 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]'
    : activeData.riskTone === 'error'
      ? 'bg-[var(--t-error-bg)] text-[var(--t-on-error-bg)]'
      : activeData.riskTone === 'success'
        ? 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]'
        : 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]';

  return (
    <section
      aria-labelledby="main-content"
      className="px-4 pt-12 pb-16 sm:px-6 md:pt-20 md:pb-24 lg:px-8"
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-12 md:gap-14">
        {/* Centered Editorial Hero */}
        <div className="test-enter mx-auto flex max-w-4xl flex-col items-center gap-6 text-center">
          <h1
            id="main-content"
            tabIndex={-1}
            className="test-font-display text-[clamp(2.35rem,1.7rem+2.8vw,4rem)] leading-[1.06] font-semibold tracking-[-0.03em] text-[var(--t-text-strong)] text-balance focus:outline-none"
          >
            Turn vague client messages into clear project briefs
          </h1>

          <p className="max-w-[40rem] text-[17.5px] leading-[1.6] text-[var(--t-text-secondary)] text-pretty sm:text-[19px]">
            BriefReady helps freelancers and small teams establish clear
            expectations, flag missing details, and prevent misunderstandings
            before starting a project.
          </p>

          <div className="flex flex-col items-center gap-3.5 pt-1">
            <div className="flex flex-wrap items-center justify-center gap-3.5">
              <TestHeroAuthCta clerkEnabled={clerkEnabled} />
              <TestDemoStartButton label="Try the demo" variant="secondary" />
            </div>
            <p className="text-[13.5px] text-[var(--t-text-muted)]">
              Launches an isolated sandbox with 3 sample client briefs &mdash; no
              sign-up required
            </p>
          </div>
        </div>

        {/* Full-Width Interactive Product Workbench */}
        <div
          id="workbench"
          className="scroll-mt-28 overflow-hidden rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] shadow-[var(--t-shadow-card)]"
        >
          {/* Workbench Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2.5 py-1 text-[12.5px] font-medium text-[var(--t-text-secondary)]">
                <FileSearch
                  className="h-4 w-4 text-[var(--t-accent)]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{activeData.channel}</span>
              </span>
              <span className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--t-text-strong)]">
                {activeData.title}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <span
                aria-label="Live world clocks"
                className="test-font-mono hidden text-[12.5px] text-[var(--t-text-muted)] tabular-nums sm:inline"
              >
                SFO {clocks.sfo} &middot; LON {clocks.lon} &middot; BLR{' '}
                {clocks.blr}
              </span>

              <div
                role="tablist"
                aria-label="Sample brief selector"
                className="inline-flex items-center rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-1"
              >
                {tabOptions.map((tab, index) => {
                  const isSelected = selectedKey === tab.key;
                  return (
                    <button
                      key={tab.key}
                      ref={(el) => {
                        tabRefs.current[index] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`wb-tab-${tab.key}`}
                      aria-selected={isSelected}
                      tabIndex={isSelected ? 0 : -1}
                      onClick={() => selectTab(tab.key)}
                      onKeyDown={(e) => handleTabKeyDown(e, index)}
                      className={`relative cursor-pointer rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition-colors duration-150 ${
                        isSelected
                          ? 'bg-[var(--t-surface-low)] text-[var(--t-text-strong)] after:absolute after:inset-x-2.5 after:bottom-0 after:border-b-2 after:border-[var(--t-accent)] after:content-[""]'
                          : 'text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Workbench Split Panes */}
          <div
            role="tabpanel"
            aria-labelledby={`wb-tab-${selectedKey}`}
            className="grid grid-cols-1 divide-y divide-[var(--t-hairline)] lg:grid-cols-12 lg:divide-x lg:divide-y-0"
          >
            {/* Left Pane: Raw Client Input + Interactive Quote Highlighting */}
            <div className="flex flex-col justify-between gap-6 bg-[var(--t-surface-card)] p-6 sm:p-8 lg:col-span-5">
              <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="test-font-mono text-[12.5px] font-medium text-[var(--t-text-secondary)]">
                    01 &middot; Raw client message
                  </span>
                  {selectedKey === 'custom' ? (
                    <button
                      type="button"
                      onClick={() => setCustomText(DEFAULT_CUSTOM_MESSAGE)}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-[var(--t-text-muted)] transition-colors hover:text-[var(--t-text-strong)]"
                    >
                      <RotateCcw
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>Reset sample</span>
                    </button>
                  ) : (
                    <span className="test-font-mono text-[12px] text-[var(--t-text-muted)]">
                      Trace verbatim quotes
                    </span>
                  )}
                </div>

                {selectedKey === 'custom' ? (
                  <div className="flex flex-col gap-2.5">
                    <label htmlFor="wb-custom-input" className="sr-only">
                      Paste a client message to preview rule scanning
                    </label>
                    <textarea
                      id="wb-custom-input"
                      rows={5}
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value)}
                      placeholder="Paste a client email or WhatsApp message..."
                      className="w-full resize-none rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-low)] p-4 text-[15px] leading-[1.6] text-[var(--t-text)] placeholder:text-[var(--t-text-muted)] focus:bg-[var(--t-surface-card)] focus:outline-none"
                    />
                    <p className="text-[12.5px] text-[var(--t-text-muted)]">
                      Live deterministic scan powered by BriefReady&rsquo;s
                      anti-assumption rule engine.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5">
                    <HighlightedRawText
                      text={activeData.raw}
                      findings={activeData.findings}
                      activeId={activeFindingId}
                      onHoverId={setActiveFindingId}
                    />
                  </div>
                )}

                {isResolvedPreview ? (
                  <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--t-success)]/35 bg-[var(--t-success-bg)]/45 p-4">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--t-on-success-bg)]">
                      <Link2
                        className="h-4 w-4 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>Client submitted /q/ clarification link</span>
                    </div>
                    <p className="text-[14px] leading-[1.55] text-[var(--t-text)]">
                      {presetMatch.v2ReplySummary}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    <span className="text-[12.5px] font-medium text-[var(--t-text-muted)]">
                      Extracted quote evidence
                    </span>
                    <ul className="flex flex-col gap-2">
                      {activeData.findings.map((finding) => {
                        const isActive = activeFindingId === finding.id;
                        const isConfirmed = finding.status === 'confirmed';
                        return (
                          <li key={finding.id}>
                            <button
                              type="button"
                              onClick={() =>
                                setActiveFindingId((prev) =>
                                  prev === finding.id ? null : finding.id,
                                )
                              }
                              onMouseEnter={() =>
                                setActiveFindingId(finding.id)
                              }
                              onMouseLeave={() => setActiveFindingId(null)}
                              onFocus={() => setActiveFindingId(finding.id)}
                              onBlur={() => setActiveFindingId(null)}
                              className={`flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left text-[13.5px] transition-colors duration-150 ${
                                isActive
                                  ? 'border-[var(--t-accent)] bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]'
                                  : 'border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text)] hover:border-[var(--t-control-border)]'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                {isConfirmed ? (
                                  <CheckCircle2
                                    className="h-4 w-4 shrink-0 text-[var(--t-success)]"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <AlertTriangle
                                    className="h-4 w-4 shrink-0 text-[var(--t-warning)]"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="truncate font-medium">
                                  {finding.label}
                                  {selectedKey === 'custom' && finding.quote
                                    ? ` — "${finding.quote}"`
                                    : ''}
                                </span>
                              </span>
                              <span className="test-font-mono shrink-0 text-[12px] text-[var(--t-text-muted)]">
                                {finding.quote ? 'Quoted' : 'Unstated'}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-[var(--t-hairline)] pt-4">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block h-2 w-2 rounded-full bg-[var(--t-success)]"
                    aria-hidden="true"
                  />
                  <span className="text-[13.5px] text-[var(--t-text-secondary)] tabular-nums">
                    {isResolvedPreview
                      ? 'All open questions resolved'
                      : `${activeData.ambiguitiesCount} open ${
                          activeData.ambiguitiesCount === 1 ? 'gap' : 'gaps'
                        } detected`}
                  </span>
                </div>
                <span className="test-font-mono text-[12.5px] text-[var(--t-accent)]">
                  {isResolvedPreview ? 'Version v2' : 'Quote-verified'}
                </span>
              </div>
            </div>

            {/* Right Pane: Structured Brief Output + v1 / v2 Reply Resolution Simulator */}
            <div className="flex flex-col justify-between gap-6 bg-[var(--t-surface-card)] p-6 sm:p-8 lg:col-span-7">
              <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="test-font-mono text-[12.5px] font-medium text-[var(--t-text-secondary)]">
                    02 &middot; Structured project analysis
                  </span>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {selectedKey !== 'custom' && (
                      <div
                        role="group"
                        aria-label="Brief resolution stage"
                        className="inline-flex items-center rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-0.5"
                      >
                        <button
                          type="button"
                          aria-pressed={briefStage === 'v1'}
                          onClick={() => setBriefStage('v1')}
                          className={`cursor-pointer rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors duration-150 ${
                            briefStage === 'v1'
                              ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)]'
                              : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                          }`}
                        >
                          v1 Scan
                        </button>
                        <button
                          type="button"
                          aria-pressed={briefStage === 'v2'}
                          onClick={() => setBriefStage('v2')}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors duration-150 ${
                            briefStage === 'v2'
                              ? 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]'
                              : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                          }`}
                        >
                          <GitCompare
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>v2 After /q/ reply</span>
                        </button>
                      </div>
                    )}

                    <span
                      role="status"
                      className={`test-font-mono inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12.5px] font-medium tabular-nums ${riskBadgeStyle}`}
                    >
                      {isResolvedPreview ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      ) : (
                        <AlertTriangle
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {isResolvedPreview
                          ? 'Ready to build · v2 diff'
                          : activeData.riskLabel}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Extracted Specs Grid */}
                <div className="grid grid-cols-2 gap-4 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5 sm:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <span className="text-[13px] text-[var(--t-text-muted)]">
                      Status
                    </span>
                    <span className="text-[16px] font-semibold text-[var(--t-text-strong)]">
                      {isResolvedPreview ? 'Ready to build' : activeData.category}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[13px] text-[var(--t-text-muted)]">
                      Budget
                    </span>
                    <span className="test-font-mono text-[15px] font-medium text-[var(--t-text-strong)] tabular-nums">
                      {isResolvedPreview ? presetMatch.v2Budget : activeData.budget}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[13px] text-[var(--t-text-muted)]">
                      Timeline
                    </span>
                    <span className="text-[15.5px] font-semibold text-[var(--t-text-strong)]">
                      {isResolvedPreview
                        ? presetMatch.v2Timeline
                        : activeData.timeline}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[13px] text-[var(--t-text-muted)]">
                      Clarity
                    </span>
                    <span
                      className={`test-font-mono text-[16px] font-medium tabular-nums ${
                        isResolvedPreview
                          ? 'text-[var(--t-success)]'
                          : 'text-[var(--t-accent)]'
                      }`}
                    >
                      {isResolvedPreview ? '100%' : activeData.readiness}
                    </span>
                  </div>
                </div>

                {/* Clarifying Questions (v1) OR Unblocked Tasks (v2) */}
                {isResolvedPreview ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14.5px] font-medium text-[var(--t-text-strong)]">
                        Unblocked kickoff tasks (auto-updated from client reply)
                      </span>
                      <span className="test-font-mono text-[12px] text-[var(--t-success)]">
                        Ready to start
                      </span>
                    </div>

                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {presetMatch.v2Tasks.map((task) => (
                        <li
                          key={task}
                          className="flex items-start gap-2.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-3.5"
                        >
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--t-success)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span className="text-[14px] leading-[1.5] text-[var(--t-text)]">
                            {task}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14.5px] font-medium text-[var(--t-text-strong)]">
                        Clarifying questions to send before kickoff
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyQuestions}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--t-accent)] transition-colors duration-150 hover:border-[var(--t-control-border)]"
                      >
                        {copied ? (
                          <Check
                            className="h-3.5 w-3.5 text-[var(--t-success)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                        <span aria-live="polite">
                          {copied ? 'Copied' : 'Copy questions'}
                        </span>
                      </button>
                    </div>

                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {activeData.questions.map((question) => (
                        <li
                          key={question}
                          className="flex items-start gap-2.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-3.5"
                        >
                          <HelpCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--t-warning)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span className="text-[14px] leading-[1.5] text-[var(--t-text)]">
                            {question}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {selectedKey !== 'custom' && (
                <div className="flex items-center justify-between gap-4 border-t border-[var(--t-hairline)] pt-4 text-[13px] text-[var(--t-text-muted)]">
                  <span>
                    {isResolvedPreview
                      ? 'Switch back to v1 Scan to inspect initial open risks'
                      : 'Click "v2 After /q/ reply" above to see how client answers unblock tasks'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
