import { SignUp } from '@clerk/nextjs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { AuthSplitLayout } from '@/components/auth/AuthSplitLayout';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export const metadata: Metadata = {
  title: 'Create Account',
  description:
    'Create your BriefReady workspace with Google or launch an isolated live demo workspace.',
  alternates: { canonical: '/sign-up' },
  openGraph: {
    title: 'Create Account | BriefReady',
    description:
      'Create a BriefReady workspace with Google or explore the live demo.',
    url: '/sign-up',
  },
};

export default function SignUpPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4">
        <SiteHeader clerkEnabled={clerkEnabled} />

        <Suspense
          fallback={
            <main className="mx-auto flex w-full max-w-5xl items-center justify-center py-8">
              <div className="bento-card w-full max-w-md rounded-[28px] p-8 text-center text-sm text-muted">
                Loading sign-up&hellip;
              </div>
            </main>
          }
        >
          <AuthSplitLayout mode="sign-up" clerkEnabled={clerkEnabled}>
            {clerkEnabled ? (
              <SignUp
                routing="path"
                path="/sign-up"
                signInUrl="/sign-in"
                fallbackRedirectUrl="/dashboard"
              />
            ) : (
              <section className="bento-card w-full rounded-[28px] p-7">
                <h1 className="text-xl font-bold tracking-tight">
                  Create BriefReady Account
                </h1>
                <p className="mt-2 text-sm text-muted">
                  Add your Clerk keys to <code>.env</code> to enable account
                  creation with Google, or explore the isolated demo workspace
                  beside this card.
                </p>
                <Link
                  href="/"
                  className="mt-4 inline-block text-sm font-medium text-indigo-500 hover:underline"
                >
                  &larr; Back to home
                </Link>
              </section>
            )}
          </AuthSplitLayout>
        </Suspense>

        <SiteFooter />
      </div>
    </div>
  );
}
