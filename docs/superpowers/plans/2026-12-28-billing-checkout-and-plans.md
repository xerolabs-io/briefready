# Test-Card Checkout, In-App Billing & `/plans` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build end-to-end persisted workspace subscriptions, a Clerk-style interactive test-card checkout dialog, HMAC-signed Postgres billing invoices with email-style bill preview + `jspdf` PDF downloads, and an accessible `/plans` route + footer fix with zero server-side feature lockouts.

**Architecture:** Extend `workspaces` with plan state columns and add a signed `billing_invoices` table in Postgres via Drizzle + idempotent SQL migration. Centralize pricing definitions, pure test-card validators, open-redirect sanitization, optional Resend dispatch, and `jspdf` receipt generation under `src/lib/billing/`, expose secured endpoints at `GET /api/billing` and `POST /api/billing/subscribe`, and share one `PlanCardsGrid` + `BillingCheckoutModal` + `InvoiceReceiptModal` UI system across `/`, `/plans`, and authenticated workflows.

**Tech Stack:** Next.js 16 (App Router + `cacheComponents: true`), React 19, TypeScript, Drizzle ORM + Neon Serverless Postgres, Clerk Next.js, Tailwind CSS v4 (`--t-*` theme tokens), `jspdf`, `zod`, Node `--import tsx --test`.

**Spec:** [2026-12-28-plan-quotas-and-checkout-design.md](file:///d:/Projects/briefready/docs/superpowers/specs/2026-12-28-plan-quotas-and-checkout-design.md)

## Global Constraints

- **Zero quota/feature locking:** Never return `403` quota errors on project creation, batch import, AI chat/PDF generation, or un-archiving; all features stay unlocked across all tiers.
- **Next.js 16 Cache Components (`cacheComponents: true`, `partialPrefetching: true`):** Wrap all request/session/database reads (`auth()`, `cookies()`, `getWorkspaceContext()`) on `/plans`, `/sign-in`, `/sign-up` inside `<Suspense>` boundaries.
- **Security hardening:** `POST /api/billing/subscribe` MUST pass `requireSecuredWorkspaceRequest(request, { rateLimitPool: 'billing_write', readJsonBody: true, maxBodyBytes: 16 * 1024 })` and persist only `cardBrand` and `cardLast4` (never full PAN or CVC). All invoice rows MUST be signed via `signBillingInvoice` / `verifyBillingInvoice`.
- **Redirect safety:** Any `redirect_url` query parameter passed through `/sign-in`, `/sign-up`, or `POST /api/demo/start` MUST pass `sanitizeRelativeRedirectUrl` (relative `/` paths only, never `//` or external URLs).
- **No required personal email / SMTP credentials:** `tryDispatchInvoiceEmail` skips external SMTP cleanly when `RESEND_API_KEY` is absent and defaults to `'in_app_receipt'`.

## Review Focus

1. **Invalid or malformed test-card inputs:** Expired `MM/YY`, non-numeric/short PAN failing Luhn, invalid month `13/29`, or non-digit CVC -> `validateTestCardNumber`, `parseCardExpiry`, `validateCvc`, and `POST /api/billing/subscribe` must reject cleanly with 400 and never store PAN/CVC (`tests/billing-plans-and-card.test.ts`).
2. **Invoice integrity tampering:** Any mutation of `amountCents`, `planTier`, `billingInterval`, or `billingEmail` after signing -> `verifyBillingInvoice` must return `'tampered'` and missing signatures `'unsealed'` (`tests/billing-integrity.test.ts`).
3. **Open redirect payloads on auth/demo return URL:** `?redirect_url=https://evil.com` or `?redirect_url=//evil.com` -> `sanitizeRelativeRedirectUrl` must reject and fall back to `/dashboard` (`tests/billing-plans-and-card.test.ts`).
4. **Demo workspace reset isolation:** Clicking `Reset demo` after upgrading a demo workspace to Pro/Studio -> `POST /api/demo/reset` must revert `planTier` to `'starter'`, `billingInterval` to `'monthly'`, `billingEmail` to `null`, and wipe demo `billing_invoices`.
5. **Signed-in vs guest `/plans` navigation & billing email fallback in Demo Mode:** Signed-in and Demo users clicking Footer `Plans` must land on `/plans` (not bounce to `/dashboard`), and Demo users with `workspace.email === null` must be able to enter a billing email in `BillingCheckoutModal` without blocking checkout.

---

### Task 1: Database Schema, Migration, Invoice Integrity & Rate-Limit Pool

**Files:**
- Modify: `src/db/schema.ts:57-86` and append `billingInvoices` table + types
- Create: `src/db/migrations/0002_billing_plans_and_invoices.sql`
- Modify: `src/lib/security/integrity.ts:145-177`
- Modify: `src/lib/security/rate-limit.ts:6-29`
- Test: `tests/billing-integrity.test.ts`

**Interfaces:**
- Produces in `src/db/schema.ts`:
  - `PLAN_TIERS = ['starter', 'pro', 'studio'] as const`
  - `BILLING_INTERVALS = ['monthly', 'annual'] as const`
  - `billingInvoices` Drizzle table + `BillingInvoice` / `NewBillingInvoice` types
- Produces in `src/lib/security/integrity.ts`:
  - `BillingInvoiceSealInput`
  - `signBillingInvoice(input: BillingInvoiceSealInput): string`
  - `verifyBillingInvoice(input: BillingInvoiceSealInput & { integritySig: string | null | undefined }): IntegrityStatus`
- Produces in `src/lib/security/rate-limit.ts`:
  - `RateLimitPoolName` union including `'billing_write'` (`maxTokens: 10, refillPerSec: 1 / 12`)

- [ ] **Step 1: Write the failing test in `tests/billing-integrity.test.ts`**

Test HMAC signing/verification for `BillingInvoiceSealInput` (`verified`, `tampered` when `amountCents` or `planTier` is altered, `unsealed` when `integritySig` is `null`) and assert `RATE_LIMIT_POOLS.billing_write` exists cleanly.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test tests/billing-integrity.test.ts`  
Expected: FAIL (`signBillingInvoice` / `billing_write` not defined).

- [ ] **Step 3: Update `src/db/schema.ts`, create `src/db/migrations/0002_billing_plans_and_invoices.sql`, update `src/lib/security/integrity.ts` & `src/lib/security/rate-limit.ts`**

- Add `planTier`, `billingInterval`, `planStatus`, `billingEmail`, `planUpdatedAt` columns + checks to `workspaces` in `src/db/schema.ts`.
- Add `billingInvoices` table (`id`, `workspaceId`, `invoiceNumber`, `planTier`, `billingInterval`, `amountCents`, `currency`, `cardBrand`, `cardLast4`, `billingName`, `billingEmail`, `status`, `deliveryMode`, `integritySig`, `createdAt`) + indexes/checks in `src/db/schema.ts`.
- Write idempotent SQL in `src/db/migrations/0002_billing_plans_and_invoices.sql` and apply it to Neon Postgres.
- Implement `signBillingInvoice` & `verifyBillingInvoice` in `src/lib/security/integrity.ts` and add `'billing_write'` to `src/lib/security/rate-limit.ts`.

- [ ] **Step 4: Run test & apply DB migration**

Run: `node --import tsx --test tests/billing-integrity.test.ts`  
Expected: PASS. Apply `0002_billing_plans_and_invoices.sql` against `DATABASE_URL` and confirm tables/columns exist.

---

### Task 2: Plan Catalog, Test-Card Validation, Redirect Sanitizer, Mailer Hook & Invoice PDF

**Files:**
- Create: `src/lib/billing/plans.ts`
- Create: `src/lib/billing/card.ts`
- Create: `src/lib/billing/redirect.ts`
- Create: `src/lib/billing/invoice-mailer.ts`
- Create: `src/lib/billing/invoice-pdf.ts`
- Test: `tests/billing-plans-and-card.test.ts`

**Interfaces:**
- `src/lib/billing/plans.ts`: `PlanDefinition`, `PLAN_CATALOG`, `getPlanDefinition(tier)`, `getPlanPriceCents(tier, interval)`, `formatUsdCents(cents)`
- `src/lib/billing/card.ts`: `CardBrand`, `normalizeCardDigits`, `detectCardBrand`, `passesLuhn`, `validateTestCardNumber`, `parseCardExpiry`, `validateCvc`, `formatCardNumberInput`, `formatExpiryInput`
- `src/lib/billing/redirect.ts`: `sanitizeRelativeRedirectUrl(raw: string | null | undefined, fallback?: string): string`
- `src/lib/billing/invoice-mailer.ts`: `InvoiceEmailDeliveryResult`, `buildInvoiceReceiptHtml`, `tryDispatchInvoiceEmail`
- `src/lib/billing/invoice-pdf.ts`: `downloadBillingInvoicePdf(invoice)` (client `jspdf` helper)

- [ ] **Step 1: Write failing tests in `tests/billing-plans-and-card.test.ts`**

Cover pricing calculations (`starter` -> `0`, `pro` monthly -> `199`, `pro` annual -> `1788`, `studio` monthly -> `1200`, `studio` annual -> `12000`), `validateTestCardNumber` (`4242...`, `5555...`, `3782...`, invalid short/non-Luhn numbers), `parseCardExpiry` (future MM/YY vs expired MM/YY vs invalid month `13/29`), `validateCvc`, and `sanitizeRelativeRedirectUrl` (`'/plans'`, `'/plans?plan=pro'`, `'//evil.com'` -> fallback, `'https://evil.com'` -> fallback).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test tests/billing-plans-and-card.test.ts`  
Expected: FAIL (`Cannot find module`).

- [ ] **Step 3: Implement `plans.ts`, `card.ts`, `redirect.ts`, `invoice-mailer.ts`, `invoice-pdf.ts`**

- Pricing matches Landing exactly (`$0`, `$1.99/mo` | `$1.49/mo` billed `$17.88/yr`, `$12/mo` | `$10/mo` billed `$120.00/yr`).
- `invoice-mailer.ts` checks `RESEND_API_KEY` + `BRIEFREADY_BILLING_FROM_EMAIL`; when absent, immediately returns `{ deliveryMode: 'in_app_receipt', dispatched: false }` with zero SMTP/personal email dependency.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --import tsx --test tests/billing-plans-and-card.test.ts`  
Expected: PASS.

---

### Task 3: Billing APIs (`GET /api/billing`, `POST /api/billing/subscribe`) & Demo Reset

**Files:**
- Create: `src/app/api/billing/route.ts`
- Create: `src/app/api/billing/subscribe/route.ts`
- Modify: `src/app/api/demo/reset/route.ts`
- Modify: `src/app/api/demo/start/route.ts` (accept optional JSON body `{ redirectTo?: string }` sanitized via `sanitizeRelativeRedirectUrl`)

**Interfaces:**
- `GET /api/billing` returns `{ billing: { workspaceId, isDemo, displayName, accountEmail, billingEmail, planTier, billingInterval, planStatus, planUpdatedAt, activeProjectCount }, invoices: VerifiedBillingInvoice[] }`
- `POST /api/billing/subscribe` accepts `{ planTier, billingInterval, billingName, billingEmail, cardNumber?, cardExpiry?, cardCvc? }`, returns `{ subscription, invoice, delivery }`

- [ ] **Step 1: Implement `GET /api/billing` and `POST /api/billing/subscribe`**

- `POST /api/billing/subscribe` uses `requireSecuredWorkspaceRequest(request, { rateLimitPool: 'billing_write', readJsonBody: true, maxBodyBytes: 16 * 1024 })`, validates inputs with Zod + `card.ts`, derives only `cardBrand` and `cardLast4`, executes `db.transaction` to update `workspaces` + insert HMAC-signed `billingInvoices`, runs non-blocking `tryDispatchInvoiceEmail`, and attaches rate-limit headers.

- [ ] **Step 2: Update `src/app/api/demo/reset/route.ts` and `src/app/api/demo/start/route.ts`**

- `reset/route.ts`: wraps/updates demo workspace back to `planTier: 'starter'`, `billingInterval: 'monthly'`, `planStatus: 'active'`, `billingEmail: null`, `planUpdatedAt: new Date()`, deletes rows from `billingInvoices` for that `workspaceId`, and runs `seedDemoWorkspaceProjects`.
- `start/route.ts`: accepts optional JSON body `{ redirectTo?: string }` cleanly (handling empty body without throwing on `request.json()`) and sets `redirectTo: sanitizeRelativeRedirectUrl(body?.redirectTo, '/dashboard')`.

- [ ] **Step 3: Typecheck API routes**

Run: `npx tsc --noEmit`  
Expected: 0 TypeScript errors.

---

### Task 4: Shared Pricing Grid, Clerk-Style Test-Card Checkout Modal & Bill Receipt Modal

**Files:**
- Create: `src/components/billing/PlanCardsGrid.tsx`
- Create: `src/components/billing/InvoiceReceiptModal.tsx`
- Create: `src/components/billing/BillingCheckoutModal.tsx`
- Modify: `src/components/landing/LandingPricingSection.tsx`

**Interfaces:**
- `PlanCardsGrid`: props `{ interval, onIntervalChange, currentPlanTier?, currentBillingInterval?, isSignedIn, onSelectPlan(tier) }`
- `BillingCheckoutModal`: props `{ open, planTier, initialInterval, defaultName, defaultEmail, isDemo, onClose, onSubscribed(result) }`
- `InvoiceReceiptModal`: props `{ open, invoice, onClose }`

- [ ] **Step 1: Create `PlanCardsGrid.tsx` matching existing `--t-*` Landing SpotlightCard design**

- Preserves Monthly / Annual (`-25%`) switch, `Starter ($0)`, `Pro ($1.99/mo | $1.49/mo annual)`, `Studio ($12/mo | $10/mo annual)`, high-contrast theme-aware buttons, `Best Value` / `Active` badges, and `Coming in Round 3` pill on upcoming Studio multi-seat bullets.

- [ ] **Step 2: Create `InvoiceReceiptModal.tsx` & `BillingCheckoutModal.tsx`**

- Portal to `document.body` (`z-50`, backdrop blur over navbar, `Escape` & backdrop dismiss, smooth CSS animations matching `NewProjectModal`).
- Clerk-style split layout: order summary + cycle toggle on left; billing name, editable email, one-click `"Use Test Visa 4242"` autofill + formatted card fields (`4242 •••• •••• 4242`, `MM/YY`, `CVC`) on right; inline validation; post-submit transition into **"Payment Confirmed & Bill Ready"** confirmation showing the styled Email Bill Preview + `Download PDF Bill` (`downloadBillingInvoicePdf`) button.

- [ ] **Step 3: Update `LandingPricingSection.tsx`**

- Delegate card rendering to `PlanCardsGrid`; signed-out clicks on `Starter` navigate to `/sign-up`, and signed-out clicks on `Pro` / `Studio` navigate to `/sign-in?redirect_url=/plans`.

---

### Task 5: Dedicated `/plans` Page, Signed-Out Redirect Preservation, Footer, Header & Sitemap

**Files:**
- Create: `src/app/plans/page.tsx`
- Create: `src/components/billing/PlansSkeleton.tsx`
- Create: `src/components/billing/PlansWorkspaceClient.tsx`
- Modify: `src/components/SiteFooter.tsx:22-28`
- Modify: `src/components/SiteHeaderClient.tsx:31-38,240-275`
- Modify: `src/app/sitemap.ts:9-41`
- Modify: `src/app/sign-in/[[...sign-in]]/page.tsx`, `src/app/sign-up/[[...sign-up]]/page.tsx`, `src/components/auth/AuthSplitLayout.tsx`, `src/components/DemoAccessCard.tsx`, `src/components/DemoStartButton.tsx`

**Interfaces:**
- `/plans` uses `<Suspense fallback={<PlansSkeleton />}>` around `await io()` + `getWorkspaceContext()` so Next.js 16 Cache Components prerendering succeeds cleanly.
- Signed-in `/sign-in?redirect_url=/plans` & `DemoStartButton redirectTo` respect `sanitizeRelativeRedirectUrl(searchParams.redirect_url, '/dashboard')`.

- [ ] **Step 1: Implement `/plans` route (`page.tsx`, `PlansSkeleton.tsx`, `PlansWorkspaceClient.tsx`)**

- Authenticated / Demo view: Current Plan Banner (`planTier`, `billingInterval`, active project usage telemetry, billing email), interactive `PlanCardsGrid` launching `BillingCheckoutModal`, and Billing History table (`Invoice #`, Date, Plan & Cycle, Amount, Card `••••`, Delivery Mode, Verified HMAC badge, `View Bill` + `Download PDF`).
- Signed-out view: Full `PlanCardsGrid` + Monthly/Annual toggle where clicking `Pro`/`Studio` navigates to `/sign-in?redirect_url=/plans` and `Starter` navigates to `/sign-up`.

- [ ] **Step 2: Fix `SiteFooter.tsx`, `SiteHeaderClient.tsx`, `sitemap.ts` & Auth Redirect Preservation**

- `SiteFooter.tsx`: change `Plans` href from `/#pricing` to `/plans`.
- `SiteHeaderClient.tsx`: add `'plans'` to `NavActiveRoute` and derive `/plans` pathname fallback gracefully.
- `sitemap.ts`: add `/plans`.
- `/sign-in`, `/sign-up`, `AuthSplitLayout`, `DemoAccessCard`, `DemoStartButton`: preserve sanitized `redirect_url` query param across Clerk `<SignIn>`/`<SignUp>` (`fallbackRedirectUrl`) and `DemoStartButton`.

- [ ] **Step 3: Full Verification Suite**

Run in order:
1. `node --import tsx --test tests/*.test.ts` -> all tests pass
2. `npx next typegen && npx tsc --noEmit` -> zero type errors
3. `npm run lint` -> zero lint errors
4. `npm run build` -> Next.js 16 production build & Cache Components validation pass cleanly!
