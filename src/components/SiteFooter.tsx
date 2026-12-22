import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="bento-card flex flex-col items-center justify-between gap-2 rounded-[22px] px-6 py-4 text-[13px] text-muted sm:flex-row">
      <span>
        &copy; 2026 BriefReady by Team 8 Bits &bull; Clarify Before You Commit.
      </span>
      <nav aria-label="Footer" className="flex items-center gap-5">
        <Link href="/" className="transition-colors hover:text-[var(--text-main)]">
          Home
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
      </nav>
    </footer>
  );
}
