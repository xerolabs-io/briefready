'use client';

import { useAuth } from '@clerk/nextjs';
import {
  ArrowRight,
  CheckSquare,
  FolderKanban,
  Home,
  LayoutDashboard,
  Map,
  Menu,
  Shield,
  Sparkles,
  Tag,
  User,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';

export type NavActiveRoute =
  | 'home'
  | 'privacy-policy'
  | 'roadmap'
  | 'dashboard'
  | 'projects'
  | 'tasks'
  | 'profile';

interface SiteHeaderClientProps {
  activeRoute?: NavActiveRoute;
  initialClerkSignedIn: boolean;
  isDemoSignedIn: boolean;
  clerkEnabled: boolean;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof Home;
  active: boolean;
}

function HeaderMarkup({
  activeRoute,
  isSignedIn,
}: {
  activeRoute?: NavActiveRoute;
  isSignedIn: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const signedOutLinks: NavItem[] = [
    { href: '/', label: 'Home', icon: Home, active: activeRoute === 'home' },
    { href: '/#who-needs', label: 'Who It Helps', icon: Sparkles, active: false },
    { href: '/#pricing', label: 'Plans', icon: Tag, active: false },
    {
      href: '/privacy-policy',
      label: 'Privacy Policy',
      icon: Shield,
      active: activeRoute === 'privacy-policy',
    },
    {
      href: '/roadmap',
      label: 'Roadmap',
      icon: Map,
      active: activeRoute === 'roadmap',
    },
  ];

  const signedInLinks: NavItem[] = [
    {
      href: '/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      active: activeRoute === 'dashboard',
    },
    {
      href: '/projects',
      label: 'My Projects',
      icon: FolderKanban,
      active: activeRoute === 'projects',
    },
    {
      href: '/tasks',
      label: 'To-Do',
      icon: CheckSquare,
      active: activeRoute === 'tasks',
    },
    {
      href: '/profile',
      label: 'Profile',
      icon: User,
      active: activeRoute === 'profile',
    },
  ];

  const navLinks = isSignedIn ? signedInLinks : signedOutLinks;

  return (
    <>
      <header className="bento-card sticky top-3 z-40 flex items-center justify-between gap-3 rounded-[24px] px-4 py-3 shadow-sm sm:px-6">
        <Link href="/" className="group flex shrink-0 items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#111116] text-white transition-transform duration-300 group-hover:rotate-45 dark:bg-white dark:text-[#0b0b0f]">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <circle cx="7.5" cy="7.5" r="3.5" />
              <circle cx="16.5" cy="7.5" r="3.5" />
              <circle cx="7.5" cy="16.5" r="3.5" />
              <circle cx="16.5" cy="16.5" r="3.5" />
              <rect x="8.5" y="10.5" width="7" height="3" rx="1.5" />
              <rect x="10.5" y="8.5" width="3" height="7" rx="1.5" />
            </svg>
          </span>
          <div className="text-left leading-tight">
            <span className="block text-[16px] font-bold tracking-tight sm:text-[17px]">
              BriefReady
            </span>
            <span className="hidden font-mono text-[10px] uppercase tracking-widest text-muted sm:block">
              Clarify First
            </span>
          </div>
        </Link>

        <nav
          aria-label="Primary"
          className="bg-subtle hidden items-center gap-1 rounded-full border border-[var(--border-subtle)] p-1 md:flex"
        >
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={
                  item.href === '/dashboard' ||
                  item.href === '/projects' ||
                  item.href === '/tasks' ||
                  item.href === '/profile'
                    ? false
                    : undefined
                }
                aria-current={item.active ? 'page' : undefined}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13.5px] font-medium transition-all ${
                  item.active
                    ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1f2130]'
                    : 'text-muted hover:text-[var(--text-main)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />

          {!isSignedIn && (
            <Link
              href="/sign-in"
              className="hidden sm:inline-flex min-h-10 items-center gap-2 rounded-full bg-[#18181b] px-5 py-2 text-[13.5px] font-semibold text-white transition-all hover:opacity-90 active:scale-95 dark:bg-white dark:text-[#0b0b0f]"
            >
              <span>Get started</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] md:hidden cursor-pointer"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="bento-card flex flex-col gap-1.5 rounded-[22px] p-3 shadow-lg md:hidden"
        >
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[14.5px] font-medium ${
                  item.active ? 'bg-subtle text-indigo-500' : 'text-muted'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {!isSignedIn && (
            <Link
              href="/sign-in"
              onClick={() => setMobileOpen(false)}
              className="mt-1 inline-flex w-full items-center justify-center rounded-full bg-[#18181b] py-2.5 text-[14px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f]"
            >
              Get started
            </Link>
          )}
        </div>
      )}
    </>
  );
}

function ClerkSyncedHeader({
  activeRoute,
  initialClerkSignedIn,
  isDemoSignedIn,
}: Omit<SiteHeaderClientProps, 'clerkEnabled'>) {
  const { isSignedIn } = useAuth();
  const resolvedSignedIn = isDemoSignedIn || (isSignedIn ?? initialClerkSignedIn);
  return <HeaderMarkup activeRoute={activeRoute} isSignedIn={resolvedSignedIn} />;
}

export function SiteHeaderClient({
  activeRoute,
  initialClerkSignedIn,
  isDemoSignedIn,
  clerkEnabled,
}: SiteHeaderClientProps) {
  if (clerkEnabled) {
    return (
      <ClerkSyncedHeader
        activeRoute={activeRoute}
        initialClerkSignedIn={initialClerkSignedIn}
        isDemoSignedIn={isDemoSignedIn}
      />
    );
  }

  return (
    <HeaderMarkup
      activeRoute={activeRoute}
      isSignedIn={isDemoSignedIn || initialClerkSignedIn}
    />
  );
}
