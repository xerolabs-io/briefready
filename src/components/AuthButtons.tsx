'use client';

import { Show, SignInButton } from '@clerk/nextjs';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

interface AuthProps {
  clerkEnabled: boolean;
}

/**
 * Uses Clerk's client-boundary <Show> / <SignInButton> so Server Components like
 * HomePage stay statically prerenderable under Next.js Cache Components.
 */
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
