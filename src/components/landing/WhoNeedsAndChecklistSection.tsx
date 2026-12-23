'use client';

import {
  Briefcase,
  Clapperboard,
  Code2,
  Palette,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { SpotlightCard } from '@/components/SpotlightCard';

type CraftKey = 'designers' | 'agencies' | 'video' | 'consultants';

interface ChecklistItem {
  id: number;
  text: string;
  done: boolean;
}

interface CraftProfile {
  key: CraftKey;
  title: string;
  desc: string;
  icon: typeof Palette;
  tint: string;
  ring: string;
  checklist: ChecklistItem[];
}

const CRAFT_PROFILES: CraftProfile[] = [
  {
    key: 'designers',
    title: 'Freelance Designers',
    desc: 'Lock brand specs, moodboards, and revision limits before opening Figma.',
    icon: Palette,
    tint: 'bg-indigo-500/10 text-indigo-500',
    ring: 'border-indigo-500/50 ring-1 ring-indigo-500/25',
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
    title: 'Dev Studios & Agencies',
    desc: 'Turn discovery calls into crisp sprint checklists and milestone sign-offs.',
    icon: Code2,
    tint: 'bg-sky-500/10 text-sky-500',
    ring: 'border-sky-500/50 ring-1 ring-sky-500/25',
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
    title: 'Video Editors & Creators',
    desc: 'Track raw footage links, aspect ratios, scripts, and delivery formats in one place.',
    icon: Clapperboard,
    tint: 'bg-fuchsia-500/10 text-fuchsia-500',
    ring: 'border-fuchsia-500/50 ring-1 ring-fuchsia-500/25',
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
    title: 'Independent Consultants',
    desc: 'Standardize onboarding questionnaires, retainers, and executive deliverables.',
    icon: Briefcase,
    tint: 'bg-emerald-500/10 text-emerald-500',
    ring: 'border-emerald-500/50 ring-1 ring-emerald-500/25',
    checklist: [
      { id: 401, text: 'Confirm primary business KPIs & success metrics', done: true },
      { id: 402, text: 'Gather stakeholder access & existing audit docs', done: false },
      { id: 403, text: 'Lock weekly cadence & async feedback channels', done: true },
      { id: 404, text: 'Define exact executive deck / report deliverables', done: false },
      { id: 405, text: 'Sign retainer boundaries & response SLA', done: false },
    ],
  },
];

export function WhoNeedsAndChecklistSection() {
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

  const activeProfile =
    CRAFT_PROFILES.find((p) => p.key === selectedCraft) ?? CRAFT_PROFILES[0];
  const currentList = checklistsByCraft[selectedCraft];
  const doneCount = currentList.filter((i) => i.done).length;
  const pct = currentList.length
    ? Math.round((doneCount / currentList.length) * 100)
    : 0;

  function handleAddItem(e: FormEvent) {
    e.preventDefault();
    const val = newItemText.trim();
    if (!val) return;
    setChecklistsByCraft((prev) => ({
      ...prev,
      [selectedCraft]: [
        ...prev[selectedCraft],
        { id: Date.now(), text: val, done: false },
      ],
    }));
    setNewItemText('');
  }

  function handleResetActive() {
    setChecklistsByCraft((prev) => ({
      ...prev,
      [selectedCraft]: activeProfile.checklist.map((i) => ({ ...i })),
    }));
  }

  return (
    <section id="who-needs" className="scroll-mt-28 space-y-4">
      <div className="flex flex-col justify-between gap-2 px-1 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
            Who Needs BriefReady
          </span>
          <h2 className="mt-0.5 text-[28px] font-semibold tracking-tight sm:text-[34px]">
            Built for every independent craft
          </h2>
        </div>
        <p className="max-w-md text-[14.5px] text-muted">
          Eliminate vague scopes, endless revision loops, and scattered client
          feedback. Select a role to preview its kickoff brief checklist.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12">
        {/* Left 7 cols: 2x2 Interactive Craft Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:col-span-7">
          {CRAFT_PROFILES.map((item) => {
            const Icon = item.icon;
            const isActive = item.key === selectedCraft;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSelectedCraft(item.key)}
                aria-pressed={isActive}
                className="text-left cursor-pointer"
              >
                <SpotlightCard
                  className={`bento-card flex h-full min-h-[215px] flex-col justify-between rounded-[26px] p-6 transition-all ${
                    isActive
                      ? item.ring
                      : 'hover:-translate-y-0.5 hover:border-indigo-500/30'
                  }`}
                >
                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div
                      className={`flex h-12 w-12 items-center justify-center rounded-2xl ${item.tint}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 font-mono text-[10.5px] font-semibold ${
                        isActive
                          ? 'bg-indigo-500 text-white'
                          : 'bg-subtle text-muted'
                      }`}
                    >
                      {isActive ? 'Active Checklist' : 'Preview'}
                    </span>
                  </div>
                  <div className="relative z-10 mt-6">
                    <h3 className="text-[19px] font-semibold tracking-tight">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
                      {item.desc}
                    </p>
                  </div>
                </SpotlightCard>
              </button>
            );
          })}
        </div>

        {/* Right 5 cols: Live Role-Synced Kickoff Brief Checklist */}
        <div
          id="checklist"
          className="bento-card flex flex-col justify-between rounded-[28px] p-6 sm:p-8 lg:col-span-5"
        >
          <div>
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-emerald-500">
                  Interactive Checklist &middot; {activeProfile.title}
                </span>
                <h3 className="mt-0.5 text-[22px] font-semibold tracking-tight">
                  Kickoff Brief Checklist
                </h3>
              </div>
              <button
                type="button"
                onClick={handleResetActive}
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-[12.5px] font-medium text-muted transition-colors hover:text-[var(--text-main)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>

            <div className="mb-5">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[12.5px]">
                <span className="text-muted">Readiness Score</span>
                <span className="font-semibold text-emerald-500">
                  {pct}% ({doneCount}/{currentList.length})
                </span>
              </div>
              <div className="bg-subtle h-2.5 w-full overflow-hidden rounded-full border border-[var(--border-subtle)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            <ul className="subtle-scrollbar max-h-[270px] space-y-2.5 overflow-y-auto pr-1.5">
              {currentList.map((item) => (
                <li
                  key={item.id}
                  className="bg-subtle flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] p-3 transition-colors hover:border-indigo-500/40"
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input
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
                      className="h-4 w-4 shrink-0 rounded accent-indigo-500"
                    />
                    <span
                      className={`truncate text-[13.5px] ${
                        item.done ? 'text-muted line-through' : ''
                      }`}
                    >
                      {item.text}
                    </span>
                  </label>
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
                    className="p-1 text-muted hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <form onSubmit={handleAddItem} className="mt-5 flex items-center gap-2">
            <label htmlFor="new-checklist-item" className="sr-only">
              Add custom kickoff requirement
            </label>
            <input
              id="new-checklist-item"
              type="text"
              value={newItemText}
              onChange={(e) => setNewItemText(e.target.value)}
              placeholder="Add custom kickoff requirement..."
              className="bg-subtle flex-1 rounded-full border border-[var(--border-subtle)] px-4 py-2.5 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <button
              type="submit"
              className="shrink-0 rounded-full bg-[#18181b] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              Add
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
