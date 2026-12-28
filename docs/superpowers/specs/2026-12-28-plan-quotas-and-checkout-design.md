# Test-Card Checkout, In-App Billing & `/plans` Route Design

**Date:** 2026-12-28  
**Project:** BriefReady  
**Status:** Approved Scope — Unrestricted Feature Access + Full Interactive Billing

---

## 1. Intent & Why

BriefReady displays a three-tier pricing structure (**Starter $0**, **Pro $1.99/mo | $1.49/mo annual**, **Studio $12/mo | $10/mo annual**) on its landing page, but currently has no persisted workspace plan state, no interactive checkout flow, and no invoice/bill generation. In addition, the footer `Plans` link points to `/#pricing`, which immediately bounces signed-in and demo users back to `/dashboard` via `src/proxy.ts`.

To let judges and users freely explore **every** BriefReady capability (unlimited projects, Batch Triage Import, AI Proposal/Agreement PDFs, Weekly Schedule Fit, and brief diffs) without hitting feature blocks, **all application features remain completely unrestricted across all tiers**. At the same time, we implement the complete, production-style subscription checkout, Postgres plan persistence, HMAC-signed invoice/bill ledger, PDF bill downloads, and accessible `/plans` route so billing works realistically end-to-end without requiring Stripe, Razorpay, or personal email accounts.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Unrestricted Feature Access (Zero Quota Blocking):**
  - Do **not** block project creation, Batch Triage Import (`POST /api/projects/batch`), AI `document_pdf` generation (`POST /api/projects/[id]/chat`), or un-archiving on the server. All workspaces—including `Starter` and Demo Mode—keep full access so hackathon judges can evaluate every feature smoothly.
- **Real Persisted Subscription State & Plan Catalog (`src/lib/billing/plans.ts`):**
  - Store `plan_tier` (`'starter' | 'pro' | 'studio'`), `billing_interval` (`'monthly' | 'annual'`), `plan_status` (`'active'`), `billing_email`, and `plan_updated_at` on `workspaces`.
  - Provide live billing summary (`GET /api/billing`) and active project count informational metrics on `/plans`.
- **Clerk-Style Interactive Test-Card Checkout Dialog (`BillingCheckoutModal.tsx`):**
  - Matches BriefReady's `--t-*` light/dark editorial tokens, Portal z-layering, and smooth backdrop blur.
  - Supports Monthly / Annual (`-25%`) interval switching, one-click `"Use Test Visa 4242"` autofill + custom test card / Luhn / expiry / CVC validation, billing name & email inputs (prefilled from Clerk profile when available or editable in Demo Mode), and instant database persistence (`POST /api/billing/subscribe`).
  - Supports downgrading/switching back to free `Starter ($0)` cleanly with a `$0` confirmation receipt.
- **Verifiable Invoice / Bill Generation without Personal Email Dependency:**
  - Persist every plan activation/change in Postgres (`billing_invoices`) with an HMAC-SHA256 `integrity_sig`.
  - Immediately transition checkout into a **"Bill Generated / Email Receipt Preview"** confirmation view (with styled HTML email receipt preview + **Download PDF Bill** via `jspdf` + Print), and keep full **Billing History & Receipts** on `/plans`.
  - Optional non-blocking `Resend` hook *only* if `RESEND_API_KEY` + `BRIEFREADY_BILLING_FROM_EMAIL` exist in env; otherwise defaults cleanly to `'in_app_receipt'` with zero personal email setup required.
- **Accessible `/plans` Route, Signed-Out Redirect Flow & Footer Fix:**
  - Create `/plans` (`src/app/plans/page.tsx`) accessible to **both** signed-in/demo users and guests without bouncing back to `/dashboard`.
  - Signed-out visitors clicking `Pro` or `Studio` on `/` or `/plans` are directed to `/sign-in?redirect_url=/plans` and automatically redirected back to `/plans` after signing in (or launching the demo).
  - Update `SiteFooter.tsx` `Plans` link from `/#pricing` to `/plans` and include `/plans` in `sitemap.ts`.
- **Clean Demo Reset (`POST /api/demo/reset`):**
  - Also resets the demo workspace back to `plan_tier: 'starter'`, `billing_interval: 'monthly'`, `billing_email: null`, and deletes demo `billing_invoices` so judges/users can repeatedly test upgrading from `Starter` cleanly.

### Non-Goals
- Server-side `403` quota/feature walls or lockouts on projects, batch import, or PDF document generation.
- Real money processing via Stripe, Razorpay, or Clerk Commerce webhooks.
- Multi-seat agency collaboration or team member invites (`Studio` multi-seat items remain labeled `Coming in Round 3`).
- Archive / Un-archive UI buttons or Archived tabs.
- Storing raw payment card numbers or CVC codes (only derived `card_brand` and `card_last4` are persisted).
- Requiring SMTP or personal email credentials.

---

## 3. Architectural Constraints

- **Next.js 16 Cache Components (`cacheComponents: true`, `partialPrefetching: true`):** Dynamic auth/workspace/billing reads on `/plans` MUST live inside `<Suspense>` boundaries (with crisp skeleton fallback matching the workspace theme) so static shells prerender cleanly.
- **Security & Request Signing:**
  - `POST /api/billing/subscribe` uses `requireSecuredWorkspaceRequest(request, { rateLimitPool: 'billing_write', readJsonBody: true, maxBodyBytes: 16 * 1024 })` (same-origin guard, auth/demo context, ECDSA P-256 signature verification via `signedFetch`, and Postgres token-bucket rate limit).
  - `billing_invoices` rows are sealed using `signBillingInvoice` / `verifyBillingInvoice` in `src/lib/security/integrity.ts`.
  - `redirect_url` on `/sign-in`, `/sign-up`, and demo launch MUST be sanitized against open redirects (allow only relative paths starting with `/` and not `//`).

---

## 4. Detailed Architecture

### 4.1 Database Schema (`src/db/schema.ts` & `src/db/migrations/0002_billing_plans_and_invoices.sql`)
- `workspaces`: add `plan_tier`, `billing_interval`, `plan_status`, `billing_email`, `plan_updated_at`.
- `billing_invoices`: `id`, `workspace_id` (FK cascade), `invoice_number` (unique), `plan_tier`, `billing_interval`, `amount_cents`, `currency`, `card_brand`, `card_last4`, `billing_name`, `billing_email`, `status` (`'paid' | 'free_switch'`), `delivery_mode` (`'in_app_receipt' | 'email_sent'`), `integrity_sig`, `created_at`.

### 4.2 Plan Catalog & Test-Card Validator (`src/lib/billing/plans.ts`, `src/lib/billing/card.ts`)
- `PLAN_CATALOG` (`starter` $0, `pro` $1.99/mo or $1.49/mo annual [$17.88/yr], `studio` $12/mo or $10/mo annual [$120/yr]) used uniformly by Landing, `/plans`, checkout UI, and subscribe API.
- Pure validation helpers: `normalizeCardDigits`, `passesLuhnOrKnownTestPrefix`, `detectCardBrand`, `parseCardExpiry`, `formatPriceCents`.

### 4.3 Billing APIs & Demo Reset
- `GET /api/billing`: returns current workspace plan (`planTier`, `billingInterval`, `planStatus`, `billingEmail`, `planUpdatedAt`), `activeProjectCount`, `isDemo`, and verified `invoices` (`billing_invoices` newest first).
- `POST /api/billing/subscribe`: validates payload with `zod`, derives `cardBrand` + `cardLast4` (never persists PAN/CVC), updates `workspaces`, inserts HMAC-signed `billing_invoices` row inside `db.transaction`, optionally invokes non-blocking Resend hook if configured, and returns `{ subscription, invoice, delivery }`.
- `POST /api/demo/reset`: resets demo workspace plan columns back to `starter` defaults and deletes demo `billing_invoices` before re-seeding the 3 sample projects.

### 4.4 UI, `/plans` Page, Checkout & Invoice PDF
- `src/app/plans/page.tsx` + `src/components/billing/PlansView.tsx`: SSR/Cache-Components compatible `<Suspense>` wrapper + client interactive billing hub. For guests: renders interactive plan cards with Monthly/Annual toggle and routes `Pro`/`Studio` clicks to `/sign-in?redirect_url=/plans` (or `Starter` to `/sign-up`). For signed-in/demo users: shows current plan banner (e.g. `Pro · Annual` or `Starter · Active`), interactive plan cards (`Current Plan`, `Upgrade`, `Switch to Starter`), Billing History table (`View Bill`, `Download PDF`), and triggers `<BillingCheckoutModal />` & `<InvoiceReceiptModal />`.
- `src/components/billing/LandingPricingSection.tsx` refactored to consume shared `PlanCardsGrid` & `PLAN_CATALOG` (keeping identical visual style while making `Pro` / `Studio` lead signed-out visitors cleanly to `/sign-in?redirect_url=/plans` and `Starter` to `/sign-up`).
- `src/components/billing/BillingCheckoutModal.tsx`: Clerk-style two-column modal (`Order Summary` left, `Test Card & Billing Details` right, one-click test card autofill), transitioning in-modal to the `"Payment Confirmed & Bill Ready"` state with instant `View Email Bill` / `Download PDF Bill`.
- `src/lib/billing/invoice-pdf.ts`: `jspdf` client generator creating a clean editorial BriefReady Invoice PDF.
- `src/components/SiteFooter.tsx`: changes `Plans` link from `/#pricing` to `/plans`.
- `src/app/sitemap.ts` & `src/components/SiteHeaderClient.tsx`: add `/plans` route & `activeRoute: 'plans'` support.
