# Project Pipeline Data Encryption at Rest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Encrypt all sensitive text and JSON columns across BriefReady's 7 project pipeline tables using server-side `AES-256-GCM` (`DATA_ENCRYPTION_KEY`) before storing them in Neon PostgreSQL while keeping `/q/[token]`, AI analysis/chat workers, JS project search, and `integrity_sig` verification seamless.

**Architecture:** A single security module (`src/lib/security/project-crypto.ts`) derives an HKDF-SHA-256 `AES-256-GCM` master key from `DATA_ENCRYPTION_KEY` and exposes row-level codecs bound to row/column Additional Authenticated Data (AAD). Strings encrypt to `"enc:v1:<iv>:<tag>:<ciphertext>"` and `jsonb` columns encrypt to `{ __br_enc: "v1", v: "enc:v1:..." }` with zero Postgres column-type changes, coexisting with unencrypted legacy rows until `backfillProjectEncryption()` upgrades them cleanly.

**Tech Stack:** Next.js 16.5.3 (App Router + Cache Components), TypeScript 5, Drizzle ORM + Neon Serverless PostgreSQL, Node `node:crypto` (`hkdfSync`, `AES-256-GCM`) & `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-27-project-data-encryption-design.md`

## Global Constraints
- Scope is strictly limited to the **7 project pipeline tables**: `projects` (`title`, `clientName`, `rawMessage`, `summary`, `deadlineText`, `budgetText`), `brief_items` (`label`, `value`, `verbatimQuote`), `brief_versions` (`snapshotJson`, `diffJson`), `clarification_links` (`introMessage`, `clientNote`), `clarification_questions` (`questionText`, `whyItMatters`, `answerText`), `project_messages` (`content`, `metadataJson`), and `project_documents` (`title`, `subtitle`, `sectionsJson`, `disclaimer`). Do NOT encrypt `tasks`, `workspace_notes`, `activity_events`, `workspaces`, `worker_jobs`, or lookup columns (`id`, FKs, `clarification_links.token`, enums, integers, timestamps, `integrity_sig`).
- Fail closed in production (`NODE_ENV === 'production'`) when `DATA_ENCRYPTION_KEY` is missing or < 32 bytes; provide a deterministic dev fallback outside production; NEVER fall back to `INTEGRITY_SECRET`, `DEMO_SESSION_SECRET`, or `CLERK_SECRET_KEY`.
- Bind AAD on every column (`briefready:aad:v1|<tableName>|<columnName>|<rowId>|<scopeId>`) using `workspaceId` on `projects`, `linkId` on `clarification_questions`, and `projectId` on the other 5 tables.
- Preserve `"enc:v1:..."` strict verification: legacy strings/JSON without the `"enc:v1:"` / `"__br_enc": "v1"` markers pass through on read during rollout; marked values MUST decrypt and verify GCM auth tags cleanly or throw `ProjectCryptoError`.
- Always compute `signBriefVersion`, `signProjectDocument`, and `signClarificationLink` on **canonical plaintext before encryption**, and always run `verify*` / `isPublicLinkSealValid` / `annotate*` on **decrypted plaintext after reading**.
- Keep `node --import tsx --test tests/*.test.ts` runnable completely offline without live Neon or Clerk credentials.

## Review Focus
1. **Tampered legacy sealed row on backfill:** When `backfillProjectEncryption()` sees an unencrypted `brief_versions`, `project_documents`, or `clarification_links` row whose non-null `integrity_sig` fails verification (`'tampered'`), it must encrypt the fields while keeping the failing `integrity_sig` untouched (never re-signing) and return its `{ table, id }` inside `tamperedRecords`. *(Pinned in Task 4)*
2. **Cross-row / cross-scope ciphertext swap rejection:** Moving a valid `'enc:v1:...'` or `{ __br_enc: 'v1' }` value to a different `rowId`, column, table, or parent `projectId`/`linkId`/`workspaceId` must throw `ProjectCryptoError` (`code: 'PROJECT_DECRYPTION_FAILED'`). *(Pinned in Task 1)*
3. **Nullable & JSONB collection fidelity:** Encrypting/decrypting `sectionsJson` arrays, `diffJson` (`null` vs object), `metadataJson` (`null` vs copilot `artifact`), and empty strings `""` must preserve SQL `null` (without wrapping `null` in ciphertext) and round-trip deeply equal. *(Pinned in Task 1)*
4. **Sign-before-encrypt & double-encryption guard:** Calling encoders on already-encrypted `'enc:v1:...'` strings or `{ __br_enc: 'v1' }` envelopes must throw `PROJECT_ENCRYPTION_INVALID_INPUT`, and callers must compute `integrity_sig` strictly from plaintext before encoding so `verify*` returns `'verified'` on decrypted records. *(Pinned in Task 1 & Task 2)*
5. **Partial `projects` projections & JS search:** Callers selecting partial columns from `projects` (`load-link.ts`, `q/[token]/route.ts`, `/api/tasks*`, `/api/notes*`, `tasks/page.tsx`) must include `id` and `workspaceId` cleanly for AAD decryption without touching unselected fields, and `GET /api/projects?q=` must match substrings on decrypted `title`, `clientName`, and `rawMessage`. *(Pinned in Task 2 & Task 3)*

---

### Task 1: Core `AES-256-GCM` Cipher, Envelope Codecs & Row Helpers (`project-crypto.ts`)

**Files:**
- Create: `src/lib/security/project-crypto.ts`
- Modify: `.env` (local only, gitignored — ensure 64-char hex `DATA_ENCRYPTION_KEY` is present)
- Test: `tests/project-crypto.test.ts`

**Interfaces:**
- Produces in `src/lib/security/project-crypto.ts`:
  - `export class ProjectCryptoError extends Error { readonly code: 'DATA_ENCRYPTION_KEY_MISSING' | 'PROJECT_ENCRYPTION_INVALID_INPUT' | 'PROJECT_DECRYPTION_FAILED' }`
  - `export interface EncryptedJsonEnvelope { __br_enc: 'v1'; v: string }`
  - `export interface ProjectEncryptedSubset { id: string; workspaceId: string; title?: string; clientName?: string; rawMessage?: string; summary?: string | null; deadlineText?: string; budgetText?: string }`
  - `export function isEncryptedString(value: unknown): value is string`
  - `export function isEncryptedJsonEnvelope(value: unknown): value is EncryptedJsonEnvelope`
  - `export function encryptStringField(plaintext: string, aad: string): string`
  - `export function decryptStringField(value: string, aad: string): string`
  - `export function encryptJsonField<T>(value: T, aad: string): EncryptedJsonEnvelope`
  - `export function decryptJsonField<T>(value: T | EncryptedJsonEnvelope, aad: string): T`
  - Full-row & partial-update helpers for all 7 tables (where all `decrypt*Fields` helpers accept partial projections carrying `{ id, scopeId }` and decrypt only the encrypted columns present, and `decrypt*Row` aliases full rows cleanly):
    - `encryptProjectFields<T extends { title?: string; clientName?: string; rawMessage?: string; summary?: string | null; deadlineText?: string; budgetText?: string }>(id: string, workspaceId: string, fields: T): T` / `decryptProjectFields<T extends ProjectEncryptedSubset>(row: T): T` / `decryptProjectRow`
    - `encryptBriefItemFields` / `decryptBriefItemFields` / `decryptBriefItemRow`
    - `encryptBriefVersionFields` / `decryptBriefVersionFields` / `decryptBriefVersionRow` (casts encrypted envelope cleanly to `typeof briefVersions.$inferInsert['snapshotJson']` / `diffJson` without Drizzle schema breakage)
    - `encryptClarificationLinkFields` / `decryptClarificationLinkFields` / `decryptClarificationLinkRow`
    - `encryptClarificationQuestionFields` / `decryptClarificationQuestionFields` / `decryptClarificationQuestionRow`
    - `encryptProjectMessageFields` / `decryptProjectMessageFields` / `decryptProjectMessageRow`
    - `encryptProjectDocumentFields` / `decryptProjectDocumentFields` / `decryptProjectDocumentRow`

- [ ] **Step 1: Write the failing unit tests (`tests/project-crypto.test.ts`)**
  Test:
  1. Round-trip encryption & decryption for all 7 table codecs (`projects`, `briefItems`, `briefVersions`, `clarificationLinks`, `clarificationQuestions`, `projectMessages`, `projectDocuments`), verifying encrypted DB payloads carry `"enc:v1:..."` / `{ __br_enc: 'v1', v }` and reveal zero plaintext substrings while decrypted values deeply equal inputs (including empty string `""`, `sectionsJson` array, `diffJson: null` vs populated object, `metadataJson: null` vs nested artifact).
  2. Context-bound AAD tamper checks: moving ciphertext between rows (`id`), columns, tables, or parent `workspaceId` / `projectId` / `linkId` throws `ProjectCryptoError` (`code === 'PROJECT_DECRYPTION_FAILED'`), as does corrupting tag/ciphertext bytes or passing an invalid `{ __br_enc: 'v1', v: 'plain' }` envelope.
  3. Double-encryption guard: passing an `'enc:v1:...'` string or `{ __br_enc: 'v1' }` object into `encryptProjectFields` / `encryptBriefVersionFields` throws `ProjectCryptoError` (`code === 'PROJECT_ENCRYPTION_INVALID_INPUT'`).
  4. Legacy pass-through & production key checks: unencrypted legacy plaintext strings and JSON values return unchanged on read; partial projection `decryptProjectFields({ id, workspaceId, title: encTitle })` leaves omitted fields untouched; missing/short (<32 bytes) `DATA_ENCRYPTION_KEY` in `NODE_ENV=production` throws `DATA_ENCRYPTION_KEY_MISSING`, while hex (64 chars), base64 (44 chars -> 32 bytes), and >=32-char UTF-8 keys derive deterministically via HKDF.

- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/project-crypto.test.ts`
  Expected: FAIL (`Cannot find module '../src/lib/security/project-crypto'`).

- [ ] **Step 3: Implement `src/lib/security/project-crypto.ts` and seed `DATA_ENCRYPTION_KEY` in local `.env`**
  1. Implement `getMasterEncryptionKey()` using Node `hkdfSync('sha256', rawBytes, 'briefready:project-crypto:v1', 'aes-256-gcm-project-data', 32)` cached cleanly by raw key string + length validation (reject <32 decoded/raw bytes in prod).
  2. Implement `buildFieldAad(table, column, rowId, scopeId)` and `AES-256-GCM` `encryptStringField` / `decryptStringField` (`12-byte` random IV, `16-byte` auth tag, `"enc:v1:<iv>:<tag>:<ct>"`) and `encryptJsonField` / `decryptJsonField`.
  3. Implement all 7 full/partial field encoders and row decoders (`decryptProjectFields` operating only on keys present in `row`).
  4. Generate a random 32-byte hex `DATA_ENCRYPTION_KEY` into local `.env` if absent (never log its value).

- [ ] **Step 4: Run test to verify it passes**
  Run: `node --import tsx --test tests/project-crypto.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add src/lib/security/project-crypto.ts tests/project-crypto.test.ts && git commit -m "feat(security): add AES-256-GCM project pipeline codecs and AAD helpers"`

---

### Task 2: Encrypt Intake Creation, Demo Seeding & Project API Routes

**Files:**
- Create: `src/lib/projects/search.ts`
- Modify: `src/lib/projects/create-project.ts`
- Modify: `src/lib/seed-demo.ts`
- Modify: `src/app/api/projects/route.ts`
- Modify: `src/app/api/projects/[id]/route.ts`
- Modify: `src/app/api/projects/[id]/chat/route.ts`
- Test: `tests/project-encryption-flow.test.ts`

**Interfaces:**
- Consumes: `encrypt*Fields`, `decrypt*Fields`, `decrypt*Row` from `@/lib/security/project-crypto`.
- Produces in `src/lib/projects/search.ts`: `export function filterDecryptedProjects<T extends { triageStatus: string; title: string; clientName: string; rawMessage: string }>(rows: T[], statusFilter: string, query: string): T[]` (kept outside Next.js `route.ts` so `route.ts` only exports valid HTTP handlers).

- [ ] **Step 1: Write the failing integration test (`tests/project-encryption-flow.test.ts`)**
  Test:
  1. Encrypting a `BriefVersion`, `ClarificationLink`, and `ProjectDocument` AFTER `signBriefVersion` / `signClarificationLink` / `signProjectDocument` and decrypting before `verify*` yields `'verified'`, whereas signing ciphertext produces `'tampered'`.
  2. Calling `filterDecryptedProjects` on encrypted->decrypted `projects` rows matches `?q=` substrings on plaintext `title`, `clientName`, and `rawMessage` cleanly, while raw ciphertext rows do not match plaintext keywords.

- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/project-encryption-flow.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Wire encryption & decryption across project creation, seeding, listing, room PATCH, and AI chat**
  1. **`src/lib/projects/create-project.ts`:** Generate `projectId`, `itemId`, `versionId`, `linkId`, `questionIds`, `messageIds` upfront so AAD has every `id`; compute `signBriefVersion` & `signClarificationLink` on plaintext BEFORE calling `encrypt*Fields`; pass `decryptProjectRow` & `decryptClarificationLinkRow` when returning `{ project, activeLink, analysis }`.
  2. **`src/lib/seed-demo.ts`:** Compute `signBriefVersion`, `signClarificationLink`, `signProjectDocument` on plaintext, then encrypt all inserted `projects`, `briefItems`, `briefVersions`, `clarificationLinks`, `clarificationQuestions`, `projectMessages`, and `projectDocuments` across all 3 scenarios using `encrypt*Fields`.
  3. **`src/app/api/projects/route.ts`:** On `GET`, decrypt `allProjects` via `decryptProjectRow` and `items` via `decryptBriefItemRow` BEFORE filtering via `filterDecryptedProjects` in `src/lib/projects/search.ts` and building response JSON. (`POST` uses `createAnalyzedProject` which now returns decrypted `project` and `activeLink`).
  4. **`src/app/api/projects/[id]/route.ts`:**
     - In `loadScopedProjectDetail`: decrypt `project`, `items`, `versions`, `links`, `questions`, `messages`, `documents` BEFORE calling `annotateVersionIntegrity` / `annotateDocumentIntegrity` and returning JSON.
     - In `PATCH`: decrypt `existing`, `existingIntroLink`, `target` (`approveLink`), `prevItem`, `updatedItems` immediately on read; encrypt any `projectUpdates`, `questionEdit`, `introEdit`, `questionAdd`, `createDraftRound`, `itemEdit`, `projectMessages` insert, and `briefVersions` snapshot/diff before writing (always signing plaintext `integrity_sig` first!). Note: `target.introMessage` in `approveLink` must be decrypted before passing into `signClarificationLink`.
  5. **`src/app/api/projects/[id]/chat/route.ts`:** Decrypt loaded `project`, `items`, `links`, `recentMsgs`, `currentQuestions` before building `runProjectCopilot` context; compute `signClarificationLink` and `signProjectDocument` on plaintext before encrypting inserted/updated `projectMessages`, `clarificationLinks`, `clarificationQuestions`, and `projectDocuments`; return decrypted plaintext objects in the JSON response (`userMessage`, `assistantMessage`, `createdDocument`, `latestLink`).

- [ ] **Step 4: Run tests to verify pass**
  Run: `node --import tsx --test tests/project-encryption-flow.test.ts tests/project-crypto.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add src/lib/projects/create-project.ts src/lib/seed-demo.ts src/app/api/projects/route.ts src/app/api/projects/[id]/route.ts src/app/api/projects/[id]/chat/route.ts tests/project-encryption-flow.test.ts && git commit -m "feat(security): encrypt project intake, demo seed, room APIs, and AI chat"`

---

### Task 3: Encrypt Public `/q/[token]`, Background Workers, SSR Pages & Task/Note Joins

**Files:**
- Modify: `src/lib/clarification/load-link.ts`
- Modify: `src/app/api/q/[token]/route.ts`
- Modify: `src/lib/worker-runner.ts`
- Modify: `src/app/dashboard/page.tsx`
- Modify: `src/app/projects/page.tsx`
- Modify: `src/app/projects/[id]/page.tsx`
- Modify: `src/app/tasks/page.tsx`
- Modify: `src/app/api/tasks/route.ts`
- Modify: `src/app/api/tasks/[id]/route.ts`
- Modify: `src/app/api/notes/route.ts`
- Modify: `src/app/api/notes/[id]/route.ts`
- Test: `tests/project-portal-encryption.test.ts`

**Interfaces:**
- Consumes: `encrypt*Fields`, `decrypt*Fields`, `decrypt*Row` from `@/lib/security/project-crypto`.

- [ ] **Step 1: Write the failing partial-projection & portal encryption test (`tests/project-portal-encryption.test.ts`)**
  Test:
  1. Selecting a partial project slice `{ id, workspaceId, title, clientName, summary }` (as `load-link.ts`, `tasks/page.tsx`, `/api/tasks*`, `/api/notes*` do) decrypts cleanly via `decryptProjectFields` without mutating or crashing on omitted `rawMessage`/`deadlineText`, while tampering with `workspaceId` throws `PROJECT_DECRYPTION_FAILED`.
  2. Simulating `load-link.ts` / `POST /api/q/[token]` flow: encrypted `clarification_links` (`introMessage`, `clientNote`) + `clarification_questions` (`questionText`, `whyItMatters`, `answerText`) decrypt with their `(id, projectId)` / `(id, linkId)` AAD BEFORE `isPublicLinkSealValid(...)` runs, returning `true` for valid sealed rows and `false` if plaintext is modified after decrypt.

- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/project-portal-encryption.test.ts`
  Expected: FAIL (`decryptProjectFields` assertion / partial projection behavior not yet verified cleanly against callers or missing helper).

- [ ] **Step 3: Wire decryption/encryption into portal, workers, SSR pages, and task/note routes**
  1. **`src/lib/clarification/load-link.ts`:** Also select `workspaceId: projects.workspaceId` on the link/project join and `linkId: clarificationQuestions.linkId` on the questions query; decrypt project summary/title/clientName (`decryptProjectFields`), link (`decryptClarificationLinkFields`), and each question (`decryptClarificationQuestionFields`) BEFORE checking `isPublicLinkSealValid`.
  2. **`src/app/api/q/[token]/route.ts`:** Decrypt `linkRow.introMessage` (`decryptClarificationLinkFields`) and `linkRow.clientName` (`decryptProjectFields` with `workspaceId`) BEFORE `isPublicLinkSealValid` and activity title formatting; encrypt `clientNote` (`encryptClarificationLinkFields`) and each `answerText` (`encryptClarificationQuestionFields`) on submission.
  3. **`src/lib/worker-runner.ts`:**
     - Decrypt `project`, `link`, `currentItems`, `roundQuestions`, `latestProject`, `latestItems`, and `refreshedItems` BEFORE passing into AI resolvers, `computePriorityAndRisk`, `scanMessageSignals`, `snapshot`, `diff`, `signBriefVersion`, or `activityEvents` title.
     - Encrypt inserted/updated `briefItems`, `projects`, `briefVersions`, and `projectMessages` across both `executeResolveClientReplyJob` and `executeAnalyzeBriefJob` (always keeping `signBriefVersion` on plaintext BEFORE encoding!).
  4. **SSR Pages:**
     - `src/app/dashboard/page.tsx`: decrypt `workspaceProjects`, `items`, `links`, `linkQuestions`.
     - `src/app/projects/page.tsx`: decrypt `workspaceProjects`, `items`.
     - `src/app/projects/[id]/page.tsx`: decrypt `project`, `items`, `versions`, `links`, `questions`, `messages`, `documents` BEFORE calling `annotateVersionIntegrity` / `annotateDocumentIntegrity`.
     - `src/app/tasks/page.tsx`: decrypt `workspaceProjects` (`decryptProjectRow`).
  5. **Task & Note APIs (`/api/tasks/route.ts`, `/api/tasks/[id]/route.ts`, `/api/notes/route.ts`, `/api/notes/[id]/route.ts`):** Select `workspaceId: projects.workspaceId` alongside `projects.title` (and `clientName`) and unwrap via `decryptProjectFields` before serializing `projectTitle` or formatting `activityEvents`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `node --import tsx --test tests/project-portal-encryption.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add src/lib/clarification/load-link.ts src/app/api/q/[token]/route.ts src/lib/worker-runner.ts src/app/dashboard/page.tsx src/app/projects/page.tsx src/app/projects/[id]/page.tsx src/app/tasks/page.tsx src/app/api/tasks/route.ts src/app/api/tasks/[id]/route.ts src/app/api/notes/route.ts src/app/api/notes/[id]/route.ts tests/project-portal-encryption.test.ts && git commit -m "feat(security): wire project encryption across portal, workers, SSR pages, and task/note joins"`

---

### Task 4: Idempotent Encryption & Seal Backfill (`backfill-encryption.ts`) and Docs

**Files:**
- Create: `src/lib/security/backfill-encryption.ts`
- Modify: `README.md`
- Test: `tests/project-encryption-backfill.test.ts`

**Interfaces:**
- Produces in `src/lib/security/backfill-encryption.ts`:
  - `export interface BackfillEncryptionResult { encrypted: { projects: number; briefItems: number; briefVersions: number; clarificationLinks: number; clarificationQuestions: number; projectMessages: number; projectDocuments: number }; sealedMissing: number; tamperedRecords: Array<{ table: 'brief_versions' | 'clarification_links' | 'project_documents'; id: string }> }`
  - `export function processLegacySealedVersionForBackfill(row: BriefVersion): { updates: Partial<typeof briefVersions.$inferInsert> | null; sealedMissing: boolean; tampered: boolean }`
  - `export function processLegacySealedLinkForBackfill(row: ClarificationLink): ...`
  - `export function processLegacySealedDocumentForBackfill(row: ProjectDocument): ...`
  - `export async function backfillProjectEncryption(executor?: DbClient, opts?: { batchSize?: number }): Promise<BackfillEncryptionResult>`

- [ ] **Step 1: Write the failing backfill unit test (`tests/project-encryption-backfill.test.ts`)**
  Test pure row-migration planners across all 3 sealed tables (`processLegacySealedVersionForBackfill`, `processLegacySealedLinkForBackfill`, `processLegacySealedDocumentForBackfill`):
  1. Legacy plaintext row with `integritySig: null` -> computes valid `integritySig` from plaintext, returns encrypted fields (`updates !== null`), `sealedMissing: true`, `tampered: false`.
  2. Legacy plaintext row with valid `'verified'` `integritySig` -> returns encrypted fields while keeping `integritySig` unchanged, `sealedMissing: false`, `tampered: false`.
  3. Legacy plaintext row whose non-null `integritySig` fails verification (`'tampered'`) -> STILL returns encrypted fields (`'enc:v1:...'` / `__br_enc: 'v1'`), does NOT overwrite/re-sign `integritySig`, and flags `tampered: true`.
  4. Already-encrypted row -> returns `updates: null` (`idempotent skip`).

- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/project-encryption-backfill.test.ts`
  Expected: FAIL (`Cannot find module '../src/lib/security/backfill-encryption'`).

- [ ] **Step 3: Implement `src/lib/security/backfill-encryption.ts` and update `README.md`**
  1. Implement the 3 pure sealed-row transition planners and row checks for all 7 tables (`projects`, `briefItems`, `briefVersions`, `clarificationLinks`, `clarificationQuestions`, `projectMessages`, `projectDocuments`).
  2. Implement `backfillProjectEncryption(executor, { batchSize = 100 })` executing row updates atomically per batch, logging warnings and recording `tamperedRecords` for any row with `tampered: true`.
  3. Document `DATA_ENCRYPTION_KEY`, encrypted project pipeline tables (`AES-256-GCM`), and the backfill command in `README.md`.

- [ ] **Step 4: Run test to verify it passes**
  Run: `node --import tsx --test tests/project-encryption-backfill.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add src/lib/security/backfill-encryption.ts tests/project-encryption-backfill.test.ts README.md && git commit -m "feat(security): add idempotent project encryption backfill utility and docs"`

---

### Task 5: End-to-End Verification, Lint, Typecheck & Build

**Files:**
- Modify: none (or bugfixes found during verification)

- [ ] **Step 1: Audit all 7 pipeline table queries & run full test suite + checks**
  1. Verify via repo search that no `.select()` or `.insert()` / `.update()` on the 7 project pipeline tables omits encryption/decryption or `workspaceId` AAD.
  2. Run: `node --import tsx --test tests/*.test.ts; npx next typegen; npx tsc --noEmit; npm run lint; npm run build`
  Expected: All unit tests pass, `0` TS/ESLint errors, and Next.js production build succeeds with `Cache Components` enabled.

- [ ] **Step 2: Run local production server HTTP smoke checks (`next start -p 3100`) & backfill if Neon reachable**
  1. Check if Neon is reachable; if yes, run `backfillProjectEncryption()` against dev Neon DB and test real encrypted write -> DB ciphertext check -> decrypted read via HTTP. If Neon is unreachable in sandbox, verify server boot/headers (`GET /`, `/api/health`, `/api/projects` `401`) and record DB backfill command for the connected shell.
