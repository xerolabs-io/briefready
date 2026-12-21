import { SignUp } from '@clerk/nextjs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { DemoStartButton } from '@/components/DemoStartButton';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export const metadata: Metadata = {
  title: 'Create Account',
  description:
    'Create your BriefReady workspace with Google or launch an isolated Judge Demo workspace.',
};

export default function SignUpPage() {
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
                    Loading sign-up&hellip;
                  </div>
                }
              >
                <SignUp
                  routing="path"
                  path="/sign-up"
                  signInUrl="/sign-in"
                  fallbackRedirectUrl="/dashboard"
                />
              </Suspense>
            ) : (
              <section className="bento-card w-full rounded-[28px] p-7">
                <h1 className="text-xl font-bold tracking-tight">
                  Create BriefReady Account
                </h1>
                <p className="mt-2 text-sm text-muted">
                  Add your Clerk keys to <code>.env</code> to enable account
                  creation with Google, or enter the isolated Judge Demo
                  workspace.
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
              Skip Sign-Up with Demo Mode
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Explore the full workspace backed by Neon DB with 3 pre-seeded
              client briefs and a live clarification link.
            </p>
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
