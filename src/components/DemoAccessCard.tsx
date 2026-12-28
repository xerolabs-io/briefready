import { CheckCircle2 } from 'lucide-react';
import { DemoStartButton } from '@/components/DemoStartButton';

interface DemoAccessCardProps {
  mode: 'sign-in' | 'sign-up';
  disabled?: boolean;
  redirectTo?: string;
}

const DEMO_SCENARIOS = [
  'High-risk vague brief (“ASAP” timeline + budget conflict)',
  'Waiting on client reply (live clarification link ready to share)',
  'Ready to build (resolved scope diff & tracked deliverables)',
];

export function DemoAccessCard({
  mode,
  disabled = false,
  redirectTo,
}: DemoAccessCardProps) {
  const heading =
    mode === 'sign-in'
      ? 'Explore without signing in'
      : 'Try the live demo first';

  return (
    <aside
      className={`bento-card w-full max-w-md rounded-[28px] border-indigo-500/25 p-7 transition-opacity duration-200 sm:p-8 ${
        disabled ? 'opacity-60' : ''
      }`}
    >
      <p className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.16em] text-indigo-500">
        Instant Sandbox Demo
      </p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight">{heading}</h2>
      <p className="mt-2.5 text-[14px] leading-relaxed text-muted">
        Want to see how BriefReady handles messy client threads before creating
        an account? Launch an isolated workspace pre-loaded with 3 realistic
        client scenarios:
      </p>

      <ul className="mt-4 space-y-2.5 text-[13.5px] text-muted">
        {DEMO_SCENARIOS.map((item) => (
          <li key={item} className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
              aria-hidden="true"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-[12.5px] leading-relaxed text-muted">
        Paste your own client messages, test batch triage, or reset the sample
        data anytime.
      </p>

      <div className="mt-6">
        <DemoStartButton
          label="Try the demo"
          variant="primary"
          disabled={disabled}
          redirectTo={redirectTo}
        />
      </div>
    </aside>
  );
}
