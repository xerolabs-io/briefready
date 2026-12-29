'use client';

import { Mail, Printer } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ContactUsModal } from '@/components/ContactUsModal';

const SECTIONS = [
  { id: 'pp-1', label: '1. Introduction' },
  { id: 'pp-2', label: '2. Information We Collect' },
  { id: 'pp-3', label: '3. How We Use Information' },
  { id: 'pp-4', label: '4. AI & Third-Party Services' },
  { id: 'pp-5', label: '5. Storage & Retention' },
  { id: 'pp-6', label: '6. Data Sharing' },
  { id: 'pp-7', label: '7. Data Security' },
  { id: 'pp-8', label: '8. User Responsibility' },
  { id: 'pp-9', label: '9. Your Privacy Rights' },
  { id: 'pp-10', label: '10. Cookies & Tech' },
  { id: 'pp-11', label: "11. Children's Privacy" },
  { id: 'pp-12', label: '12. Policy Changes' },
  { id: 'pp-13', label: '13. Contact Us' },
] as const;

export function PrivacyPolicyView() {
  const [activeId, setActiveId] = useState<string>('pp-1');
  const [contactOpen, setContactOpen] = useState(false);

  useEffect(() => {
    const elements = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    if (elements.length === 0) return;

    const updateActive = () => {
      const docHeight = document.documentElement.scrollHeight;
      if (window.innerHeight + window.scrollY >= docHeight - 60) {
        setActiveId('pp-13');
        return;
      }

      const triggerY = window.scrollY + 150;
      let current = elements[0].id;
      for (const el of elements) {
        const top = el.getBoundingClientRect().top + window.scrollY;
        if (top <= triggerY) {
          current = el.id;
        } else {
          break;
        }
      }
      setActiveId(current);
    };

    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateActive();
      });
    };

    updateActive();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <section
      id="page-privacy"
      className="animate-fade-in space-y-4 sm:space-y-5"
    >
      {/* Header Card */}
      <div className="bento-card flex flex-col justify-between gap-4 rounded-[28px] p-6 sm:p-8 lg:flex-row lg:items-end">
        <div>
          <span className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.18em] text-indigo-500">
            Legal &amp; Governance
          </span>
          <h1 className="mt-0.5 text-[28px] font-semibold tracking-tight sm:text-[36px]">
            Privacy Policy
          </h1>
          <p className="mt-1 font-mono text-[13.5px] text-muted">
            Last Updated:{' '}
            <span id="privacyLastUpdated">December 22, 2026</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            id="printPrivacyBtn"
            type="button"
            onClick={() => window.print()}
            className="bg-subtle inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-[13px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>

          <Link
            id="privacyHomeBtn"
            href="/"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#18181b] px-5 py-2 text-[13px] font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-[#0b0b0f]"
          >
            Back to Home
          </Link>
        </div>
      </div>

      {/* TOC + Policy Content */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 sm:gap-5">
        <aside
          id="privacyAside"
          className="bento-card rounded-[26px] p-5 lg:sticky lg:top-24 lg:col-span-3"
        >
          <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
            Contents
          </div>
          <nav
            id="privacyToc"
            className="space-y-1 text-[13px]"
            aria-label="Privacy Policy Sections"
          >
            {SECTIONS.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                onClick={() => setActiveId(section.id)}
                className={`block rounded-xl px-3 py-1.5 text-muted transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-main)] ${activeId === section.id ? 'is-active' : ''
                  }`}
              >
                {section.label}
              </a>
            ))}
          </nav>
        </aside>

        <article className="bento-card space-y-8 rounded-[28px] p-6 text-[15px] leading-relaxed sm:p-10 lg:col-span-9">
          <section id="pp-1" className="scroll-mt-28 space-y-3">
            <h2 className="text-[20px] font-semibold tracking-tight">
              1. Introduction
            </h2>
            <p className="text-muted">
              Welcome to BriefReady (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or
              &ldquo;the platform&rdquo;).
            </p>
            <p className="text-muted">
              BriefReady is an AI-powered project planning platform that helps
              freelancers and independent builders convert unclear client
              requests into structured project briefs, verified clarification
              links, and actionable tasks.
            </p>
            <p className="text-muted">
              We value your privacy and are committed to handling your
              information responsibly. This Privacy Policy explains what
              information we collect, how we use it, when it may be shared, and
              the choices available to you when using BriefReady.
            </p>
            <p className="text-muted">
              By using our platform, you acknowledge the practices described in
              this policy.
            </p>
          </section>

          <section
            id="pp-2"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              2. Information We Collect
            </h2>
            <p className="text-muted">
              Depending on how you use BriefReady, we may process the following
              categories of information:
            </p>

            <h3 className="text-[16px] font-semibold">
              A. Information You Provide
            </h3>
            <ul className="list-disc space-y-1.5 pl-6 text-muted">
              <li>
                Project descriptions and client requests entered into the
                platform.
              </li>
              <li>
                Project requirements, deliverables, deadlines, budgets, tasks,
                and workspace notes you create or edit.
              </li>
              <li>
                Responses submitted by clients through one-time clarification
                links during project analysis.
              </li>
              <li>
                Assistant messages, agreement drafts, and feedback submitted in
                your workspace.
              </li>
            </ul>

            <h3 className="pt-2 text-[16px] font-semibold">
              B. Automatically Collected Information
            </h3>
            <ul className="list-disc space-y-1.5 pl-6 text-muted">
              <li>Browser and device information.</li>
              <li>Basic application usage and error diagnostics.</li>
              <li>
                Technical logs required to maintain platform security and
                reliability.
              </li>
            </ul>

            <h3 className="pt-2 text-[16px] font-semibold">
              C. Account Information
            </h3>
            <p className="text-muted">
              When you register or sign in using Clerk authentication (including
              Google sign-in), we receive essential account details such as your
              name, email address, and authenticated user identifier to isolate
              your projects and workspace data. When trying Demo Mode without an
              account, a temporary isolated demo identifier is used instead.
            </p>
          </section>

          <section
            id="pp-3"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              3. How We Use Your Information
            </h2>
            <ul className="list-disc space-y-1.5 pl-6 text-muted">
              <li>Analyse project requests and extract requirements.</li>
              <li>Identify confirmed, unclear, and missing information.</li>
              <li>Detect potential contradictions and vague statements.</li>
              <li>Generate prioritised questions for clients.</li>
              <li>
                Process client link replies and produce updated project briefs,
                version diffs, and deliverables checklists.
              </li>
              <li>
                Provide weekly capacity checks and project-related document
                drafts.
              </li>
              <li>
                Improve application functionality, reliability, and user
                experience.
              </li>
              <li>Identify and resolve technical issues.</li>
            </ul>
            <p className="text-muted">
              We aim to use information only for purposes relevant to providing
              and maintaining BriefReady.
            </p>
          </section>

          <section
            id="pp-4"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              4. AI Processing and Third-Party Services
            </h2>
            <p className="text-muted">
              BriefReady uses external artificial intelligence model APIs
              (including Google Gemini and OpenRouter) to analyse client requests
              and client clarification replies, and to power the project
              assistant.
            </p>
            <ol className="list-decimal space-y-1.5 pl-6 text-muted">
              <li>
                The project or reply text you choose to analyse is sent from our
                server to our configured AI provider APIs for structured
                processing.
              </li>
              <li>
                The AI analyses the submitted content according to
                BriefReady&apos;s anti-assumption rules and instructions.
              </li>
              <li>
                The verified structured output is returned to BriefReady,
                cross-checked against verbatim quotes, and displayed in your
                workspace.
              </li>
            </ol>
            <p className="text-muted">
              Your submitted prompt content may therefore be processed by those
              AI providers under their applicable API terms and privacy policies.
            </p>
            <p className="text-muted">
              We also rely on third-party authentication, cloud database, and
              application hosting providers to operate the platform securely. We
              do not claim that information is never transiently processed or
              retained by these infrastructure providers; their applicable
              terms, configurations, and data-processing policies govern their
              handling of data.
            </p>
          </section>

          <section
            id="pp-5"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              5. Data Storage and Retention
            </h2>
            <p className="text-muted">
              We retain information only for as long as necessary to provide the
              platform, maintain your active workspace, meet applicable legal
              obligations, and resolve technical or security issues.
            </p>
            <ul className="list-disc space-y-1.5 pl-6 text-muted">
              <li>
                <strong>Project requests &amp; generated briefs:</strong> Stored
                in your workspace database along with version snapshots until you
                delete the project.
              </li>
              <li>
                <strong>Tasks, notes &amp; client links:</strong> Retained inside
                your workspace so you can track commitments and view client
                answers until deleted; shareable client links automatically
                expire after their configured window.
              </li>
              <li>
                <strong>Demo sandbox sessions:</strong> Temporary demo
                workspaces and sample projects are isolated and expire
                automatically when you exit the demo or after the session
                window.
              </li>
              <li>
                <strong>Account information &amp; logs:</strong> Account records
                remain active while your account exists, and server diagnostic
                logs are kept strictly for short-term troubleshooting and
                security monitoring.
              </li>
            </ul>
            <p className="text-muted">
              Users should avoid submitting confidential credentials, payment
              secrets, or sensitive personal data unless strictly comfortable
              with its processing by the underlying cloud and AI services.
            </p>
          </section>

          <section
            id="pp-6"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              6. Data Sharing
            </h2>
            <p className="text-muted">
              We do not sell users&apos; personal information.
            </p>
            <ul className="list-disc space-y-1.5 pl-6 text-muted">
              <li>
                AI service providers (such as Google Gemini and OpenRouter) for
                brief analysis, reply resolution, and assistant generation.
              </li>
              <li>
                Authentication (Clerk), cloud database, and hosting
                infrastructure providers required to run BriefReady reliably.
              </li>
              <li>
                Clients viewing a one-time clarification link you explicitly
                approved and shared (clients see only the project title, brief
                context, greeting, and approved questions—never private internal
                notes or rates).
              </li>
            </ul>
            <p className="text-muted">
              We may also disclose information where required by applicable law
              or valid legal requests.
            </p>
          </section>

          <section
            id="pp-7"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              7. Data Security
            </h2>
            <ul className="list-disc space-y-1.5 pl-6 text-muted">
              <li>Secure encrypted communication using HTTPS.</li>
              <li>
                Protecting server-side API credentials, database URLs, and
                signing secrets.
              </li>
              <li>
                Workspace-scoped access controls and one-time links for client
                clarification workflows.
              </li>
              <li>
                Validating submitted inputs, API payloads, and structured AI
                responses.
              </li>
              <li>
                Monitoring and addressing application vulnerabilities promptly.
              </li>
            </ul>
            <p className="text-muted">
              However, no online platform or electronic transmission method can
              guarantee absolute security.
            </p>
            <p className="text-muted">
              Users should avoid entering passwords, financial account numbers,
              confidential business secrets, or unnecessary sensitive personal
              information into project requests.
            </p>
          </section>

          <section
            id="pp-8"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              8. User Responsibility and Confidential Information
            </h2>
            <p className="text-muted">
              BriefReady is designed to analyse project-related information.
              However, users should consider whether they have permission to
              submit information belonging to clients, employers, or other
              individuals.
            </p>
            <p className="text-muted">
              Users are responsible for ensuring that they have the necessary
              rights or authorisation to share the information they enter into
              the platform.
            </p>
            <p className="text-muted">
              We recommend redacting sensitive personal details and confidential
              credentials that are not necessary for project scoping.
            </p>
          </section>

          <section
            id="pp-9"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              9. Your Privacy Rights
            </h2>
            <ul className="list-disc space-y-1.5 pl-6 text-muted">
              <li>
                Request information about personal data processed by us.
              </li>
              <li>
                Request correction of inaccurate personal or project
                information.
              </li>
              <li>
                Delete projects, tasks, and notes directly inside your
                workspace, or request full deletion of your personal data.
              </li>
              <li>
                Raise concerns about how your information is handled.
              </li>
              <li>
                Withdraw consent where processing relies on consent.
              </li>
            </ul>
            <p className="text-muted">
              To exercise these rights, contact us using the details provided
              below.
            </p>
          </section>

          <section
            id="pp-10"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              10. Cookies and Similar Technologies
            </h2>
            <p className="text-muted">
              BriefReady uses only essential browser storage and cookies
              required for core functionality:
            </p>
            <ul className="list-disc space-y-1.5 pl-6 text-muted">
              <li>
                <strong>Authentication cookies (Clerk):</strong> Keep your
                signed-in freelancer session secure across page navigation.
              </li>
              <li>
                <strong>Demo session cookie:</strong> An optional signed cookie
                used solely when testing BriefReady in Demo Mode.
              </li>
              <li>
                <strong>Theme preference (localStorage):</strong> Remembers your
                Daylight or Deep Space theme selection locally in your browser.
              </li>
            </ul>
            <p className="text-muted">
              BriefReady does not use third-party advertising trackers or sell
              browsing telemetry.
            </p>
          </section>

          <section
            id="pp-11"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              11. Children&apos;s Privacy
            </h2>
            <p className="text-muted">
              BriefReady is intended for individuals and organisations using the
              platform for professional or project-related purposes. It is not
              designed specifically for children.
            </p>
            <p className="text-muted">
              We do not knowingly seek to collect personal information from
              children in violation of applicable law.
            </p>
          </section>

          <section
            id="pp-12"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              12. Changes to This Privacy Policy
            </h2>
            <p className="text-muted">
              We may update this Privacy Policy as BriefReady develops or when
              our data-processing practices change.
            </p>
            <p className="text-muted">
              Any updated version will be published on this page with a revised
              &ldquo;Last Updated&rdquo; date.
            </p>
            <p className="text-muted">
              We encourage users to review this page periodically.
            </p>
          </section>

          <section
            id="pp-13"
            className="scroll-mt-28 space-y-3 border-t border-[var(--border-subtle)] pt-6"
          >
            <h2 className="text-[20px] font-semibold tracking-tight">
              13. Contact Us
            </h2>
            <p className="text-muted">
              If you have questions, concerns, or requests regarding this
              Privacy Policy or the handling of your information, contact us:
            </p>
            <div className="bg-subtle space-y-1 rounded-2xl border border-[var(--border-subtle)] p-4 font-mono text-[13.5px]">
              <div>Platform: BriefReady (Team 8 Bits)</div>
              <div>Website: https://briefready4u.vercel.app</div>
            </div>
            <div className="pt-1 print:hidden">
              <button
                type="button"
                onClick={() => setContactOpen(true)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--text-main)] px-5 py-2.5 text-[14px] font-medium text-[var(--bg-card)] transition-opacity hover:opacity-90"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>Contact Us</span>
              </button>
            </div>
            <p className="pt-3 font-semibold tracking-tight">
              BriefReady &ndash; Clarity Before Commitment.
            </p>
          </section>
        </article>
      </div>

      <ContactUsModal
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        source="privacy_policy"
      />
    </section>
  );
}
