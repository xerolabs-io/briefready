'use client';

import { Show, SignInButton, UserButton } from '@clerk/nextjs';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

interface AuthProps {
  clerkEnabled: boolean;
}

/**
 * Uses Clerk's client-boundary <Show> / <SignInButton> / <UserButton> so
 * Server Components like HomePage never call server auth() outside <Suspense>
 * when Next.js Cache Components is enabled.
 */
export function NavAuthActions({ clerkEnabled }: AuthProps) {
  if (!clerkEnabled) {
    return (
      <Link
        href="/sign-in"
        className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition-all hover:opacity-90 active:scale-95 dark:bg-white dark:text-[#0b0b0f]"
      >
        <span>Get started</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    );
  }

  return (
    <>
      <Show when="signed-out">
        <Link
          href="/sign-in"
          className="hidden sm:inline-flex min-h-10 items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition-all hover:opacity-90 active:scale-95 dark:bg-white dark:text-[#0b0b0f]"
        >
          <span>Get started</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Show>
      <Show when="signed-in">
        <Link
          href="/dashboard"
          className="hidden sm:inline-flex min-h-10 items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition-all hover:opacity-90 active:scale-95 dark:bg-white dark:text-[#0b0b0f]"
        >
          <span>Dashboard</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <UserButton />
      </Show>
    </>
  );
}

export function HeroAuthCta({ clerkEnabled }: AuthProps) {
  if (!clerkEnabled) {
    return (
      <Link
        href="/sign-in"
        className="inline-flex min-h-11 items-center gap-2.5 rounded-full bg-[#18181b] px-7 py-3 text-[14.5px] font-semibold text-white transition-all hover:-translate-y-0.5 hover:shadow-lg dark:bg-white dark:text-[#0b0b0f]"
      >
        <span>Get Started with Google</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    );
  }

  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="redirect" forceRedirectUrl="/dashboard">
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-full bg-[#18181b] px-7 py-3 text-[14.5px] font-semibold text-white transition-all hover:-translate-y-0.5 hover:shadow-lg dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
          >
            <span>Get Started with Google</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center gap-2.5 rounded-full bg-[#18181b] px-7 py-3 text-[14.5px] font-semibold text-white transition-all hover:-translate-y-0.5 hover:shadow-lg dark:bg-white dark:text-[#0b0b0f]"
        >
          <span>Open Workspace</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Show>
    </>
  );
}
