import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, isDatabaseConfigured } from '@/db';
import {
  INVITE_ROLES,
  projects,
  tasks,
  workspaceInvites,
  workspaceMembers,
  workspaceSigningKeys,
} from '@/db/schema';
import {
  ACTIVE_WORKSPACE_COOKIE_MAX_AGE_SECONDS,
  ACTIVE_WORKSPACE_COOKIE_NAME,
  createActiveWorkspaceCookieValue,
} from '@/lib/active-workspace-cookie';
import { newClarificationToken, newId } from '@/lib/ids';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';
import {
  loadActiveTeamMembers,
  loadWorkspaceInvites,
} from '@/lib/team/members';
import {
  canChangeMemberRole,
  canManageInvites,
  canManageWorkspaceSettings,
  canRemoveMember,
  normalizeWorkspaceRole,
} from '@/lib/team/rbac';

const teamActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_invite'),
    role: z.enum(INVITE_ROLES).default('member'),
    invitedLabel: z.string().trim().max(80).nullable().optional(),
  }),
  z.object({
    action: z.literal('revoke_invite'),
    inviteId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('update_role'),
    memberId: z.string().uuid(),
    role: z.enum(INVITE_ROLES),
  }),
  z.object({
    action: z.literal('update_member_capacity'),
    memberId: z.string().uuid(),
    weeklyCapacityHours: z.number().int().min(1).max(168),
    specialty: z.string().trim().max(60).nullable().optional(),
  }),
  z.object({
    action: z.literal('remove_member'),
    memberId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('switch_workspace'),
    workspaceId: z.string().uuid(),
  }),
]);

export async function GET(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;
  const { ctx, rateLimit } = guard;

  const [members, invites] = await Promise.all([
    loadActiveTeamMembers(ctx.workspace.id),
    canManageInvites(ctx.role)
      ? loadWorkspaceInvites(ctx.workspace.id)
      : Promise.resolve([]),
  ]);

  return withRateLimitHeaders(
    NextResponse.json({
      workspaceId: ctx.workspace.id,
      workspaceName: ctx.workspace.displayName,
      isDemo: ctx.mode === 'demo',
      role: ctx.role,
      memberId: ctx.memberId,
      availableWorkspaces: ctx.availableWorkspaces,
      members,
      invites,
    }),
    rateLimit,
  );
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Database is not configured.' },
      { status: 503 },
    );
  }

  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
    readJsonBody: true,
    maxBodyBytes: 16 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx, parsed: rawBody, rateLimit } = guard;

  const parsed = teamActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return withRateLimitHeaders(
      NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid team request.' },
        { status: 400 },
      ),
      rateLimit,
    );
  }

  const db = getDb();
  const data = parsed.data;

  if (data.action === 'switch_workspace') {
    if (ctx.mode !== 'clerk' || !ctx.userId) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'Workspace switching requires a signed-in account.' },
          { status: 403 },
        ),
        rateLimit,
      );
    }

    const [membership] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, data.workspaceId),
          eq(workspaceMembers.clerkUserId, ctx.userId),
          eq(workspaceMembers.status, 'active'),
        ),
      )
      .limit(1);

    if (!membership) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'You are not an active member of that workspace.' },
          { status: 403 },
        ),
        rateLimit,
      );
    }

    const cookieVal = await createActiveWorkspaceCookieValue(
      data.workspaceId,
      ctx.userId,
    );
    const response = NextResponse.json({
      ok: true,
      switchedWorkspaceId: data.workspaceId,
    });
    response.cookies.set(ACTIVE_WORKSPACE_COOKIE_NAME, cookieVal, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: ACTIVE_WORKSPACE_COOKIE_MAX_AGE_SECONDS,
    });
    return withRateLimitHeaders(response, rateLimit);
  }

  if (data.action === 'create_invite') {
    if (!canManageInvites(ctx.role)) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'Only workspace owners or admins can create invites.' },
          { status: 403 },
        ),
        rateLimit,
      );
    }

    const now = new Date();
    const token = newClarificationToken();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const label = data.invitedLabel?.trim() || null;

    await db.insert(workspaceInvites).values({
      id: newId(),
      workspaceId: ctx.workspace.id,
      token,
      role: data.role,
      invitedLabel: label,
      invitedByMemberId: ctx.memberId,
      status: 'pending',
      expiresAt,
      createdAt: now,
    });
  } else if (data.action === 'revoke_invite') {
    if (!canManageInvites(ctx.role)) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'Only workspace owners or admins can revoke invites.' },
          { status: 403 },
        ),
        rateLimit,
      );
    }

    await db
      .update(workspaceInvites)
      .set({ status: 'revoked' })
      .where(
        and(
          eq(workspaceInvites.id, data.inviteId),
          eq(workspaceInvites.workspaceId, ctx.workspace.id),
          eq(workspaceInvites.status, 'pending'),
        ),
      );
  } else if (data.action === 'update_role') {
    const [target] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, data.memberId),
          eq(workspaceMembers.workspaceId, ctx.workspace.id),
          eq(workspaceMembers.status, 'active'),
        ),
      )
      .limit(1);

    if (!target) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Member not found.' }, { status: 404 }),
        rateLimit,
      );
    }

    const targetRole = normalizeWorkspaceRole(target.role);
    if (
      !canChangeMemberRole(
        ctx.role,
        targetRole,
        data.role,
        target.id === ctx.memberId,
      )
    ) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'Only the workspace owner can update member roles.' },
          { status: 403 },
        ),
        rateLimit,
      );
    }

    await db
      .update(workspaceMembers)
      .set({ role: data.role, updatedAt: new Date() })
      .where(eq(workspaceMembers.id, target.id));
  } else if (data.action === 'update_member_capacity') {
    if (!canManageWorkspaceSettings(ctx.role)) {
      return withRateLimitHeaders(
        NextResponse.json(
          {
            error:
              'Only workspace owners or admins can adjust teammate capacity.',
          },
          { status: 403 },
        ),
        rateLimit,
      );
    }

    const [target] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, data.memberId),
          eq(workspaceMembers.workspaceId, ctx.workspace.id),
          eq(workspaceMembers.status, 'active'),
        ),
      )
      .limit(1);

    if (!target) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Member not found.' }, { status: 404 }),
        rateLimit,
      );
    }

    await db
      .update(workspaceMembers)
      .set({
        weeklyCapacityHours: data.weeklyCapacityHours,
        ...(data.specialty !== undefined
          ? { specialty: data.specialty?.trim() || null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(workspaceMembers.id, target.id));
  } else if (data.action === 'remove_member') {
    const [target] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, data.memberId),
          eq(workspaceMembers.workspaceId, ctx.workspace.id),
          eq(workspaceMembers.status, 'active'),
        ),
      )
      .limit(1);

    if (!target) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Member not found.' }, { status: 404 }),
        rateLimit,
      );
    }

    const targetRole = normalizeWorkspaceRole(target.role);
    if (
      !canRemoveMember(ctx.role, targetRole, target.id === ctx.memberId)
    ) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'You do not have permission to remove this seat.' },
          { status: 403 },
        ),
        rateLimit,
      );
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(tasks)
        .set({ assigneeMemberId: null, updatedAt: now })
        .where(
          and(
            eq(tasks.workspaceId, ctx.workspace.id),
            eq(tasks.assigneeMemberId, target.id),
          ),
        );

      await tx
        .update(projects)
        .set({ leadMemberId: null, updatedAt: now })
        .where(
          and(
            eq(projects.workspaceId, ctx.workspace.id),
            eq(projects.leadMemberId, target.id),
          ),
        );

      await tx
        .update(workspaceMembers)
        .set({ status: 'removed', updatedAt: now })
        .where(eq(workspaceMembers.id, target.id));

      await tx
        .update(workspaceInvites)
        .set({ status: 'revoked' })
        .where(
          and(
            eq(workspaceInvites.workspaceId, ctx.workspace.id),
            eq(workspaceInvites.invitedByMemberId, target.id),
            eq(workspaceInvites.status, 'pending'),
          ),
        );

      if (target.clerkUserId) {
        await tx
          .update(workspaceSigningKeys)
          .set({ status: 'revoked', revokedAt: now })
          .where(
            and(
              eq(workspaceSigningKeys.workspaceId, ctx.workspace.id),
              eq(
                workspaceSigningKeys.actorScope,
                `clerk:${target.clerkUserId}`,
              ),
              eq(workspaceSigningKeys.status, 'active'),
            ),
          );
      }
    });
  }

  const [members, invites] = await Promise.all([
    loadActiveTeamMembers(ctx.workspace.id),
    canManageInvites(ctx.role)
      ? loadWorkspaceInvites(ctx.workspace.id)
      : Promise.resolve([]),
  ]);

  return withRateLimitHeaders(
    NextResponse.json({
      ok: true,
      workspaceId: ctx.workspace.id,
      workspaceName: ctx.workspace.displayName,
      isDemo: ctx.mode === 'demo',
      role: ctx.role,
      memberId: ctx.memberId,
      availableWorkspaces: ctx.availableWorkspaces,
      members,
      invites,
    }),
    rateLimit,
  );
}
