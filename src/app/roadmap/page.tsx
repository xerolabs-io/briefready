import type { Metadata } from 'next';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { RoadmapView } from '@/components/roadmap/RoadmapView';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export const metadata: Metadata = {
  title: 'Roadmap',
  description: 'BriefReady upcoming features, future plans, and live product milestones.',
  alternates: { canonical: '/roadmap' },
};

export default function RoadmapPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="roadmap" />

        <main className="flex-1">
          <RoadmapView />
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
