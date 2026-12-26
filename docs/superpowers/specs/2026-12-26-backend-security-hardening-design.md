# Backend Security & Production Hardening — Design Specification

## Intent & Why
Harden BriefReady's Next.js + Neon PostgreSQL + Clerk backend against abuse, silent timeouts, CSRF/header misconfigurations, database tampering, and unverified mutations before building the remaining Round 3 features. This implements **Option 1 + ECDSA Browser Keys**: Postgres-backed token-bucket rate limiting, explicit timeout errors with bounded retries and stale worker reclamation, hardened routing/headers/secrets, and cryptographic request & record verification using WebCrypto ECDSA P-256 browser keys.

## Goals
1. **Token-Bucket Rate Limiting:** Atomic per-IP and per-workspace token-bucket pools stored in Neon PostgreSQL (`rate_limit_buckets`) so limits hold across serverless Vercel cold starts without requiring external Redis infrastructure.
2. **Timeout Throwing, Retries & Worker Recovery:** Throw explicit `TimeoutError` (`504`) on hung operations, retry transient AI/network errors with exponential backoff + jitter, reclaim timed-out `worker_jobs` stuck in `processing`, and execute queued `analyze_brief` jobs instead of no-oping.
3. **Protected Routes, Security Headers & Secret Hygiene:** Add strict HTTP security headers in `next.config.ts`, enforce `Origin`/`Host` and payload byte limits on mutations, fail closed on `DEMO_SESSION_SECRET` / `WORKER_SECRET`, and redact internal error strings on public endpoints (`/api/health`).
4. **ECDSA P-256 Browser Digital Signatures & Replay Guard:** Generate non-extractable WebCrypto ECDSA P-256 keypairs in browser IndexedDB, enroll public keys per authenticated actor, verify signed request canonical payloads + 5-minute timestamps + single-use nonces on sensitive reads and mutations.
5. **Database Record Integrity Seals:** Store HMAC-SHA256 integrity signatures (`integrity_sig`) on critical immutable/shared records (`brief_versions`, `project_documents`, `clarification_links`) and verify them on server load.

## Non-Goals & Anti-Goals
- **No external Redis/Upstash service:** Keep rate limiting and nonce deduplication inside existing Neon Postgres.
- **No client-side secrets:** Never bundle HMAC signing keys into client JavaScript; ECDSA private keys stay non-extractable inside browser `IndexedDB`.
- **Do not break public `/q/[token]` client submissions:** External clients do not have workspace ECDSA keys; `/q/[token]` relies on single-use 256-bit tokens, draft approval gating, expiry, and IP/token token-bucket throttling.
- **Do not block SSR page navigation:** Initial SSR page renders (`/dashboard`, `/projects/[id]`, `/tasks`) remain authenticated by Clerk JWT (`auth()`) or HMAC demo cookie (`briefready_demo`).

## Constraints
- Next.js `16.5.3` App Router (`Cache Components` enabled), Vercel serverless runtime (`Edge`/`Node`), Neon Serverless Postgres (`@neondatabase/serverless` + Drizzle ORM), `@clerk/nextjs`.
- Browser key operations must degrade gracefully with automatic single-retry re-enrollment ONLY if a workspace's active session is valid and the client has no local key yet (or clear UX prompt if an enrolled key was explicitly revoked by the user).

---

## Approaches Considered
1. **Option 1 + ECDSA Browser Keys *(Chosen)*:** Postgres `rate_limit_buckets` + stale-worker reclamation & queue-yielding retries + explicit `TimeoutError`/retry wrapper + static `next.config.ts` CSP keeping `cacheComponents: true` + Origin/size guards + browser WebCrypto ECDSA P-256 request signing + fresh-session re-auth on revocation + server HMAC DB integrity seals.
2. **Option 1 Only (Server-Signed Capabilities Without Browser Keys):** Uses Postgres buckets, timeouts, and server HMAC capability tokens only; rejected because user explicitly requested asymmetric digital signature verification anchored in the browser.
3. **Nonce CSP Disabling `cacheComponents: true`:** Rejected to preserve Partial Prerendering (PPR) static HTML shells and React `<Activity>` state preservation across all BriefReady routes.
4. **In-Memory Limiting + Clerk JWTs Only:** Rejected because serverless cold starts reset in-memory buckets and leave DB record integrity, timeouts, and request signing unaddressed.

---

## Architecture & Component Design

### 1. Postgres Token-Bucket Rate Limiting (`rate_limit_buckets`)
**Schema (`src/db/schema.ts`):**
```ts
rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  millitokens INTEGER NOT NULL,         -- tokens * 1000 for exact integer math
  max_millitokens INTEGER NOT NULL,
  refill_per_sec_mt INTEGER NOT NULL,   -- millitokens added per elapsed second
  last_refill_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
)
```
Index on `expires_at` so opportunistic cleanup deletes expired idle buckets (`DELETE FROM rate_limit_buckets WHERE expires_at < now()` probabilistically on ~2% of requests).

**Atomic SQL Consumption (`src/lib/security/rate-limit.ts`):**
- Single parameterized Drizzle/Postgres `INSERT INTO ... ON CONFLICT (bucket_key) DO UPDATE` + `RETURNING` statement that:
  1. Refills `millitokens = LEAST(max_millitokens, millitokens + FLOOR(EXTRACT(EPOCH FROM (now() - last_refill_at)) * refill_per_sec_mt)::int)`.
  2. Checks if refilled `millitokens >= cost_mt`. If true, subtracts `cost_mt`, updates `last_refill_at = now()`, sets `allowed = true`. If false, leaves tokens unchanged (updating `last_refill_at = now()` with refilled balance) and sets `allowed = false`.
- **Client IP Privacy:** Never store raw IPs; compute `hmacSha256(salt, normalizedIp).slice(0, 24)` for IP buckets.
- **Response Headers:** Every rate-limited endpoint attaches `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`. Denied requests return HTTP `429` with `Retry-After` and JSON `{ error, code: 'RATE_LIMITED', retryAfterSeconds }`.

**Bucket Pools:**
| Pool | Scope Key | Burst Capacity | Refill Rate | Endpoints |
| :--- | :--- | :--- | :--- | :--- |
| `demo_start` | `demo:ip:<ipHash>` | `5` | `1 / 180s` | `POST /api/demo/start` |
| `ai_intake` | `ai_intake:ws:<wsId>` | `15` | `1 / 15s` | `POST /api/projects`, `POST /api/projects/batch` (`cost = entries.length`, max 12) |
| `ai_chat` | `ai_chat:ws:<wsId>` | `20` | `1 / 6s` | `POST /api/projects/[id]/chat` |
| `portal_read` | `q_read:ip:<ipHash>` | `60` | `2 / s` | `GET /api/q/[token]` |
| `portal_submit` | `q_sub:ip:<ipHash>` + `q_sub:tok:<tokHash>` | `10` (IP), `5` (tok) | `1 / 30s` (IP), `1 / 60s` (tok) | `POST /api/q/[token]` |
| `workspace_write` | `write:ws:<wsId>` | `60` | `2 / s` | All authenticated `POST`/`PATCH`/`DELETE` routes |
| `key_enroll` | `enroll:ws:<wsId>` | `10` | `1 / 60s` | `POST /api/security/keys` |

---

### 2. Explicit Timeout Errors, Retries & Stale-Worker Reclamation
**Resilience Utility (`src/lib/security/resilience.ts`):**
- Typed `TimeoutError` (`code = 'PROCESS_TIMEOUT'`, `status = 504`, `retryable = true`).
- `withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, timeoutMs: number, label: string): Promise<T>`: wires an `AbortController` + timer; throws `TimeoutError` if exceeded and always clears the timer in `finally`.
- `withRetry<T>(fn: () => Promise<T>, opts: { maxAttempts: number; baseDelayMs: number; maxDelayMs: number; shouldRetry?: (err: unknown) => boolean }): Promise<T>`: retries transient failures (`TimeoutError`, network `fetch` errors, HTTP `429`/`502`/`503`/`504`) with capped exponential backoff + random jitter.
- Structured route error helper `toErrorResponse(error)` mapping `TimeoutError` → HTTP `504 { error, code: 'PROCESS_TIMEOUT', retryable: true }` (without leaking raw stack traces/DB details).

**AI & Worker Upgrades (`src/lib/analyzer/*`, `src/lib/worker-queue.ts`, `src/lib/worker-runner.ts`):**
- **Interactive Intake & AI Chat (`POST /api/projects`, `POST /api/projects/batch`, `POST /api/projects/[id]/chat`):** Upstream Gemini / OpenRouter requests pass the abort signal from `withTimeout` and wrap each attempt in `withRetry` (bounded retries with jitter). When configured AI providers time out or fail after retries, log cleanly on the server and **fall back to the deterministic rule engine (`rules.ts`) / fallback copilot** so chat and intake never dead-end users.
- **`POST /api/q/[token]` Client Submission Atomicity:** Commit `clarification_links.status = 'submitted'`, answers, and the `worker_jobs` row inside the atomic transaction FIRST, run `processClaimedWorkerJobById` synchronously with a bounded timeout budget, and still return `200 { submitted: true, workerStatus }` even if AI resolution times out (`workerStatus: 'failed'`), so external clients are never shown an error page after locking their single-use link while the worker retries asynchronously.
- **Worker Queue Scheduling & Back-of-Queue Retries (`worker_jobs`):**
  - Add `next_run_at TIMESTAMPTZ NOT NULL DEFAULT now()` to `worker_jobs` (index on `(status, next_run_at, created_at)`).
  - Throw explicit `TimeoutError` / execution errors inside `processWorkerJob`, log structured failure details in `last_error` and server logs, and update retry position instead of blocking healthy queued jobs:
    - **1st failure (`attempts = 1` and `< max_attempts`):** Set `status = 'pending'` and `next_run_at = now() + interval '15 seconds'` (brief cooldown behind immediate work).
    - **2nd+ failure (`attempts >= 2` and `< max_attempts`):** Set `status = 'pending'` and push to the **back of the pending queue** (`next_run_at = GREATEST(now() + interval '60 seconds', COALESCE((SELECT MAX(next_run_at) FROM worker_jobs WHERE status = 'pending'), now()) + interval '10 seconds')`) so all other worker tasks execute first.
    - **Exhausted (`attempts >= max_attempts`):** Mark `status = 'failed'`.
  - **`claimNextWorkerJob` & `reclaimStaleWorkerJobs`:** Reclaim stale `'processing'` rows (`locked_at < now() - interval '90 seconds'`) using the exact same queue-yielding retry policy above, then claim the next ready job (`WHERE status = 'pending' AND next_run_at <= now() ORDER BY next_run_at ASC, created_at ASC FOR UPDATE SKIP LOCKED`).
- Implement real **`analyze_brief`** worker execution in `worker-runner.ts` (re-analyzing project raw text & refreshing unlocked items safely if triggered via worker queue), alongside `resolve_client_reply`.
- Expose an authenticated manual retry trigger (`POST /api/workers/retry` for workspace-owned failed/pending jobs) alongside `POST /api/workers/process`.

---

### 3. Route Protection, Security Headers & Secret Isolation
- **HTTP Security Headers (`next.config.ts` `async headers()` — preserves `cacheComponents: true` & Partial Prerendering):**
  - Keep `cacheComponents: true` and `partialPrefetching: true` enabled so Next.js 16 Partial Prerendering (instant prerendered shells + `<Activity>` state preservation) stays intact across all routes.
  - Apply across `/:path*`:
    - `X-Frame-Options: DENY`
    - `X-Content-Type-Options: nosniff`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()`
    - `Cross-Origin-Opener-Policy: same-origin`
    - `Content-Security-Policy`:
      - `default-src 'self'`
      - `script-src 'self' 'unsafe-inline' https://*.clerk.accounts.dev https://*.clerk.com https://challenges.cloudflare.com` *(allow `'unsafe-eval'` only when `NODE_ENV !== 'production'`)*
      - `style-src 'self' 'unsafe-inline'`
      - `img-src 'self' data: blob: https://img.clerk.com https://*.clerk.com`
      - `font-src 'self' data:`
      - `connect-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://clerk-telemetry.com`
      - `worker-src 'self' blob:` *(required by Clerk workers & `jsPDF`)*
      - `frame-src 'self' https://challenges.cloudflare.com https://*.clerk.accounts.dev https://*.clerk.com`
      - `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`
    - `Strict-Transport-Security: max-age=31536000; includeSubDomains` when `NODE_ENV === 'production'`.
- **Fail-Closed Secrets (`src/lib/demo-cookie.ts`, `src/lib/security/integrity.ts`, `src/app/api/workers/process/route.ts`):**
  - Remove `CLERK_SECRET_KEY` fallback in `demo-cookie.ts` (`getSecret()` requires `DEMO_SESSION_SECRET` in production; throws at runtime if unset).
  - Add dedicated `INTEGRITY_SECRET` (with production assertion) for DB record integrity HMACs.
  - `POST /api/workers/process` requires `WORKER_SECRET` in production (`503`/`403` fail-closed if missing or mismatched via `timingSafeEqual`).
- **Request & Origin Guard (`src/lib/security/request-guard.ts`):**
  - Enforce `Origin` (or fallback `Referer` origin) matches allowed host (`getSiteUrl()` or request `Host` header) on all browser mutation requests (`POST`/`PATCH`/`DELETE`), blocking cross-origin CSRF attempts with `403`.
  - Enforce `Content-Type: application/json` and bounded raw text byte size (`readBoundedJsonBody(req, maxBytes)`) before `JSON.parse` (default `64 KB`, `128 KB` for `/api/projects/batch`).
- **Health Redaction (`src/app/api/health/route.ts`):**
  - Do not expose raw `databaseError` exception messages to unauthenticated clients (`config` booleans and `status: 'ok' | 'degraded'` only; log errors server-side).
- **Proxy Protection (`src/proxy.ts`):**
  - Keep `/dashboard(.*)`, `/projects(.*)`, `/tasks(.*)` pages and `/api/workspace(.*)`, `/api/projects(.*)`, `/api/tasks(.*)`, `/api/notes(.*)`, `/api/security(.*)` APIs strictly gated behind Clerk `auth()` or verified `briefready_demo` cookie.

---

### 4. Browser ECDSA P-256 Digital Signatures & Replay Guard
**Schema (`src/db/schema.ts`):**
```ts
workspace_signing_keys (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_scope TEXT NOT NULL,            -- e.g. 'clerk:<userId>' or 'demo:<sessionId>'
  public_key_spki TEXT NOT NULL,        -- Base64 SPKI DER of ECDSA P-256 public key
  key_fingerprint TEXT NOT NULL,        -- SHA-256 hex of SPKI bytes
  device_label TEXT NOT NULL,           -- Short browser/OS label
  status TEXT NOT NULL DEFAULT 'active',-- 'active' | 'revoked'
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_session_id TEXT,              -- Clerk sessionId or demoSessionId active at revocation
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
) -- unique index on (workspace_id, key_fingerprint)

signature_nonces (
  nonce_hash TEXT PRIMARY KEY,          -- SHA-256 hex of `${keyId}:${nonce}`
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
) -- index on expires_at
```

**Client WebCrypto Engine (`src/lib/security/browser-signer.ts` & `src/lib/security/signed-fetch.ts`):**
1. **Non-Extractable Key Generation:** Uses `window.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])`. Because `extractable = false`, XSS JS cannot export the private key raw bytes; the `CryptoKeyPair` + server-assigned `keyId` (scoped by `actorScope`) are stored inside IndexedDB (`briefready-security-db`).
2. **Automatic Device Key Enrollment & Fresh-Session Enforcement (`POST /api/security/keys`):**
   - Triggered lazily before the first signed API call (or on workspace mount) if IndexedDB has no enrolled key for the current `(workspaceId, actorScope)`.
   - Server validates authenticated Clerk/Demo context, enforces `Origin` + `key_enroll` token bucket, verifies a Proof-of-Possession signature inside the enrollment body, and imports SPKI with Node `createPublicKey` confirming EC `prime256v1` (P-256).
   - **Revocation & Re-Auth Gate:** Queries `workspace_signing_keys` for the latest `revoked_at` on `(workspaceId, actorScope)`:
     - In **Clerk mode**, fetches `clerkClient().sessions.getSession(authSessionId)` and enforces `session.createdAt > maxRevokedAt.getTime()` AND `session.id !== revokedSessionId`. If not satisfied, returns HTTP `401 { code: 'REAUTH_REQUIRED' }`: the user keeps the exact same Clerk account and Neon workspace, and only needs to sign in again (creating a new Clerk session) to enroll a new device key.
     - In **Demo mode**, revoking a key locks that `demoSessionId` from further enrollments (`401 { code: 'REAUTH_REQUIRED' }`), prompting the user to launch a fresh Demo Sandbox session (`POST /api/demo/start`).
   - Otherwise, inserts the `workspace_signing_keys` row, logs a `security_key_enrolled` `activity_events` entry, and returns `{ keyId, fingerprint }`.
3. **Canonical Request Signing:**
   - For every request via `signedFetch(url, init)`:
     - Reads raw `bodyText` (or `""`).
     - Computes `bodyHash = base64url(SHA-256(bodyText))`.
     - Generates `timestamp = Date.now().toString()` and `nonce = crypto.randomUUID()`.
     - Canonical string:
       ```text
       ${METHOD}
       ${urlObj.pathname + urlObj.search}
       ${timestamp}
       ${nonce}
       ${bodyHash}
       ```
     - Signs canonical UTF-8 bytes using `crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes)` (WebCrypto produces IEEE P1363 64-byte `(r||s)` signature).
     - Attaches headers:
       - `x-br-key-id`: `<keyId>`
       - `x-br-timestamp`: `<timestamp>`
       - `x-br-nonce`: `<nonce>`
       - `x-br-body-sha256`: `<bodyHash>`
       - `x-br-signature`: `<base64url(signature)>`
   - **Retry & Recovery Handling:**
     - If the server returns `401 SIGNING_KEY_UNKNOWN` (e.g., browser IndexedDB cleared on an un-revoked account or demo reset), `signedFetch` clears local key cache, re-enrolls once, and retries.
     - If the server returns `401 SIGNING_KEY_REVOKED` or `401 REAUTH_REQUIRED`, `signedFetch` does **not** retry silently; it notifies the UI to show a crisp re-authentication prompt ("Session security key revoked — sign in again to continue with a new session") offering 1-click Clerk re-sign-in (preserving the account & workspace) or fresh Demo Sandbox creation.

**Server Signature Verifier (`src/lib/security/verify-signature.ts`):**
Called right after `getWorkspaceContext()` and `enforceOriginAndJson()` on **all protected workspace API routes** (`GET /api/workspace`, `PATCH /api/workspace`, `GET/POST /api/projects`, `POST /api/projects/batch`, `GET/PATCH/DELETE /api/projects/[id]`, `POST /api/projects/[id]/chat`, `GET/POST /api/tasks`, `PATCH/DELETE /api/tasks/[id]`, `GET/POST /api/notes`, `PATCH/DELETE /api/notes/[id]`, `GET/DELETE /api/security/keys*`):
1. Validates presence and format of `x-br-key-id`, `x-br-timestamp`, `x-br-nonce`, `x-br-body-sha256`, `x-br-signature`.
2. Checks `Math.abs(Date.now() - Number(timestamp)) <= 300_000` (5-minute replay window).
3. Verifies `SHA-256(rawBodyText) === x-br-body-sha256`.
4. Atomically inserts into `signature_nonces` (`ON CONFLICT DO NOTHING`) inside Drizzle—rejects replay (`401 SIGNATURE_REPLAY`) if already present.
5. Looks up active key in `workspace_signing_keys` matching `(id = keyId, workspaceId = ctx.workspace.id, actorScope = ctx.actorScope)`. Returns `401 SIGNING_KEY_REVOKED` if revoked, or `401 SIGNING_KEY_UNKNOWN` if missing.
6. Verifies IEEE P1363 ECDSA P-256 signature using Node `crypto.verify('sha256', canonicalBytes, { key: spkiKeyObj, dsaEncoding: 'ieee-p1363' }, sigBytes)`.
7. Updates `last_used_at` (and returns verified context `{ ctx, keyId }`).

**Key Management Endpoints (`src/app/api/security/keys/route.ts`, `[id]/route.ts`) + UI Indicator:**
- `GET /api/security/keys`: (ECDSA-verified) lists enrolled keys/devices for the current workspace.
- `POST /api/security/keys`: enrolls a new browser ECDSA P-256 public key (requires Clerk/Demo session + Origin check + `key_enroll` rate limit + optional Proof-of-Possession signature inside the body confirming the caller actually holds the matching private key!).
- `DELETE /api/security/keys/[id]`: (ECDSA-verified) marks an enrolled device key as `revoked`.
- Minimal subtle workspace status pill / modal trigger in header/dashboard security card showing active verified key fingerprint & device list so judges/users can inspect and test key verification or revocation directly.

---

### 5. Database Record Integrity Seals (`integrity_sig`) & Migration Strategy
- **Tamper-Detection HMAC Seals (`integrity_sig TEXT`):** Added to `brief_versions`, `project_documents`, and `clarification_links` (and signed on insert/update + demo seeding via HMAC-SHA256 using dedicated `INTEGRITY_SECRET` over canonical serialized record fields).
- **Verification & Enforcement Policy:**
  - `GET/POST /api/q/[token]`: **fails closed (`403`/`404`)** if `integrity_sig` fails verification (or is `NULL` after backfill).
  - Project Room (`brief_versions` & `project_documents`): computes `integrityStatus: 'verified' | 'tampered' | 'unsealed'`, displays a clear warning indicator on tampered/unsealed rows, and **blocks PDF export** on any document whose `integrity_sig` is tampered.
- **Database Migration & Backfill Strategy:** Neon is managed via `npm run db:push` (no runtime `drizzle-kit migrate` runner in `package.json`). Schema updates land in `src/db/schema.ts` and push via `npm run db:push`, paired with an idempotent SQL migration file (`src/db/migrations/0001_security_hardening.sql`) and an idempotent backfill routine signing pre-existing unsealed records.

---

## Decisions Made (Confirmed + Builder Defaults)
1. **Timeout Policy (User Confirmed):** Chat & intake run bounded `withTimeout` + `withRetry`, falling back cleanly to `rules.ts`/copilot fallback if AI fails; `worker_jobs` throws/logs errors, retries on `15s` cooldown after the 1st failure, pushes to the back of the queue (`>=60s` after queued work) on the 2nd+ failure so healthy jobs run first, and keeps `/q/[token]` client submissions atomic (`200`).
2. **Revoked Key Policy (User Confirmed):** Revoking a key records `revoked_session_id` & `revoked_at` and rejects re-enrollment until the same account creates a fresh Clerk session (`session.createdAt > revokedAt`) or new Demo Sandbox session.
3. **CSP & `cacheComponents` (User Confirmed):** Keep `cacheComponents: true` + `partialPrefetching: true` enabled for Partial Prerendering and enforce strict static CSP headers in `next.config.ts`.
4. **Migration & Integrity Enforcement (Default Applied):** Use `npm run db:push` + idempotent `0001_security_hardening.sql` + backfill script; fail closed on tampered `/q/[token]` links and block tampered PDF exports with a clear UI warning.

---

## Files Touched (Implementation Scope Overview)
- **Database Schema & Migration:** `src/db/schema.ts`, new Drizzle SQL migration in `src/db/migrations/`
- **Security Library (`src/lib/security/`):** `rate-limit.ts`, `resilience.ts`, `request-guard.ts`, `integrity.ts`, `verify-signature.ts`, `browser-signer.ts`, `signed-fetch.ts`
- **Core App Hardening:** `next.config.ts`, `src/proxy.ts`, `src/lib/demo-cookie.ts`, `src/lib/workspace.ts`, `src/lib/worker-queue.ts`, `src/lib/worker-runner.ts`, `src/lib/analyzer/*`, `src/lib/projects/create-project.ts`
- **API Routes:** `/api/health`, `/api/demo/*`, `/api/workspace`, `/api/projects*`, `/api/tasks*`, `/api/notes*`, `/api/q/[token]`, `/api/workers/process`, new `/api/security/keys*`
- **Client Integration:** Migrate existing `fetch()` calls in `DashboardOverview.tsx`, `NewProjectModal.tsx`, `ProjectRoom.tsx`, `ProjectsDirectory.tsx`, `TasksWorkspace.tsx`, `DemoBannerActions.tsx` to `signedFetch`, plus add a clean Security Key status/management trigger on the Dashboard / Header.
