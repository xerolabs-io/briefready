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
  ShieldCheck,
  Sparkles,
  Tag,
  User,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ReauthRequiredBanner } from '@/components/security/ReauthRequiredBanner';
import { SecurityKeyModal } from '@/components/security/SecurityKeyModal';
import { consumeWorkspaceMutated } from '@/lib/client-cache';
import {
  getClerkThemeVariables,
  useIsDarkTheme,
} from '@/lib/clerk-appearance';

export type NavActiveRoute =
  | 'home'
  | 'plans'
  | 'privacy-policy'
  | 'roadmap'
  | 'dashboard'
  | 'projects'
  | 'tasks';

interface SiteHeaderClientProps {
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

function NavbarUserPill({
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
          ? 'w-full justify-start rounded-xl px-4 py-2.5 text-[14.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-subtle)] shadow-none focus:shadow-none cursor-pointer'
          : 'rounded-full px-3.5 py-2 text-[14px] font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)] transition-colors shadow-none focus:shadow-none cursor-pointer',
        userButtonBox: 'flex-row-reverse items-center gap-2',
        userButtonAvatarBox:
          'h-5 w-5 rounded-full ring-1 ring-[var(--border-subtle)]',
        userButtonOuterIdentifier:
          'text-[14px] font-medium tracking-normal text-inherit leading-none max-w-[140px] truncate',
        userButtonPopoverCard:
          '!mt-4 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-main)] shadow-xl',
        userButtonPopoverActionButton:
          'text-[13.5px] text-[var(--text-main)] hover:bg-[var(--bg-subtle)]',
        userButtonPopoverActionButtonText: 'text-[var(--text-main)]',
        userButtonPopoverActionButtonIcon: 'text-[var(--text-muted)]',
        userButtonPopoverFooter:
          'border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40',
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
          ? 'flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[14.5px] font-medium text-muted'
          : 'flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[14px] font-medium text-muted'
      }
    >
      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-indigo-500/15 text-indigo-500">
        <User className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <span>Demo User</span>
    </div>
  );
}

function HeaderMarkup({
  resolvedActiveRoute,
  isSignedIn,
  isClerkSignedIn,
  clerkEnabled,
  onWorkspaceNav,
}: {
  resolvedActiveRoute?: NavActiveRoute;
  isSignedIn: boolean;
  isClerkSignedIn: boolean;
  clerkEnabled: boolean;
  onWorkspaceNav?: (href: string) => void;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [activeHomeSection, setActiveHomeSection] =
    useState<HomeSectionId>('home');

  useEffect(() => {
    if (resolvedActiveRoute !== 'home' || isSignedIn) {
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
  }, [resolvedActiveRoute, isSignedIn]);

  const handleNavClick = (href: string) => {
    setMobileOpen(false);
    onWorkspaceNav?.(href);
    if (resolvedActiveRoute !== 'home') return;

    if (href === '/') {
      setActiveHomeSection('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (href === '/#who-needs') {
      setActiveHomeSection('who-needs');
    } else if (href === '/#pricing') {
      setActiveHomeSection('pricing');
    }
  };

  const signedOutLinks: NavItem[] = [
    {
      href: '/',
      label: 'Home',
      icon: Home,
      active: resolvedActiveRoute === 'home' && activeHomeSection === 'home',
    },
    {
      href: '/#who-needs',
      label: 'Who It Helps',
      icon: Sparkles,
      active:
        resolvedActiveRoute === 'home' && activeHomeSection === 'who-needs',
    },
    {
      href: '/#pricing',
      label: 'Plans',
      icon: Tag,
      active:
        resolvedActiveRoute === 'plans' ||
        (resolvedActiveRoute === 'home' && activeHomeSection === 'pricing'),
    },
    {
      href: '/privacy-policy',
      label: 'Privacy Policy',
      icon: Shield,
      active: resolvedActiveRoute === 'privacy-policy',
    },
    {
      href: '/roadmap',
      label: 'Roadmap',
      icon: Map,
      active: resolvedActiveRoute === 'roadmap',
    },
  ];

  const signedInLinks: NavItem[] = [
    {
      href: '/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      active: resolvedActiveRoute === 'dashboard',
    },
    {
      href: '/projects',
      label: 'My Projects',
      icon: FolderKanban,
      active: resolvedActiveRoute === 'projects',
    },
    {
      href: '/tasks',
      label: 'To-Do',
      icon: CheckSquare,
      active: resolvedActiveRoute === 'tasks',
    },
  ];

  const navLinks = isSignedIn ? signedInLinks : signedOutLinks;
  const isFullBleedHome = resolvedActiveRoute === 'home';

  return (
    <div
      className={
        isFullBleedHome
          ? 'sticky top-0 z-40 px-4 pt-3 sm:px-6 lg:px-8'
          : 'sticky top-0 z-40 -mt-3 pt-3'
      }
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute top-0 -z-10 h-12 ${isFullBleedHome ? 'inset-x-0' : '-inset-x-3 sm:-inset-x-4'
          }`}
        style={{
          background:
            'linear-gradient(to bottom, var(--bg-canvas) 0%, var(--bg-canvas) 60%, transparent 100%)',
        }}
      />

      <div className={isFullBleedHome ? 'mx-auto max-w-[1280px]' : ''}>
        <header className="site-header-card relative flex items-center justify-between gap-4 rounded-[22px] border border-[var(--border-subtle)] px-4 py-3 sm:px-6">
          {isFullBleedHome && (
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-[var(--t-primary)] focus:px-4 focus:py-2 focus:text-[13.5px] focus:font-medium focus:text-[var(--t-on-primary)]"
            >
              Skip to content
            </a>
          )}

          <Link
            href={isSignedIn ? '/dashboard' : '/'}
            onClick={() => {
              if (!isSignedIn) handleNavClick('/');
            }}
            className="group flex shrink-0 items-center gap-3 rounded-xl"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#091426] text-white transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-45 dark:bg-[#e6e9ec] dark:text-[#0b0f10]">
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
              <span className="font-[family-name:var(--font-display)] block text-[18px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong,var(--text-main))]">
                BriefReady
              </span>
              <span className="font-[family-name:var(--font-space-mono),var(--font-jetbrains)] hidden text-[11px] text-muted sm:block">
                Clarify First
              </span>
            </div>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1.5 lg:flex"
          >
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => handleNavClick(item.href)}
                  prefetch
                  aria-current={item.active ? 'page' : undefined}
                  className={`relative flex items-center gap-2 rounded-full border px-4 py-2 text-[14.5px] font-medium transition-colors duration-150 ${item.active
                      ? 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--t-text-strong,var(--text-main))] shadow-xs'
                      : 'border-transparent text-[var(--t-text-secondary,var(--text-muted))] hover:text-[var(--t-text-strong,var(--text-main))]'
                    }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${item.active ? 'text-[var(--nav-accent)]' : 'text-muted'
                      }`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            {isSignedIn && (
              <>
                <NavbarUserPill
                  clerkEnabled={clerkEnabled}
                  isClerkSignedIn={isClerkSignedIn}
                />
                <button
                  type="button"
                  onClick={() => setSecurityModalOpen(true)}
                  title="Browser Security Keys"
                  aria-label="Manage browser security keys"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--t-text-secondary,var(--text-muted))] transition-colors duration-150 hover:bg-[var(--bg-card)] hover:text-[var(--t-text-strong,var(--text-main))] cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </>
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="site-theme-toggle-slot">
              <ThemeToggle />
            </div>

            {!isSignedIn && (
              <Link
                href="/sign-in"
                className="hidden min-h-10 items-center gap-2 rounded-full bg-[#091426] px-5 py-2 text-[14.5px] font-medium text-white transition-colors duration-150 hover:bg-[#1e293b] active:scale-[0.98] dark:bg-[#e6e9ec] dark:text-[#0b0f10] dark:hover:bg-white sm:inline-flex"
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
              aria-controls="mobile-nav-drawer"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-main)] transition-colors duration-150 hover:opacity-85 lg:hidden"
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
            id="mobile-nav-drawer"
            className="site-header-card mt-3 flex flex-col gap-1.5 rounded-[20px] border border-[var(--border-subtle)] p-3 lg:hidden"
          >
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => handleNavClick(item.href)}
                  aria-current={item.active ? 'page' : undefined}
                  className={`flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[15px] font-medium transition-colors duration-150 ${item.active
                      ? 'border-l-2 border-[var(--nav-accent)] bg-[var(--bg-subtle)] text-[var(--t-text-strong,var(--text-main))]'
                      : 'text-[var(--t-text-secondary,var(--text-muted))] hover:bg-[var(--bg-subtle)] hover:text-[var(--t-text-strong,var(--text-main))]'
                    }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${item.active ? 'text-[var(--nav-accent)]' : 'text-muted'
                      }`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            {isSignedIn ? (
              <div className="mt-1 space-y-1 border-t border-[var(--border-subtle)] pt-2">
                <NavbarUserPill
                  clerkEnabled={clerkEnabled}
                  isClerkSignedIn={isClerkSignedIn}
                  mobile
                />
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    setSecurityModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-4 py-2.5 text-[15px] font-medium text-[var(--t-text-secondary,var(--text-muted))] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--t-text-strong,var(--text-main))] cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  <span>Sessions</span>
                </button>
              </div>
            ) : (
              <Link
                href="/sign-in"
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#091426] px-5 py-2.5 text-[15px] font-medium text-white transition-colors duration-150 hover:bg-[#1e293b] dark:bg-[#e6e9ec] dark:text-[#0b0f10] dark:hover:bg-white"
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

        {isSignedIn && (
          <ReauthRequiredBanner
            isSignedIn={isSignedIn}
            isClerkSignedIn={isClerkSignedIn}
            clerkEnabled={clerkEnabled}
          />
        )}

        {isSignedIn && securityModalOpen && (
          <SecurityKeyModal
            open
            onClose={() => setSecurityModalOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

function ClerkSyncedHeader({
  resolvedActiveRoute,
  initialClerkSignedIn,
  isDemoSignedIn,
  onWorkspaceNav,
}: Omit<SiteHeaderClientProps, 'clerkEnabled' | 'activeRoute'> & {
  resolvedActiveRoute?: NavActiveRoute;
  onWorkspaceNav: (href: string) => void;
}) {
  const { isSignedIn } = useAuth();
  const resolvedClerkSignedIn = Boolean(isSignedIn ?? initialClerkSignedIn);
  const resolvedSignedIn = isDemoSignedIn || resolvedClerkSignedIn;

  return (
    <HeaderMarkup
      resolvedActiveRoute={resolvedActiveRoute}
      isSignedIn={resolvedSignedIn}
      isClerkSignedIn={resolvedClerkSignedIn}
      clerkEnabled
      onWorkspaceNav={onWorkspaceNav}
    />
  );
}

/**
 * Pure Suspense fallback shell without `usePathname()` so Next.js 16 Cache
 * Components can prerender dynamic routes (`/projects/[id]`, `/sign-in/...`).
 */
export function SiteHeaderFallback({
  activeRoute,
  defaultSignedIn = false,
}: {
  activeRoute?: NavActiveRoute;
  defaultSignedIn?: boolean;
}) {
  return (
    <HeaderMarkup
      resolvedActiveRoute={activeRoute}
      isSignedIn={defaultSignedIn}
      isClerkSignedIn={false}
      clerkEnabled={false}
    />
  );
}

export function SiteHeaderClient({
  activeRoute,
  initialClerkSignedIn,
  isDemoSignedIn,
  clerkEnabled,
}: SiteHeaderClientProps) {
  const pathname = usePathname();
  const router = useRouter();

  const resolvedActiveRoute: NavActiveRoute | undefined =
    activeRoute ??
    (pathname?.startsWith('/dashboard')
      ? 'dashboard'
      : pathname?.startsWith('/projects')
        ? 'projects'
        : pathname?.startsWith('/tasks')
          ? 'tasks'
          : pathname === '/'
            ? 'home'
            : pathname?.startsWith('/plans')
              ? 'plans'
              : pathname?.startsWith('/privacy-policy')
                ? 'privacy-policy'
                : pathname?.startsWith('/roadmap')
                  ? 'roadmap'
                  : undefined);

  const handleWorkspaceNav = (href: string) => {
    if (
      (href === '/dashboard' ||
        href === '/projects' ||
        href === '/tasks' ||
        href === '/plans') &&
      consumeWorkspaceMutated()
    ) {
      window.setTimeout(() => router.refresh(), 0);
    }
  };

  if (clerkEnabled) {
    return (
      <ClerkSyncedHeader
        resolvedActiveRoute={resolvedActiveRoute}
        initialClerkSignedIn={initialClerkSignedIn}
        isDemoSignedIn={isDemoSignedIn}
        onWorkspaceNav={handleWorkspaceNav}
      />
    );
  }

  return (
    <HeaderMarkup
      resolvedActiveRoute={resolvedActiveRoute}
      isSignedIn={isDemoSignedIn || initialClerkSignedIn}
      isClerkSignedIn={initialClerkSignedIn}
      clerkEnabled={false}
      onWorkspaceNav={handleWorkspaceNav}
    />
  );
}
