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
import { useEffect, useMemo, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ReauthRequiredBanner } from '@/components/security/ReauthRequiredBanner';
import { SecurityKeyModal } from '@/components/security/SecurityKeyModal';
import {
  getClerkThemeVariables,
  useIsDarkTheme,
} from '@/lib/clerk-appearance';

export type NavActiveRoute =
  | 'home'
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
          : 'rounded-full px-3.5 py-2 text-[14px] font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/70 dark:hover:bg-[#1f2130]/70 transition-all shadow-none focus:shadow-none cursor-pointer',
        userButtonBox: 'flex-row-reverse items-center gap-2',
        userButtonAvatarBox:
          'h-5 w-5 rounded-full ring-1 ring-[var(--border-subtle)]',
        userButtonOuterIdentifier:
          'text-[14px] font-medium tracking-normal text-inherit leading-none max-w-[140px] truncate',
        userButtonPopoverCard:
          '!mt-4 rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-main)] shadow-xl',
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
          : 'flex items-center gap-2 rounded-full px-3.5 py-2 text-[14px] font-medium text-muted'
      }
    >
      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-indigo-500/15 text-indigo-500">
        <User className="h-3 w-3" aria-hidden="true" />
      </span>
      <span>Demo User</span>
    </div>
  );
}

function HeaderMarkup({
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
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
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
        const pricingTop = pricingEl.getBoundingClientRect().top + window.scrollY;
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
      active: activeRoute === 'home' && activeHomeSection === 'home',
    },
    {
      href: '/#who-needs',
      label: 'Who It Helps',
      icon: Sparkles,
      active: activeRoute === 'home' && activeHomeSection === 'who-needs',
    },
    {
      href: '/#pricing',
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
    <div className="sticky top-0 z-40 -mt-3 pt-3">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-3 top-0 -z-10 h-10 sm:-inset-x-4"
        style={{
          background:
            'linear-gradient(to bottom, var(--bg-canvas) 0%, var(--bg-canvas) 58%, transparent 100%)',
        }}
      />
      <header className="bento-card relative flex items-center justify-between gap-4 rounded-[24px] px-5 py-3.5 shadow-sm sm:px-7">
        <Link
          href={isSignedIn ? '/dashboard' : '/'}
          className="group flex shrink-0 items-center gap-3"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111116] text-white transition-transform duration-300 group-hover:rotate-45 dark:bg-white dark:text-[#0b0b0f]">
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
            <span className="block text-[17px] font-bold tracking-tight sm:text-[18px]">
              BriefReady
            </span>
            <span className="hidden font-mono text-[10.5px] uppercase tracking-widest text-muted sm:block">
              Clarify First
            </span>
          </div>
        </Link>

        <nav
          aria-label="Primary"
          className="bg-subtle hidden items-center gap-1.5 rounded-full border border-[var(--border-subtle)] p-1.5 md:flex"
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
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-[14px] font-medium transition-all ${
                  item.active
                    ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1f2130]'
                    : 'text-muted hover:text-[var(--text-main)]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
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
                className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition-all hover:bg-white/70 hover:text-[var(--text-main)] dark:hover:bg-[#1f2130]/70 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-2.5">
          <ThemeToggle />

          {!isSignedIn && (
            <Link
              href="/sign-in"
              className="hidden sm:inline-flex min-h-11 items-center gap-2 rounded-full bg-[#18181b] px-6 py-2.5 text-[14px] font-semibold text-white transition-all hover:opacity-90 active:scale-95 dark:bg-white dark:text-[#0b0b0f]"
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
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] md:hidden cursor-pointer"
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
          className="bento-card mt-3 flex flex-col gap-1.5 rounded-[22px] p-3 shadow-lg md:hidden"
        >
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => handleNavClick(item.href)}
                className={`flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[14.5px] font-medium ${
                  item.active ? 'bg-subtle text-indigo-500' : 'text-muted'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {isSignedIn ? (
            <>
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
                className="flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[14.5px] font-medium text-muted transition hover:text-[var(--text-main)] cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Security Keys</span>
              </button>
            </>
          ) : (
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
  );
}

function ClerkSyncedHeader({
  activeRoute,
  initialClerkSignedIn,
  isDemoSignedIn,
}: Omit<SiteHeaderClientProps, 'clerkEnabled'>) {
  const { isSignedIn } = useAuth();
  const resolvedClerkSignedIn = Boolean(isSignedIn ?? initialClerkSignedIn);
  const resolvedSignedIn = isDemoSignedIn || resolvedClerkSignedIn;

  return (
    <HeaderMarkup
      activeRoute={activeRoute}
      isSignedIn={resolvedSignedIn}
      isClerkSignedIn={resolvedClerkSignedIn}
      clerkEnabled
    />
  );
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
      isClerkSignedIn={initialClerkSignedIn}
      clerkEnabled={false}
    />
  );
}
