import { Briefcase, Clapperboard, Code2, Palette } from 'lucide-react';
import { SpotlightCard } from '@/components/SpotlightCard';

const AUDIENCES = [
  {
    title: 'Freelance Designers',
    desc: 'Lock brand specs, moodboards, and revision limits before opening Figma.',
    icon: Palette,
    tint: 'bg-indigo-500/10 text-indigo-500',
  },
  {
    title: 'Dev Studios & Agencies',
    desc: 'Turn discovery calls into crisp sprint checklists and milestone sign-offs.',
    icon: Code2,
    tint: 'bg-sky-500/10 text-sky-500',
  },
  {
    title: 'Video Editors & Creators',
    desc: 'Track raw footage links, aspect ratios, scripts, and delivery formats in one place.',
    icon: Clapperboard,
    tint: 'bg-fuchsia-500/10 text-fuchsia-500',
  },
  {
    title: 'Independent Consultants',
    desc: 'Standardize onboarding questionnaires, retainers, and executive deliverables.',
    icon: Briefcase,
    tint: 'bg-emerald-500/10 text-emerald-500',
  },
];

export function WhoNeedsSection() {
  return (
    <section id="who-needs" className="space-y-3 sm:space-y-4">
      <div className="flex flex-col justify-between gap-2 px-1 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
            Who Needs BriefReady
          </span>
          <h2 className="mt-0.5 text-[26px] font-semibold tracking-tight sm:text-[32px]">
            Built for every independent craft
          </h2>
        </div>
        <p className="max-w-md text-[14px] text-muted">
          Eliminate vague scopes, endless revision loops, and scattered client
          feedback before committing hours.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {AUDIENCES.map((item) => {
          const Icon = item.icon;
          return (
            <SpotlightCard
              key={item.title}
              className="bento-card flex min-h-[210px] flex-col justify-between rounded-[26px] p-6"
            >
              <div
                className={`relative z-10 mb-5 flex h-11 w-11 items-center justify-center rounded-2xl ${item.tint}`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="relative z-10">
                <h3 className="text-[18px] font-semibold tracking-tight">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
                  {item.desc}
                </p>
              </div>
            </SpotlightCard>
          );
        })}
      </div>
    </section>
  );
}
