'use client';

import { useAuth } from '@clerk/nextjs';
import Link from 'next/link';
import { useState } from 'react';
import { ContactUsModal } from '@/components/ContactUsModal';

interface SiteFooterClientProps {
  initialClerkSignedIn: boolean;
  isDemoSignedIn: boolean;
  clerkEnabled: boolean;
}

function FooterMarkup({ isSignedIn }: { isSignedIn: boolean }) {
  const [contactOpen, setContactOpen] = useState(false);

  return (
    <>
      <footer className="bento-card flex flex-col items-center justify-between gap-3 rounded-[22px] px-6 py-5 text-[13.5px] text-muted sm:flex-row">
        <span>
          &copy; 2026 BriefReady by Team 8 Bits &bull; Clarify Before You Commit.
        </span>
        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center justify-center gap-5"
        >
          {isSignedIn ? (
            <>
              <Link
                href="/dashboard"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Dashboard
              </Link>
              <Link
                href="/projects"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Projects
              </Link>
              <Link
                href="/tasks"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Tasks
              </Link>
              <Link
                href="/plans"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Plans
              </Link>
              <Link
                href="/privacy-policy"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Privacy Policy
              </Link>
              <Link
                href="/roadmap"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Roadmap
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Home
              </Link>
              <Link
                href="/#who-needs"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Who It Helps
              </Link>
              <Link
                href="/plans"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Plans
              </Link>
              <Link
                href="/privacy-policy"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Privacy Policy
              </Link>
              <Link
                href="/roadmap"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Roadmap
              </Link>
              <Link
                href="/dashboard"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Dashboard
              </Link>
              <Link
                href="/sign-in"
                className="transition-colors hover:text-[var(--text-main)]"
              >
                Sign In
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => setContactOpen(true)}
            className="cursor-pointer transition-colors hover:text-[var(--text-main)]"
          >
            Contact Us
          </button>
        </nav>
      </footer>

      <ContactUsModal
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        source="footer"
      />
    </>
  );
}

function ClerkSyncedFooter({
  initialClerkSignedIn,
  isDemoSignedIn,
}: Omit<SiteFooterClientProps, 'clerkEnabled'>) {
  const { isSignedIn } = useAuth();
  const resolvedSignedIn =
    isDemoSignedIn || Boolean(isSignedIn ?? initialClerkSignedIn);

  return <FooterMarkup isSignedIn={resolvedSignedIn} />;
}

export function SiteFooterFallback({
  defaultSignedIn = false,
}: {
  defaultSignedIn?: boolean;
}) {
  return <FooterMarkup isSignedIn={defaultSignedIn} />;
}

export function SiteFooterClient({
  initialClerkSignedIn,
  isDemoSignedIn,
  clerkEnabled,
}: SiteFooterClientProps) {
  if (clerkEnabled) {
    return (
      <ClerkSyncedFooter
        initialClerkSignedIn={initialClerkSignedIn}
        isDemoSignedIn={isDemoSignedIn}
      />
    );
  }

  return <FooterMarkup isSignedIn={isDemoSignedIn || initialClerkSignedIn} />;
}
