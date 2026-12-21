'use client';

import { ChevronUp, RotateCcw, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface ChecklistItem {
  id: number;
  text: string;
  done: boolean;
}

interface RoadmapItem {
  id: number;
  title: string;
  status: 'In Progress' | 'Planned' | 'Research';
  eta: string;
  desc: string;
  votes: number;
  voted: boolean;
}

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 1, text: 'Confirm project goals & target audience', done: true },
  { id: 2, text: 'Lock deliverable list & revision cap', done: true },
  { id: 3, text: 'Collect brand kit, logos & Figma links', done: false },
  { id: 4, text: 'Confirm hard launch date instead of "ASAP"', done: false },
  { id: 5, text: 'Set milestone check-in dates across timezones', done: false },
];

const INITIAL_ROADMAP: RoadmapItem[] = [
  {
    id: 1,
    title: 'AI Scope & Effort Estimator',
    status: 'In Progress',
    eta: 'v1.5',
    desc: 'Estimate realistic hours from raw client briefs with uncertainty tags.',
    votes: 142,
    voted: false,
  },
  {
    id: 2,
    title: 'One-Click Notion & PDF Export',
    status: 'In Progress',
    eta: 'v2.0',
    desc: 'Export verified project briefs and deliverables checklists anywhere.',
    votes: 98,
    voted: true,
  },
  {
    id: 3,
    title: 'Optional Gmail & Slack Sync',
    status: 'Planned',
    eta: 'v2.0',
    desc: 'Pull client threads optionally after standalone intake is mastered.',
    votes: 76,
    voted: false,
  },
  {
    id: 4,
    title: 'Agency Queue & Seat Permissions',
    status: 'Research',
    eta: 'v2.1',
    desc: 'Share clarified briefs and capacity across small dev teams.',
    votes: 61,
    voted: false,
  },
];

const BADGE_STYLES: Record<RoadmapItem['status'], string> = {
  'In Progress': 'bg-indigo-500/15 text-indigo-500',
  Planned: 'bg-sky-500/15 text-sky-500',
  Research: 'bg-amber-500/15 text-amber-500',
};

export function KickoffAndRoadmapSection() {
  const [checklist, setChecklist] = useState<ChecklistItem[]>(DEFAULT_CHECKLIST);
  const [newItemText, setNewItemText] = useState('');
  const [roadmap, setRoadmap] = useState<RoadmapItem[]>(INITIAL_ROADMAP);

  const doneCount = checklist.filter((i) => i.done).length;
  const pct = checklist.length
    ? Math.round((doneCount / checklist.length) * 100)
    : 0;

  function handleAddChecklist(e: FormEvent) {
    e.preventDefault();
    const val = newItemText.trim();
    if (!val) return;
    setChecklist((prev) => [...prev, { id: Date.now(), text: val, done: false }]);
    setNewItemText('');
  }

  function handleToggleVote(id: number) {
    setRoadmap((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              voted: !item.voted,
              votes: item.votes + (item.voted ? -1 : 1),
            }
          : item,
      ),
    );
  }

  return (
    <section id="checklist" className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12">
      <div className="bento-card flex flex-col justify-between rounded-[28px] p-6 sm:p-8 lg:col-span-6">
        <div>
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-emerald-500">
                Interactive Preview
              </span>
              <h2 className="mt-0.5 text-[24px] font-semibold tracking-tight">
                Kickoff Brief Checklist
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setChecklist(DEFAULT_CHECKLIST)}
              className="flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-[12.5px] font-medium text-muted transition-colors hover:text-[var(--text-main)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>

          <div className="mb-5">
            <div className="mb-1.5 flex items-center justify-between font-mono text-[12.5px]">
              <span className="text-muted">Readiness Score</span>
              <span className="font-semibold text-emerald-500">
                {pct}% ({doneCount}/{checklist.length})
              </span>
            </div>
            <div className="bg-subtle h-2.5 w-full overflow-hidden rounded-full border border-[var(--border-subtle)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <ul className="max-h-[260px] space-y-2.5 overflow-y-auto pr-1">
            {checklist.map((item) => (
              <li
                key={item.id}
                className="bg-subtle flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] p-3 transition-colors hover:border-indigo-500/40"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() =>
                      setChecklist((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, done: !x.done } : x,
                        ),
                      )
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
                    setChecklist((prev) => prev.filter((x) => x.id !== item.id))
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

        <form onSubmit={handleAddChecklist} className="mt-5 flex items-center gap-2">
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

      <div className="bento-card flex flex-col rounded-[28px] p-6 sm:p-8 lg:col-span-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
              Product Roadmap
            </span>
            <h2 className="mt-0.5 text-[24px] font-semibold tracking-tight">
              What&apos;s launching next
            </h2>
          </div>
          <span className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1 font-mono text-[12px] text-muted">
            v1.5 &ndash; v2.1
          </span>
        </div>

        <div className="flex-1 space-y-3">
          {roadmap.map((item) => (
            <div
              key={item.id}
              className="bg-subtle flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] p-4 transition-colors hover:border-indigo-500/35"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14.5px] font-semibold">{item.title}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold ${BADGE_STYLES[item.status]}`}
                  >
                    {item.status}
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    {item.eta}
                  </span>
                </div>
                <p className="mt-1 truncate text-[13px] text-muted">{item.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => handleToggleVote(item.id)}
                aria-label={`Upvote ${item.title}`}
                aria-pressed={item.voted}
                className={`flex w-12 shrink-0 flex-col items-center justify-center rounded-xl border py-1.5 transition-all cursor-pointer ${
                  item.voted
                    ? 'border-indigo-500 bg-indigo-500 text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-muted hover:text-[var(--text-main)]'
                }`}
              >
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-[11.5px] font-semibold leading-none">
                  {item.votes}
                </span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
