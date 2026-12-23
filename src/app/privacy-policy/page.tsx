import type { Metadata } from 'next';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { PrivacyPolicyView } from '@/components/legal/PrivacyPolicyView';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'Learn how BriefReady collects, processes, and protects client briefs, clarification links, and workspace data.',
  alternates: { canonical: '/privacy-policy' },
  openGraph: {
    title: 'Privacy Policy | BriefReady',
    description:
      'BriefReady privacy, AI data processing, and security practices.',
    url: '/privacy-policy',
  },
  twitter: {
    card: 'summary',
    title: 'Privacy Policy | BriefReady',
    description:
      'BriefReady privacy, AI data processing, and security practices.',
  },
};

export default function PrivacyPolicyPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4">
        <SiteHeader clerkEnabled={clerkEnabled} activeRoute="privacy-policy" />

        <main className="flex-1">
          <PrivacyPolicyView />
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
