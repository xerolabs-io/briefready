import { SignIn } from '@clerk/nextjs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { AuthSplitLayout } from '@/components/auth/AuthSplitLayout';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export const metadata: Metadata = {
  title: 'Sign In',
  description:
    'Sign in to BriefReady with Google or launch an isolated live demo workspace pre-loaded with 3 realistic client scenarios.',
  alternates: { canonical: '/sign-in' },
  openGraph: {
    title: 'Sign In | BriefReady',
    description:
      'Sign in with Google or launch an isolated BriefReady demo workspace.',
    url: '/sign-in',
  },
};

export default function SignInPage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <div className="min-h-screen p-3 sm:p-4 lg:p-5">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col justify-between gap-4">
        <SiteHeader clerkEnabled={clerkEnabled} />

        <Suspense
          fallback={
            <main className="mx-auto flex w-full max-w-5xl items-center justify-center py-8">
              <div className="bento-card w-full max-w-md rounded-[28px] p-8 text-center text-sm text-muted">
                Loading sign-in&hellip;
              </div>
            </main>
          }
        >
          <AuthSplitLayout mode="sign-in" clerkEnabled={clerkEnabled}>
            {clerkEnabled ? (
              <SignIn
                routing="path"
                path="/sign-in"
                signUpUrl="/sign-up"
                fallbackRedirectUrl="/dashboard"
              />
            ) : (
              <section className="bento-card w-full rounded-[28px] p-7">
                <h1 className="text-xl font-bold tracking-tight">
                  Sign in to BriefReady
                </h1>
                <p className="mt-2 text-sm text-muted">
                  Clerk keys are not configured in <code>.env</code> yet. Add{' '}
                  <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{' '}
                  <code>CLERK_SECRET_KEY</code> to enable Google sign-in, or
                  launch the live demo workspace beside this card.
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
