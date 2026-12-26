import type { Metadata } from 'next';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { LandingHeroWorkbench } from '@/components/landing/LandingHeroWorkbench';
import { LandingPricingSection } from '@/components/landing/LandingPricingSection';
import { LandingWhoNeedsSection } from '@/components/landing/LandingWhoNeedsSection';
import { LandingWorkflowSection } from '@/components/landing/LandingWorkflowSection';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export const metadata: Metadata = {
  title: {
    absolute: 'BriefReady — Clarify Before You Commit',
  },
  description:
    'BriefReady helps freelancers and small teams turn unclear client requests into verified briefs, one-time clarification links, and structured tasks before starting work.',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'BriefReady — Clarify Before You Commit',
    description:
      'Flag vague client requests, generate one-time clarification links, and protect weekly capacity before committing.',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BriefReady — Clarify Before You Commit',
    description:
      'Flag vague client requests, generate one-time clarification links, and protect weekly capacity before committing.',
  },
};

export default function HomePage() {
  const clerkEnabled = hasClerkPublicConfig();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'BriefReady',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    description:
      'Evidence-grounded client brief analyzer, one-time clarification link generator, and clarity-linked task board for freelancers.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };

  return (
    <div className="home-page-shell flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <SiteHeader clerkEnabled={clerkEnabled} activeRoute="home" />

      <main className="flex-1">
        <LandingHeroWorkbench clerkEnabled={clerkEnabled} />
        <LandingWorkflowSection />
        <LandingWhoNeedsSection />
        <LandingPricingSection />
      </main>

      <div className="border-t border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1280px]">
          <SiteFooter />
        </div>
      </div>
    </div>
  );
}
