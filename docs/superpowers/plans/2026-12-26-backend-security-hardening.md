# Backend Security & Production Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden BriefReady's backend with Neon Postgres token-bucket rate limiting, explicit timeout errors with queue-yielding worker retries, strict HTTP/Origin/secret protections, browser WebCrypto ECDSA P-256 request signing with fresh-session revocation enforcement, and HMAC integrity seals on persisted brief/contract records.

**Architecture:** All new backend controls sit in modular `src/lib/security/` helpers layered seamlessly onto Next.js `16.5.3` App Router (`cacheComponents: true` preserved), Neon Postgres (`drizzle-orm`), Clerk (`@clerk/nextjs`), and WebCrypto IndexedDB. Client mutations and sensitive workspace API reads transition to `signedFetch`, while `/q/[token]` remains publicly usable with strict token-bucket limits and integrity-sealed records.

**Tech Stack:** Next.js 16.5.3, React 19, TypeScript 5, Neon Serverless Postgres + Drizzle ORM, Node `node:crypto` + `node:test`, Browser WebCrypto + IndexedDB, Clerk `@clerk/nextjs`, Zod.

**Spec:** `docs/superpowers/specs/2026-12-26-backend-security-hardening-design.md`

## Global Constraints
- Preserve `cacheComponents: true` and `partialPrefetching: true` in `next.config.ts`; use static security headers + CSP allowing `'unsafe-inline'` for RSC/JSON-LD hydration and `blob:`/`data:` for `jsPDF` & Clerk workers.
- Never bundle HMAC secrets into browser JS; ECDSA private keys are generated non-extractable (`extractable: false`) inside browser IndexedDB.
- Remove any fallback from `DEMO_SESSION_SECRET` to `CLERK_SECRET_KEY` in `src/lib/demo-cookie.ts`.
- Interactive intake & AI chat wrap upstream calls in bounded `withTimeout` + `withRetry` and fall back to deterministic rules (`rules.ts` / fallback copilot) if AI providers exhaust retries; background `worker_jobs` throw & log `TimeoutError`/errors cleanly and re-queue (`1st` fail: `+15s`; `2nd+` fail: back of pending queue `>=60s`).
- Public `/q/[token]` submissions commit answers & `worker_jobs` atomically (`200`) before running immediate worker processing so a worker timeout never breaks a submitted single-use link.
- Keep `node --import tsx --test` unit tests runnable cleanly offline without needing live Neon or Clerk credentials for pure logic tests, alongside build/typecheck/lint checks.

## Review Focus
1. **Token-bucket partial-deduction guard:** Sending a batch request (`cost = 12`) when `10` tokens remain must return `429` with `Retry-After` and leave `10` tokens intact (no partial deduction). *(Pinned in Task 4)*
2. **Revoked key session-freshness check:** Calling `POST /api/security/keys` with the same Clerk session (`session.createdAt <= revokedAt` or `session.id === revokedSessionId`) or same `demoSessionId` after revocation must fail with `401 REAUTH_REQUIRED`, while a newly signed-in Clerk session (`createdAt > revokedAt`) succeeds. *(Pinned in Task 6)*
3. **Replay & body-tamper rejection:** Reusing `(keyId, nonce)` within 5 minutes, shifting `timestamp` outside `±300_000ms`, or altering 1 byte of JSON body must fail with `401`. *(Pinned in Task 6)*
4. **Back-of-queue worker scheduling:** On failure #2, `failWorkerJob` must set `next_run_at` strictly after already-pending jobs so healthy tasks are claimed first, and mark `failed` once `attempts >= maxAttempts`. *(Pinned in Task 5)*
5. **`integrity_sig` fail-closed verification:** Tampering with a row payload or clearing `integrity_sig` to `null` must fail closed (`403`/`404`) in `loadPublicClarificationLink` / `/api/q/[token]` and mark Project Room records `tampered`/`unsealed` blocking PDF export. *(Pinned in Task 1 & Task 7)*

---

### Task 1: Database Schema Updates, Migration & Record Integrity Seals (`integrity.ts`)

**Files:**
- Modify: `src/db/schema.ts`
- Modify: `.env.example`
- Create: `src/db/migrations/0001_security_hardening.sql`
- Create: `src/lib/security/integrity.ts`
- Create: `src/lib/security/backfill-integrity.ts`
- Test: `tests/security-integrity.test.ts`

**Interfaces:**
- Produces in `src/db/schema.ts`: tables `rateLimitBuckets`, `workspaceSigningKeys`, `signatureNonces`; columns `workerJobs.nextRunAt`, `briefVersions.integritySig`, `projectDocuments.integritySig`, `clarificationLinks.integritySig`; updated `activity_events` check constraint including `'security_key_enrolled'` and `'security_key_revoked'`; updated `worker_jobs_pending_idx` index on `(status, nextRunAt, createdAt)`.
- Produces in `src/lib/security/integrity.ts`:
  - `computeIpHash(ip: string): string`
  - `signBriefVersion(input: { projectId: string; versionNumber: number; sourceType: string; snapshotJson: BriefSnapshot; diffJson: BriefDiff | null }): string`
  - `verifyBriefVersion(input: { projectId: string; versionNumber: number; sourceType: string; snapshotJson: BriefSnapshot; diffJson: BriefDiff | null; integritySig: string | null }): 'verified' | 'tampered' | 'unsealed'`
  - `signProjectDocument(input: { workspaceId: string; projectId: string; docType: string; title: string; subtitle: string | null; sectionsJson: DocumentSection[]; disclaimer: string | null }): string`
  - `verifyProjectDocument(input: ... & { integritySig: string | null }): 'verified' | 'tampered' | 'unsealed'`
  - `signClarificationLink(input: { id: string; projectId: string; token: string; roundNumber: number; introMessage: string }): string`
  - `verifyClarificationLink(input: ... & { integritySig: string | null }): 'verified' | 'tampered' | 'unsealed'`

- [ ] **Step 1: Write the failing test (`tests/security-integrity.test.ts`)**
  Test deterministic HMAC generation for all three record signers, rejection (`'tampered'`) when any sealed field (`title`, `sectionsJson`, `introMessage`, `snapshotJson`) is mutated by 1 character, `'unsealed'` return when `integritySig` is `null`, timing-safe equality, `computeIpHash` never returning raw IPv4/IPv6 text, and failing closed when `NODE_ENV === 'production'` without `INTEGRITY_SECRET`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/security-integrity.test.ts`
  Expected: FAIL (`Cannot find module '../src/lib/security/integrity'`).
- [ ] **Step 3: Implement schema additions (`src/db/schema.ts`), `.env.example`, and `src/lib/security/integrity.ts`**
  1. Add `rateLimitBuckets` (`bucketKey` PK, `millitokens`, `maxMillitokens`, `refillPerSecMt`, `lastRefillAt`, `expiresAt`), `workspaceSigningKeys` (`id` PK, `workspaceId` FK, `actorScope`, `publicKeySpki`, `keyFingerprint`, `deviceLabel`, `status` `active|revoked`, `lastUsedAt`, `revokedAt`, `revokedSessionId`, `createdAt`, unique `(workspaceId, keyFingerprint)`), and `signatureNonces` (`nonceHash` PK, `workspaceId` FK, `expiresAt`) to `src/db/schema.ts`.
  2. Add `nextRunAt` (`timestamp('next_run_at', { withTimezone: true }).notNull().defaultNow()`) to `workerJobs`, and `integritySig: text('integrity_sig')` to `briefVersions`, `projectDocuments`, and `clarificationLinks`. Extend `activity_events` check constraint with `'security_key_enrolled'` and `'security_key_revoked'`.
  3. Create idempotent SQL in `src/db/migrations/0001_security_hardening.sql` (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, constraint replacement).
  4. Implement canonical deterministic JSON serialization (`stableStringify`) + HMAC-SHA256 signing & verification in `src/lib/security/integrity.ts` (asserting `INTEGRITY_SECRET` in production; explicit dev fallback otherwise), plus `INTEGRITY_SECRET=` in `.env.example`.
  5. Implement `backfillRecordIntegritySeals(db)` in `src/lib/security/backfill-integrity.ts` to compute & persist `integritySig` where `integritySig IS NULL` across `brief_versions`, `project_documents`, and `clarification_links`.
- [ ] **Step 4: Run tests and push schema to Neon**
  Run: `node --import tsx --test tests/security-integrity.test.ts; npx tsx -e "import { getDb, isDatabaseConfigured } from './src/db'; import { backfillRecordIntegritySeals } from './src/lib/security/backfill-integrity'; if (isDatabaseConfigured()) console.log('ready')" ; npm run db:push`
  Expected: Tests PASS and schema pushes cleanly.
- [ ] **Step 5: Commit**
  `git add src/db/schema.ts src/db/migrations/0001_security_hardening.sql .env.example src/lib/security/integrity.ts src/lib/security/backfill-integrity.ts tests/security-integrity.test.ts && git commit -m "feat(security): add schema tables, worker schedule column, and DB integrity seals"`

---

### Task 2: Timeout Throwing & Bounded Retry Resilience (`resilience.ts`)

**Files:**
- Create: `src/lib/security/resilience.ts`
- Test: `tests/security-resilience.test.ts`

**Interfaces:**
- Produces in `src/lib/security/resilience.ts`:
  - `class TimeoutError extends Error { readonly code = 'PROCESS_TIMEOUT'; readonly status = 504; readonly retryable = true; constructor(label: string, timeoutMs: number) }`
  - `function isTransientError(error: unknown): boolean`
  - `function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, timeoutMs: number, label: string): Promise<T>`
  - `function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: { maxAttempts: number; baseDelayMs: number; maxDelayMs: number; shouldRetry?: (error: unknown, attempt: number) => boolean }): Promise<T>`

- [ ] **Step 1: Write the failing test (`tests/security-resilience.test.ts`)**
  Test:
  - `withTimeout` rejects with `TimeoutError` (`code === 'PROCESS_TIMEOUT'`, `status === 504`) and aborts `signal` when promise exceeds `timeoutMs`.
  - `withTimeout` resolves normally and clears timer when fast.
  - `withRetry` retries a function that throws `TimeoutError` or HTTP 503 error twice and succeeds on attempt 3.
  - `withRetry` does NOT retry non-transient 400 validation errors when `shouldRetry` returns `false`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/security-resilience.test.ts`
  Expected: FAIL (`Cannot find module '../src/lib/security/resilience'`).
- [ ] **Step 3: Implement `src/lib/security/resilience.ts`**
  Wire `AbortController` timeout + promise race ensuring `signal.aborted === true` on timeout, `isTransientError` detecting `TimeoutError`, `AbortError`, TypeError/ECONNRESET fetch failures, and HTTP `{ status: 429 | 502 | 503 | 504 }` objects, and exponential backoff with +/-25% jitter capped at `maxDelayMs`.
- [ ] **Step 4: Run test to verify it passes**
  Run: `node --import tsx --test tests/security-resilience.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git add src/lib/security/resilience.ts tests/security-resilience.test.ts && git commit -m "feat(security): add TimeoutError and bounded retry resilience helper"`

---

### Task 3: Request, Origin, Secret Hygiene & HTTP Security Headers

**Files:**
- Create: `src/lib/security/request-guard.ts`
- Modify: `src/lib/demo-cookie.ts`
- Modify: `next.config.ts`
- Modify: `src/app/api/health/route.ts`
- Test: `tests/security-request-guard.test.ts`

**Interfaces:**
- Consumes: `getSiteUrl()` from `src/lib/site-url.ts`, `TimeoutError` from `src/lib/security/resilience.ts`
- Produces in `src/lib/security/request-guard.ts`:
  - `class RequestValidationError extends Error { readonly status: number; readonly code: string }`
  - `function enforceSameOrigin(request: Request): void`
  - `function extractClientIp(request: Request): string`
  - `function readBoundedJsonBody(request: Request, maxBytes?: number): Promise<{ rawText: string; parsed: unknown }>`
  - `function toSecurityErrorResponse(error: unknown): Response`

- [ ] **Step 1: Write the failing test (`tests/security-request-guard.test.ts`)**
  Test:
  - `enforceSameOrigin` rejects mismatched `Origin: https://evil.example` vs `Host: briefready.test` with `RequestValidationError(403, 'CROSS_ORIGIN_FORBIDDEN')` and permits matching origin or non-browser requests omitting both `Origin` and `Referer` unless `requireOrigin`? Wait: permit matching `Origin`/`Referer` origin against `Host` / `getSiteUrl()`, reject any cross-origin mismatch (`Origin` OR `Referer`).
  - `readBoundedJsonBody(req, 1024)` rejects payloads > 1024 bytes with `status: 413`, rejects wrong `Content-Type` with `status: 415`, and rejects invalid JSON with `status: 400`, returning exact `{ rawText, parsed }` for valid requests.
  - `verifyDemoCookieValue` fails closed in production (`NODE_ENV = 'production'`) when `DEMO_SESSION_SECRET` is empty even if `CLERK_SECRET_KEY` is set.
- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/security-request-guard.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implement `request-guard.ts`, harden `demo-cookie.ts`, update `next.config.ts` headers, redact `/api/health`**
  1. Implement `src/lib/security/request-guard.ts` preserving `rawText` identically so ECDSA body hash verification checks the exact transmitted bytes without double-reading `request.json()`.
  2. Update `getSecret()` in `src/lib/demo-cookie.ts` to remove `CLERK_SECRET_KEY` fallback.
  3. Update `next.config.ts` preserving `cacheComponents: true` and `partialPrefetching: true`, adding `async headers()` for `/(.*)` with `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, production `Strict-Transport-Security`, and `Content-Security-Policy` allowing `'unsafe-inline'` scripts/styles, `blob:`/`data:` for `jsPDF`, and Clerk domains.
  4. Update `src/app/api/health/route.ts` to log DB errors via `console.error` and omit `databaseError` from JSON responses when `NODE_ENV === 'production'`.
- [ ] **Step 4: Run test to verify it passes**
  Run: `node --import tsx --test tests/security-request-guard.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git add src/lib/security/request-guard.ts src/lib/demo-cookie.ts next.config.ts src/app/api/health/route.ts tests/security-request-guard.test.ts && git commit -m "feat(security): add Origin/size guards, security headers, strict demo secret, redacted health"`

---

### Task 4: Postgres Token-Bucket Rate Limiter (`rate-limit.ts`)

**Files:**
- Create: `src/lib/security/rate-limit.ts`
- Test: `tests/security-rate-limit.test.ts`

**Interfaces:**
- Consumes: `rateLimitBuckets` from `src/db/schema.ts`, `getDb` from `src/db/index.ts`, `computeIpHash` from `src/lib/security/integrity.ts`
- Produces in `src/lib/security/rate-limit.ts`:
  - `type RateLimitPoolName = 'demo_start' | 'ai_intake' | 'ai_chat' | 'portal_read' | 'portal_submit' | 'workspace_write' | 'key_enroll'`
  - `interface RateLimitDecision { allowed: boolean; limit: number; remaining: number; resetAtEpochSeconds: number; retryAfterSeconds: number }`
  - `function computeTokenBucketStep(state: { millitokens: number; lastRefillMs: number } | null, cfg: { maxTokens: number; refillPerSec: number }, nowMs: number, cost: number): { allowed: boolean; nextMillitokens: number; remainingTokens: number; retryAfterSeconds: number; resetAtEpochSeconds: number }`
  - `function checkRateLimit(pool: RateLimitPoolName, scopeId: string, opts?: { cost?: number }): Promise<RateLimitDecision>`
  - `function buildRateLimitHeaders(decision: RateLimitDecision): Record<string, string>`
  - `function rateLimitExceededResponse(decision: RateLimitDecision, message?: string): Response`

- [ ] **Step 1: Write the failing test (`tests/security-rate-limit.test.ts`)**
  Test `computeTokenBucketStep`, `buildRateLimitHeaders`, and `rateLimitExceededResponse`:
  - Fresh bucket (`null` state) with `maxTokens = 15, cost = 1` leaves `14` tokens (`14000` millitokens).
  - Batch intake edge case (`Review Focus #1`): when `10` tokens remain and `cost = 12` arrives, `allowed === false`, `nextMillitokens === 10000` (zero partial deduction), and `retryAfterSeconds > 0`.
  - Refill math: after `30s` at `1 token / 15s`, `0` tokens refills cleanly to `2` tokens capped at `maxTokens`.
  - `rateLimitExceededResponse` returns HTTP `429` with `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/security-rate-limit.test.ts`
  Expected: FAIL (`Cannot find module '../src/lib/security/rate-limit'`).
- [ ] **Step 3: Implement `src/lib/security/rate-limit.ts`**
  Implement `RATE_LIMIT_POOLS` matching exact table in spec (`demo_start`, `ai_intake`, `ai_chat`, `portal_read`, `portal_submit`, `workspace_write`, `key_enroll`) and atomic single-query Postgres CTE `INSERT ... ON CONFLICT (bucket_key) DO UPDATE ... RETURNING` so concurrent Vercel serverless invocations never double-spend tokens, plus probabilistic (~2%) expired bucket pruning. Export `withRateLimitHeaders(response, decision)` helper.
- [ ] **Step 4: Run test to verify it passes**
  Run: `node --import tsx --test tests/security-rate-limit.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git add src/lib/security/rate-limit.ts tests/security-rate-limit.test.ts && git commit -m "feat(security): add atomic Postgres token-bucket rate limiter"`

---

### Task 5: Worker Timeout Recovery, Back-of-Queue Retries & Analyzer Resilience

**Files:**
- Modify: `src/lib/worker-queue.ts`
- Modify: `src/lib/worker-runner.ts`
- Modify: `src/lib/analyzer/ai-client.ts`
- Modify: `src/lib/analyzer/project-copilot.ts`
- Modify: `src/lib/analyzer/resolve-reply.ts`
- Modify: `src/app/api/workers/process/route.ts`
- Create: `src/app/api/workers/retry/route.ts` (note: ECDSA + workspace check completed alongside Task 6/7 wiring; implement core worker retry helper cleanly first!)
- Test: `tests/worker-resilience.test.ts`

**Interfaces:**
- Consumes: `TimeoutError`, `withTimeout`, `withRetry`, `isTransientError` from `src/lib/security/resilience.ts`; `signBriefVersion` from `src/lib/security/integrity.ts`; `workerJobs.nextRunAt` from `src/db/schema.ts`
- Produces:
  - In `src/lib/worker-queue.ts`: `computeRetrySchedule(attemptsAfterFailure: number, maxAttempts: number, nowMs: number, latestPendingRunMs: number | null): { status: 'pending' | 'failed'; nextRunAt: Date }`, updated `reclaimStaleWorkerJobs(staleThresholdSeconds?: number)`, `claimNextWorkerJob`, `failWorkerJob`.
  - In `src/lib/worker-runner.ts`: real `executeAnalyzeBriefJob`, updated `executeResolveClientReplyJob` (including `integritySig` on new `brief_versions`!), bounded timeout inside `processClaimedWorkerJobById` (`45_000ms` throwing `TimeoutError` cleanly -> `failWorkerJob`).
  - In `src/lib/analyzer/resolve-reply.ts`: optional `throwOnTimeout?: boolean` on `resolveClientReply(context, opts)` (`false` default vs `true` inside worker runner so worker timeouts throw explicitly and schedule retries!).

- [ ] **Step 1: Write the failing test (`tests/worker-resilience.test.ts`)**
  Test `computeRetrySchedule` (`Review Focus #4`):
  - `attemptsAfterFailure = 1, maxAttempts = 3` -> `{ status: 'pending', nextRunAt: nowMs + 15_000 }`.
  - `attemptsAfterFailure = 2, maxAttempts = 3, latestPendingRunMs = nowMs + 120_000` -> `{ status: 'pending', nextRunAt: nowMs + 130_000 }` (strictly behind pending queue, >= `nowMs + 60_000`).
  - `attemptsAfterFailure = 3, maxAttempts = 3` -> `{ status: 'failed' }`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/worker-resilience.test.ts`
  Expected: FAIL (`computeRetrySchedule` not defined).
- [ ] **Step 3: Implement worker queue scheduling, analyzer timeout/retry wrappers, and `POST /api/workers/process` strict auth**
  1. In `src/lib/analyzer/ai-client.ts`, `project-copilot.ts`, and `resolve-reply.ts`: replace raw `AbortSignal.timeout` calls with `withTimeout` + `withRetry` (2 retries on transient/timeout errors). Keep graceful fallback (`rules.ts` / fallback copilot) when `throwOnTimeout` is false (intake & chat); when `throwOnTimeout: true` (inside `worker-runner.ts`), throw `TimeoutError` cleanly so `worker_jobs` logs & re-queues it!
  2. Update `src/lib/worker-queue.ts`: export `computeRetrySchedule`, add `reclaimStaleWorkerJobs(90)` before claiming in `claimNextWorkerJob`, order pending claims by `next_run_at ASC, created_at ASC`, and use `computeRetrySchedule` in `failWorkerJob`.
  3. Update `src/lib/worker-runner.ts`: implement `executeAnalyzeBriefJob`, pass `{ throwOnTimeout: true }` + `withTimeout(..., 45_000, 'worker_resolve_reply')` inside `processWorkerJob`, sign newly created `brief_versions.integritySig`, and return `'pending_retry' | 'completed' | 'skipped' | 'failed'` from `processClaimedWorkerJobById` when `failWorkerJob` re-queues a job!
  4. Update `src/app/api/workers/process/route.ts` to fail closed if `NODE_ENV === 'production'` and `WORKER_SECRET` is unset, reclaim stale jobs automatically, and report `retriedOrFailed` details cleanly.
- [ ] **Step 4: Run tests to verify they pass**
  Run: `node --import tsx --test tests/worker-resilience.test.ts tests/security-resilience.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git add src/lib/worker-queue.ts src/lib/worker-runner.ts src/lib/analyzer/ai-client.ts src/lib/analyzer/project-copilot.ts src/lib/analyzer/resolve-reply.ts src/app/api/workers/process/route.ts tests/worker-resilience.test.ts && git commit -m "feat(workers): add timeout throwing, back-of-queue retries, and stale lock recovery"`

---

### Task 6: Workspace Session Context, ECDSA P-256 Verifier & Key Enrollment API

**Files:**
- Modify: `src/lib/workspace.ts`
- Modify: `src/proxy.ts`
- Create: `src/lib/security/canonical.ts`
- Create: `src/lib/security/verify-signature.ts`
- Create: `src/app/api/security/keys/route.ts`
- Create: `src/app/api/security/keys/[id]/route.ts`
- Create: `src/app/api/workers/retry/route.ts`
- Test: `tests/security-ecdsa.test.ts`

**Interfaces:**
- Consumes: `workspaceSigningKeys`, `signatureNonces`, `activityEvents` from `src/db/schema.ts`; `enforceSameOrigin`, `readBoundedJsonBody` from `src/lib/security/request-guard.ts`; `checkRateLimit` from `src/lib/security/rate-limit.ts`
- Produces:
  - In `src/lib/workspace.ts`: extend `WorkspaceContext` with `{ actorScope: string; sessionId: string; sessionCreatedAtMs: number | null; userId: string | null }`.
  - In `src/lib/security/canonical.ts` (browser-safe, zero `node:*` imports):
    - `function buildCanonicalRequestMessage(parts: { method: string; pathAndQuery: string; timestamp: string; nonce: string; bodySha256: string }): string`
    - `function buildEnrollmentPopMessage(parts: { workspaceId: string; actorScope: string; fingerprint: string; timestamp: string }): string`
  - In `src/lib/security/verify-signature.ts`:
    - `function verifyEcdsaSignatureHeaders(opts: { method: string; url: string; rawBody: string; headers: Headers; ctx: WorkspaceContext }): Promise<{ keyId: string; fingerprint: string }>`
    - `function evaluateReauthRequirement(opts: { mode: 'clerk' | 'demo'; sessionId: string; sessionCreatedAtMs: number | null; revokedRecords: Array<{ revokedAt: Date | null; revokedSessionId: string | null }> }): boolean` (`true` = blocked / must re-auth)
    - `function importP256SpkiPublicKey(spkiBase64: string): { keyObject: KeyObject; fingerprint: string }`

- [ ] **Step 1: Write the failing test (`tests/security-ecdsa.test.ts`)**
  Using `node:crypto` `generateKeyPairSync('ec', { namedCurve: 'P-256' })` + IEEE-P1363 signing (`dsaEncoding: 'ieee-p1363'`):
  - Valid signature + SHA-256 body hash + fresh timestamp passes `verifySignedPayloadHelper`.
  - Body modified by 1 byte after signing fails (`Review Focus #3`).
  - Timestamp > `300_000ms` old fails (`Review Focus #3`).
  - Non-P-256 key (`secp384r1` or RSA) rejected by `importP256SpkiPublicKey`.
  - `evaluateReauthRequirement` (`Review Focus #2`):
    - Clerk session with `createdAtMs <= maxRevokedAt` returns `true` (`REAUTH_REQUIRED`).
    - Clerk session with `id === revokedSessionId` returns `true`.
    - Fresh Clerk session (`id !== revokedSessionId && createdAtMs > maxRevokedAt`) returns `false` (allowed!).
    - Demo session with any revocation on its `demoSessionId` returns `true`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/security-ecdsa.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Update `src/lib/workspace.ts`, `src/proxy.ts`, and implement ECDSA verification + `/api/security/keys` + `/api/workers/retry`**
  1. Update `src/lib/workspace.ts`: pull `{ userId, sessionId }` from Clerk `auth()` and expose `actorScope = 'clerk:' + userId` (fetching `session.createdAt` via `clerkClient().sessions.getSession(sessionId)` ONLY during `/api/security/keys` enrollment or caching via short call) and for demo `actorScope = 'demo:' + demoSessionId`, `sessionId = demoSessionId`, `sessionCreatedAtMs = demoWorkspace.createdAt.getTime()`.
  2. Update `src/proxy.ts` adding `'/api/security(.*)'` and `'/api/workers/retry'` to `isProtectedApi`.
  3. Implement `src/lib/security/verify-signature.ts` (including atomic `INSERT INTO signature_nonces ... ON CONFLICT DO NOTHING` replay block + 5-min timestamp skew check + active key check returning structured `SIGNING_KEY_UNKNOWN` vs `SIGNING_KEY_REVOKED` vs `SIGNATURE_REPLAY`).
  4. Implement `GET / POST /api/security/keys` (requiring Proof-of-Possession signature over `"ENROLL\n<workspaceId>\n<timestamp>"` + `evaluateReauthRequirement` check + `key_enroll` rate limit + logging `'security_key_enrolled'` event) and `DELETE /api/security/keys/[id]` (requiring existing verified ECDSA signature, marking key `revoked` with `revokedAt = now()` & `revokedSessionId = ctx.sessionId`, logging `'security_key_revoked'`).
  5. Implement `POST /api/workers/retry` (ECDSA-verified workspace route allowing manual retry of a project's `failed`/`pending` job).
- [ ] **Step 4: Run test to verify it passes**
  Run: `node --import tsx --test tests/security-ecdsa.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git add src/lib/workspace.ts src/proxy.ts src/lib/security/canonical.ts src/lib/security/verify-signature.ts src/app/api/security/keys/route.ts src/app/api/security/keys/[id]/route.ts src/app/api/workers/retry/route.ts tests/security-ecdsa.test.ts && git commit -m "feat(security): add ECDSA P-256 verifier, key enrollment with session freshness, and worker retry route"`

---

### Task 7: Secure All API Routes, Seeders & Public Portal Integrity Checks

**Files:**
- Create: `src/lib/security/api-guard.ts` (unified composition helper: `requireSignedWorkspaceApi(request, { rateLimitPool, cost?, maxBodyBytes?, requireSignature?: boolean })`)
- Modify: `src/lib/projects/create-project.ts`
- Modify: `src/lib/seed-demo.ts`
- Modify: `src/lib/clarification/load-link.ts`
- Modify: `src/app/api/q/[token]/route.ts`
- Modify: `src/app/api/demo/{start,reset,exit}/route.ts`
- Modify: `src/app/api/workspace/route.ts`
- Modify: `src/app/api/projects/{route,batch/route,[id]/route,[id]/chat/route}.ts`
- Modify: `src/app/api/tasks/{route,[id]/route}.ts`
- Modify: `src/app/api/notes/{route,[id]/route}.ts`
- Modify: `src/app/projects/[id]/page.tsx`
- Test: `tests/security-portal-integrity.test.ts`

**Interfaces:**
- Consumes: `getWorkspaceContext`, `enforceSameOrigin`, `readBoundedJsonBody`, `checkRateLimit`, `verifyEcdsaSignatureHeaders`, `signBriefVersion`, `verifyBriefVersion`, `signProjectDocument`, `verifyProjectDocument`, `signClarificationLink`, `verifyClarificationLink`
- Produces:
  - In `src/lib/security/api-guard.ts`: `requireSecuredWorkspaceRequest(request, opts)` handling auth, Origin check on mutations, bounded raw JSON read, ECDSA verification (`GET /api/workspace`, `GET /api/projects`, `GET /api/projects/[id]`, `GET /api/tasks`, `GET /api/notes`, `GET /api/security/keys`, plus ALL authenticated `POST`/`PATCH`/`DELETE` routes), and token-bucket rate limiting + response headers!
  - In `src/app/projects/[id]/page.tsx` & `src/app/api/projects/[id]/route.ts`: enrich `versions` and `documents` with `integrityStatus: 'verified' | 'tampered' | 'unsealed'`, and verify `clarification_links.integritySig` before serving `/q/[token]` (`not_found` / `tampered` fail closed!).

- [ ] **Step 1: Write the failing test (`tests/security-portal-integrity.test.ts`)**
  Test (`Review Focus #5`):
  - `loadPublicClarificationLink` seal gate helper `isPublicLinkSealValid(linkRow)` returns `false` when `integritySig` is `null` or does not match `signClarificationLink(...)`, and `true` when valid.
  - Project Room mapper returns `integrityStatus: 'tampered'` when `project_documents.sectionsJson` is modified after `signProjectDocument`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `node --import tsx --test tests/security-portal-integrity.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Wire `api-guard.ts`, integrity signing on all inserts/seeds, fail-closed `/q/[token]`, and rate limits across all API routes**
  1. Create `src/lib/security/api-guard.ts` implementing `requireSecuredWorkspaceRequest` cleanly with zero duplicated boilerplate across the 11 protected API files.
  2. Seal `brief_versions`, `clarification_links`, and `project_documents` with `integritySig` everywhere they are created/approved (`create-project.ts`, `seed-demo.ts`, `projects/[id]/route.ts`, `projects/[id]/chat/route.ts`, `worker-runner.ts`).
  3. Update `src/lib/clarification/load-link.ts` + `src/app/api/q/[token]/route.ts`:
     - Rate-limit `GET` (`portal_read`) and `POST` (`portal_submit` per IP hash + per token hash).
     - Fail closed (`403` on tampered `POST`, `not_found` on tampered `GET`) when `verifyClarificationLink` !== `'verified'`.
     - Enforce `enforceSameOrigin` + `readBoundedJsonBody(req, 32 * 1024)` on `POST /api/q/[token]`.
     - Always return `200 { submitted: true, workerStatus }` even if worker times out (`workerStatus` indicates `'pending_retry' | 'failed'`).
  4. Apply `enforceSameOrigin` + `demo_start` rate limit on `/api/demo/start`; apply `enforceSameOrigin` + `workspace_write` on `/api/demo/reset` & `/api/demo/exit`.
  5. Protect all workspace/project/task/note APIs with `requireSecuredWorkspaceRequest` and expose `integrityStatus` in `loadScopedProjectDetail` and `src/app/projects/[id]/page.tsx`.
- [ ] **Step 4: Run tests to verify they pass**
  Run: `node --import tsx --test tests/*.test.ts`
  Expected: PASS across all test files.
- [ ] **Step 5: Commit**
  `git add src/lib/security/api-guard.ts src/lib/projects/create-project.ts src/lib/seed-demo.ts src/lib/clarification/load-link.ts src/app/api/ src/app/projects/[id]/page.tsx tests/security-portal-integrity.test.ts && git commit -m "feat(security): protect workspace and public API routes with ECDSA, rate limits, and integrity seals"`

---

### Task 8: Browser WebCrypto ECDSA Key Store (`browser-signer.ts`), `signedFetch` & UI Migration

**Files:**
- Create: `src/lib/security/browser-signer.ts`
- Create: `src/lib/security/signed-fetch.ts`
- Modify: `src/components/project/types.ts`
- Modify: `src/components/project/ArtifactCards.tsx`
- Modify: `src/components/project/ProjectBriefTab.tsx`
- Modify: `src/components/project/ProjectRoom.tsx`
- Modify: `src/components/projects/ProjectsDirectory.tsx`
- Modify: `src/components/dashboard/DashboardOverview.tsx`
- Modify: `src/components/dashboard/NewProjectModal.tsx`
- Modify: `src/components/tasks/TasksWorkspace.tsx`
- Modify: `src/components/DemoBannerActions.tsx`

**Interfaces:**
- Consumes: `buildCanonicalRequestMessage`, `buildEnrollmentPopMessage` from `src/lib/security/canonical.ts`, `/api/security/keys` endpoint + WebCrypto `SubtleCrypto` (`ECDSA P-256`) + IndexedDB (`briefready-security-db`)
- Produces:
  - `src/lib/security/browser-signer.ts`: `getOrCreateDeviceKeyRecord(): Promise<{ keyId: string; fingerprint: string; signHeaders: (method: string, url: string, rawBody: string) => Promise<Record<string, string>> }>`, `clearLocalSigningKey()`
  - `src/lib/security/signed-fetch.ts`: `signedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>`, window event `'briefready:security-state'` notifying UI on enrolled/revoked/reauth states.

- [ ] **Step 1: Write unit test for canonical browser-to-server byte framing (`tests/security-canonical.test.ts`)**
  Verify shared canonical string builder + base64url encoder produces identical digests between `Node` and standard `TextEncoder`/`crypto.subtle.digest` (Node 26 exposes `globalThis.crypto.subtle` directly!).
- [ ] **Step 2: Run test to verify it fails / validates before creation**
  Run: `node --import tsx --test tests/security-canonical.test.ts`
  Expected: FAIL until shared helper exists (or pass once created).
- [ ] **Step 3: Implement `browser-signer.ts`, `signed-fetch.ts`, UI tamper guards & migrate client fetches**
  1. Build `src/lib/security/browser-signer.ts`: generates non-extractable ECDSA P-256 keypair in IndexedDB, fetches/confirms active scope key via `/api/security/keys`, signs enrollment Proof-of-Possession, and persists `{ actorScope, keyId, fingerprint, privateKey }`.
  2. Build `src/lib/security/signed-fetch.ts`: attaches `x-br-key-id`, `x-br-timestamp`, `x-br-nonce`, `x-br-body-sha256`, `x-br-signature`, auto-re-enrolls once ONLY on `SIGNING_KEY_UNKNOWN`, and dispatches `'briefready:security-state'` (`type: 'reauth_required'`) on `SIGNING_KEY_REVOKED` or `REAUTH_REQUIRED` without retrying.
  3. Update every authenticated client `fetch` caller in `DashboardOverview.tsx`, `NewProjectModal.tsx`, `ProjectRoom.tsx`, `ProjectsDirectory.tsx`, `TasksWorkspace.tsx`, `DemoBannerActions.tsx` to use `signedFetch`. Leave `/api/demo/start` and `/api/q/[token]` on regular `fetch` (public unauthenticated endpoints).
  4. Update `RoomVersion` & `RoomDocument` types (`src/components/project/types.ts`), show a clear tampered/unsealed warning pill in `ProjectBriefTab.tsx` + `ArtifactCards.tsx`, and disable PDF export buttons if `doc.integrityStatus === 'tampered'`.
- [ ] **Step 4: Run typecheck & canonical test**
  Run: `node --import tsx --test tests/security-canonical.test.ts; npx tsc --noEmit`
  Expected: PASS (`0` errors).
- [ ] **Step 5: Commit**
  `git add src/lib/security/browser-signer.ts src/lib/security/signed-fetch.ts src/components/ tests/security-canonical.test.ts && git commit -m "feat(security): add WebCrypto ECDSA signer, signedFetch, and tampered PDF export guards"`

---

### Task 9: Security Keys Management Drawer/Modal, Re-Auth Banner, Backfill & Docs

**Files:**
- Create: `src/components/security/SecurityKeyModal.tsx`
- Create: `src/components/security/ReauthRequiredBanner.tsx`
- Modify: `src/components/SiteHeaderClient.tsx`
- Modify: `src/components/dashboard/DashboardOverview.tsx`
- Modify: `README.md`

**Interfaces:**
- Consumes: `signedFetch`, `/api/security/keys`, `/api/security/keys/[id]`, `'briefready:security-state'` custom events, Clerk `<SignOutButton>` or redirect `/sign-in` + `/api/demo/start`

- [ ] **Step 1: Add `SecurityKeyModal.tsx` & `ReauthRequiredBanner.tsx`**
  - Listen for `'briefready:security-state'` globally inside `SiteHeaderClient.tsx` (only when authenticated) so if a key is revoked (`REAUTH_REQUIRED`), an unmistakable modal/banner lets Clerk users click **Sign in again (new session)** (`signOut({ redirectUrl: '/sign-in' })`, keeping the exact same account & workspace) or Demo users start a fresh demo session.
  - Add a clean **Security Keys** modal trigger (`ShieldCheck` pill on `DashboardOverview` / `SiteHeaderClient`) showing enrolled browser ECDSA keys (fingerprint, device label, active key badge, last used time, and **Revoke Key** action).
- [ ] **Step 2: Backfill existing Neon records & update `README.md`**
  Run backfill using `npx tsx` if `.env` `DATABASE_URL` is configured, document `INTEGRITY_SECRET`, the 3 new tables (`rate_limit_buckets`, `workspace_signing_keys`, `signature_nonces`), and `/api/security/keys*` + `/api/workers/retry` in `README.md`.
- [ ] **Step 3: Verify typecheck, lint & production build**
  Run: `npx tsc --noEmit; npm run lint; npm run build`
  Expected: `0` errors across all checks.
- [ ] **Step 4: Commit**
  `git add src/components/security/ src/components/SiteHeaderClient.tsx src/components/dashboard/DashboardOverview.tsx README.md && git commit -m "feat(security): add device signing key management modal, reauth banner, and docs"`

---

### Task 10: End-to-End Security & Production-Grade Verification

**Files:**
- Modify: none (or bugfixes discovered during verification)

- [ ] **Step 1: Run full automated unit test suite, TypeScript, ESLint, and Next.js build**
  Run: `node --import tsx --test tests/*.test.ts; npx tsc --noEmit; npm run lint; npm run build`
  Expected: Every unit test passes and `next build` builds all routes cleanly with `cacheComponents` intact.
- [ ] **Step 2: Run live E2E verification against `npm run start` + Neon Postgres**
  Test in live HTTP calls against `http://localhost:3000`:
  1. Verify security headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`) on `/`.
  2. Verify `/api/health` returns cleanly without leaking error strings.
  3. Verify `POST /api/demo/start` succeeds 5 times then returns HTTP `429` with `Retry-After` on the 6th burst call.
  4. Verify protected mutation without ECDSA signature (`DELETE /api/projects/<uuid>`) returns `401`.
  5. Verify cross-origin mutation (`Origin: https://evil.example`) returns `403`.
  6. Verify full ECDSA P-256 key enrollment (`POST /api/security/keys`) -> signed `GET /api/workspace` & `POST /api/projects` -> nonce replay fails `401` -> tampered body fails `401` -> `DELETE /api/security/keys/<id>` revokes key -> subsequent `POST /api/security/keys` on the same session returns `401 REAUTH_REQUIRED`.
  7. Verify `POST /api/workers/process` fails closed without `x-worker-secret` and processes/retries `worker_jobs` cleanly.
- [ ] **Step 3: Fix any issues uncovered and finalize clean git state**
