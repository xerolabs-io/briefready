# Who Needs BriefReady — Option 1 Redesign Spec

## Intent & Why
Help landing-page visitors immediately recognize **who BriefReady is built for** and judge **whether it fits their existing stack and workflow**, replacing the unbalanced `2×2` role tiles and generic todo-box checklist in `/test`.

## Goals
- Replace the `2×2` role cards with a **4-column numbered Role & Stack Index (`01`–`04`)** so all four roles remain visible without vertical stretching.
- Replace the nested, scrollable checklist card with an **8-column Scope Gate Sheet** built on quiet hairlines (no inner scroll trap, no box-inside-box nesting).
- Answer *"does this fit my stack?"* explicitly inside the sheet with a **Where it sits in your stack** chain and a concise **Best fit if / Skip if** check.
- Preserve full interactivity (`Mark all / Clear all`, `Reset`, custom `.test-checkbox` controls, quick-add suggestions, custom requirement input) with full light/dark theme parity.

## Non-Goals & Anti-Goals
- Do not modify any original homepage or app files; keep all changes scoped to `/test`.
- Do not imply non-existent third-party OAuth integrations or invent customer metrics.
- Do not trap checklist items inside a cramped scrollable `max-h-*` container.

## Approaches Considered
1. **Option 1 — Numbered Role Rail + Wide Scope Gate Sheet (4 / 8 split) *(Picked)***: Keeps all 4 roles scannable at once on a compact left rail while giving the stack fit context and sign-off checklist wide editorial breathing room on the right with stable height.
2. **Option 2 — Top Role Tabs + Split Stack Fit vs. Checklist (5 / 7)**: Answers stack fit well, but hides the unselected roles behind horizontal tabs.
3. **Option 3 — Full-Width Expanding Spec Ledger**: Clean single column, but causes vertical layout shifts when toggling rows.

## Design Structure
- **Container & Grid:** `max-w-[1280px]`, `grid-cols-1 lg:grid-cols-12 gap-6 items-start`.
- **Left Rail (`lg:col-span-4`):** Clean bordered panel holding 4 role selector buttons (`01 Freelance Designers`, `02 Dev Studios & Agencies`, `03 Video Editors & Creators`, `04 Independent Consultants`), each showing index, role title, 1-line stack pairing (`Figma · Webflow · Brand`, etc.), and active accent marker (`aria-pressed`).
- **Right Scope Gate Sheet (`lg:col-span-8`):** Unified specification sheet card:
  - **Sheet Header:** Role title + 1-line description, large `tabular-nums` readiness readout (`40% · 2/5 confirmed`) + progress bar, and quiet `Mark all` / `Reset` buttons.
  - **Stack Fit Band:** 3-step placement indicator (`Raw intake` → `BriefReady` → `Role stack tools`) paired with a 2-column `Best fit if` and `Skip if` honesty check.
  - **Hairline Checklist:** Unconstrained vertical list separated by `1px` hairlines using `.test-checkbox` (`20px`, `min-h-11` label target) and quiet delete trigger.
  - **Footer Input:** Quick-add chips + custom requirement form.
- **Files Affected:** `src/components/test/TestAudienceAndChecklist.tsx` (primary implementation).
