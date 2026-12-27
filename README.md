# BriefReady — Clarify Before You Commit

**Evidence-grounded client brief analysis, approval-gated one-time clarification portals, automated background resolution workers, and execution tracking for freelancers and studios.**

> Built for **CodeUnited India 2026** by **Team 8 Bits** · Live at **[briefready4u.vercel.app](https://briefready4u.vercel.app)**

---

## Why BriefReady?

Most freelance projects do not begin with a clean specification—they start with a loose WhatsApp note or email missing deadlines, budgets, asset ownership, or acceptance criteria (*"Build a modern marketplace quickly"*). When builders silently guess those blanks, projects turn into scope creep and unpaid rework.

BriefReady intercepts messy client messages **before any commitment is made**:
1. Extracts **Confirmed**, **Unclear**, and **Missing** details with strict anti-assumption rules (unstated facts stay `"To be confirmed"`).
2. Links every extracted item back to **character-offset-verified verbatim quotes** in the raw client text.
3. Lets freelancers refine questions with an **AI Project Assistant**, export formal **Agreement / Proposal PDFs**, and approve a **one-time no-login `/q/[token]` client link**.
4. Automatically updates the brief, logs version diffs, recalculates risk, and unblocks waiting tasks via a **Neon Postgres worker queue** as soon as the client replies.

---

## Table of Contents

- [Key Features](#key-features)
- [System Architecture & Workflow](#system-architecture--workflow)
- [Tech Stack](#tech-stack)
- [Database Schema](#database-schema)
- [Application Routes](#application-routes)
- [API Reference](#api-reference)
- [Environment Variables](#environment-variables)
- [Local Development Setup](#local-development-setup)
- [Project Structure](#project-structure)
- [Deployment Notes](#deployment-notes)
- [Known Limitations & Roadmap](#known-limitations--roadmap)

---

## Key Features

### 1. Hybrid AI + Rule Brief Analyzer (`No Silent Assumptions`)
- **Multi-Provider AI Pipeline:** Uses **Google Gemini** (`gemini-3.1-flash-lite-preview` → `gemini-3-flash-preview` → `gemini-flash-latest`) with automatic fallback to **OpenRouter** (`openrouter/free`) and a **deterministic regex/heuristic rule engine** (`src/lib/analyzer/rules.ts`) so intake works even under upstream free-tier rate limits.
- **Character-Verified Quote Receipts:** Every extracted `confirmed` or `unclear` requirement runs through server-side character-offset validation (`verifyQuoteInText`) against the client's raw message. Ungrounded claims are downgraded to `"To be confirmed"`.
- **Contradiction & Urgency Detection:** Flags conflicting expectations (e.g., complex multi-vendor features alongside `"ASAP"` or tiny budgets) and computes a `priorityScore` (`0–100`), `riskLevel` (`high` | `medium` | `low`), and `estimatedHoursMin`–`estimatedHoursMax`.

### 2. Single, Multi-Paste & CSV Batch Intake
- Create individual projects or batch-import up to **12 client requests** at once using either `---` separators (`multi_paste`) or structured CSV (`csv` mode with message/client/title columns).
- Projects are automatically scored, classified (`needs_reply` vs. `ready_to_build`), and sorted highest-risk first in **My Projects** (`/projects`).

### 3. Interactive 3-Tab Project Room (`/projects/[id]`)
- **AI Assistant Tab:**
  - Context-aware project copilot powered by project scope, brief items, open questions, and chat history.
  - Drafts formal **client outreach messages**, generates **phased scope breakdowns**, answers technical/scope doubts, and saves structured **Client Agreements** & **Scope Proposals** (`project_documents`) exported client-side via **jsPDF**.
  - Includes a floating, resizable **Clarification Questions Pad** to edit greetings, add/edit/delete questions (up to 10 in live drafts), and explicitly trigger **Approve & Generate Link** before any `/q/[token]` link becomes reachable.
- **Brief Review Tab:**
  - Side-by-side **Original Client Message** with clickable color-coded quote highlights (Confirmed / Unclear / Contradiction) synced with extracted brief items.
  - Inline item editing with **Freelancer Item Locks** (`locked_by_freelancer`) so future AI resolutions never overwrite manually locked scope.
  - Editable effort hour ranges (`estimatedHoursMin`–`estimatedHoursMax`), live **Weekly Capacity Schedule Fit** checks, **Brief Updates** revision diff history (`brief_versions`), saved PDF documents, and project task status toggles.
- **Questions & Replies Tab:**
  - Audit trail of every clarification round (`draft`, `active`, `submitted`, `expired`), shareable client link controls, and recorded client answers.

### 4. One-Time No-Login Client Portal (`/q/[token]`) & Auto-Resolve Worker
- Clients open their personalized `/q/[token]` URL in any browser with **zero sign-up required**.
- Security & integrity guards:
  - `draft` links remain hidden (`404`) until explicitly approved by the freelancer.
  - Enforces 7-day expiry (`410 Gone`), single-use atomic replay locking (`409 Conflict`), and anti-vague answer filtering (`min 2 chars` + meaningful answer checks).
- **Automatic Resolution (`worker_jobs`):** Submitting `/q/[token]` enqueues a durable Postgres job (`FOR UPDATE SKIP LOCKED`) and executes transactional resolution (`resolve_client_reply`):
  1. Merges clarified client answers into open `brief_items` (skipping `locked_by_freelancer` items).
  2. Creates an immutable `brief_versions` snapshot and computes `flippedToConfirmed` diffs.
  3. Recalculates project `riskLevel`, `priorityScore`, deadline/budget text, and `triageStatus`.
  4. Unblocks linked `blocked_waiting_on_client` tasks to `ready_to_start`.
  5. Posts an automated resolution summary into Project Chat and logs an `activity_events` entry.

### 5. Notion-Inspired Execution & Workspace Notes (`/tasks`)
- **Tasks Workspace:** Toggle between grouped **List View** (with inline quick-add) and **Drag-and-Drop Kanban Board** across `Ready to Start`, `Waiting on Client`, and `Done` columns, filterable by project, priority (`urgent`, `high`, `normal`, `low`), search query, and overdue status.
- **Side-Peek Task Drawer:** Edit notes, sub-checklists (`checklist_json`), due dates, estimated hours, linked project, and priority.
- **Standalone Workspace Notes:** Rich Markdown notes (`workspace_notes`) categorized by `general`, `meeting`, `spec`, or `checklist`, supporting project linking, pinning, checklists, and live Markdown preview.

### 6. Auth, Browser Request Signing, Integrity Seals & Demo Sandbox
- **Clerk Google Authentication:** Seamless sign-in/sign-up (`/sign-in`, `/sign-up`) with automatic signed-in redirect from `/` to `/dashboard` and `/__clerk(.*)` proxy support for Clerk production instances.
- **ECDSA P-256 Browser Request Signing:** Authenticated workspace reads and mutations sign canonical request payloads (`METHOD`, path + query, timestamp, UUID nonce, SHA-256 body digest) using non-extractable WebCrypto keys stored in IndexedDB (`src/lib/security/browser-signer.ts`). Server verification rejects replays via `signature_nonces` and enforces fresh session login (`REAUTH_REQUIRED`) after key revocation.
- **HMAC-SHA256 Database Integrity Seals:** `brief_versions`, `project_documents`, and `clarification_links` persist `integrity_sig` digests signed with `INTEGRITY_SECRET`. Public `/q/[token]` links fail closed on seal mismatches, and tampered documents block PDF export in Project Room.
- **AES-256-GCM Encryption at Rest (Project Pipeline):** Sensitive project pipeline text and JSON payloads across `projects`, `brief_items`, `brief_versions`, `clarification_links`, `clarification_questions`, `project_messages`, and `project_documents` are encrypted server-side via `DATA_ENCRYPTION_KEY` (HKDF-SHA-256 subkeys + row/parent AAD binding) in `src/lib/security/project-crypto.ts`.
- **Atomic Postgres Token-Bucket Rate Limiting:** All high-cost AI, batch, mutation, demo, key-enrollment, and public `/q/[token]` routes enforce fixed millitoken pools backed by `rate_limit_buckets` with HTTP `429` + `Retry-After` responses.
- **Instant Demo Sandbox (`Try the demo`):** Issues a signed HMAC-SHA256 `HttpOnly` cookie (`briefready_demo`) tied to an isolated Neon Postgres demo workspace pre-loaded with 3 realistic client projects (`high` risk vague brief, active `/q/<token>` awaiting client reply, and `ready_to_build` resolved project). Supports instant reset (`POST /api/demo/reset`) and exit (`POST /api/demo/exit`).
- **Daylight & Deep Space Themes:** Adaptive light/dark UI across landing pages, workspace, `/roadmap`, and printable `/privacy-policy`.

---

## System Architecture & Workflow

```mermaid
flowchart LR
    A[Client Message / Batch / CSV] --> B[POST /api/projects or /batch]
    B --> C{Hybrid Analyzer Pipeline}
    C -->|Primary| C1[Gemini API]
    C -->|Fallback| C2[OpenRouter Free]
    C -->|Guaranteed Offline| C3[Rule Engine rules.ts]
    C1 & C2 & C3 --> D[Verbatim Quote Offset Verifier]
    D --> E[(Neon Postgres · 15 Tables + HMAC Seals)]
    E --> F[Project Room: AI Copilot + Brief Review]
    F -->|Freelancer Approves| G[Active One-Time /q/token Link]
    G -->|Client Submits Answers| H[POST /api/q/token]
    H --> I[worker_jobs · Retry & Reclaim Queue]
    I --> J[Update Brief + Version Diff + Unblock Tasks + Chat Summary]
```

---

## Tech Stack

| Layer | Technology | Version / Purpose |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router + Turbopack + Cache Components) | `16.5.3` |
| **UI & Styling** | React, Tailwind CSS v4, Lucide Icons, `react-markdown` | `19.3.1`, `4.3.3`, `1.94.0`, `10.1.0` |
| **Language & Validation** | TypeScript, Zod | `5`, `4.6.7` |
| **Database & ORM** | Neon Serverless PostgreSQL (`@neondatabase/serverless`), Drizzle ORM | `1.2.2`, `0.45.4` |
| **Authentication** | Clerk (`@clerk/nextjs`) + custom HMAC `HttpOnly` Demo Cookie | `7.15.3` |
| **AI Providers** | Google Gemini API (`generateContent`) + OpenRouter API + deterministic rule fallback | HTTP REST + Zod schemas |
| **PDF Export** | `jsPDF` (client-side multi-section Agreement & Proposal generator) | `4.2.1` |

---

## Database Schema

Defined in `src/db/schema.ts` and managed with `drizzle-kit`:

1. **`workspaces`** — Owner Clerk user ID or isolated demo session ID, display name, `weeklyCapacityHours` (default `40`), `demoExpiresAt`.
2. **`projects`** — Client name, title, raw message, source channel (`single_paste` | `csv_batch`), priority score, risk level, triage status (`needs_reply` | `ready_to_build` | `in_progress` | `completed` | `archived`), deadline/budget text, min/max effort hours, `isCommitted`.
3. **`brief_versions`** — Immutable version snapshots (`versionNumber`, `sourceType`, `snapshotJson`, `diffJson` including `flippedToConfirmed` and `updatedItems`).
4. **`brief_items`** — Grounded requirements (`category`, `label`, `value`, `status` [`confirmed` | `unclear` | `missing`], `verbatimQuote`, `quoteStart`, `quoteEnd`, `lockedByFreelancer`, `resolvedInVersion`).
5. **`clarification_links`** — Unique token, `roundNumber`, `status` (`draft` | `active` | `submitted` | `expired`), `introMessage`, `clientNote`, `expiresAt`, `submittedAt`.
6. **`clarification_questions`** — Round questions linked to open brief items (`priorityOrder`, `questionText`, `whyItMatters`, `answerText`, `answeredAt`).
7. **`tasks`** — Execution tasks (`status` [`ready_to_start` | `blocked_waiting_on_client` | `done`], `priority` [`urgent` | `high` | `normal` | `low`], `estimatedHours`, `dueDate`, `notes`, `checklistJson`, `position`).
8. **`workspace_notes`** — Standalone/project-linked Notion-style notes (`title`, `category` [`general` | `meeting` | `spec` | `checklist`], `content`, `checklistJson`, `isPinned`).
9. **`worker_jobs`** — Durable Postgres job queue (`jobType`, `status` [`pending` | `processing` | `completed` | `failed`], `payloadJson`, `attempts`, `nextRunAt`, `lockedBy`, `lockedAt`, plus exponential backoff & stale-lock reclamation).
10. **`project_messages`** — AI Project Assistant conversation history (`role`, `messageKind`, `content`).
11. **`project_documents`** — AI-generated Agreements & Scope Proposals persisted as structured JSON (`docType` [`agreement` | `proposal`], `title`, `summary`, `sectionsJson`, `integritySig`).
12. **`activity_events`** — Workspace timeline audit log (`brief_analyzed`, `clarification_approved`, `client_replied`, `version_updated`, `scope_committed`, `task_completed`, `security_key_enrolled`, `security_key_revoked`).
13. **`rate_limit_buckets`** — Atomic Postgres token-bucket state (`poolKey`, `millitokens`, `lastRefillAt`) shared across serverless instances.
14. **`workspace_signing_keys`** — Enrolled WebCrypto ECDSA P-256 public SPKI keys per workspace & actor scope (`keyFingerprint`, `deviceLabel`, `status` [`active` | `revoked`], `revokedSessionId`, `lastUsedAt`).
15. **`signature_nonces`** — Short-TTL request nonces preventing signed-request replay attacks.

---

## Application Routes

### Pages
| Route | Access | Description |
| :--- | :--- | :--- |
| `/` | Public (auto-redirects signed-in/demo users to `/dashboard`) | Bento landing showcase, role-synced interactive checklist, Plans, Footer |
| `/sign-in`, `/sign-up` | Public | Split-screen Clerk authentication + zero-signup Demo Access card |
| `/dashboard` | Protected (Clerk or Demo Cookie) | Workspace capacity bar, recent updates, next-up tasks, client replies, quick intake |
| `/projects` | Protected | Filterable/searchable directory (`All Projects`, `Needs Clarification`, `Ready to Build`, `Completed`) |
| `/projects/[id]` | Protected | 3-tab Project Room (`AI Assistant`, `Brief Review`, `Questions & Replies`) + delete confirmation modal |
| `/tasks` | Protected | List view, drag-and-drop Kanban board, side-peek task drawer, and Workspace Notes editor |
| `/q/[token]` | Public | Client clarification portal (no login required, 7-day expiry, single-use replay protection) |
| `/roadmap` | Public | Product development tracker & Round 3 milestones |
| `/privacy-policy` | Public | Governance documentation with interactive TOC and print-to-PDF support |

### SEO & Metadata Routes
- `/sitemap.xml` (`src/app/sitemap.ts`)
- `/robots.txt` (`src/app/robots.ts`) — disallows indexing of `/dashboard`, `/projects`, `/tasks`, `/api`, `/q`, `/__clerk`
- `/manifest.webmanifest` (`src/app/manifest.ts`)
- `/opengraph-image`, `/icon.svg`, `/apple-icon`

---

## API Reference

All protected API routes authenticate either via **Clerk session** or a valid signed **`briefready_demo` cookie** (`401 Unauthorized` otherwise), enforce same-origin checks and atomic Postgres token-bucket rate limits (`429 Too Many Requests` with `Retry-After`), and require valid **ECDSA P-256 browser request signatures** on authenticated mutations and sensitive reads. Payloads are validated with **Zod** (`400 Bad Request` on validation failure).

### Health & Demo Sandbox

#### `GET /api/health`
*Public.* Checks database and Clerk configuration readiness.
- **Response (`200` / `503`):**
  ```json
  {
    "status": "ok",
    "config": {
      "databaseConfigured": true,
      "databaseConnected": true,
      "clerkConfigured": true
    }
  }
  ```

#### `POST /api/demo/start`
*Public.* Creates an isolated demo workspace in Postgres, seeds 3 realistic client projects, and sets the signed `HttpOnly` cookie (`briefready_demo`).
- **Response (`200` / `500` / `503`):** `{ "ok": true, "workspaceId": "...", "redirectTo": "/dashboard" }`

#### `POST /api/demo/reset`
*Demo Session Required (`401` if not demo).* Resets the active demo workspace back to the 3 initial sample projects.
- **Response (`200`):** `{ "ok": true, "workspaceId": "..." }`

#### `POST /api/demo/exit`
*Public.* Clears the `briefready_demo` cookie (`maxAge: 0`).
- **Response (`200`):** `{ "ok": true }`

---

### Workspace

#### `GET /api/workspace`
*Protected.* Returns workspace profile, committed weekly hours vs. capacity, and aggregate project/task counts.
- **Response (`200`):**
  ```json
  {
    "mode": "clerk | demo",
    "workspace": {
      "id": "uuid",
      "displayName": "string",
      "email": "string | null",
      "isDemo": false,
      "weeklyCapacityHours": 40,
      "committedHours": 18
    },
    "counts": {
      "totalProjects": 3,
      "needsReply": 1,
      "readyToBuild": 1,
      "readyTasks": 4,
      "blockedTasks": 2,
      "doneTasks": 1
    }
  }
  ```

#### `PATCH /api/workspace`
*Protected.* Updates workspace settings.
- **Body:** `{ "weeklyCapacityHours"?: number (1..168), "displayName"?: string (1..80) }`
- **Response (`200`):** `{ "workspace": { ... } }`

---

### Projects & AI Assistant

#### `GET /api/projects`
*Protected.* Lists workspace projects sorted by `priorityScore` descending, then `createdAt` descending, enriched with item status counts and active `/q/[token]` links.
- **Query Parameters:**
  - `status` — `all` | `needs_reply` | `ready_to_build` | `in_progress` | `completed` | `archived` (default `all`)
  - `q` — case-insensitive search substring across title, client name, and raw message
- **Response (`200`):** `{ "projects": [...], "capacity": { "committedHours": number, "weeklyCapacityHours": number } }`

#### `POST /api/projects`
*Protected.* Runs the Hybrid AI + Rule Analyzer on a pasted client request and creates the project, initial `brief_versions` snapshot, `brief_items`, draft `clarification_links` + `clarification_questions`, initial clarity-linked `tasks`, starter chat message, and activity event.
- **Body:**
  ```json
  {
    "rawMessage": "string (12..8000 chars, required)",
    "clientName": "string (max 100 chars, optional)",
    "title": "string (max 120 chars, optional)"
  }
  ```
- **Response (`201`):** Created project, analysis metadata (`providerUsed`), brief items, and draft link.

#### `POST /api/projects/batch`
*Protected.* Parses and analyzes up to **12** client briefs in one batch (`multi_paste` separated by `---` lines, or `csv` with a `message` column).
- **Body:**
  ```json
  {
    "mode": "multi_paste | csv",
    "content": "string (12..40000 chars, required)"
  }
  ```
- **Response (`201`):** `{ "createdCount": number, "truncated": boolean, "projects": [...] }` (sorted by `priorityScore` descending).

#### `GET /api/projects/[id]`
*Protected (`id` must be UUID).* Returns full scoped Project Room state: project metadata, `items`, `versions`, `links`, `questions`, `tasks`, `messages`, `documents`, and workspace capacity info.

#### `PATCH /api/projects/[id]`
*Protected (`id` must be UUID).* Multi-purpose scoped mutation endpoint returning the refreshed project room detail:
- Supports updating any combination of:
  - Project fields: `title`, `clientName`, `triageStatus`, `isCommitted`, `deadlineText`, `budgetText`, `estimatedHoursMin`, `estimatedHoursMax`
  - Brief item edit & lock: `itemEdit: { itemId, value, status: "confirmed" | "unclear" | "missing", lock?: boolean }`
  - Clarification draft & approval controls:
    - `questionEdit: { questionId, questionText, whyItMatters? }`
    - `questionAdd: { linkId?, questionText, whyItMatters? }`
    - `questionDelete: { questionId }`
    - `introEdit: { linkId, introMessage }`
    - `approveLink: { linkId }` *(promotes a draft round to `active` with a fresh 7-day expiry)*
    - `createDraftRound: true` *(opens a new draft clarification round)*

#### `DELETE /api/projects/[id]`
*Protected (`id` must be UUID).* Deletes a workspace-scoped project and cascades related records.
- **Response (`200` / `404`):** `{ "ok": true, "deletedId": "uuid" }`

#### `POST /api/projects/[id]/chat`
*Protected (`id` must be UUID).* Sends a freelancer message to the AI Project Assistant. Can answer brief doubts, generate client email drafts or phased breakdowns, propose/update draft clarification questions (without mutating already-active `/q/[token]` links), or persist structured **Scope Agreements** / **Client Proposals** into `project_documents`.
- **Body:** `{ "message": "string (1..2000 chars)" }`

---

### Client Clarification Portal (Public)

#### `GET /api/q/[token]`
*Public.* Loads metadata, greeting, and prioritized questions for an active or recently submitted `/q/[token]` link.
- **Status Codes:** `200 OK`, `404 Not Found` (invalid or unapproved `draft` link), `410 Gone` (expired past 7 days).

#### `POST /api/q/[token]`
*Public.* Submits the client's answers, enforces anti-vague answer validation, locks the link atomically (`submitted` → `409 Conflict` on replay), records the `client_replied` activity event, and triggers the background resolution job (`resolve_client_reply`) immediately to update brief items, diffs, risk score, tasks, and chat.
- **Body:**
  ```json
  {
    "answers": [
      { "questionId": "uuid", "answerText": "string (2..2000 chars)" }
    ],
    "clientNote": "string (max 2000 chars, optional)"
  }
  ```
- **Status Codes:** `200 OK`, `400 Bad Request`, `404 Not Found`, `409 Conflict`, `410 Gone`.

---

### Tasks & Sub-Checklists

#### `GET /api/tasks`
*Protected.* Lists all workspace tasks ordered by `position` and `createdAt`, enriched with linked `projectTitle`.

#### `POST /api/tasks`
*Protected.* Creates a task (linked to a workspace project or `"Personal Workspace"`).
- **Body:**
  ```json
  {
    "title": "string (2..200 chars, required)",
    "projectId": "uuid | null (optional)",
    "status": "ready_to_start | blocked_waiting_on_client | done (default ready_to_start)",
    "priority": "urgent | high | normal | low (default normal)",
    "estimatedHours": "number (0..200, default 2)",
    "dueDateIso": "ISO datetime string | null (optional)",
    "notes": "string (max 12000, optional)",
    "checklist": [{ "id": "string", "text": "string", "done": true }]
  }
  ```

#### `PATCH /api/tasks/[id]`
*Protected (`id` must be UUID).* Updates task fields, checklist items, or status (`done` automatically logs a `task_completed` activity event).

#### `DELETE /api/tasks/[id]`
*Protected (`id` must be UUID).* Deletes a task. Returns `{ "deletedId": "uuid" }`.

---

### Workspace Notes

#### `GET /api/notes`
*Protected.* Lists workspace notes sorted by `isPinned` descending, then `updatedAt` descending.

#### `POST /api/notes`
*Protected.* Creates a Notion-style Markdown workspace note optionally linked to a project.
- **Body:**
  ```json
  {
    "title": "string (1..160 chars, default Untitled Note)",
    "category": "general | meeting | spec | checklist (default general)",
    "projectId": "uuid | null (optional)",
    "content": "string (max 25000 chars)",
    "checklist": [{ "id": "string", "text": "string", "done": false }],
    "isPinned": false
  }
  ```

#### `PATCH /api/notes/[id]`
*Protected (`id` must be UUID).* Updates title, category, project link, Markdown body, checklist, or pin state.

#### `DELETE /api/notes/[id]`
*Protected (`id` must be UUID).* Deletes a workspace note. Returns `{ "deletedId": "uuid" }`.

---

### Browser Security Keys

#### `GET /api/security/keys`
*Protected + ECDSA Signed.* Lists enrolled browser ECDSA P-256 public keys (`active` & `revoked`) for the current workspace and actor scope, plus `currentKeyId`.

#### `POST /api/security/keys`
*Protected + Rate-Limited (`key_enroll`).* Enrolls a non-extractable browser ECDSA P-256 SPKI keypair after verifying its Proof-of-Possession signature (`popSignature`). Blocks re-enrollment with `401 REAUTH_REQUIRED` if an existing key on the account was revoked until the user signs in with a new session.

#### `DELETE /api/security/keys/[id]`
*Protected (`id` must be UUID) + ECDSA Signed.* Revokes an active browser signing key, records `revokedSessionId` + `security_key_revoked` activity event, and returns `{ ok: true, revokedKeyId, revokedCurrentKey, reauthRequired: true }`.

---

### Background Worker Queue

#### `POST /api/workers/process`
*Secret-Protected in Production.* Reclaims stale `processing` locks (>90s), claims the next due job (`nextRunAt <= NOW()`) from `worker_jobs` using `FOR UPDATE SKIP LOCKED`, and runs `processWorkerJob` with a 45s timeout guard. First failure reschedules at `+15s`; subsequent failures requeue at the back of the pending queue.
- **Headers:** `x-worker-secret: <WORKER_SECRET>` (required in production; falls back cleanly in local development when `WORKER_SECRET` is unset).
- **Responses:**
  - `200`: `{ "processed": true, "jobId": "...", "jobType": "..." }` or `{ "processed": false, "reason": "queue_empty" }`
  - `403`: `{ "error": "Forbidden" }`

#### `POST /api/workers/retry`
*Protected + ECDSA Signed.* Triggers immediate bounded processing for failed/pending `worker_jobs` scoped to the authenticated workspace or project (`{ jobId?, projectId? }`), validating ownership and resetting retry timers safely.

---

## Environment Variables

Copy `.env.example` to `.env` and fill in your values:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | Neon PostgreSQL pooled connection string |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | **Yes** | Clerk publishable key |
| `CLERK_SECRET_KEY` | **Yes** | Clerk secret key |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Yes | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Yes | `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Yes | `/dashboard` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Yes | `/dashboard` |
| `DEMO_SESSION_SECRET` | **Yes** | Random 32+ char secret for HMAC signing `briefready_demo` cookies |
| `INTEGRITY_SECRET` | **Yes (Prod)** | Dedicated 32+ byte secret for HMAC-SHA256 DB integrity seals (`brief_versions`, `project_documents`, `clarification_links`) |
| `DATA_ENCRYPTION_KEY` | **Yes (Prod)** | 64-char hex or base64 32-byte key for `AES-256-GCM` encryption at rest across the 7 project pipeline tables |
| `WORKER_SECRET` | **Yes (Prod)** | Shared secret validated via `x-worker-secret` on `POST /api/workers/process` |
| `GEMINI_API_KEY` | Recommended | Google Gemini API key (falls back to OpenRouter / rules if omitted) |
| `GEMINI_MODEL` | Optional | Override default Gemini model (`gemini-3.1-flash-lite-preview`) |
| `OPENROUTER_API_KEY` | Recommended | OpenRouter API key for automatic fallback (`openrouter/free`) |
| `OPENROUTER_MODEL` | Optional | Override default OpenRouter model (`openrouter/free`) |
| `NEXT_PUBLIC_APP_URL` | Optional | Explicit canonical URL (falls back to Vercel env URLs or `http://localhost:3000`) |

---

## Local Development Setup

### Prerequisites
- **Node.js** `20+` and `npm`
- A **Neon PostgreSQL** database
- A **Clerk** application (Google OAuth recommended)
- Optional (recommended): **Google Gemini** and/or **OpenRouter** API keys

### 1. Clone & Install
```bash
git clone https://github.com/xerolabs-io/briefready.git
cd briefready
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
# Populate DATABASE_URL, Clerk keys, DEMO_SESSION_SECRET, WORKER_SECRET, and AI keys
```

### 3. Push Database Schema
```bash
npm run db:push
```

### 4. Start Development Server
```bash
npm run dev
```
Visit `http://localhost:3000` (or test `http://localhost:3000/api/health`).

### Available NPM Scripts
| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js Turbopack dev server |
| `npm run build` | Build production app (`next build`) |
| `npm start` | Start production server (`next start`) |
| `npm run lint` | Run ESLint checks (`eslint`) |
| `npm run db:push` | Push Drizzle schema directly to Neon PostgreSQL |
| `npm run db:generate` | Generate SQL migration files into `src/db/migrations` |
| `npm run db:studio` | Open Drizzle Studio database explorer |

---

## Project Structure

```text
src/
├── proxy.ts                      # Clerk + Demo Cookie auth middleware + /__clerk proxy routing
├── app/
│   ├── page.tsx                  # Public landing page (Hero, Interactive Checklist, Plans)
│   ├── dashboard/                # Protected overview hub (updates, replies, next tasks, capacity)
│   ├── projects/                 # Project directory & [id] 3-tab Project Room
│   ├── tasks/                    # List & Kanban task execution + Workspace Notes hub
│   ├── q/[token]/                # Public one-time client clarification portal
│   ├── roadmap/                  # Public product roadmap page
│   ├── privacy-policy/           # Printable privacy policy page
│   ├── sign-in/ & sign-up/       # Split Clerk auth + Demo Sandbox entry pages
│   ├── sitemap.ts & robots.ts    # SEO indexing & crawler directives
│   └── api/                      # 14 REST route handlers (projects, tasks, notes, q, demo, worker, health)
├── components/
│   ├── auth/                     # Split sign-in/up layout
│   ├── dashboard/                # Overview widgets & single/batch New Project intake modal
│   ├── landing/                  # Hero bento, orbital stage, interactive craft checklist, Plans
│   ├── legal/                    # Printable Privacy Policy with active TOC
│   ├── project/                  # AI Copilot chat, PDF artifact cards, Brief Review, Questions tab
│   ├── projects/                 # Projects directory filters & delete confirmation
│   ├── q/                        # Client clarification form & validation UI
│   ├── roadmap/                  # Roadmap cards & filters
│   └── tasks/                    # List/Kanban board, side-peek drawer, Workspace Notes editor
├── db/
│   ├── index.ts                  # Neon serverless connection pool & Drizzle client
│   ├── schema.ts                 # 12 relational tables & TypeScript JSON types
│   └── migrations/               # Drizzle SQL migrations & snapshots
└── lib/
    ├── analyzer/                 # Gemini/OpenRouter AI client, rule scanner, quote verification, copilot, reply resolver
    ├── clarification/            # Public link loader & token validation
    ├── pdf/                      # jsPDF Agreement & Scope Proposal document exporter
    ├── projects/                 # Multi-paste/CSV parser & transactional project creator
    ├── demo-cookie.ts            # HMAC-SHA256 demo session token signing & verification
    ├── seed-demo.ts              # 3 realistic client scenarios seeder
    ├── worker-queue.ts           # Postgres FOR UPDATE SKIP LOCKED job claim/complete/fail helpers
    ├── worker-runner.ts          # resolve_client_reply transactional processor
    └── workspace.ts              # Unified Clerk/Demo workspace resolution
```

---

## Deployment Notes

1. **Vercel Environment Variables:** Add all production keys from `.env.example` in Vercel Project Settings (`DATABASE_URL`, production `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY`, `DEMO_SESSION_SECRET`, `INTEGRITY_SECRET`, `DATA_ENCRYPTION_KEY`, `WORKER_SECRET`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`).
2. **Clerk Production Frontend API Proxy:** `src/proxy.ts` includes `'/__clerk(.*)'` in the middleware matcher so production Clerk proxy paths resolve properly alongside Google OAuth callbacks.
3. **Database Migrations, Encryption & Integrity Backfill:** Run `npm run db:push` (or apply `src/db/migrations/0001_security_hardening.sql`) and backfill existing unsealed or plaintext rows with `backfillProjectEncryption()` (`src/lib/security/backfill-encryption.ts`) and `backfillRecordIntegritySeals()` (`src/lib/security/backfill-integrity.ts`) before serving production traffic.

---

## Known Limitations & Roadmap

### Current Boundaries (Round 2)
- Auto-resolution runs when clients submit via `/q/[token]`; pasting raw WhatsApp/email replies back into an existing project requires manual edits in **Brief Review**.
- Workspaces are currently single-owner; multi-seat team roles and studio delegation are scoped for Round 3.
- Generated Agreement & Proposal PDFs are revised via AI prompts and downloaded as static PDFs rather than edited inline or e-signed inside `/q/[token]`.
- Pricing plans on `/` are informational tiers (server-side tier quota enforcement is planned alongside live billing).

### Round 3 Commitments
1. **Pasted-Reply Auto-Diff & 48h Follow-Up Engine:** Resolve pasted raw email/WhatsApp replies through `resolve_client_reply` + automated reminder nudges for unanswered `/q/[token]` links.
2. **Interactive In-App Agreement Editor & Client E-Signature on `/q/[token]`:** Editable contract blocks with client digital sign-off on locked scope prior to PDF export.
3. **Multi-Seat Agency Workspaces & Capacity Delegation:** Role-based team invites, per-member task assignment, and studio-wide weekly capacity balancing.

---

Built by **Team 8 Bits** · [briefready4u.vercel.app](https://briefready4u.vercel.app)
