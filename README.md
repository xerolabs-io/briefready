# BriefReady — Clarify Before You Commit

**Turn messy client emails and WhatsApp notes into quote-verified briefs, one-click clarification links, dual-signed scope contracts, and balanced team workloads—without silent AI assumptions.**

> Built by **Team 8 Bits** · Live at **[briefready4u.vercel.app](https://briefready4u.vercel.app)**

---

## Why BriefReady?

Freelance and small-agency projects rarely fail during coding—they fail at intake when vague requests (*"Build a modern marketplace ASAP, budget is tight"*) get accepted before deadlines, deliverables, or budgets are locked.

BriefReady gives studios a structured safety layer before committing:
1. **Extracts only what is proven:** Confirmed facts are backed by exact verbatim quotes from the client's message; unstated details explicitly stay `"To be confirmed"`.
2. **Collects answers cleanly:** Generates prioritized client questions with a shareable **one-time no-login portal**, plus a **Paste Client Reply** resolver when clients reply directly over WhatsApp or email.
3. **Locks agreements & payment milestones:** Converts confirmed scope into an interactive **Document Studio** with deliverables, payment milestones, dual e-signatures, and multi-page PDF export.
4. **Protects studio bandwidth:** Tracks multi-seat team roles (`owner`, `admin`, `member`), weekly teammate capacities, and pre-accept overload warnings across projects and tasks.

---

## Quick Demo Guide (No Sign-Up Required)

Anyone (including hackathon judges) can evaluate the entire workflow in under 3 minutes:
1. Visit **[briefready4u.vercel.app](https://briefready4u.vercel.app)** and click **Try the demo**.
2. An isolated demo workspace opens with **3 realistic client scenarios** and a **3-Minute Demo Tour** bar at the top of `/dashboard`:
   - **Step 1 — Intake & Capacity Check:** Open **New Project**, load a 1-click sample brief, and preview the live **Team capacity check** overload warning before accepting work.
   - **Step 2 — Paste Client Reply:** Jump to the pending project's **Questions & Replies** tab and test **Paste Client Reply** (`Sample Full Reply` or `Sample Partial WhatsApp`) to watch brief diffs and blocked tasks resolve automatically.
   - **Step 3 — Contract & E-Sign:** Open the ready project's **Brief Review** tab or **Document Studio** to edit deliverables/milestones, apply e-signatures, copy the client sign-off portal, and download a multi-page PDF.
   - **Step 4 — Tasks & Notes:** Switch to `/tasks` to explore the grouped list view, drag-and-drop Kanban board, teammate load labels, and Markdown workspace notes.

---

## Table of Contents

- [Core Features](#core-features)
- [System Architecture & Data Flow](#system-architecture--data-flow)
- [Tech Stack](#tech-stack)
- [Database Schema (18 Tables)](#database-schema-18-tables)
- [Application Routes](#application-routes)
- [API Reference](#api-reference)
- [Environment Variables](#environment-variables)
- [Local Development Setup](#local-development-setup)
- [Project Structure](#project-structure)
- [Deployment & Submission Checklist](#deployment--submission-checklist)
- [Current Boundaries & Future Roadmap](#current-boundaries--future-roadmap)

---

## Core Features

### 1. Hybrid AI + Deterministic Brief Analyzer
- **Multi-Provider Fallback Pipeline:** Uses **Google Gemini** (`gemini-3.1-flash-lite-preview` → `gemini-3-flash-preview` → `gemini-flash-latest`) with automatic fallback to **OpenRouter** (`openrouter/free`) and a **deterministic rule engine** (`src/lib/analyzer/rules.ts`) so brief analysis never breaks under upstream API rate limits.
- **Verbatim Quote Verification:** Server-side character-offset validation (`verifyQuoteInText`) verifies that every `confirmed` or `unclear` requirement actually exists in the client's message; ungrounded claims are downgraded to `"To be confirmed"`.
- **Risk & Effort Scoring:** Flags timeline/budget contradictions (e.g., `"ASAP"` + complex multi-vendor scope), calculates a `priorityScore` (`0–100`) and `riskLevel` (`high` | `medium` | `low`), and estimates min/max effort hours.
- **Single, Multi-Paste & CSV Intake:** Create one brief or batch-import up to **12** requests via `---` separators (`multi_paste`) or `.csv` upload (`csv`).

### 2. Three-Tab Project Room (`/projects/[id]`)
- **AI Assistant Tab:** Project-aware copilot that answers scope doubts, drafts formal client replies, edits draft clarification questions, and generates structured Agreements / Proposals.
- **Brief Review Tab:** Split-view **Original Client Message** with clickable quote highlights synced to brief items, inline item editing with **Freelancer Locks** (`isLockedByFreelancer`), editable effort ranges, live **Weekly Capacity Fit**, revision diff history (`brief_versions`), saved contracts, and linked tasks.
- **Questions & Replies Tab:** Manage draft/active clarification rounds, preview or share client links, and trigger **Paste Client Reply** for email, WhatsApp, or Slack follow-ups.

### 3. Client Portal, Pasted Reply Diffs & 48h Overdue Alerts
- **One-Time Client Portal:** Clients open their unique link with **zero login required**, submit specific answers (vague 1-word replies are rejected cleanly), or review & sign scope contracts.
- **Pasted Client Reply Resolver:** Freelancers can paste raw email/WhatsApp/Slack replies directly inside a project; replies go through the exact same transactional `worker_jobs` queue to merge confirmed details, compute green `flippedToConfirmed` version diffs, and unblock waiting tasks.
- **48h Unanswered Link Alerts:** Overdue active clarification links surface prominently on `/dashboard` with ready-to-copy follow-up messages and can be swept via `/api/workers/reminders`.

### 4. Split-Pane Document Studio, Scope Contracts & Multi-Page PDFs
- **Full-Page & Modal Document Editing (`/projects/[id]/documents/[docId]`):** Edit title, subtitle, structured **Deliverables**, **Payment Milestones**, clauses/bullets, and disclaimers with a live sticky paper preview.
- **Dual E-Signature & Scope Locking:** Freelancers draw or type an e-signature, publish a client approval portal, and clients review included deliverables + milestones, sign, and lock scope (`isScopeLocked: true`) before generating multi-page PDFs via **jsPDF**.

### 5. Multi-Seat Team Workspaces & Agency Capacity Balancer
- **Role-Based Workspaces:** Invite teammates with shareable invite links (`/invite/[token]`), assign roles (`owner`, `admin`, `member`), switch between workspaces, and manage active seats and pending invites.
- **Agency-Wide Weekly Capacity Balancer:** Tracks per-member weekly hour budgets, specialty tags, assigned tasks, and remaining committed project buffer hours without double-counting (`src/lib/team/capacity.ts`).
- **Pre-Accept Overload Warnings:** Creating a new project previews current agency load, flags overloaded teammates, recommends the teammate with the most free hours, and warns if assigning a brief will overbook the chosen lead.

### 6. Execution Board, Workspace Notes & Billing UI
- **Tasks & Notes (`/tasks`):** Grouped List view with inline quick-add, drag-and-drop Kanban board (`Ready to Start`, `Waiting on Client`, `Done`), side-peek task drawer with checklists and teammate load indicators, and rich Markdown **Workspace Notes** with pinning and checklists.
- **Plans & Test-Card Checkout (`/plans`):** Interactive Starter (`$0`), Pro (`$1.99/mo` or `$1.49/mo` annual), and Studio (`$12/mo` or `$10/mo` annual) checkout modal with test-card validation, signed invoice records, in-app receipt preview, and PDF invoice download.

### 7. Security & Reliability Architecture
- **Clerk Auth + Isolated Demo Sandbox:** Clerk Google/email sign-in with automatic proxy routing (`/__clerk/:path*`) and HMAC-SHA256 `HttpOnly` signed demo sessions (`briefready_demo`) + workspace switch cookies (`briefready_active_ws`).
- **Browser ECDSA P-256 Request Signing:** Authenticated API requests sign canonical `(METHOD, path+query, timestamp, nonce, bodySha256)` digests with non-extractable WebCrypto keys stored in IndexedDB (`src/lib/security/browser-signer.ts`), verified server-side with `signature_nonces` replay protection and post-revocation `REAUTH_REQUIRED` enforcement.
- **AES-256-GCM Encryption at Rest:** Sensitive text and JSON columns across all 7 project pipeline tables (`projects`, `brief_items`, `brief_versions`, `clarification_links`, `clarification_questions`, `project_messages`, `project_documents`) are encrypted server-side with HKDF-SHA-256 derived keys and row/parent AAD binding (`src/lib/security/project-crypto.ts`).
- **HMAC-SHA256 Integrity Seals:** `brief_versions`, `clarification_links`, `project_documents`, and `billing_invoices` persist tamper-evident HMAC digests (`INTEGRITY_SECRET`); tampered contracts/links fail closed.
- **Atomic Token-Bucket Rate Limiting & Timeout/Retry Queue:** Postgres-backed `rate_limit_buckets` return standard `429` + `Retry-After` responses, while `worker_jobs` uses `FOR UPDATE SKIP LOCKED`, `SET LOCAL statement_timeout`, lock fencing, and exponential retry scheduling.

---

## System Architecture & Data Flow

```mermaid
flowchart LR
    A[Client Brief / CSV / Multi-Paste] --> B[POST /api/projects or /batch]
    B --> C{Hybrid Analyzer}
    C -->|Primary| C1[Gemini API]
    C -->|Fallback| C2[OpenRouter]
    C -->|Offline Rule Guard| C3[Deterministic Rules]
    C1 & C2 & C3 --> D[Verbatim Quote Offset Verifier]
    D --> E[(Neon Postgres · 18 Tables · AES-256-GCM + HMAC)]
    E --> F[Project Room & Document Studio]
    F -->|Clarification Round| G[Client Portal or Paste Client Reply]
    F -->|Scope Contract| H[Client E-Sign & Scope Lock]
    G --> I[worker_jobs · Transactional Diff + Task Unblock]
    H --> J[Signed Multi-Page PDF Export]
```

---

## Tech Stack

| Layer | Technology | Version / Purpose |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router + Turbopack + Cache Components) | `16.5.3` |
| **UI & Styling** | React, Tailwind CSS v4, Lucide Icons, `react-markdown`, `react-loading-skeleton` | `19.3.1`, `4.3.3`, `1.94.0` |
| **Language & Validation** | TypeScript, Zod | `5`, `4.6.7` |
| **Database & ORM** | Neon Serverless PostgreSQL (`@neondatabase/serverless`), Drizzle ORM + `drizzle-kit` | `1.2.2`, `0.45.4` |
| **Authentication** | Clerk (`@clerk/nextjs` + `@clerk/ui`) + signed `HttpOnly` demo/workspace cookies | `7.15.3` |
| **AI Providers** | Google Gemini REST + OpenRouter REST + deterministic regex rule engine | Server-side with abort timeouts |
| **PDF Export** | `jsPDF` (multi-page Agreements, Proposals, and Billing Receipts) | `4.2.1` |

---

## Database Schema (18 Tables)

Defined in [src/db/schema.ts](file:///d:/Projects/briefready/src/db/schema.ts) and generated as a clean Drizzle baseline in [src/db/migrations/0000_init.sql](file:///d:/Projects/briefready/src/db/migrations/0000_init.sql):

1. **`workspaces`** — Owner Clerk ID or demo session ID, display name, capacity hours, plan tier (`starter` | `pro` | `studio`), billing interval (`monthly` | `annual`), `billingEmail`, `demoExpiresAt`.
2. **`workspace_members`** — Multi-seat roster (`owner` | `admin` | `member`), `specialty`, `weeklyCapacityHours`, `status` (`active` | `removed`).
3. **`workspace_invites`** — Shareable team invite tokens (`admin` | `member`), expiry, `status` (`pending` | `accepted` | `revoked`).
4. **`projects`** — Client metadata, encrypted raw message/summary/deadline/budget, `triageStatus`, `riskLevel`, `priorityScore`, effort range, `isCommitted`, `leadMemberId`.
5. **`brief_versions`** — Immutable version snapshots, diff summaries (`flippedToConfirmed`, `added`, `changed`), and `integritySig`.
6. **`brief_items`** — Extracted requirements (`deliverable` | `constraint` | `vague_term` | `missing_info` | `contradiction`), verbatim quote + offsets, `isLockedByFreelancer`.
7. **`clarification_links`** — Round links (`clarification` | `contract_approval`), `documentId`, status (`draft` | `active` | `submitted` | `expired`), reminder counters, `integritySig`.
8. **`clarification_questions`** — Prioritized questions (`1..10`) linked to brief items and client answers.
9. **`project_documents`** — Editable Agreements/Proposals/Scope Summaries with `sectionsJson`, `deliverablesJson`, `milestonesJson`, freelancer & client e-signatures, `isScopeLocked`, and `integritySig`.
10. **`tasks`** — Project-linked or personal tasks (`ready_to_start` | `blocked_waiting_on_client` | `done`), priority, `estimatedHours`, `assigneeMemberId`, notes, and `checklistJson`.
11. **`workspace_notes`** — Notion-style Markdown notes (`general` | `meeting` | `spec` | `checklist`), checklists, project links, and `isPinned`.
12. **`worker_jobs`** — Postgres `FOR UPDATE SKIP LOCKED` job queue (`analyze_brief`, `resolve_client_reply`) with encrypted payloads, retry scheduling, and worker lock fencing.
13. **`project_messages`** — Encrypted Project Room chat history, analysis summaries, and follow-up drafts.
14. **`activity_events`** — Workspace timeline audit log (`project_created`, `link_overdue`, `scope_committed`, `security_key_revoked`, etc.).
15. **`rate_limit_buckets`** — Shared atomic Postgres token-bucket state across serverless routes.
16. **`workspace_signing_keys`** — Enrolled browser ECDSA P-256 SPKI public keys per workspace & actor scope.
17. **`signature_nonces`** — Short-TTL request nonces preventing signed-request replays.
18. **`billing_invoices`** — Signed billing receipts (`invoiceNumber`, `planTier`, `amountCents`, `cardBrand`/`cardLast4`, `deliveryMode`, `integritySig`).

---

## Application Routes

### Pages
| Route | Access | Purpose |
| :--- | :--- | :--- |
| `/` | Public *(redirects signed-in/demo users to `/dashboard`)* | Landing showcase, interactive checklist, workflow preview, pricing, footer |
| `/sign-in`, `/sign-up` | Public | Split-screen Clerk authentication + 1-click Demo Sandbox entry |
| `/dashboard` | Protected | Workspace KPIs, **Team Capacity Balancer**, **3-Minute Demo Tour** (demo only), updates, client replies, quick intake |
| `/projects` | Protected | Filterable/searchable project directory + Team Capacity summary |
| `/projects/[id]` | Protected | 3-tab Project Room (`AI Assistant`, `Brief Review`, `Questions & Replies`) + Paste Client Reply |
| `/projects/[id]/documents/[docId]` | Protected | Full-page split-pane **Document Studio** (clauses, deliverables, milestones, e-sign, PDF export) |
| `/tasks` | Protected | Grouped List & Kanban tasks, side-peek task drawer, and Markdown Workspace Notes |
| `/plans` | Public / Protected | Plan comparison, test-card checkout dialog, signed invoice receipts & PDF downloads |
| `/q/[token]` | Public | One-time client clarification portal or contract review & e-signature portal |
| `/invite/[token]` | Public / Auth | Team workspace invitation preview & acceptance page |
| `/roadmap` | Public | Live product tracker (Shipped, In Progress, Planned, Research) |
| `/privacy-policy` | Public | Governance documentation with sticky TOC & print-to-PDF |

---

## API Reference

Protected workspace endpoints authenticate via **Clerk session** or **`briefready_demo` cookie**, enforce same-origin checks, Postgres token-bucket rate limits (`429` + `Retry-After`), Zod input validation, and **ECDSA P-256 browser request signatures**.

| Group | Endpoints | Purpose |
| :--- | :--- | :--- |
| **Health & Demo** | `GET /api/health`<br>`POST /api/demo/start`<br>`POST /api/demo/reset`<br>`POST /api/demo/exit` | System readiness check; create, reset, or exit isolated demo workspaces |
| **Workspace & Team** | `GET / PATCH /api/workspace`<br>`GET / POST /api/workspace/team`<br>`GET / POST /api/invite/[token]` | Workspace capacity/name settings; list seats/invites, switch workspace, create/revoke invites, update member roles & `weeklyCapacityHours`/`specialty`, remove members; preview/accept invites |
| **Projects & Copilot** | `GET / POST /api/projects`<br>`POST /api/projects/batch`<br>`GET / PATCH / DELETE /api/projects/[id]`<br>`POST /api/projects/[id]/chat` | Search/list/analyze briefs (single or batch CSV/multi-paste); edit/lock items, edit questions/drafts, approve links, submit `pasted_reply`, edit/e-sign documents (`document_edit`), commit scope, delete projects (Owner/Admin); AI Project Assistant |
| **Client Portal (Public)** | `GET / POST /api/q/[token]` | Load active/submitted clarification round or contract; submit answers (`resolve_client_reply` worker) or sign & lock scope contract (`approve_contract`) |
| **Tasks & Notes** | `GET / POST /api/tasks`, `PATCH / DELETE /api/tasks/[id]`<br>`GET / POST /api/notes`, `PATCH / DELETE /api/notes/[id]` | Manage tasks, sub-checklists, assignees, priorities; manage Notion-style Markdown notes |
| **Billing** | `GET /api/billing`<br>`POST /api/billing/subscribe` | Owner-only workspace subscription summary & signed invoice history; test-card checkout |
| **Browser Keys** | `GET / POST /api/security/keys`<br>`DELETE /api/security/keys/[id]` | Enroll, list, and revoke browser ECDSA P-256 signing keys |
| **Workers & Cron** | `POST /api/workers/process`<br>`POST /api/workers/retry`<br>`GET / POST /api/workers/reminders` | Drain `worker_jobs` queue (`WORKER_SECRET`), retry failed workspace jobs, and run daily 48h overdue clarification sweeps (`CRON_SECRET` / `WORKER_SECRET`) |

---

## Environment Variables

Copy `.env.example` to `.env` and configure your keys:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | Neon PostgreSQL pooled connection string |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | **Yes** | Clerk publishable key (`pk_test_...` or `pk_live_...`) |
| `CLERK_SECRET_KEY` | **Yes** | Clerk secret key (`sk_test_...` or `sk_live_...`) |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Yes | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Yes | `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Yes | `/dashboard` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Yes | `/dashboard` |
| `NEXT_PUBLIC_CLERK_PROXY_URL` | Prod (`*.vercel.app`) | `https://briefready4u.vercel.app/__clerk` when using Clerk Proxy mode |
| `DEMO_SESSION_SECRET` | **Yes (Prod)** | 32+ char secret for HMAC signing `briefready_demo` cookies |
| `WORKSPACE_SESSION_SECRET` | Recommended | 32+ char secret for active-workspace switch cookies (falls back to `INTEGRITY_SECRET` / `DEMO_SESSION_SECRET`) |
| `INTEGRITY_SECRET` | **Yes (Prod)** | 32+ byte secret for HMAC-SHA256 DB integrity seals |
| `DATA_ENCRYPTION_KEY` | **Yes (Prod)** | 64-char hex or base64 32-byte key for `AES-256-GCM` encryption at rest |
| `WORKER_SECRET` | **Yes (Prod)** | Shared secret checked via `x-worker-secret` on worker endpoints |
| `CRON_SECRET` | Optional (Vercel) | Bearer token used by Vercel Cron (`GET /api/workers/reminders`) |
| `GEMINI_API_KEY` | Recommended | Google Gemini API key (falls back to OpenRouter / deterministic rules if unset) |
| `OPENROUTER_API_KEY` | Recommended | OpenRouter fallback API key (`openrouter/free`) |
| `NEXT_PUBLIC_APP_URL` | Optional | Explicit canonical URL (`https://briefready4u.vercel.app`) |
| `RESEND_API_KEY` / `BRIEFREADY_BILLING_FROM_EMAIL` | Optional | Real email delivery for non-demo billing invoices (defaults to in-app receipt mode) |

---

## Local Development Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env

# 3. Apply database migrations (or push schema)
npm run db:migrate

# 4. Run unit tests & lint
node --import tsx --test tests/*.test.ts
npm run lint

# 5. Start the development server
npm run dev
```

Available scripts in `package.json`:
- `npm run dev` — Start Next.js Turbopack dev server
- `npm run build` — Run Next.js production build
- `npm run lint` — Run ESLint
- `npm run db:migrate` — Apply Drizzle SQL migrations (`src/db/migrations`)
- `npm run db:push` — Push `src/db/schema.ts` directly to Postgres
- `npm run db:generate` — Generate new Drizzle migration files
- `npm run db:check` — Validate Drizzle migration journal & snapshots
- `npm run db:studio` — Launch Drizzle Studio

---

## Project Structure

```text
src/
├── proxy.ts                      # Clerk auth + Demo cookie middleware + /__clerk proxy routing
├── app/
│   ├── page.tsx                  # Public landing page (auto-redirects signed-in/demo users)
│   ├── (workspace)/              # Protected workspace shell (dashboard, projects, document studio, tasks)
│   ├── plans/                    # Pricing plans, test-card checkout, and signed billing receipts
│   ├── q/[token]/                # Public one-time client clarification & contract approval portal
│   ├── invite/[token]/           # Team invitation preview & acceptance flow
│   ├── roadmap/ & privacy-policy/# Public roadmap & printable privacy policy
│   ├── sign-in/ & sign-up/       # Split Clerk auth + Demo Sandbox entry
│   └── api/                      # REST route handlers (projects, tasks, notes, team, billing, q, security, workers)
├── components/
│   ├── auth/                     # Clerk appearance provider & split auth layout
│   ├── billing/                  # Plan grid, test-card checkout modal & invoice receipt modal
│   ├── dashboard/                # Overview KPIs, Team Capacity Balancer, Demo Tour bar, New Project & Team modals
│   ├── landing/                  # Hero bento, interactive checklist, workflow & pricing sections
│   ├── project/                  # Project Room, AI Copilot, Brief Review, Document Studio, Paste Reply modal
│   ├── q/                        # Client Clarification Portal & Contract Approval Portal views
│   └── tasks/                    # List/Kanban board, Task Detail drawer, Workspace Notes editor
├── db/
│   ├── schema.ts                 # 18 relational tables + TypeScript JSON schemas
│   └── migrations/               # Drizzle baseline SQL migration & journal
└── lib/
    ├── analyzer/                 # Gemini/OpenRouter client, rule scanner, quote verification, copilot, reply resolver
    ├── billing/                  # Plan catalog, card validator, HMAC invoice sealing, PDF receipts
    ├── clarification/            # Public link loader & 48h overdue reminder sweep
    ├── contracts/                # Deliverables, milestones & signature helpers
    ├── pdf/                      # Multi-page jsPDF Agreement & Proposal generator
    ├── security/                 # AES-256-GCM encryption, HMAC seals, ECDSA verification, rate limits, request guards
    └── team/                     # RBAC permissions, member queries & weekly capacity balancer
```

---

## Deployment & Submission Checklist

1. **Apply Database Schema on Production Neon:** Ensure `npm run db:migrate` (or `npm run db:push`) has synced all 18 tables cleanly to your production Neon database.
2. **Verify Production Environment Variables in Vercel:** Confirm `DATABASE_URL`, Clerk `pk_live_`/`sk_live_` + `NEXT_PUBLIC_CLERK_PROXY_URL`, `DEMO_SESSION_SECRET`, `INTEGRITY_SECRET`, `DATA_ENCRYPTION_KEY`, `WORKER_SECRET`, `CRON_SECRET`, and `GEMINI_API_KEY` are configured in Vercel.
3. **Verify Clerk Proxy:** After deploying, click **Verify proxy** in **Clerk Dashboard → Domains** so `https://briefready4u.vercel.app/__clerk` passes DNS/SSL checks.
4. **Commit & Push All Local Fixes:** Push all workspace changes (including `0000_init.sql` migrations, security/bug fixes, Demo Tour bar, and updated docs) so GitHub and Vercel match what is tested.

---

## Current Boundaries & Future Roadmap

- **Billing Mode:** Plan upgrades use an interactive **test-card checkout** flow with signed receipts and PDF bills; live Stripe/Razorpay payment webhooks and server-side quota gating are deferred to live monetization.
- **External Inbox & Outbound Email:** Direct Gmail/Slack webhooks and automatic outbound email nudges when `RESEND_API_KEY` is unset are simulated cleanly inside the workspace (`Paste Client Reply`, 48h overdue update feed, and in-app invoice receipts).
- **Upcoming:** Live Gmail/Slack thread intake, discovery call / Loom brief capture, branded client portals with Figma/Loom embeds, and multi-currency GST/VAT quote splits.

---

Built by **Team 8 Bits** · [briefready4u.vercel.app](https://briefready4u.vercel.app)
