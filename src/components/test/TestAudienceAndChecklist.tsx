'use client';

import {
  ArrowRight,
  Briefcase,
  Check,
  CheckCheck,
  Clapperboard,
  Code2,
  MinusCircle,
  Palette,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';

type CraftKey = 'designers' | 'agencies' | 'video' | 'consultants';

interface ChecklistItem {
  id: number;
  text: string;
  done: boolean;
}

interface CraftProfile {
  key: CraftKey;
  num: string;
  title: string;
  stackSummary: string;
  desc: string;
  icon: typeof Palette;
  stackIntake: string;
  stackHandoff: string;
  fitIf: string;
  skipIf: string;
  quickSuggestions: string[];
  checklist: ChecklistItem[];
}

const CRAFT_PROFILES: CraftProfile[] = [
  {
    key: 'designers',
    num: '01',
    title: 'Freelance Designers',
    stackSummary: 'Figma · Webflow · Brand handoffs',
    desc: 'Lock brand specs, moodboards, and revision limits before opening Figma.',
    icon: Palette,
    stackIntake: 'Client DMs & email',
    stackHandoff: 'Figma, Webflow & brand kits',
    fitIf: 'Clients give vague visual directions or ask for extra screens mid-design',
    skipIf: 'An internal design lead already hands you locked component specs',
    quickSuggestions: ['Approve font license', 'Confirm 50% deposit'],
    checklist: [
      { id: 101, text: 'Lock brand colors, typography & logo assets', done: true },
      { id: 102, text: 'Agree on screen count & responsive breakpoints', done: true },
      { id: 103, text: 'Cap revision rounds before Figma handoff', done: false },
      { id: 104, text: 'Confirm final delivery format (Figma / SVG / Kit)', done: false },
      { id: 105, text: 'Approve launch milestone dates & deposit', done: false },
    ],
  },
  {
    key: 'agencies',
    num: '02',
    title: 'Dev Studios & Agencies',
    stackSummary: 'Next.js · Linear · Client APIs',
    desc: 'Turn discovery calls into crisp sprint checklists and milestone sign-offs.',
    icon: Code2,
    stackIntake: 'Discovery notes & Slack',
    stackHandoff: 'GitHub, Linear & sprint board',
    fitIf: 'Sales calls end with "ASAP" deadlines, missing API owners, or tight budgets',
    skipIf: 'Every project starts with a signed engineering PRD and fixed backlog',
    quickSuggestions: ['Confirm hosting access', 'Freeze v1 integrations'],
    checklist: [
      { id: 201, text: 'Separate MVP features from Phase 2 backlog', done: true },
      { id: 202, text: 'Confirm API keys, auth & payment provider', done: false },
      { id: 203, text: 'Assign copy, image & domain ownership', done: false },
      { id: 204, text: 'Verify realistic deadline vs. sprint capacity', done: true },
      { id: 205, text: 'Lock acceptance criteria for staging sign-off', done: false },
    ],
  },
  {
    key: 'video',
    num: '03',
    title: 'Video Editors & Creators',
    stackSummary: 'Premiere · Frame.io · Drive',
    desc: 'Track raw footage links, aspect ratios, scripts, and delivery formats in one place.',
    icon: Clapperboard,
    stackIntake: 'Voice notes & briefs',
    stackHandoff: 'Premiere, Drive & Frame.io',
    fitIf: 'You chase missing footage links, music licenses, or late aspect-ratio changes',
    skipIf: 'Your producer already sends complete shot lists and locked timelines',
    quickSuggestions: ['Confirm frame rate & codec', 'Lock thumbnail scope'],
    checklist: [
      { id: 301, text: 'Collect raw footage cloud folder & audio stems', done: true },
      { id: 302, text: 'Confirm aspect ratios (16:9 hero vs. 9:16 reels)', done: true },
      { id: 303, text: 'Approve script, music licensing & lower-thirds', done: false },
      { id: 304, text: 'Decide burned-in captions vs. separate SRT files', done: false },
      { id: 305, text: 'Lock cutdown count & feedback turnaround window', done: false },
    ],
  },
  {
    key: 'consultants',
    num: '04',
    title: 'Independent Consultants',
    stackSummary: 'Notion · Decks · Retainers',
    desc: 'Standardize onboarding questionnaires, retainers, and executive deliverables.',
    icon: Briefcase,
    stackIntake: 'Intro calls & email',
    stackHandoff: 'Notion, audit decks & retainers',
    fitIf: 'Stakeholders align slowly or expect ad-hoc deliverables outside retainer hours',
    skipIf: 'You bill purely hourly with no fixed milestone or deliverable gate',
    quickSuggestions: ['Schedule kickoff review', 'Define stakeholder sign-off'],
    checklist: [
      { id: 401, text: 'Confirm primary business KPIs & success metrics', done: true },
      { id: 402, text: 'Gather stakeholder access & existing audit docs', done: false },
      { id: 403, text: 'Lock weekly cadence & async feedback channels', done: true },
      { id: 404, text: 'Define exact executive deck / report deliverables', done: false },
      { id: 405, text: 'Sign retainer boundaries & response SLA', done: false },
    ],
  },
];

export function TestAudienceAndChecklist() {
  const [selectedCraft, setSelectedCraft] = useState<CraftKey>('designers');
  const [checklistsByCraft, setChecklistsByCraft] = useState<
    Record<CraftKey, ChecklistItem[]>
  >(() => ({
    designers: CRAFT_PROFILES[0].checklist.map((i) => ({ ...i })),
    agencies: CRAFT_PROFILES[1].checklist.map((i) => ({ ...i })),
    video: CRAFT_PROFILES[2].checklist.map((i) => ({ ...i })),
    consultants: CRAFT_PROFILES[3].checklist.map((i) => ({ ...i })),
  }));
  const [newItemText, setNewItemText] = useState('');
  const [nextItemId, setNextItemId] = useState(1000);

  const activeProfile =
    CRAFT_PROFILES.find((p) => p.key === selectedCraft) ?? CRAFT_PROFILES[0];
  const currentList = checklistsByCraft[selectedCraft];
  const doneCount = currentList.filter((i) => i.done).length;
  const pct = currentList.length
    ? Math.round((doneCount / currentList.length) * 100)
    : 0;
  const allDone = currentList.length > 0 && doneCount === currentList.length;

  function addRequirement(text: string) {
    const val = text.trim();
    if (!val) return;
    const id = nextItemId;
    setNextItemId((prev) => prev + 1);
    setChecklistsByCraft((prev) => ({
      ...prev,
      [selectedCraft]: [...prev[selectedCraft], { id, text: val, done: false }],
    }));
  }

  function handleAddItem(e: FormEvent) {
    e.preventDefault();
    if (!newItemText.trim()) return;
    addRequirement(newItemText);
    setNewItemText('');
  }

  function handleToggleAll() {
    setChecklistsByCraft((prev) => ({
      ...prev,
      [selectedCraft]: prev[selectedCraft].map((item) => ({
        ...item,
        done: !allDone,
      })),
    }));
  }

  function handleResetActive() {
    setChecklistsByCraft((prev) => ({
      ...prev,
      [selectedCraft]: activeProfile.checklist.map((i) => ({ ...i })),
    }));
  }

  const availableSuggestions = activeProfile.quickSuggestions.filter(
    (s) =>
      !currentList.some((item) => item.text.toLowerCase() === s.toLowerCase()),
  );

  const ActiveIcon = activeProfile.icon;

  return (
    <section
      id="who-needs"
      className="scroll-mt-28 border-t border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-20 sm:px-6 md:py-24 lg:px-8"
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-10">
        {/* Section Header */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="flex max-w-2xl flex-col gap-3">
            <span className="test-font-mono text-[13px] font-medium text-[var(--t-accent)]">
              Who needs BriefReady
            </span>
            <h2 className="test-font-display text-[clamp(1.75rem,1.35rem+1.6vw,2.5rem)] leading-[1.12] font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] text-balance">
              See where BriefReady fits in your stack
            </h2>
          </div>
          <p className="max-w-md text-[15.5px] leading-[1.55] text-[var(--t-text-secondary)]">
            BriefReady sits between messy client messages and your production
            tools — pick a discipline to inspect its fit and kickoff gate.
          </p>
        </div>

        {/* 4 / 8 Asymmetric Stage: Left Role & Stack Rail | Right Scope Gate Sheet */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left 4 Cols: Numbered Role & Stack Index Rail */}
          <div className="overflow-hidden rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] shadow-[var(--t-shadow-card)] lg:col-span-4">
            <div className="border-b border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-5 py-3.5">
              <span className="test-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
                Select your discipline
              </span>
            </div>

            <div className="divide-y divide-[var(--t-hairline)]">
              {CRAFT_PROFILES.map((item) => {
                const Icon = item.icon;
                const isActive = item.key === selectedCraft;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSelectedCraft(item.key)}
                    aria-pressed={isActive}
                    className={`relative flex w-full cursor-pointer items-start justify-between gap-3 px-5 py-4 text-left transition-colors duration-150 ${
                      isActive
                        ? 'bg-[var(--t-surface-low)] after:absolute after:inset-y-0 after:left-0 after:w-[3px] after:bg-[var(--t-accent)] after:content-[""]'
                        : 'hover:bg-[var(--t-surface-low)]/55'
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 ${
                          isActive
                            ? 'border-[var(--t-accent)]/30 bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]'
                            : 'border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)]'
                        }`}
                      >
                        <Icon
                          className="h-[18px] w-[18px]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`test-font-mono text-[12px] tabular-nums ${
                              isActive
                                ? 'font-medium text-[var(--t-accent)]'
                                : 'text-[var(--t-text-muted)]'
                            }`}
                          >
                            {item.num}
                          </span>
                          <span className="test-font-display truncate text-[17px] font-semibold tracking-[-0.015em] text-[var(--t-text-strong)]">
                            {item.title}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[13.5px] text-[var(--t-text-secondary)]">
                          {item.stackSummary}
                        </p>
                      </div>
                    </div>

                    <ArrowRight
                      className={`mt-2 h-4 w-4 shrink-0 transition-opacity duration-150 ${
                        isActive
                          ? 'text-[var(--t-accent)] opacity-100'
                          : 'opacity-0'
                      }`}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 8 Cols: Wide Scope Gate Specification Sheet */}
          <div
            id="checklist"
            className="scroll-mt-28 overflow-hidden rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] shadow-[var(--t-shadow-card)] lg:col-span-8"
          >
            {/* 1. Sheet Header & Readiness Bar */}
            <div className="flex flex-col gap-5 border-b border-[var(--t-hairline)] p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--t-accent)]/25 bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]">
                    <ActiveIcon
                      className="h-5 w-5"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </span>
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="test-font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)] sm:text-[24px]">
                        {activeProfile.title}
                      </h3>
                      <span
                        className={`test-font-mono rounded-md px-2.5 py-0.5 text-[12px] font-medium ${
                          allDone
                            ? 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]'
                            : 'bg-[var(--t-surface-low)] text-[var(--t-text-secondary)]'
                        }`}
                      >
                        {allDone ? 'Kickoff ready' : 'In review'}
                      </span>
                    </div>
                    <p className="max-w-xl text-[15px] leading-[1.55] text-[var(--t-text-secondary)]">
                      {activeProfile.desc}
                    </p>
                  </div>
                </div>

                {/* Controls + Numeric Readiness Figure */}
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <div className="flex items-baseline gap-2 pr-1">
                    <span className="test-font-display text-[28px] leading-none font-semibold tracking-[-0.02em] text-[var(--t-text-strong)] tabular-nums">
                      {pct}%
                    </span>
                    <span className="test-font-mono text-[12.5px] text-[var(--t-text-muted)] tabular-nums">
                      {doneCount}/{currentList.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentList.length === 0}
                      onClick={handleToggleAll}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--t-text-secondary)] transition-colors duration-150 hover:border-[var(--t-control-border)] hover:text-[var(--t-text-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCheck
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{allDone ? 'Clear all' : 'Mark all'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleResetActive}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--t-text-secondary)] transition-colors duration-150 hover:border-[var(--t-control-border)] hover:text-[var(--t-text-strong)]"
                    >
                      <RotateCcw
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
              </div>

              <div
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Kickoff readiness score"
                className="h-2 w-full overflow-hidden rounded-full bg-[var(--t-surface-high)]"
              >
                <div
                  className={`h-full rounded-full transition-[width,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    allDone ? 'bg-[var(--t-success)]' : 'bg-[var(--t-accent)]'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            {/* 2. Stack Fit Strip: Workflow Placement + Best Fit / Skip Check */}
            <div className="border-b border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-6 py-5 sm:px-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="test-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
                  Where BriefReady sits
                </span>

                <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
                  <span className="rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-3 py-1 text-[var(--t-text-secondary)]">
                    {activeProfile.stackIntake}
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--t-text-muted)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="rounded-lg border border-[var(--t-accent)]/35 bg-[var(--t-accent-soft)] px-3 py-1 font-medium text-[var(--t-on-accent-soft)]">
                    BriefReady gate
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--t-text-muted)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-3 py-1 text-[var(--t-text-strong)] font-medium">
                    {activeProfile.stackHandoff}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[var(--t-hairline)] pt-4 sm:grid-cols-2">
                <div className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--t-success)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <p className="text-[13.5px] leading-[1.5] text-[var(--t-text)]">
                    <span className="font-semibold text-[var(--t-text-strong)]">
                      Best fit if:{' '}
                    </span>
                    {activeProfile.fitIf}
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <MinusCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--t-text-muted)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <p className="text-[13.5px] leading-[1.5] text-[var(--t-text-secondary)]">
                    <span className="font-semibold text-[var(--t-text-strong)]">
                      Skip if:{' '}
                    </span>
                    {activeProfile.skipIf}
                  </p>
                </div>
              </div>
            </div>

            {/* 3. Hairline-Separated Interactive Checklist (No Scroll Trap) */}
            <div className="px-6 py-2 sm:px-8">
              {currentList.length === 0 ? (
                <p className="py-8 text-center text-[14.5px] text-[var(--t-text-muted)]">
                  No kickoff requirements left in this sheet — add one below or
                  click Reset.
                </p>
              ) : (
                <div className="divide-y divide-[var(--t-hairline)]">
                  {currentList.map((item) => {
                    const inputId = `chk-${selectedCraft}-${item.id}`;
                    return (
                      <div
                        key={item.id}
                        className="group flex items-center justify-between gap-4 py-2"
                      >
                        <label
                          htmlFor={inputId}
                          className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3.5 py-2"
                        >
                          <input
                            id={inputId}
                            type="checkbox"
                            checked={item.done}
                            onChange={() =>
                              setChecklistsByCraft((prev) => ({
                                ...prev,
                                [selectedCraft]: prev[selectedCraft].map((x) =>
                                  x.id === item.id ? { ...x, done: !x.done } : x,
                                ),
                              }))
                            }
                            className="test-checkbox"
                          />
                          <span
                            className={`min-w-0 flex-1 break-words text-[15.5px] leading-[1.45] transition-colors duration-150 ${
                              item.done
                                ? 'text-[var(--t-text-muted)] line-through'
                                : 'font-medium text-[var(--t-text)]'
                            }`}
                          >
                            {item.text}
                          </span>
                        </label>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span
                            className={`test-font-mono hidden text-[11.5px] sm:inline ${
                              item.done
                                ? 'text-[var(--t-success)]'
                                : 'text-[var(--t-text-muted)]'
                            }`}
                          >
                            {item.done ? 'Confirmed' : 'Open'}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              setChecklistsByCraft((prev) => ({
                                ...prev,
                                [selectedCraft]: prev[selectedCraft].filter(
                                  (x) => x.id !== item.id,
                                ),
                              }))
                            }
                            aria-label={`Remove ${item.text}`}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--t-text-muted)] transition-colors duration-150 hover:bg-[var(--t-surface-low)] hover:text-[var(--t-error)]"
                          >
                            <X
                              className="h-4 w-4"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. Quick Suggestions & Custom Requirement Input */}
            <div className="flex flex-col gap-3 border-t border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-6 py-5 sm:px-8">
              {availableSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12.5px] text-[var(--t-text-muted)]">
                    Quick add:
                  </span>
                  {availableSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => addRequirement(suggestion)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-2.5 py-1 text-[12.5px] font-medium text-[var(--t-text-secondary)] transition-colors duration-150 hover:border-[var(--t-accent)] hover:text-[var(--t-text-strong)]"
                    >
                      <Plus
                        className="h-3.5 w-3.5 text-[var(--t-accent)]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{suggestion}</span>
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddItem} className="flex items-center gap-2.5">
                <label htmlFor="new-req-input" className="sr-only">
                  Add kickoff requirement
                </label>
                <input
                  id="new-req-input"
                  type="text"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  placeholder="Add custom kickoff requirement"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-4 py-2 text-[15px] text-[var(--t-text)] placeholder:text-[var(--t-text-muted)] transition-colors duration-150 focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-11 shrink-0 cursor-pointer rounded-xl bg-[var(--t-primary)] px-5 py-2 text-[14.5px] font-medium text-[var(--t-on-primary)] transition-colors duration-150 hover:bg-[var(--t-primary-hover)]"
                >
                  Add
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
