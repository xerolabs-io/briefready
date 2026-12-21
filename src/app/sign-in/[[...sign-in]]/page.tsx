import { SignIn } from '@clerk/nextjs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { DemoStartButton } from '@/components/DemoStartButton';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export const metadata: Metadata = {
  title: 'Sign In',
  description:
    'Sign in to BriefReady with Google or launch an isolated Judge Demo workspace with 3 sample client briefs.',
};

export default function SignInPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4">
        <SiteHeader clerkEnabled={clerkEnabled} />

        <main className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-8 py-8 lg:flex-row lg:items-start">
          <div className="flex w-full max-w-md flex-col items-center">
            {clerkEnabled ? (
              <Suspense
                fallback={
                  <div className="bento-card w-full rounded-[28px] p-7 text-center text-sm text-muted">
                    Loading sign-in&hellip;
                  </div>
                }
              >
                <SignIn
                  routing="path"
                  path="/sign-in"
                  signUpUrl="/sign-up"
                  fallbackRedirectUrl="/dashboard"
                />
              </Suspense>
            ) : (
              <section className="bento-card w-full rounded-[28px] p-7">
                <h1 className="text-xl font-bold tracking-tight">
                  Sign in to BriefReady
                </h1>
                <p className="mt-2 text-sm text-muted">
                  Clerk keys are not configured in <code>.env</code> yet. Add{' '}
                  <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{' '}
                  <code>CLERK_SECRET_KEY</code> to enable Google sign-in, or
                  use the Judge Demo workspace.
                </p>
                <Link
                  href="/"
                  className="mt-4 inline-block text-sm font-medium text-indigo-500 hover:underline"
                >
                  &larr; Back to home
                </Link>
              </section>
            )}
          </div>

          <aside className="bento-card w-full max-w-md rounded-[28px] border-indigo-500/25 p-7">
            <p className="font-mono text-xs font-semibold uppercase tracking-wide text-indigo-500">
              Hackathon Judge Access
            </p>
            <h2 className="mt-2 text-xl font-bold tracking-tight">
              Launch Instant Demo Workspace
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              No Google sign-in required. Starts an isolated Neon DB session
              pre-loaded with 3 realistic client projects:
            </p>
            <ul className="mt-4 space-y-2 text-sm text-muted">
              <li>
                1. High-risk vague brief (&ldquo;ASAP&rdquo; + budget conflict)
              </li>
              <li>
                2. Waiting on client reply (live{' '}
                <code>/q/&lt;token&gt;</code> link)
              </li>
              <li>
                3. Ready to build (v1 &rarr; v2 resolution diff &amp; tasks)
              </li>
            </ul>

            <div className="mt-6">
              <DemoStartButton
                label="Enter Judge Demo Workspace"
                variant="primary"
              />
            </div>
          </aside>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
