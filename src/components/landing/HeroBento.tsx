import { Compass, Hexagon, Layers, Orbit, Sparkles, Zap } from 'lucide-react';
import { HeroAuthCta } from '@/components/AuthButtons';
import { DemoStartButton } from '@/components/DemoStartButton';
import { SpotlightCard } from '@/components/SpotlightCard';
import { OrbitalStage } from '@/components/landing/OrbitalStage';

interface HeroBentoProps {
  clerkEnabled: boolean;
}

const TRUSTED_BRANDS = [
  { name: 'OrbitLab', icon: Orbit },
  { name: 'NovaDesk', icon: Sparkles },
  { name: 'StackFlow', icon: Layers },
  { name: 'PulseGrid', icon: Zap },
  { name: 'Meridian', icon: Compass },
  { name: 'Vectorly', icon: Hexagon },
];

export function HeroBento({ clerkEnabled }: HeroBentoProps) {
  return (
    <section
      aria-labelledby="hero-heading"
      className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12"
    >
      <div className="flex flex-col gap-3 sm:gap-4 lg:col-span-6">
        <SpotlightCard className="bento-card flex min-h-[420px] flex-1 flex-col justify-between rounded-[28px] p-8 sm:p-11 lg:min-h-[500px] lg:p-12">
          <div className="relative z-10 space-y-6">
            <div className="bg-subtle inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] px-4 py-1.5 text-[12.5px] font-medium text-muted">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              <span>BriefReady v3.0 &middot; Clarify Before You Commit</span>
            </div>

            <h1
              id="hero-heading"
              className="text-[36px] leading-[1.08] font-semibold tracking-[-0.035em] sm:text-[48px] xl:text-[56px]"
            >
              Briefs That Think Ahead,
              <span className="mt-1 block text-muted">
                Across Time And Space
              </span>
            </h1>

            <p className="max-w-[52ch] text-[15.5px] leading-relaxed text-muted sm:text-[17px]">
              BriefReady was created to solve one of the most common challenges
              in freelance work: unclear client requirements. Our goal is to
              help freelancers and small teams establish clear expectations,
              identify missing information and avoid unnecessary
              misunderstandings before starting a project.
            </p>
          </div>

          <div className="relative z-10 mt-9 space-y-3.5">
            <div className="flex flex-wrap items-center gap-3.5">
              <HeroAuthCta clerkEnabled={clerkEnabled} />
              <DemoStartButton label="Try the demo" variant="secondary" />
            </div>
            <p className="text-[13px] leading-relaxed text-muted">
              Click <strong>Try the demo</strong> for an isolated workspace
              pre-loaded with 3 realistic client scenarios &mdash; no sign-up
              required.
            </p>
          </div>
        </SpotlightCard>

        <div className="bento-card overflow-hidden rounded-[28px] px-6 py-6 sm:px-8">
          <p className="mb-3.5 font-mono text-[12.5px] uppercase tracking-wider text-muted">
            Trusted by freelancers &amp; studios worldwide
          </p>
          <div className="marquee-mask overflow-hidden">
            <div className="animate-marquee flex w-max items-center gap-10 text-muted/80">
              {[...TRUSTED_BRANDS, ...TRUSTED_BRANDS].map((brand, index) => {
                const Icon = brand.icon;
                return (
                  <span
                    key={`${brand.name}-${index}`}
                    className="inline-flex items-center gap-2 text-[15px] font-semibold"
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{brand.name}</span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <OrbitalStage />
    </section>
  );
}
