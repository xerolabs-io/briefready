import type { Metadata } from 'next';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export const metadata: Metadata = {
  title: 'My Projects',
  robots: { index: false, follow: false },
};

export default function ProjectsIndexPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="projects" />

        <main className="flex-1">
          <section className="bento-card rounded-[28px] p-7 sm:p-10">
            <span className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-indigo-500">
              Workspace
            </span>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">
              My Projects
            </h1>
            <p className="mt-3 max-w-2xl text-sm text-muted">
              Projects page placeholder. Content will be added next.
            </p>
          </section>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
