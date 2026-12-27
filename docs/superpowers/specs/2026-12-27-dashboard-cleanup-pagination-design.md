# Dashboard Cleanup & Bounded Pagination Design

**Goal:** Remove technical `Security Keys` clutter from `/dashboard` and keep all four overview cards visually bounded at any data volume through uniform inline pagination plus full-view dialogs for sections without dedicated routes.

**Non-Goals:**
- Adding new Next.js routes (`/updates`, `/replies`) or modifying the signed-in navbar in `SiteHeaderClient.tsx`.
- Adding complex table sorting or backend cursor APIs unless workspace volume later demands server-side pagination beyond 100 events.

**Approaches Considered:**
- **Approach A (Inline mini-pagination only):** Bounded cards with `< Prev / Next >` footers; simplest, but long client Q&A answers or large update logs stay cramped inside half-width cards.
- **Approach B (Selected — Mini-pagination + "View all" dialogs for `Latest Updates` & `Client Replies`):** Every card gets consistent inline pagination, while the two sections that lack dedicated routes get a clean modal dialog with larger page sizes and quick status filters.
- **Approach C (Mini-pagination + new `/updates` and `/replies` routes):** Adds full-page route overhead for secondary dashboard views.

## Key Design Decisions

1. **Clean Hero Action Bar (`DashboardOverview.tsx`):**
   - Remove the `Security Keys` button (`ShieldCheck`), `securityModalOpen` state, and `SecurityKeyModal` from `DashboardOverview.tsx`, leaving only `All Projects` and `New Project`.

2. **Server Query Cap (`src/app/dashboard/page.tsx`):**
   - Raise `activityEvents` query `.limit(12)` to `.limit(100)` so workspace updates remain fast while supporting multi-page browsing in the dashboard and dialog.

3. **Shared Inline Card Pagination (`CardPaginationFooter`):**
   - Displayed only when total items exceed one page (`totalPages > 1`): shows `start–end of total` on the left and `< Prev | page / total | Next >` (`tabular-nums`, `min-h-8`) on the right.
   - Page sizes on `/dashboard`:
     - **Latest Updates:** `5` items/page + `View all (N)` dialog trigger.
     - **Next Up:** `5` items/page (resets to page `1` when switching `All` / `Ready` / `Waiting` filter), keeping `All Tasks -> /tasks`.
     - **Client Replies:** Unified bounded list combining submitted replies first and pending reply links second at `3` items/page (fixing the unbounded `pendingReplyProjects` vertical stack) + `View all (N)` dialog trigger.
     - **Active Projects:** `4` items/page, keeping `See all -> /projects`.

4. **Full-View Dialogs (`DashboardListDialog`):**
   - Accessible modal dialog (`role="dialog"`, `aria-modal="true"`, `Escape` & backdrop dismiss, `cubic-bezier(0.22, 1, 0.36, 1)` editorial hairline surface):
     - **Latest Updates dialog:** `10` items/page with `CardPaginationFooter`.
     - **Client Replies dialog:** `6` items/page with `All` / `Answered` / `Waiting` filter tabs, `CardPaginationFooter`, `/q/<token>` `Copy link`, and `Review project brief` links.

## Verification
- `npx.cmd tsc --noEmit`
- `npm.cmd run lint`
- `npm.cmd run build`
