import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="bento-card flex flex-col items-center justify-between gap-3 rounded-[22px] px-6 py-5 text-[13.5px] text-muted sm:flex-row">
      <span>
        &copy; 2026 BriefReady by Team 8 Bits &bull; Clarify Before You Commit.
      </span>
      <nav
        aria-label="Footer"
        className="flex flex-wrap items-center justify-center gap-5"
      >
        <Link href="/" className="transition-colors hover:text-[var(--text-main)]">
          Home
        </Link>
        <Link
          href="/#who-needs"
          className="transition-colors hover:text-[var(--text-main)]"
        >
          Who It Helps
        </Link>
        <Link
          href="/#pricing"
          className="transition-colors hover:text-[var(--text-main)]"
        >
          Plans
        </Link>
        <Link
          href="/privacy-policy"
          className="transition-colors hover:text-[var(--text-main)]"
        >
          Privacy Policy
        </Link>
        <Link
          href="/roadmap"
          className="transition-colors hover:text-[var(--text-main)]"
        >
          Roadmap
        </Link>
        <Link
          href="/dashboard"
          className="transition-colors hover:text-[var(--text-main)]"
        >
          Dashboard
        </Link>
        <Link
          href="/sign-in"
          className="transition-colors hover:text-[var(--text-main)]"
        >
          Sign In
        </Link>
      </nav>
    </footer>
  );
}
