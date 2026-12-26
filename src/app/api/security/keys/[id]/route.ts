import { and, eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { activityEvents, workspaceSigningKeys } from '@/db/schema';
import { newId } from '@/lib/ids';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  withRateLimitHeaders,
} from '@/lib/security/rate-limit';
import {
  enforceSameOrigin,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';
import {
  SignatureAuthError,
  verifyEcdsaSignatureHeaders,
} from '@/lib/security/verify-signature';
import { getWorkspaceContext } from '@/lib/workspace';

const uuidSchema = z.string().uuid();

export async function DELETE(
  request: NextRequest,
  ctx: RouteContext<'/api/security/keys/[id]'>,
) {
  try {
    enforceSameOrigin(request);

    const workspaceCtx = await getWorkspaceContext();
    if (!workspaceCtx) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const verified = await verifyEcdsaSignatureHeaders({
      method: request.method,
      url: request.url,
      rawBody: '',
      headers: request.headers,
      ctx: workspaceCtx,
    });

    const rl = await checkRateLimit(
      'workspace_write',
      workspaceCtx.workspace.id,
    );
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    const { id } = await ctx.params;
    if (!uuidSchema.safeParse(id).success) {
      return Response.json({ error: 'Invalid signing key ID.' }, { status: 400 });
    }

    const db = getDb();
    const now = new Date();

    const revoked = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(workspaceSigningKeys)
        .set({
          status: 'revoked',
          revokedAt: now,
          revokedSessionId: workspaceCtx.sessionId,
        })
        .where(
          and(
            eq(workspaceSigningKeys.id, id),
            eq(workspaceSigningKeys.workspaceId, workspaceCtx.workspace.id),
            eq(workspaceSigningKeys.actorScope, workspaceCtx.actorScope),
            eq(workspaceSigningKeys.status, 'active'),
          ),
        )
        .returning({
          id: workspaceSigningKeys.id,
          deviceLabel: workspaceSigningKeys.deviceLabel,
          keyFingerprint: workspaceSigningKeys.keyFingerprint,
        });

      if (!updated) return null;

      await tx.insert(activityEvents).values({
        id: newId(),
        workspaceId: workspaceCtx.workspace.id,
        projectId: null,
        eventType: 'security_key_revoked',
        title: `Browser security key revoked (${updated.deviceLabel})`,
        detail: `ECDSA P-256 · ${updated.keyFingerprint.slice(0, 12)}…`,
        createdAt: now,
      });

      return updated;
    });

    if (!revoked) {
      return Response.json(
        { error: 'Active signing key not found.' },
        { status: 404 },
      );
    }

    return withRateLimitHeaders(
      Response.json({
        ok: true,
        revokedKeyId: revoked.id,
        revokedCurrentKey: revoked.id === verified.keyId,
        reauthRequired: revoked.id === verified.keyId,
      }),
      rl,
    );
  } catch (error) {
    if (error instanceof SignatureAuthError) {
      return Response.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    return toSecurityErrorResponse(error);
  }
}
