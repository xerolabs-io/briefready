# Multi-Seat Agency Workspaces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable multi-seat agency workspaces (`owner | admin | member`), shareable `/invite/[token]` invite links, signed active-workspace switching, RBAC enforcement, task/project teammate assignment, and pre-seeded Demo Mode sample seats.

**Tech Stack:** Next.js 16 (`cacheComponents: true`), React 19, TypeScript, Drizzle ORM + Neon Postgres, Clerk Auth, Node `--import tsx --test`.

**Spec:** [2026-12-28-multi-seat-agency-workspaces-design.md](file:///d:/Projects/briefready/docs/superpowers/specs/2026-12-28-multi-seat-agency-workspaces-design.md)

## Global Constraints

- **Next.js 16 Cache Components:** Dynamic `cookies()` / `auth()` / `getWorkspaceContext()` / `params` reads on `/invite/[token]` and workspace pages MUST stay behind `<Suspense>` boundaries (with `await io()` in async loaders).
- **RBAC Security:**
  - `canChangeRoles(role)` is strictly `role === 'owner'` (cannot alter owners or last owner).
  - `canManageInvites(role)`, `canManageWorkspaceSettings(role)`, and `canDeleteProjects(role)` are `role === 'owner' || role === 'admin'`.
  - `canRemoveMember(actorRole, targetRole)`: Owner can remove any non-owner (`'admin' | 'member'`); Admin can remove `'member'` only; Member cannot remove anyone.
  - `canManageBilling(role)` (`POST /api/billing/subscribe`): `role === 'owner'` only.
- **No Demo Sandbox Cross-Joining:** Invites belonging to `workspace.isDemo === true` render as preview-only on `/invite/[token]` and return `400` if submitted via `POST /api/invite/[token]`.
- **Clean Orphan Cleanup:** Removing a seat inside `POST /api/workspace/team` explicitly sets `tasks.assigneeMemberId = null` and `projects.leadMemberId = null` in the same transaction before marking the member `'removed'`.

## Tasks

1. **Schema & Migration (`0004_multi_seat_agency_workspaces.sql`):**
   - Add `workspaceMembers` and `workspaceInvites` tables to `src/db/schema.ts`, add `tasks.assigneeMemberId` & `projects.leadMemberId`, and apply SQL migration to Neon Postgres.
2. **RBAC, Active-Workspace Cookie & Workspace Context Resolver:**
   - Create `src/lib/team/rbac.ts`, `src/lib/active-workspace-cookie.ts`, and `tests/team-rbac-and-cookie.test.ts` (TDD).
   - Update `src/lib/workspace.ts` (`WorkspaceContext` gains `role`, `memberId`, `availableWorkspaces`; JIT owner member row creation + backfill + `briefready_active_ws` switching).
   - Update `src/lib/seed-demo.ts` to seed 3 demo seats and assign sample tasks cleanly (preserving `clear` on reset).
3. **API Routes & Server RBAC Enforcement:**
   - Create `src/app/api/workspace/team/route.ts` (`GET`, `POST` for `create_invite`, `revoke_invite`, `update_role`, `remove_member`, `switch_workspace`).
   - Create `src/app/api/invite/[token]/route.ts` (`GET` public preview, `POST` authenticated Clerk join + `briefready_active_ws` cookie).
   - Add RBAC guards in `src/app/api/workspace/route.ts` (`403` for members), `src/app/api/projects/[id]/route.ts` (`403` on `DELETE` for members + `leadMemberId` assignment validation), `src/app/api/billing/subscribe/route.ts` (`403` for non-owners), and `src/app/api/tasks/route.ts` + `src/app/api/tasks/[id]/route.ts` + `src/app/(workspace)/tasks/page.tsx` + `src/app/(workspace)/projects/[id]/page.tsx` (`assigneeMemberId` & `leadMemberId` support + member directory loading).
   - Update `src/proxy.ts` to allow `/api/invite/*` cleanly while protecting `/api/workspace/team`.
4. **UI: `TeamSeatsModal`, `/invite/[token]`, Task Assignment & Project Lead Controls:**
   - Create `src/components/dashboard/TeamSeatsModal.tsx` & wire into `DashboardOverview.tsx` (+ Workspace Switcher pill when 2+ workspaces & Dashboard header badge + `dashboard/page.tsx` props).
   - Create `src/app/invite/[token]/page.tsx` & `src/components/team/InviteAcceptClient.tsx`.
   - Update `src/components/tasks/types.ts`, `TasksWorkspace.tsx`, `TaskDetailDrawer.tsx`, and `NewTaskModal.tsx` for teammate assignment & filtering.
   - Update `src/components/project/types.ts` and `ProjectRoom.tsx` for Project Lead assignment + member delete button permission gating.
   - Update `src/lib/billing/plans.ts` (`Studio` bullet `upcoming` tags cleanly removed for shipped features).
5. **Verification:** Run `node --import tsx --test tests/*.test.ts`, `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, and `npm run build`.
