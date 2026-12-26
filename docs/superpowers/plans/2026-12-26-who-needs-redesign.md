# Who Needs BriefReady (Option 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the `#who-needs` / `#checklist` section in `/test` as a 4/8 split combining a numbered Role & Stack Index rail on the left with a wide, hairline-structured Scope Gate Sheet on the right that clearly communicates stack fit and interactive kickoff readiness.

**Architecture:** Replace the stretched `2×2` grid and nested scrollable card inside `src/components/test/TestAudienceAndChecklist.tsx` with a compact `lg:col-span-4` role index rail (`01`–`04`) paired with an `lg:col-span-8` unified specification sheet containing the role header + readiness meter, a 3-node workflow stack-fit strip + `Fits if` / `Skip if` honesty block, hairline-separated custom `.test-checkbox` checklist rows, and a bottom quick-add + custom input bar. Keep all light/dark `--t-*` tokens and leave all original homepage files untouched.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, Lucide Icons, custom CSS `.test-checkbox`.

**Spec:** `docs/superpowers/specs/2026-12-26-who-needs-redesign-design.md`

## Global Constraints

- Do not modify any original homepage or app files; edit only `src/components/test/TestAudienceAndChecklist.tsx`.
- Support both light and dark themes via `--t-*` CSS variables in `src/app/test/test-theme.css`.
- Follow `unslop`: 4px spacing scale, sentence case labels, weights 400–600, no trailing periods on headlines/buttons/labels, no exclamation marks, `tabular-nums` on figures, one icon set (`lucide-react`, `strokeWidth={1.5}`), zero inner scroll traps or equal `2×2` card stretching.
- Follow `modern-web-guidance`: semantic native controls, `.test-checkbox` with `min-h-11` label target, `aria-pressed` on role buttons, `role="progressbar"` with numeric ARIA attributes, and accessible `:focus-visible` outlines.

## Review Focus

- Narrow/mobile viewports (`390px`): stack-fit 3-step chain wraps cleanly without horizontal overflow.
- Empty checklist state (if a user removes every requirement): sheet displays a clean empty message and preserves `0% (0 of 0)` without `NaN` or broken layout.
- Switching roles preserves per-role checklist edits (toggles, added items, deletions) while immediately updating stack fit context, `Mark all` / `Clear all` state, and quick-add suggestions.
- Keyboard navigation & screen readers: role rail buttons, `.test-checkbox` inputs, remove buttons, quick-add buttons, and form input all have clear accessible names and visible focus rings.
- Long custom requirement text entered in the form wraps cleanly inside hairline rows without overlapping the remove button.

---

### Task 1: Rebuild `TestAudienceAndChecklist.tsx` with Role & Stack Index + Scope Gate Sheet

**Files:**
- Modify: `src/components/test/TestAudienceAndChecklist.tsx` (full section replacement preserving exported `TestAudienceAndChecklist` signature)

**Interfaces:**
- Consumes: `.test-checkbox`, `.test-font-display`, `.test-font-mono`, and `--t-*` CSS variables from `src/app/test/test-theme.css`.
- Produces: `export function TestAudienceAndChecklist(): JSX.Element` imported by `src/app/test/page.tsx`.

- [ ] **Step 1: Verify existing build passes before editing**
  Run: `npx.cmd tsc --noEmit`
  Expected: Exit code 0.

- [ ] **Step 2: Implement the 4/8 Role Rail + Scope Gate Sheet in `src/components/test/TestAudienceAndChecklist.tsx`**
  - Define `CRAFT_PROFILES` with `key`, `num` (`01`–`04`), `title`, `stackSummary`, `desc`, `icon`, `stackChain` (`intake`, `handoff`), `fitIf`, `skipIf`, `quickSuggestions`, and `checklist`.
  - Render `lg:col-span-4` unified `divide-y` role selector rail with `aria-pressed`, non-shifting active left border (`after:` pseudo-element), index number, role title, and stack summary.
  - Render `lg:col-span-8` Scope Gate Sheet with:
    - Sheet header (role badge, title, description, `Mark all` / `Clear all`, `Reset`, `tabular-nums` readiness figure, status pill, and `progressbar`).
    - Stack Fit Band (`Where BriefReady sits` 3-step chain + 2-col `Best fit if` and `Skip BriefReady if` block).
    - Hairline `divide-y` checklist rows using `.test-checkbox`, `min-h-11` label target, status tag, and `X` remove button.
    - Footer bar with quick-add chips and `Add custom kickoff requirement` form.

- [ ] **Step 3: Run TypeScript, ESLint, and Next.js production build**
  Run: `npx.cmd tsc --noEmit; if ($LASTEXITCODE -eq 0) { npm.cmd run lint }; if ($LASTEXITCODE -eq 0) { npm.cmd run build }`
  Expected: Exit code 0 with `30/30` routes including `◐ /test`.

- [ ] **Step 4: Confirm only `/test` and `docs/superpowers/` changed**
  Run: `git status --short`
  Expected: No modified original project files.
