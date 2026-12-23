import type { Metadata } from 'next';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { HeroBento } from '@/components/landing/HeroBento';
import { PricingSection } from '@/components/landing/PricingSection';
import { WhoNeedsAndChecklistSection } from '@/components/landing/WhoNeedsAndChecklistSection';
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
    <div className="min-h-screen p-3 sm:p-5 lg:p-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <div className="mx-auto max-w-[1440px] space-y-4 sm:space-y-5">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="home" />

        <main className="animate-fade-in space-y-4 sm:space-y-5">
          <HeroBento clerkEnabled={clerkEnabled} />
          <WhoNeedsAndChecklistSection />
          <PricingSection clerkEnabled={clerkEnabled} />
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
