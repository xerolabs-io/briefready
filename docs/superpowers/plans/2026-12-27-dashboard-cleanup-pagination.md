# Dashboard Cleanup & Bounded Pagination Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the `Security Keys` button/modal from `/dashboard`, raise the activity feed cap, and bound all four dashboard cards (`Latest Updates`, `Next Up`, `Client Replies`, `Active Projects`) with uniform inline pagination plus full-view dialogs for `Latest Updates` and `Client Replies`.

**Architecture:** Extract pure pagination and client-feed helpers (`dashboardPagination.ts`) with unit tests, share reusable list/pagination/dialog primitives (`DashboardFeedSections.tsx`), wire them into `DashboardOverview.tsx`, and increase the `activityEvents` limit in `src/app/dashboard/page.tsx`.

**Tech Stack:** Next.js 16.5.3 (App Router + Cache Components), React 19, TypeScript 5, Tailwind CSS 4, `lucide-react`, Node `test` runner via `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-27-dashboard-cleanup-pagination-design.md`

## Global Constraints
- Keep `SiteHeaderClient.tsx` navbar elements untouched.
- Remove `Security Keys` (`ShieldCheck` + `SecurityKeyModal`) from `DashboardOverview.tsx`.
- Keep all four dashboard cards bounded (`5` updates/page, `5` tasks/page, `3` client feed items/page, `4` active projects/page).
- Clamp out-of-range page numbers cleanly when filters change or items complete.
- Never duplicate activity or client reply JSX between dashboard cards and dialogs.

## Review Focus
- Switching `Next Up` filter (`All` -> `Waiting`) while on page 3 must reset/clamp safely without showing an empty ghost page.
- Completing the last task on page 2 of `Next Up` must automatically clamp back to page 1.
- Having 15+ `pendingReplyProjects` must paginate at `3` per page instead of stacking vertically on `/dashboard`.
- Updating `Client Replies` dialog filter (`All` / `Answered` / `Waiting`) must reset/clamp cleanly and keep `Copy link` feedback accurate.
- Pressing `Escape` or clicking outside `<dialog>` must close the modal cleanly and restore scroll/focus.

---

### Task 1: Pagination and Client Feed Helpers + Tests

**Files:**
- Create: `src/components/dashboard/dashboardPagination.ts`
- Test: `src/components/dashboard/dashboardPagination.test.ts`

- [ ] **Step 1: Write failing unit tests covering clamping, slice ranges, empty state, and client feed ordering/filtering**
- [ ] **Step 2: Run `npx.cmd tsx --test src/components/dashboard/dashboardPagination.test.ts` and verify failure**
- [ ] **Step 3: Implement `paginateItems` and `buildClientFeedItems` in `dashboardPagination.ts`**
- [ ] **Step 4: Re-run tests and verify PASS**

### Task 2: Shared Pagination Footer, Feed Renderers, and Dialog Primitive

**Files:**
- Create: `src/components/dashboard/DashboardFeedSections.tsx`
- Read: `src/components/dashboard/DashboardOverview.tsx` (shared helper/type extraction)

- [ ] **Step 1: Create `CardPaginationFooter`, `ActivityFeedList`, `ClientFeedList`, and `DashboardListDialog` using native `<dialog>` (`showModal()`) and shared editorial tokens**

### Task 3: Server Limit & DashboardOverview Wiring

**Files:**
- Modify: `src/app/dashboard/page.tsx:60-66`
- Modify: `src/components/dashboard/DashboardOverview.tsx`

- [ ] **Step 1: Increase `activityEvents` `.limit(12)` to `.limit(100)` in `src/app/dashboard/page.tsx`**
- [ ] **Step 2: Remove `Security Keys` button/modal, wire `CardPaginationFooter`, bounded `Next Up` / `Active Projects` / `Latest Updates` / `Client Replies`, and `DashboardListDialog` modals into `DashboardOverview.tsx`**

### Task 4: Verification

- [ ] **Step 1: Run `npx.cmd tsx --test src/components/dashboard/dashboardPagination.test.ts`**
- [ ] **Step 2: Run `npx.cmd tsc --noEmit`, `npm.cmd run lint`, and `npm.cmd run build`**
