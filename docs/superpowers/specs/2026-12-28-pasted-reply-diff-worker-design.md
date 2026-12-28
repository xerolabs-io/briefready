# Manual Client Reply Paste → AI Diff Worker Design

**Date:** 2026-12-28  
**Project:** BriefReady  
**Status:** Ready for Approval — Builder Check Resolved

---

## 1. Intent & Why

Currently, BriefReady's automated AI brief resolution (`resolve_client_reply` in `src/lib/worker-runner.ts`) only runs when a client opens and submits the hosted clarification form `/q/[token]` (`POST /api/q/[token]`). In real freelance workflows, clients frequently reply directly in email threads, WhatsApp, or Slack instead of clicking the link. Although `brief_versions` (`sourceType: 'pasted_reply'`) and `ProjectBriefTab.tsx` (`Follow-up added`) already anticipate pasted replies in the data model and UI, there is no endpoint, encrypted worker payload, resolution mode, or UI control to ingest a manually pasted client reply through the automated AI diff worker.

This design closes that gap end-to-end while keeping the existing `/api/projects/[id]` route structure (`PATCH /api/projects/[id]?action=pasted_reply`) cleanly intact and reusing the existing `worker_jobs` + `resolveClientReply` + HMAC sealing + AES-256-GCM encryption infrastructure.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Direct Paste Trigger from Two Contextual Places in a Project Room:**
  1. **Brief Review (`ProjectBriefTab.tsx`):** A **"Paste Client Reply"** button/action right alongside the Original Client Message / Brief Overview so the freelancer can paste any off-platform client follow-up message directly (even if no clarification round exists).
  2. **Questions & Client Links (`ProjectQuestionsTab.tsx`):** On any clarification batch (`draft` or `active` round) that still has **unanswered questions**, a **"Paste Reply for Batch"** button right beside the round controls (`Copy Pre-Written Message + Link`), pre-targeting that unanswered question batch so the AI evaluates those open questions against the pasted message.
- **Same Existing Route via Query Parameter:**
  - Trigger mutations through `PATCH /api/projects/[id]?action=pasted_reply` inside `src/app/api/projects/[id]/route.ts` (avoiding a separate `/api/projects/[id]/pasted-reply` route directory), authenticated/signed via `requireSecuredWorkspaceRequest(..., { rateLimitPool: 'ai_intake' })`.
- **Full Automated AI Diff Worker Pipeline (`sourceType: 'pasted_reply'`):**
  - Enqueues a durable `resolve_client_reply` job in `worker_jobs` with `pastedReplyText` **AES-256-GCM encrypted** inside `worker_jobs.payload` (`encryptWorkerJobPayload` / `decryptWorkerJobPayload`).
  - Runs `processClaimedWorkerJobById` immediately for responsive feedback while preserving Postgres retry/cooldown recovery (`pending_retry` / `/api/workers/process`) if an LLM provider times out.
  - Updates unlocked `briefItems` (verified strictly against quotes inside the pasted reply), adds newly mentioned items, unblocks `blocked_waiting_on_client` tasks, recalculates `priorityScore` / `riskLevel` / `triageStatus`, inserts a new HMAC-signed `briefVersions` row (`sourceType: 'pasted_reply'`) with `flippedToConfirmed` / `changed` / `added` diff, logs `client_replied` & `version_updated` activity events, and saves both the encrypted pasted reply (`role: 'freelancer'`, `messageKind: 'intake_note'`) and the AI digest (`role: 'assistant'`, `messageKind: 'client_reply_summary'`) in `projectMessages`.
- **Optional Link Closing When Targeting an Active Unanswered Batch:**
  - Any round with open/unanswered questions (`draft`, `active`, or `submitted`/`expired` rounds that still have questions with `answerClarity !== 'confirmed'`) exposes the **"Paste Reply"** action in `ProjectQuestionsTab.tsx`.
  - However, the option to close the `/q/[token]` portal link (`markLinkSubmitted: true`) is **only permitted and displayed when `targetLink.status === 'active'`** (never transitioning unapproved `'draft'` rounds into public `/q/[token]` links, and never overwriting a prior `/q/` `'submitted'` `clientNote`).
- **Question Answer Extraction & Partial Reply Handling:**
  - When targeting a question batch on `pasted_reply`, the resolver distinguishes `'confirmed'`, `'still_unclear'`, and `'not_addressed'` (omitted / not mentioned in a partial reply):
    - Addressed questions update `clarification_questions.answerClarity` and encrypt/save `extractedAnswer` into `clarification_questions.answerText` + `answeredAt` so the Project UI never displays `"Confirmed"` alongside `"No reply submitted yet."`.
    - Unaddressed questions (`'not_addressed'`) leave `answerClarity: 'pending'` and `answerText` unchanged so pending questions stay accurately marked `"Awaiting reply"`.
- **Offline / Fallback Deterministic Resolver Parity:**
  - Upgrade `resolveClientReply` & `buildDeterministicResolution` in `src/lib/analyzer/resolve-reply.ts` so `mode: 'pasted_reply'` properly parses concrete dates, timelines, and budgets directly from `clientNote` (`pastedReplyText`) instead of requiring populated per-question `answerText` strings.

### Non-Goals
- Automatic Gmail/Slack IMAP/webhook polling (remains explicit manual paste).
- Overwriting `project.rawMessage` (original verbatim quote character offsets `[quoteStart, quoteEnd]` stay intact).
- Creating a new API folder route (`/api/projects/[id]/pasted-reply`).

### Anti-Goals
- Never store raw plaintext pasted client emails/messages inside unencrypted `worker_jobs.payload` rows.
- Never promote vague non-answers (`"ASAP"`, `"TBD"`, `"whatever works"`) pasted by a client to `'confirmed'`.
- Never overwrite brief items locked by the freelancer (`isLockedByFreelancer: true`).

---

## 3. Architectural Constraints

- **Encryption & Integrity:**
  - `worker_jobs.payload` for `pasted_reply` jobs MUST encrypt `pastedReplyText` using `project-crypto.ts` (AAD bound to `worker_jobs` + `jobId` + `projectId`) before DB insert and decrypt inside `worker-runner.ts` before invoking `resolveClientReply`.
  - `briefVersions` rows with `sourceType: 'pasted_reply'` MUST be signed with `signBriefVersion` and encrypted with `encryptBriefVersionFields`.
  - Check constraints in `src/db/schema.ts` ALREADY allow `briefVersions.sourceType = 'pasted_reply'`, `projectMessages.messageKind = 'intake_note' | 'client_reply_summary'`, and `workerJobs.jobType = 'resolve_client_reply'` — **zero SQL schema migration required**.
- **ECDSA Signing & Rate Limiting:**
  - Client calls MUST use `signedFetch(\`/api/projects/\${project.id}?action=pasted_reply\`, { method: 'PATCH', ... })`.
  - When `action === 'pasted_reply'`, `PATCH /api/projects/[id]` uses `rateLimitPool: 'ai_intake'` (15 tokens / 15s refill) instead of `workspace_write`.

---

## 4. Detailed System Design

### 4.1 Worker Payload Encryption (`src/lib/security/project-crypto.ts`)
- Add `encryptWorkerJobPayload(jobId: string, projectId: string, payload: Record<string, unknown>)` and `decryptWorkerJobPayload(jobId: string, projectId: string, payload: Record<string, unknown>)`:
  - Uses existing `encryptJsonValue` / `decryptJsonValue` (`AAD: briefready:aad:v1:worker_jobs:${jobId}:${projectId}:payload`) when wrapping/reading `pastedReplyText`, falling back gracefully to legacy plaintext if unencrypted test payloads are encountered.

### 4.2 API Handler (`src/app/api/projects/[id]/route.ts`)
- Dispatch in `PATCH` when `request.nextUrl.searchParams.get('action') === 'pasted_reply'`:
  - Guard with `requireSecuredWorkspaceRequest(request, { rateLimitPool: 'ai_intake', readJsonBody: true, maxBodyBytes: 32 * 1024 })`.
  - Validate body via Zod (`pastedReplyInputSchema`):
    - `replyText`: trimmed non-empty string (`5..8000` chars)
    - `channel`: `z.enum(['email', 'whatsapp', 'slack', 'other']).default('email')`
    - `targetLinkId`: `z.string().uuid().nullable().optional()`
    - `markLinkSubmitted`: `z.boolean().optional().default(false)`
  - Verify project belongs to workspace (`404` if missing), and if `targetLinkId` is supplied verify that `clarificationLinks` row belongs to `project.id`.
  - Pre-allocate `jobId = newId()`, encrypt `{ sourceType: 'pasted_reply', channel, targetLinkId, markLinkSubmitted, pastedReplyText: replyText }` via `encryptWorkerJobPayload(jobId, project.id, ...)`.
  - Inside a single DB transaction (`db.transaction`):
    1. Insert encrypted `projectMessages` entry (`role: 'freelancer'`, `messageKind: 'intake_note'`, `content: replyText`, `metadataJson: { sourceType: 'pasted_reply', channel, targetLinkId }`).
    2. If `targetLinkId && markLinkSubmitted`, transition only an **`active`** `clarificationLinks` row (`and(eq(id, targetLinkId), eq(status, 'active'))`) to `status: 'submitted'`, encrypted `clientNote: replyText`, `submittedAt: now` (updating nothing if the link is `'draft'`, `'submitted'`, or `'expired'`, keeping unapproved drafts non-public on `/q/[token]` and preserving earlier portal submissions).
    3. Insert `activityEvents` (`eventType: 'client_replied'`, title `"Pasted ${clientName}'s reply (${channel})"`).
    4. Insert `workerJobs` row directly with pre-allocated `id: jobId` (`jobType: 'resolve_client_reply'`, `linkId: targetLinkId ?? null`, `payload: encryptedPayload`, `status: 'pending'`).
  - Outside transaction, invoke `processClaimedWorkerJobById(jobId, \`pasted-reply-${Date.now()}\`)`.
  - Reload `loadScopedProjectDetail(workspaceId, id)` and return `{ ...detail, workerStatus }` with rate-limit headers (`status 200`).

### 4.3 Resolver & Worker Runner (`src/lib/analyzer/resolve-reply.ts` & `src/lib/worker-runner.ts`)
- Extend `ReplyResolutionContext` with `mode?: 'client_link_reply' | 'pasted_reply'` (default `'client_link_reply'`).
- Extend `resolutionAiSchema.questionEvaluations` with optional `extractedAnswer: z.string().trim().max(400).nullable().optional()` and allow `'not_addressed'` alongside `'confirmed' | 'still_unclear'` in the AI/worker contract (`client_link_reply` continues mapping all submitted questions strictly to `'confirmed' | 'still_unclear'`, whereas `pasted_reply` emits `not_addressed` for unmentioned questions so partial replies stay `'pending'`).
- In `resolveClientReply` (`src/lib/analyzer/resolve-reply.ts`):
  - Adjust prompt instructions & `verifyQuoteInText` cleanly for `mode: 'pasted_reply'` (client reply arrives as free-form message in `clientNote` rather than individual link answers; evaluate any listed `questions` against `clientNote` without rejecting empty `q.answerText` via `isVagueClientAnswer('')`!).
  - When a `pasted_reply` question evaluation returns `confirmed` or `still_unclear`, populate `extractedAnswer` from the AI's verbatim/concise extraction (capped/verified against `clientNote` for `'confirmed'`).
  - In `buildDeterministicResolution`: when `mode === 'pasted_reply'`, scan `ctx.clientNote` directly for concrete timelines/dates (`EXPLICIT_DATE_OR_TIMELINE_PATTERN`), budgets (`EXPLICIT_BUDGET_PATTERN`), unlockable items/tasks, and matching open `questions` (populating `extractedAnswer` when matched, leaving unmatched questions untouched as `'not_addressed'`).
- In `executeResolveClientReplyJob` (`src/lib/worker-runner.ts`):
  - Detect `const isPastedReply = decryptedPayload.sourceType === 'pasted_reply'`.
  - Allow `job.linkId` to be `null` when `isPastedReply === true`; when `job.linkId` is present on `pasted_reply` (batch-targeted paste), still load that round's questions so addressed questions update `answerClarity` and encrypt/save `answerText` + `answeredAt` cleanly, while skipping updates on `'not_addressed'` questions!
  - Use `sourceType = isPastedReply ? 'pasted_reply' : 'client_link_reply'` when creating/signing `briefVersions` and building the `activityEvents` + `projectMessages` (`client_reply_summary`) entries.
  - Only log `version_updated` + `client_reply_summary` inside the worker for `pasted_reply` (since `PATCH ?action=pasted_reply` already logged `client_replied` & `intake_note` atomically).

### 4.4 UI Components (`PasteClientReplyModal.tsx`, `ProjectBriefTab.tsx`, `ProjectQuestionsTab.tsx`, `ProjectRoom.tsx`)
- **`src/components/project/PasteClientReplyModal.tsx`:**
  - Portal modal matching `--t-*` styling (`z-50`, backdrop blur over navbar, `Escape` / outside dismiss).
  - Source channel selector pills (`Email`, `WhatsApp`, `Slack`, `Other`).
  - Optional targeted batch banner when opened from an unanswered batch in `ProjectQuestionsTab` (lists e.g. `"Evaluating against Round 1 (3 unanswered questions)"` + shows `"Mark Round 1 link as answered & close it"` checkbox **only when `targetLink.status === 'active'`**, unchecked by default so open `/q/` links keep working unless toggled).
  - Clean multiline textarea for client reply + inline sample quick-fill pill (useful for rapid testing) + submitting spinner (`"Analyzing Reply & Updating Diff…"`).
  - Surfaces feedback toast/banner if `workerStatus === 'pending_retry'` (queued for retry) vs `completed` (brief version updated cleanly!).
- **`ProjectBriefTab.tsx`:** Adds **"Paste Client Reply"** button at the footer of Original Message card (next to `Ask AI to explain`).
- **`ProjectQuestionsTab.tsx`:** On any round (`status === 'draft' || status === 'active'` or having questions with `answerClarity !== 'confirmed'`), adds **"Paste Reply"** button right alongside round actions (`Copy Pre-Written Message + Link` / draft actions).
- **`ProjectRoom.tsx`:** Owns `pasteModalTargetLink` state, calls `signedFetch(\`/api/projects/\${project.id}?action=pasted_reply\`, { method: 'PATCH', ... })`, updates `applyServerDetail(data)`, displays concise status feedback (e.g. `"Brief updated to v2 from client reply"` or `"Reply saved — AI diff queued for retry"`), and triggers `markWorkspaceMutated()`. Also renders any saved `intake_note` (`pasted_reply`) cleanly in version/reply history or Brief Review!

---

## 5. What's Left to the Builder

- Exact regex heuristics inside `buildDeterministicResolution` for matching pasted reply sentences to deliverables/constraints beyond deadline & budget.
- Exact UI layout polish inside `PasteClientReplyModal` and feedback banner copy inside `ProjectRoom`.
- Unit tests verifying: encrypted `worker_jobs.payload` round-trip, `resolveClientReply` in `pasted_reply` mode (with empty `questions` and with batch `questions` having empty `answerText`, ensuring clear dates/budgets confirm and `"ASAP"` stays `'unclear'`), `PATCH ?action=pasted_reply` schema + worker diff state transitions.
