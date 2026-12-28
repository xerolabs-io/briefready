# Manual Client Reply Paste → AI Diff Worker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable freelancers to paste off-platform client replies (from Brief Review or any unanswered question batch in Questions & Client Links) into `PATCH /api/projects/[id]?action=pasted_reply` and automatically run the encrypted `resolve_client_reply` diff worker, updating brief items, tasks, clarity status, `answerText`, risk/priority, and HMAC-signed `briefVersions` (`sourceType: 'pasted_reply'`).

**Architecture:** Encrypt `pastedReplyText` inside `worker_jobs.payload` using `project-crypto.ts` AAD binding, add a `pasted_reply` resolution mode + partial-reply `'not_addressed'` evaluation + `extractedAnswer` support to `resolveClientReply`, extend `executeResolveClientReplyJob` in `worker-runner.ts` so `linkId` is optional for `pasted_reply`, wire `?action=pasted_reply` in `PATCH /api/projects/[id]`, and surface one shared `PasteClientReplyModal` from both `ProjectBriefTab` and `ProjectQuestionsTab`.

**Tech Stack:** Next.js 16, React 19, TypeScript, Drizzle ORM + Neon Postgres, AES-256-GCM (`node:crypto`), Zod, Tailwind CSS v4 (`--t-*` tokens), Node `--import tsx --test`.

**Spec:** [2026-12-28-pasted-reply-diff-worker-design.md](file:///d:/Projects/briefready/docs/superpowers/specs/2026-12-28-pasted-reply-diff-worker-design.md)

## Global Constraints

- **No new URL route folder:** Dispatch through `PATCH /api/projects/[id]?action=pasted_reply` inside `src/app/api/projects/[id]/route.ts` using `rateLimitPool: 'ai_intake'` and ECDSA request signing (`signedFetch`).
- **Encryption at rest:** `pastedReplyText` stored inside `worker_jobs.payload` and `project_messages` MUST be AES-256-GCM encrypted before database insertion.
- **Anti-assumption & lock guarantees:** Vague non-answers (`"ASAP"`, `"TBD"`) must stay `'unclear'` (never promoted to `'confirmed'`), and items with `isLockedByFreelancer: true` must never be overwritten.
- **Safe link states:** Unmentioned questions in a partial pasted reply remain `'pending'` (`'not_addressed'`), addressed questions populate encrypted `answerText` + `answeredAt`, and `markLinkSubmitted: true` only transitions `status === 'active'` links (`draft` links never become publicly accessible on `/q/[token]`).
- **Preserve `project.rawMessage`:** Never overwrite original client message text/offsets; record pasted replies as encrypted timeline messages + `sourceType: 'pasted_reply'` brief versions.

## Review Focus

1. **Wrong `jobId` or `projectId` AAD on encrypted `worker_jobs.payload`:** `decryptWorkerJobPayload` must fail closed if ciphertext was swapped across projects or job IDs (`tests/pasted-reply-resolver.test.ts`).
2. **Partial pasted reply against 3 open batch questions:** Answering Q1 (`"Feb 20, 2027"`) while ignoring Q2 & Q3 must confirm Q1 with non-empty `extractedAnswer` while keeping Q2 & Q3 `'not_addressed'` instead of penalizing `answerText: ''` via `isVagueClientAnswer('')` (`tests/pasted-reply-resolver.test.ts`).
3. **Vague off-platform reply (`"Lets do it ASAP, budget flexible"`):** Must NOT confirm timeline or budget brief items (`tests/pasted-reply-resolver.test.ts`).
4. **Locked brief items:** If `deadline` or `budget` has `isLockedByFreelancer: true`, `worker-runner.ts` skips updating that item even if the pasted reply states a conflicting date/amount.
5. **`markLinkSubmitted` on non-active rounds (`draft` / `submitted` / `expired`):** UI hides closing toggle unless `targetLink.status === 'active'` and API conditionally updates only `status = 'active'` rows.

---

### Task 1: Worker Payload Encryption & `resolveClientReply` Pasted-Reply Mode

**Files:**
- Modify: `src/lib/security/project-crypto.ts` (append `encryptWorkerJobPayload` & `decryptWorkerJobPayload`)
- Modify: `src/lib/analyzer/resolve-reply.ts`
- Test: `tests/pasted-reply-resolver.test.ts`

**Interfaces:**
- `encryptWorkerJobPayload(jobId: string, projectId: string, payload: Record<string, unknown>): Record<string, unknown>`
- `decryptWorkerJobPayload(jobId: string, projectId: string, payload: Record<string, unknown>): Record<string, unknown>`
- `ReplyResolutionContext` gains optional `mode?: 'client_link_reply' | 'pasted_reply'`
- `ResolvedReplyOutput['questionEvaluations']` elements gain `'not_addressed'` clarity option and optional `extractedAnswer?: string | null`

- [ ] **Step 1: Write failing tests in `tests/pasted-reply-resolver.test.ts`**

Test worker payload encryption/decryption (round-trip + tampered AAD rejection + legacy plaintext fallback) and `resolveClientReply` in `'pasted_reply'` mode (clear standalone reply updating deadline/budget & tasks, partial batch reply keeping unmentioned open questions `'not_addressed'`, vague `"ASAP"` staying `'unclear'`).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test tests/pasted-reply-resolver.test.ts`  
Expected: FAIL (`encryptWorkerJobPayload` missing & `resolveClientReply` doesn't scan `clientNote` in `pasted_reply` mode).

- [ ] **Step 3: Implement `worker_jobs` payload encryption & `pasted_reply` resolution in `project-crypto.ts` and `resolve-reply.ts`**

- Encrypt `{ ...payload }` via `encryptJsonField` / `decryptJsonField` (`buildFieldAad('worker_jobs', 'payload', jobId, projectId)`) or wrap cleanly inside `encryptWorkerJobPayload` / `decryptWorkerJobPayload`.
- Extend `resolve-reply.ts` AI prompt, AI post-validator, and `buildDeterministicResolution` cleanly for `mode === 'pasted_reply'`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --import tsx --test tests/pasted-reply-resolver.test.ts`  
Expected: PASS.

---

### Task 2: Extend `worker-runner.ts` (`executeResolveClientReplyJob`) for Pasted Replies

**Files:**
- Modify: `src/lib/worker-runner.ts:40-500`

- [ ] **Step 1: Decrypt `job.payload` and allow `linkId: null` on `pasted_reply` jobs**

Read `isPastedReply = decryptedPayload.sourceType === 'pasted_reply'`, load optional `clarificationLinks` + `clarificationQuestions` only when `job.linkId` is present, and pass `mode: isPastedReply ? 'pasted_reply' : 'client_link_reply'` + `clientNote: isPastedReply ? decryptedPayload.pastedReplyText : link?.clientNote`.

- [ ] **Step 2: Persist `answerText`/`answeredAt` on addressed questions & set `sourceType: 'pasted_reply'` on `briefVersions`**

Skip `answerClarity === 'not_addressed'`; when `isPastedReply && ev.extractedAnswer`, encrypt & update `clarificationQuestions.answerText` + `answeredAt = now`. Seal `briefVersions` with `sourceType: isPastedReply ? 'pasted_reply' : 'client_link_reply'` (`signBriefVersion` + `encryptBriefVersionFields`) and record `version_updated` + `client_reply_summary`.

---

### Task 3: Add `PATCH /api/projects/[id]?action=pasted_reply` Endpoint

**Files:**
- Modify: `src/app/api/projects/[id]/route.ts`

- [ ] **Step 1: Route `?action=pasted_reply` cleanly inside `PATCH` with `ai_intake` rate limit**

Validate `{ replyText, channel, targetLinkId, markLinkSubmitted }` with Zod, verify project + optional `targetLinkId` ownership, encrypt & store `intake_note` message + `client_replied` activity + encrypted `worker_jobs` row (`id: preallocatedJobId`, `jobType: 'resolve_client_reply'`) in one transaction, optionally transition ONLY `status === 'active'` link when `markLinkSubmitted === true`, call `processClaimedWorkerJobById`, and return `{ ...loadScopedProjectDetail(...), workerStatus }`.

- [ ] **Step 2: Run typecheck**

Run: `npx tsc --noEmit`  
Expected: 0 TypeScript errors.

---

### Task 4: Build `PasteClientReplyModal`, Integrate Brief Review & Questions Tabs, and Verify

**Files:**
- Create: `src/components/project/PasteClientReplyModal.tsx`
- Modify: `src/components/project/ProjectBriefTab.tsx`
- Modify: `src/components/project/ProjectQuestionsTab.tsx`
- Modify: `src/components/project/ProjectRoom.tsx`

- [ ] **Step 1: Create `PasteClientReplyModal.tsx`**

Portal dialog matching `DeleteProjectModal` / `NewProjectModal` (`z-[100]`, blur backdrop, `Escape` / outside dismiss), channel selector (`Email`, `WhatsApp`, `Slack`, `Other`), optional targeted batch context + `"Mark Round N link as answered & close it"` toggle when `targetLink?.status === 'active'`, multiline textarea + quick-fill sample pill, and loading indicator.

- [ ] **Step 2: Update `ProjectBriefTab.tsx`, `ProjectQuestionsTab.tsx`, and `ProjectRoom.tsx`**

- `ProjectBriefTab`: Add **"Paste Client Reply"** CTA in Original Client Message footer + render pasted reply audit snippets cleanly if `intake_note` pasted replies exist in `messages`.
- `ProjectQuestionsTab`: Show **"Paste Reply"** action on any round that still has unanswered/unclear questions (`draft`, `active`, or `answerClarity !== 'confirmed'`).
- `ProjectRoom`: Wire state + `signedFetch('/api/projects/' + project.id + '?action=pasted_reply', { method: 'PATCH', ... })`, call `applyServerDetail(data)` + `markWorkspaceMutated()`, and show feedback banner for completed vs retry-queued jobs.

- [ ] **Step 3: Full Verification**

Run:
1. `node --import tsx --test tests/*.test.ts`
2. `npx next typegen && npx tsc --noEmit`
3. `npm run lint`
4. `npm run build`
Expected: All tests pass, 0 type errors, 0 lint errors, clean production build.
