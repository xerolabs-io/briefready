'use client';

import { UserButton, useAuth } from '@clerk/nextjs';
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
import { useEffect, useMemo, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import type { NavActiveRoute } from '@/components/SiteHeaderClient';
import {
  getClerkThemeVariables,
  useIsDarkTheme,
} from '@/lib/clerk-appearance';

interface TestSiteHeaderClientProps {
  activeRoute?: NavActiveRoute;
  initialClerkSignedIn: boolean;
  isDemoSignedIn: boolean;
  clerkEnabled: boolean;
}

type HomeSectionId = 'home' | 'who-needs' | 'pricing';

interface NavItem {
  href: string;
  label: string;
  icon: typeof Home;
  active: boolean;
}

function TestNavbarUserPill({
  clerkEnabled,
  isClerkSignedIn,
  mobile = false,
}: {
  clerkEnabled: boolean;
  isClerkSignedIn: boolean;
  mobile?: boolean;
}) {
  const isDark = useIsDarkTheme();

  const userButtonAppearance = useMemo(() => {
    const variables = getClerkThemeVariables(isDark, 'indigo');
    return {
      variables,
      elements: {
        rootBox: mobile ? 'w-full' : 'flex items-center',
        userButtonTrigger: mobile
          ? 'w-full justify-start rounded-xl px-4 py-2.5 text-[14.5px] font-medium text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)] hover:bg-[var(--t-surface-low)] shadow-none focus:shadow-none cursor-pointer'
          : 'rounded-full px-3.5 py-2 text-[14px] font-medium text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)] hover:bg-[var(--t-surface-card)] transition-colors shadow-none focus:shadow-none cursor-pointer',
        userButtonBox: 'flex-row-reverse items-center gap-2',
        userButtonAvatarBox:
          'h-5 w-5 rounded-full ring-1 ring-[var(--t-hairline)]',
        userButtonOuterIdentifier:
          'text-[14px] font-medium tracking-normal text-inherit leading-none max-w-[140px] truncate',
        userButtonPopoverCard:
          '!mt-4 rounded-[20px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] text-[var(--t-text)] shadow-xl',
        userButtonPopoverActionButton:
          'text-[13.5px] text-[var(--t-text)] hover:bg-[var(--t-surface-low)]',
        userButtonPopoverActionButtonText: 'text-[var(--t-text)]',
        userButtonPopoverActionButtonIcon: 'text-[var(--t-text-muted)]',
        userButtonPopoverFooter:
          'border-t border-[var(--t-hairline)] bg-[var(--t-surface-low)]',
      },
    };
  }, [isDark, mobile]);

  if (clerkEnabled && isClerkSignedIn) {
    return (
      <div className={`briefready-clerk-user ${mobile ? 'w-full' : ''}`}>
        <UserButton showName appearance={userButtonAppearance} />
      </div>
    );
  }

  return (
    <div
      title="Isolated Sandbox Demo"
      className={
        mobile
          ? 'flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[14.5px] font-medium text-[var(--t-text-secondary)]'
          : 'flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[14px] font-medium text-[var(--t-text-secondary)]'
      }
    >
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]">
        <User className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <span>Demo User</span>
    </div>
  );
}

function TestHeaderMarkup({
  activeRoute,
  isSignedIn,
  isClerkSignedIn,
  clerkEnabled,
}: {
  activeRoute?: NavActiveRoute;
  isSignedIn: boolean;
  isClerkSignedIn: boolean;
  clerkEnabled: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeHomeSection, setActiveHomeSection] =
    useState<HomeSectionId>('home');

  useEffect(() => {
    if (activeRoute !== 'home' || isSignedIn) {
      return;
    }

    let rafId: number | null = null;

    const updateActiveSection = () => {
      rafId = null;
      const pricingEl = document.getElementById('pricing');
      const whoNeedsEl = document.getElementById('who-needs');

      const docHeight = document.documentElement.scrollHeight;
      const atBottom =
        window.innerHeight + window.scrollY >= docHeight - 60 && docHeight > 0;
      if (atBottom && pricingEl) {
        setActiveHomeSection('pricing');
        return;
      }

      const triggerY = window.scrollY + 180;

      if (pricingEl) {
        const pricingTop =
          pricingEl.getBoundingClientRect().top + window.scrollY;
        if (triggerY >= pricingTop) {
          setActiveHomeSection('pricing');
          return;
        }
      }

      if (whoNeedsEl) {
        const whoTop = whoNeedsEl.getBoundingClientRect().top + window.scrollY;
        if (triggerY >= whoTop) {
          setActiveHomeSection('who-needs');
          return;
        }
      }

      setActiveHomeSection('home');
    };

    const onScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateActiveSection);
    };

    const syncFromHash = () => {
      if (window.location.hash === '#pricing') {
        setActiveHomeSection('pricing');
      } else if (window.location.hash === '#who-needs') {
        setActiveHomeSection('who-needs');
      } else {
        updateActiveSection();
      }
    };

    syncFromHash();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('hashchange', syncFromHash);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('hashchange', syncFromHash);
    };
  }, [activeRoute, isSignedIn]);

  const handleNavClick = (href: string) => {
    setMobileOpen(false);
    if (activeRoute !== 'home') return;

    if (href === '/test' || href === '/') {
      setActiveHomeSection('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (href === '/test#who-needs') {
      setActiveHomeSection('who-needs');
    } else if (href === '/test#pricing') {
      setActiveHomeSection('pricing');
    }
  };

  const signedOutLinks: NavItem[] = [
    {
      href: '/test',
      label: 'Home',
      icon: Home,
      active: activeRoute === 'home' && activeHomeSection === 'home',
    },
    {
      href: '/test#who-needs',
      label: 'Who It Helps',
      icon: Sparkles,
      active: activeRoute === 'home' && activeHomeSection === 'who-needs',
    },
    {
      href: '/test#pricing',
      label: 'Plans',
      icon: Tag,
      active: activeRoute === 'home' && activeHomeSection === 'pricing',
    },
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
  ];

  const navLinks = isSignedIn ? signedInLinks : signedOutLinks;

  return (
    <div className="sticky top-0 z-40 px-4 pt-3 sm:px-6 lg:px-8">
      {/* Subtle top canvas gradient so scrolled content hides cleanly above the floating bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-12"
        style={{
          background:
            'linear-gradient(to bottom, var(--t-bg) 0%, var(--t-bg) 60%, transparent 100%)',
        }}
      />

      <div className="mx-auto max-w-[1280px]">
        <header className="test-header-card relative flex items-center justify-between gap-4 rounded-[22px] border border-[var(--t-hairline)] px-4 py-3 sm:px-6">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-[var(--t-primary)] focus:px-4 focus:py-2 focus:text-[13.5px] focus:font-medium focus:text-[var(--t-on-primary)]"
          >
            Skip to content
          </a>

          <Link
            href={isSignedIn ? '/dashboard' : '/test'}
            onClick={() => {
              if (!isSignedIn) handleNavClick('/test');
            }}
            className="group flex shrink-0 items-center gap-3 rounded-xl"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--t-primary)] text-[var(--t-on-primary)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-45">
              <svg
                width="20"
                height="20"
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
              <span className="test-font-display block text-[18px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]">
                BriefReady
              </span>
              <span className="test-font-mono hidden text-[11px] text-[var(--t-text-muted)] sm:block">
                Clarify First
              </span>
            </div>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1.5 lg:flex"
          >
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => handleNavClick(item.href)}
                  prefetch={
                    item.href === '/dashboard' ||
                    item.href === '/projects' ||
                    item.href === '/tasks'
                      ? false
                      : undefined
                  }
                  aria-current={item.active ? 'page' : undefined}
                  className={`relative flex items-center gap-2 rounded-full px-4 py-2 text-[14.5px] font-medium transition-colors duration-150 ${
                    item.active
                      ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                      : 'text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      item.active
                        ? 'text-[var(--t-accent)]'
                        : 'text-[var(--t-text-muted)]'
                    }`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                  {item.active && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[var(--t-accent)]"
                    />
                  )}
                </Link>
              );
            })}

            {isSignedIn && (
              <TestNavbarUserPill
                clerkEnabled={clerkEnabled}
                isClerkSignedIn={isClerkSignedIn}
              />
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="test-theme-toggle-slot">
              <ThemeToggle />
            </div>

            {!isSignedIn && (
              <Link
                href="/sign-in"
                className="hidden min-h-10 items-center gap-2 rounded-full bg-[var(--t-primary)] px-5 py-2 text-[14.5px] font-medium text-[var(--t-on-primary)] transition-colors duration-150 hover:bg-[var(--t-primary-hover)] active:scale-[0.98] sm:inline-flex"
              >
                <span>Get started</span>
                <ArrowRight
                  className="h-4 w-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen}
              aria-controls="mobile-test-nav-drawer"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text)] transition-colors duration-150 hover:bg-[var(--t-surface-high)] lg:hidden"
            >
              {mobileOpen ? (
                <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {mobileOpen && (
          <div
            id="mobile-test-nav-drawer"
            className="test-header-card mt-3 flex flex-col gap-1.5 rounded-[20px] border border-[var(--t-hairline)] p-3 lg:hidden"
          >
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => handleNavClick(item.href)}
                  aria-current={item.active ? 'page' : undefined}
                  className={`flex items-center justify-between gap-2.5 rounded-xl px-4 py-2.5 text-[15px] font-medium transition-colors duration-150 ${
                    item.active
                      ? 'bg-[var(--t-surface-low)] text-[var(--t-text-strong)]'
                      : 'text-[var(--t-text-secondary)] hover:bg-[var(--t-surface-low)] hover:text-[var(--t-text-strong)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        item.active
                          ? 'text-[var(--t-accent)]'
                          : 'text-[var(--t-text-muted)]'
                      }`}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.active && (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[var(--t-accent)]"
                    />
                  )}
                </Link>
              );
            })}

            {isSignedIn ? (
              <div className="mt-1 border-t border-[var(--t-hairline)] pt-2">
                <TestNavbarUserPill
                  clerkEnabled={clerkEnabled}
                  isClerkSignedIn={isClerkSignedIn}
                  mobile
                />
              </div>
            ) : (
              <Link
                href="/sign-in"
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--t-primary)] px-5 py-2.5 text-[15px] font-medium text-[var(--t-on-primary)] transition-colors duration-150 hover:bg-[var(--t-primary-hover)]"
              >
                <span>Get started</span>
                <ArrowRight
                  className="h-4 w-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ClerkSyncedTestHeader({
  activeRoute,
  initialClerkSignedIn,
  isDemoSignedIn,
}: Omit<TestSiteHeaderClientProps, 'clerkEnabled'>) {
  const { isSignedIn } = useAuth();
  const resolvedClerkSignedIn = Boolean(isSignedIn ?? initialClerkSignedIn);
  const resolvedSignedIn = isDemoSignedIn || resolvedClerkSignedIn;

  return (
    <TestHeaderMarkup
      activeRoute={activeRoute}
      isSignedIn={resolvedSignedIn}
      isClerkSignedIn={resolvedClerkSignedIn}
      clerkEnabled
    />
  );
}

export function TestSiteHeaderClient({
  activeRoute,
  initialClerkSignedIn,
  isDemoSignedIn,
  clerkEnabled,
}: TestSiteHeaderClientProps) {
  if (clerkEnabled) {
    return (
      <ClerkSyncedTestHeader
        activeRoute={activeRoute}
        initialClerkSignedIn={initialClerkSignedIn}
        isDemoSignedIn={isDemoSignedIn}
      />
    );
  }

  return (
    <TestHeaderMarkup
      activeRoute={activeRoute}
      isSignedIn={isDemoSignedIn || initialClerkSignedIn}
      isClerkSignedIn={initialClerkSignedIn}
      clerkEnabled={false}
    />
  );
}
