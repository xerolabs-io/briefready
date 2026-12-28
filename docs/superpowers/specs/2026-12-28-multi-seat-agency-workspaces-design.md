# Multi-Seat Agency Workspaces Design

**Date:** 2026-12-28  
**Project:** BriefReady  
**Status:** Approved Scope — Builder Check Resolved & Ready to Build

---

## 1. Intent & Why

BriefReady workspaces (`workspaces` in `src/db/schema.ts`) are currently strictly single-owner (`clerkUserId` or `demoSessionId`), with no member directory, role-based access control, shareable invite mechanism, workspace switcher, or teammate task/project assignment. Meanwhile, the Studio pricing tier and product roadmap showcase multi-seat agency collaboration (`Owner`, `Admin`, `Member` roles, team invites, and task assignment).

This design upgrades BriefReady workspaces into true multi-seat agency workspaces with zero personal-email/SMTP dependency: workspaces maintain a role-verified `workspace_members` table, generate single-use cryptographic `/invite/[token]` invite links, support seamless active-workspace switching across personal and joined workspaces, enforce RBAC server-side, support teammate assignment on tasks and projects, and pre-seed realistic sample team seats in Demo Mode so judges can test assignment and invite flows immediately.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Membership & Roles (`workspace_members`):**
  - Roles: `'owner' | 'admin' | 'member'`.
  - **Owner:** Full control — manage settings, generate/revoke invite links, promote/demote seats (`admin` <-> `member`), remove non-owner members, delete workspace projects, edit/assign work, and manage workspace billing.
  - **Admin:** Manage workspace capacity/name, generate/revoke invite links (`member` or `admin`), remove `'member'` seats, delete projects, edit/assign work. Cannot change member roles, remove owners, or alter billing plan.
  - **Member:** Create/edit briefs, AI chat, documents, notes, and tasks (including self/team assignment); blocked (`403`) from managing invites/seats, changing roles, updating workspace settings, changing billing plan, or deleting projects.
- **Unrestricted Plan Access for Hackathon / Judge Testing:**
  - Consistent with BriefReady's unrestricted evaluation rule, multi-seat team management & invites are available on all workspaces (including Starter and Demo Mode) with no server-side plan-tier blocks.
- **Shareable Invite Links (`/invite/[token]` & `workspace_invites`):**
  - Owners and Admins generate shareable single-use invite links (`/invite/<token>`) specifying a target role (`'admin'` or `'member'`), optional seat label (`"UI Designer"`, `"Backend Dev"`), and 7-day expiry.
  - Public `GET /api/invite/[token]` reveals only safe invite preview metadata (`workspaceDisplayName`, `role`, `invitedLabel`, `status`, `expiresAt`, `isDemo`) without exposing any projects, briefs, or client data.
  - `POST /api/invite/[token]` requires a signed-in Clerk user (`userId`), rejects `workspace.isDemo === true` invites cleanly (`400`, preview-only), atomically accepts the pending invite inside `db.transaction` (avoiding race double-claims), inserts/reactivates their `workspace_members` row, sets an HMAC-signed active-workspace cookie (`briefready_active_ws`) to the joined agency workspace, and routes straight into `/dashboard`.
- **Workspace Switcher & Context Resolution (`src/lib/workspace.ts`):**
  - `getWorkspaceContext()` resolves all active memberships for `userId` (`availableWorkspaces`), JIT-creating the `'owner'` row on personal workspaces (and backfilling existing personal workspaces seamlessly on access).
  - Reads HMAC-signed `briefready_active_ws` cookie (scoped to `{ workspaceId, userId }`) so users belonging to 2+ workspaces can switch cleanly between personal and agency workspaces without changing route URLs.
  - Exposes `ctx.role`, `ctx.memberId`, and `ctx.availableWorkspaces` on `WorkspaceContext`.
- **Task & Project Teammate Assignment:**
  - Add `assigneeMemberId` (nullable FK `workspace_members.id`, `onDelete: 'set null'`) on `tasks` and `leadMemberId` (nullable FK `workspace_members.id`, `onDelete: 'set null'`) on `projects`.
  - Add team assignee selectors & display badges in `TasksWorkspace`, `TaskDetailDrawer`, `NewTaskModal`, `/api/tasks`, `/api/tasks/[id]`, and `ProjectRoom` (`PATCH /api/projects/[id]` -> `leadMemberId`).
- **Demo Mode Multi-Seat Experience:**
  - `seedDemoWorkspaceProjects` clears previous `workspaceInvites` and `workspaceMembers`, pre-seeds 3 active seats on Demo workspaces (`You · Agency Lead` [`owner`], `Ananya Rao · Frontend Lead` [`admin`, `isSampleSeat: true`], `Kabir Sen · UI Designer` [`member`, `isSampleSeat: true`]), and assigns sample tasks across seats so judges immediately inspect multi-seat UX without creating a second Clerk account. Demo owners can also create/revoke preview `/invite/[token]` links in the **Team & Seats** drawer (note: Demo invite links preview cleanly at `/invite/[token]` with an isolated-sandbox notice and cannot be joined into permanent Clerk accounts).

### Non-Goals
- Automatic SMTP email invites (uses shareable `/invite/[token]` links exclusively).
- Joining an ephemeral Demo sandbox workspace (`workspace.isDemo === true`) via `/invite/[token]` into a permanent Clerk account.
- Fine-grained per-project ACLs (membership grants access at the workspace boundary).

### Anti-Goals
- Never expose `brief_items`, `projects`, or `worker_jobs` on `/invite/[token]`.
- Never trust client-supplied `role`, `workspaceId`, or `assigneeMemberId` without validating active membership inside `ctx.workspace.id`.
- Never leave orphan assignments when removing a seat: `remove_member` explicitly clears `tasks.assigneeMemberId = null` and `projects.leadMemberId = null` inside its transaction.
- Never allow deleting or demoting the last `'owner'` of a workspace, or allowing `'admin'` to change roles, remove `'owner'`/`'admin'` seats, or alter workspace billing.

---

## 3. Database Schema & Migration (`src/db/schema.ts` + `0004_multi_seat_agency_workspaces.sql`)

- **`workspace_members`:**
  - `id` UUID PK, `workspace_id` UUID FK -> `workspaces(id)` cascade, `clerk_user_id` text nullable, `display_name` text not null, `email` text nullable, `role` check `('owner', 'admin', 'member')`, `status` check `('active', 'removed')`, `is_sample_seat` boolean default false, `created_at`, `updated_at`.
  - Unique partial index `workspace_members_ws_clerk_uidx` on `(workspace_id, clerk_user_id) WHERE clerk_user_id IS NOT NULL`; index `(clerk_user_id, status)`.
- **`workspace_invites`:**
  - `id` UUID PK, `workspace_id` UUID FK -> `workspaces(id)` cascade, `token` text unique, `role` check `('admin', 'member')`, `invited_label` text nullable, `invited_by_member_id` UUID FK -> `workspace_members(id)` set null, `status` check `('pending', 'accepted', 'revoked')`, `accepted_by_clerk_user_id` text nullable, `accepted_at` timestamptz nullable, `expires_at` timestamptz not null, `created_at` timestamptz not null.
- **`tasks`:** add `assignee_member_id` UUID FK -> `workspace_members(id)` set null + index `(workspace_id, assignee_member_id)`.
- **`projects`:** add `lead_member_id` UUID FK -> `workspace_members(id)` set null.

---

## 4. Security, RBAC & Signing-Key Switching

- **Signed Active-Workspace Cookie (`src/lib/active-workspace-cookie.ts`):**
  - HMAC-SHA256 signed payload `{ workspaceId, userId, iat }` verified with `timingSafeEqual` (reusing `DEMO_SESSION_SECRET` / dev fallback cleanly). Always cross-checked against active `workspace_members` in Postgres before granting access.
- **RBAC (`src/lib/team/rbac.ts`):**
  - Pure permission helpers (`canManageWorkspaceSettings`, `canManageInvites`, `canDeleteProjects`, `canChangeRoles`, `canRemoveMember`) tested directly via unit tests and enforced across `PATCH /api/workspace`, `DELETE /api/projects/[id]`, and `POST /api/workspace/team`.
- **ECDSA Key Transition on Workspace Switch:**
  - Client triggers `clearLocalSigningKey()` cleanly when switching workspaces (`switch_workspace`) or accepting `/invite/[token]` so `signedFetch` immediately enrolls an ECDSA signing key bound to the active `(workspaceId, actorScope)`.

---

## 5. APIs & UI Surfaces

### Endpoints
- `GET /api/workspace/team` & `POST /api/workspace/team` (`src/app/api/workspace/team/route.ts`):
  - `GET`: returns `activeRole`, `memberId`, `availableWorkspaces`, active `members`, and (for `'owner' | 'admin'`) `invites`.
  - `POST`: `requireSecuredWorkspaceRequest(..., { rateLimitPool: 'workspace_write' })` supporting `{ action: 'create_invite' | 'revoke_invite' | 'update_role' | 'remove_member' | 'switch_workspace' }`. Note: `switch_workspace` sets `briefready_active_ws` HttpOnly cookie cleanly!
- `GET /api/invite/[token]` & `POST /api/invite/[token]` (`src/app/api/invite/[token]/route.ts`):
  - `GET`: public safe invite preview (`workspaceDisplayName`, `role`, `invitedLabel`, `status`, `expiresAt`, `expired`, `alreadyMember`).
  - `POST`: authenticated Clerk user accepts valid pending non-expired invite inside atomic `db.transaction` (`UPDATE workspace_invites ... WHERE status='pending' RETURNING ...`), inserts/reactivates `workspace_members` seat, sets `briefready_active_ws` cookie, returns `{ ok: true, workspaceId }`.
- Updates to `GET/POST /api/tasks`, `PATCH /api/tasks/[id]`, and `PATCH /api/projects/[id]`: validate `assigneeMemberId` / `leadMemberId` belongs to `ctx.workspace.id` with `status === 'active'`.
- Updates to `PATCH /api/workspace`, `DELETE /api/projects/[id]`, & `POST /api/billing/subscribe`:
  - `PATCH /api/workspace` & `DELETE /api/projects/[id]` return `403` when `ctx.role === 'member'`.
  - `POST /api/billing/subscribe` returns `403` unless `ctx.role === 'owner'`.
  - `remove_member` in `POST /api/workspace/team` nulls `tasks.assigneeMemberId` and `projects.leadMemberId` inside its DB transaction before marking the member `'removed'`.
  - Remove the `Round 3` tag from `"Multi-seat agency workspaces & roles"` and `"In-app agreement editor & client e-sign"` in `src/lib/billing/plans.ts` since both features are now live.

### UI Pages & Components
- **`DashboardOverview.tsx` & `TeamSeatsModal.tsx`:**
  - Dashboard header shows `"Team & Seats"` button (+ active workspace role badge & workspace switcher dropdown when `availableWorkspaces.length >= 2`).
  - `TeamSeatsModal.tsx`: Workspace switcher list, active Members directory with role controls & removal, and Shareable Invite Link generator (`role`, `invitedLabel`, Copy Link, Revoke).
- **`src/app/invite/[token]/page.tsx` + `InviteAcceptClient.tsx`:**
  - Branded invite acceptance card (matches `/q/[token]` editorial card aesthetic, wrapped in `<Suspense>` for Cache Components): if signed in with Clerk -> **"Accept Invite & Join Workspace"**; if signed out or Demo -> **"Sign In to Accept Invite"** routing cleanly through `/sign-in?redirect_url=/invite/${token}`.
- **`TasksWorkspace.tsx`, `NewTaskModal.tsx`, `TaskDetailDrawer.tsx`, `ProjectRoom.tsx`:**
  - Clean teammate assignee picker & filter on `/tasks`, assignee badge on task list/Kanban cards, and project Lead assignment pill in `ProjectRoom.tsx` (plus disabling Delete button or displaying clear tooltip/feedback if `role === 'member'`).
