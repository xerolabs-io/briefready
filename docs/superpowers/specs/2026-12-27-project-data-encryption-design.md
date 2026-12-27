# Project Pipeline Data Encryption at Rest Design

**Date:** 2026-12-27  
**Scope:** Application-layer `AES-256-GCM` encryption at rest for all confidential client, brief, Q&A, AI chat, and document fields across BriefReady's **7 project pipeline tables** in Neon PostgreSQL.

---

## 1. Intent & Why

BriefReady stores sensitive client communications (pasted emails/WhatsApp threads, extracted requirements, verbatim quotes, clarification questions/answers, AI copilot conversations, and scope agreements) in Neon PostgreSQL. Until now, those columns have been stored in plaintext (`text` and `jsonb`), relying only on TLS in transit, Neon disk encryption at rest, and `integrity_sig` HMAC seals (which detect tampering but do not hide contents).

Adding **authenticated application-layer encryption (`AES-256-GCM`)** before records hit Neon ensures anyone inspecting database tables, SQL dumps, or read replicas directly sees opaque ciphertext instead of readable client IP, NDAs, budgets, or conversations.

---

## 2. Goals, Scope & Non-Goals

### Goals
- Encrypt every sensitive text and JSON field across the **7 project pipeline tables**:
  1. **`projects`**: `title`, `clientName`, `rawMessage`, `summary`, `deadlineText`, `budgetText`
  2. **`brief_items`**: `label`, `value`, `verbatimQuote`
  3. **`brief_versions`**: `snapshotJson`, `diffJson`
  4. **`clarification_links`**: `introMessage`, `clientNote`
  5. **`clarification_questions`**: `questionText`, `whyItMatters`, `answerText`
  6. **`project_messages`**: `content`, `metadataJson`
  7. **`project_documents`**: `title`, `subtitle`, `sectionsJson`, `disclaimer`
- Preserve all existing application capabilities seamlessly:
  - Public no-login `/q/[token]` client clarification portals
  - Unattended background resolution workers (`worker_jobs`: `resolve_client_reply`, `analyze_brief`)
  - Hybrid AI analysis / copilot chat context
  - In-memory workspace project search (`GET /api/projects?q=...`) and Dashboard activity/reply previews
  - HMAC-SHA256 `integrity_sig` tamper verification (`verified` / `tampered` / `unsealed`)
- Bind ciphertext via `AES-256-GCM` Additional Authenticated Data (AAD) so encrypted payloads cannot be silently moved between columns, rows, or parent projects/links.
- Provide an idempotent backfill utility (`backfillProjectEncryption`) for any existing plaintext rows in Neon.

### Non-Goals & Anti-Goals
- **Out of scope tables (per sprint boundary):** `tasks`, `workspace_notes`, `activity_events`, `workspaces`, `worker_jobs`, `rate_limit_buckets`, `workspace_signing_keys`, `signature_nonces`. Note: helper strings concatenated into `activity_events.title`/`detail` (e.g., `"${clientName} replied to Round 1"`) remain unencrypted inside `activity_events` unless normalized explicitly; the confidential text fields on the 7 project pipeline tables stay encrypted.
- **No hashing of readable content:** Client messages and AI chats cannot use one-way hashing because they must be decrypted to display, search, diff, and pass into LLM prompts.
- **No schema column-type breakage:** Existing `text` and `jsonb` columns keep their Postgres column types so migration risk is near zero and legacy rows remain decodable during rollout until backfilled.
- **Strict key isolation:** `DATA_ENCRYPTION_KEY` must never reuse or fall back to `INTEGRITY_SECRET`, `DEMO_SESSION_SECRET`, or `CLERK_SECRET_KEY`.

---

## 3. Approaches Considered

| Approach | How It Works | Trade-offs | Outcome |
| :--- | :--- | :--- | :--- |
| **Approach 1: Server-Side `AES-256-GCM` (`DATA_ENCRYPTION_KEY`)** | Server encrypts/decrypts project pipeline columns with unique 96-bit random IVs and row/column AAD using a dedicated 32-byte server master key (`DATA_ENCRYPTION_KEY`). | Next.js runtime still holds the key to serve AI workers and no-login `/q/[token]`; completely protects raw DB/Neon dumps/backups and supports multi-device Clerk seamlessly. | **Selected** |
| **Approach 2: Browser Zero-Knowledge E2EE** | Encrypts/decrypts exclusively in the user's browser with an IndexedDB/passphrase key. | Breaks unattended `worker_jobs`, breaks `/q/[token]` links without URL key fragments, and locks users out across devices without passphrase recovery. | Rejected |

---

## 4. Cryptographic Specification (`src/lib/security/project-crypto.ts`)

### 4.1 Key Material & Derivation
- Dedicated environment variable: `DATA_ENCRYPTION_KEY` (minimum 32 characters / 32 decoded bytes; recommended `openssl rand -hex 32` or 32-byte base64).
- **Production fail-closed:** In `NODE_ENV === 'production'`, missing or under-length (< 32 bytes decoded/raw) `DATA_ENCRYPTION_KEY` throws immediately.
- **Local dev fallback:** In non-production (`NODE_ENV !== 'production'`), if `DATA_ENCRYPTION_KEY` is unset, a deterministic dev-only constant allows tests and `next dev` to run out of the box.
- **Key derivation:** Accept hex (64 chars -> 32 bytes), base64 (decodes to 32 bytes), or UTF-8 string (>= 32 bytes), then derive a canonical 256-bit `AES-256-GCM` key via Node `crypto.hkdfSync('sha256', ikm, 'briefready:project-crypto:v1', 'aes-256-gcm-project-data', 32)` (cached per key string cleanly).

### 4.2 Wire Formats (Zero Column-Type Migration)
- **String (`text`) columns:**
  - Encrypted format: `"enc:v1:<iv_b64url>:<authTag_b64url>:<ciphertext_b64url>"`
  - Empty/null nullable strings: `null` stays `null` (not encrypted). Non-null strings (`""`, deadlines, names, quotes, messages, etc.) encrypt to `'enc:v1:...'`.
  - Random 12-byte (`96-bit`) IV generated per encryption call via `crypto.randomBytes(12)`.
  - Legacy handling on read: strings *not* beginning with `"enc:v1:"` are treated as unencrypted legacy plaintext and returned directly (enabling safe zero-downtime rollout + `backfillProjectEncryption()`). Any string starting with `"enc:v1:"` MUST decrypt and pass GCM tag verification cleanly or throw `ProjectCryptoError` (`code = 'PROJECT_DECRYPTION_FAILED'`).
- **JSON (`jsonb`) columns (`snapshotJson`, `diffJson`, `metadataJson`, `sectionsJson`):**
  - Encrypted format stored inside `jsonb`:
    ```json
    { "__br_enc": "v1", "v": "enc:v1:<iv>:<tag>:<ciphertext>" }
    ```
  - Nullable JSON columns (`diffJson`, `metadataJson`): `null` stays `null`.
  - Legacy handling on read: JSON objects without `"__br_enc": "v1"` are treated as unencrypted legacy JSON objects and returned directly. Objects matching `{ __br_enc: 'v1', v }` must contain a valid `"enc:v1:..."` string and verify cleanly or throw.

### 4.3 Context-Bound Additional Authenticated Data (AAD)
Every encrypted field binds row identity context into the GCM authentication tag:
```text
briefready:aad:v1|<tableName>|<columnName>|<rowId>|<scopeId>
```
Where `scopeId` is always directly present on the queried row without requiring joins:
- `projects`: `scopeId = row.workspaceId` (`rowId = row.id`)
- `brief_items`, `brief_versions`, `clarification_links`, `project_messages`, `project_documents`: `scopeId = row.projectId` (`rowId = row.id`)
- `clarification_questions`: `scopeId = row.linkId` (`rowId = row.id`)

Moving ciphertext across rows, columns, tables, or parent projects/links invalidates the 128-bit GCM auth tag and throws cleanly.

### 4.4 Interaction with `integrity_sig` (HMAC Seals)
- `signBriefVersion`, `signProjectDocument`, and `signClarificationLink` ALWAYS sign the **canonical plaintext** payload **before** encrypting columns, and `verifyBriefVersion`, `verifyProjectDocument`, `verifyClarificationLink` ALWAYS verify against **decrypted plaintext**.
- Result: integrity seals remain independent of randomized encryption IVs and survive re-encryption/backfill without invalidating `verified` status.

---

## 5. Application Integration Boundaries (Cohesive Codec Helpers)

To prevent missed fields or double-encryption across routes, Server Components, and workers, expose typed row-level encode/decode helpers in `src/lib/security/project-crypto.ts` (never manually encrypting individual columns inline at callers):

- `encryptProjectFields(rowId, workspaceId, fields)` / `decryptProjectRow(row)`
- `encryptBriefItemFields(rowId, projectId, fields)` / `decryptBriefItemRow(row)`
- `encryptBriefVersionFields(rowId, projectId, fields)` / `decryptBriefVersionRow(row)`
- `encryptClarificationLinkFields(rowId, projectId, fields)` / `decryptClarificationLinkRow(row)`
- `encryptClarificationQuestionFields(rowId, linkId, fields)` / `decryptClarificationQuestionRow(row)`
- `encryptProjectMessageFields(rowId, projectId, fields)` / `decryptProjectMessageRow(row)`
- `encryptProjectDocumentFields(rowId, projectId, fields)` / `decryptProjectDocumentRow(row)`

*(Encoders expect plaintext domain objects and throw `ProjectCryptoError` if passed an already-encrypted `'enc:v1:'` or `{ __br_enc: 'v1' }` value so accidental double-encryption fails loudly during testing rather than silently stacking envelopes. Partial update helpers encrypt only the supplied columns.)*

### Exact Read & Write Touchpoints Covered
1. **Creation & Seeding:**
   - `src/lib/projects/create-project.ts` (encrypts `projects`, `briefItems`, `briefVersions`, `clarificationLinks`, `clarificationQuestions`, `projectMessages`; computes `integrity_sig` from plaintext first)
   - `src/lib/seed-demo.ts` (encrypts seeded demo records across all 7 tables)
2. **Workspace & Project APIs:**
   - `GET /api/projects` & `POST /api/projects` (`src/app/api/projects/route.ts`) — decrypt before in-memory `?q=` search & response serialization
   - `POST /api/projects/batch` (`src/app/api/projects/batch/route.ts`) — inherits via `createAnalyzedProject`
   - `GET` & `PATCH /api/projects/[id]` (`src/app/api/projects/[id]/route.ts`) — decrypt on load, decrypt before AI re-analysis/diffing, encrypt before updates & inserts
   - `POST /api/projects/[id]/chat` (`src/app/api/projects/[id]/chat/route.ts`) — decrypt project/items/links/questions/messages before AI Copilot context; encrypt user & assistant `projectMessages`, draft `clarificationLinks`/`clarificationQuestions`, and saved `projectDocuments` before persisting
   - `GET` & `POST /api/tasks`, `PATCH /api/tasks/[id]`, `GET` & `POST /api/notes`, `PATCH /api/notes/[id]` — decrypt `projects.title` / `projects.clientName` wherever selected for UI serialization or activity formatting
3. **Server Components (SSR Pages):**
   - `src/app/dashboard/page.tsx` — decrypts `projects`, `briefItems`, `clarificationLinks`, `clarificationQuestions` before props & activity text fallback formatting
   - `src/app/projects/page.tsx` — decrypts `projects`, `briefItems`
   - `src/app/projects/[id]/page.tsx` — decrypts all 7 tables cleanly BEFORE running `annotateVersionIntegrity` and `annotateDocumentIntegrity`
   - `src/app/tasks/page.tsx` — decrypts `projects` (`title`, `clientName`)
4. **Public Client Portal & Workers:**
   - `src/lib/clarification/load-link.ts` — decrypts `projects` (`title`, `summary`, `clientName`), `clarificationLinks` (`introMessage`, `clientNote`), and `clarificationQuestions` (`questionText`, `whyItMatters`, `answerText`) BEFORE running `isPublicLinkSealValid`
   - `src/app/api/q/[token]/route.ts` — decrypts `introMessage` (for `isPublicLinkSealValid`) and `clientName` (for activity event title), encrypts submitted `clientNote` + `answerText` before saving
   - `src/lib/worker-runner.ts` (`executeResolveClientReplyJob`, `executeAnalyzeBriefJob`) — decrypts project, items, questions, tasks-linked fields, and messages before AI resolution/analysis, and encrypts newly written/updated items, project fields, `briefVersions`, and `projectMessages`
5. **Backfill Utility (`src/lib/security/backfill-encryption.ts`):**
   - Idempotently walks all 7 tables and processes rows containing legacy plaintext (skipping columns already matching `'enc:v1:...'` or `{ __br_enc: 'v1' }`).
   - For sealed tables (`brief_versions`, `project_documents`, `clarification_links`), while plaintext is in memory:
     - `integrity_sig IS NULL`: computes and stores a valid `integrity_sig` alongside the encrypted fields.
     - `integrity_sig` is `'verified'`: encrypts fields and keeps `integrity_sig` unchanged.
     - `integrity_sig` is `'tampered'`: **encrypts the confidential fields while preserving the failing `integrity_sig` intact (never re-signing)**, logs a warning, and returns those `{ table, id }` entries under `tamperedRecords` in the backfill summary so plaintext is eliminated at rest while UI/portal `'tampered'` blocks remain active.

---

## 6. Operational Scope & Deferred Decisions
- **Single-key v1 scope (no live rotation yet):** Uses one active `DATA_ENCRYPTION_KEY` (`"enc:v1:..."` / `{ "__br_enc": "v1", "v": ... }`). Multi-key decryption fallback (`DATA_ENCRYPTION_KEY_PREVIOUS`) and a re-encryption rotation mode are explicitly deferred to a future pass if key rotation is needed.
- **Calls settled during builder review:**
  - *Single key vs. rotation:* Single active `DATA_ENCRYPTION_KEY` in v1 (approved by user).
  - *Backfill on tampered legacy rows:* Encrypt fields while keeping failing `integrity_sig` untouched and report `tamperedRecords` (approved by user).
  - *Double-encryption guard:* Throw loudly in encoders if an already-encrypted `'enc:v1:'` value is passed rather than silently re-wrapping it (settled to catch call-site bugs in tests).
- **`integrity_sig` safety during `q/[token]`:** Because `POST /api/q/[token]` checks `introMessage` against `integrity_sig`, `introMessage` MUST be decrypted before calling `isPublicLinkSealValid`.
- **Search behavior:** `GET /api/projects?q=...` already filters in JS after loading `projects` for the workspace, so searching by title, client name, or pasted brief text continues working after encryption.
- **What stays out to the builder (in Implementation Plan):** Exact TypeScript Drizzle `$type` / envelope union ergonomic helpers, batch size for `backfillProjectEncryption`, `.env` dev setup for `DATA_ENCRYPTION_KEY`, `README.md` update, and full offline + live-server verification tests.
