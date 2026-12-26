import { and, desc, eq } from 'drizzle-orm';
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
  readBoundedJsonBody,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';
import {
  evaluateReauthRequirement,
  SignatureAuthError,
  verifyEcdsaSignatureHeaders,
  verifyEnrollmentPop,
} from '@/lib/security/verify-signature';
import {
  getWorkspaceContext,
  resolveClerkSessionCreatedAtMs,
} from '@/lib/workspace';

const enrollKeySchema = z.object({
  publicKeySpki: z.string().trim().min(40).max(512),
  deviceLabel: z.string().trim().min(1).max(80).default('Browser Session'),
  timestamp: z.string().trim().min(8).max(32),
  popSignature: z.string().trim().min(20).max(256),
});

export async function GET(request: Request) {
  try {
    const ctx = await getWorkspaceContext();
    if (!ctx) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkRateLimit('workspace_write', ctx.workspace.id);
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    const verified = await verifyEcdsaSignatureHeaders({
      method: request.method,
      url: request.url,
      rawBody: '',
      headers: request.headers,
      ctx,
    });

    const db = getDb();
    const keys = await db
      .select({
        id: workspaceSigningKeys.id,
        deviceLabel: workspaceSigningKeys.deviceLabel,
        keyFingerprint: workspaceSigningKeys.keyFingerprint,
        status: workspaceSigningKeys.status,
        lastUsedAt: workspaceSigningKeys.lastUsedAt,
        revokedAt: workspaceSigningKeys.revokedAt,
        createdAt: workspaceSigningKeys.createdAt,
      })
      .from(workspaceSigningKeys)
      .where(
        and(
          eq(workspaceSigningKeys.workspaceId, ctx.workspace.id),
          eq(workspaceSigningKeys.actorScope, ctx.actorScope),
        ),
      )
      .orderBy(desc(workspaceSigningKeys.createdAt));

    return withRateLimitHeaders(
      Response.json({
        currentKeyId: verified.keyId,
        keys: keys.map((k) => ({
          id: k.id,
          deviceLabel: k.deviceLabel,
          fingerprint: k.keyFingerprint,
          status: k.status,
          lastUsedAtIso: k.lastUsedAt ? k.lastUsedAt.toISOString() : null,
          revokedAtIso: k.revokedAt ? k.revokedAt.toISOString() : null,
          createdAtIso: k.createdAt.toISOString(),
        })),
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

export async function POST(request: Request) {
  try {
    enforceSameOrigin(request);

    const ctx = await getWorkspaceContext();
    if (!ctx) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkRateLimit('key_enroll', ctx.workspace.id);
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    const { parsed } = await readBoundedJsonBody(request, 8 * 1024);
    const bodyResult = enrollKeySchema.safeParse(parsed);
    if (!bodyResult.success) {
      return Response.json(
        { error: 'Invalid signing key enrollment payload.' },
        { status: 400 },
      );
    }

    const { fingerprint } = verifyEnrollmentPop({
      spkiBase64: bodyResult.data.publicKeySpki,
      timestamp: bodyResult.data.timestamp,
      popSignatureBase64Url: bodyResult.data.popSignature,
    });

    const db = getDb();
    const existingKeys = await db
      .select()
      .from(workspaceSigningKeys)
      .where(
        and(
          eq(workspaceSigningKeys.workspaceId, ctx.workspace.id),
          eq(workspaceSigningKeys.actorScope, ctx.actorScope),
        ),
      );

    const matchingFingerprint = existingKeys.find(
      (k) => k.keyFingerprint === fingerprint,
    );

    if (matchingFingerprint?.status === 'revoked') {
      return Response.json(
        {
          error:
            'This keypair was revoked. Sign in again to generate a fresh session key.',
          code: 'SIGNING_KEY_REVOKED',
        },
        { status: 401 },
      );
    }

    const revokedRecords = existingKeys
      .filter((k) => k.status === 'revoked')
      .map((k) => ({
        revokedAt: k.revokedAt,
        revokedSessionId: k.revokedSessionId,
      }));

    if (revokedRecords.length > 0) {
      const clerkSessionCreatedAt =
        ctx.mode === 'clerk'
          ? await resolveClerkSessionCreatedAtMs(ctx.sessionId)
          : ctx.sessionCreatedAtMs;

      const blocked = evaluateReauthRequirement({
        mode: ctx.mode,
        sessionId: ctx.sessionId,
        sessionCreatedAtMs: clerkSessionCreatedAt,
        revokedRecords,
      });

      if (blocked) {
        return Response.json(
          {
            error:
              ctx.mode === 'clerk'
                ? 'A signing key on this account was revoked. Sign in again to start a fresh session and enroll this browser.'
                : 'Demo session signing key was revoked. Launch a new Demo Sandbox session to continue.',
            code: 'REAUTH_REQUIRED',
          },
          { status: 401 },
        );
      }
    }

    if (matchingFingerprint && matchingFingerprint.status === 'active') {
      return withRateLimitHeaders(
        Response.json({
          keyId: matchingFingerprint.id,
          fingerprint: matchingFingerprint.keyFingerprint,
          workspaceId: ctx.workspace.id,
          actorScope: ctx.actorScope,
        }),
        rl,
      );
    }

    const now = new Date();
    const keyId = newId();

    await db.transaction(async (tx) => {
      await tx.insert(workspaceSigningKeys).values({
        id: keyId,
        workspaceId: ctx.workspace.id,
        actorScope: ctx.actorScope,
        publicKeySpki: bodyResult.data.publicKeySpki,
        keyFingerprint: fingerprint,
        deviceLabel: bodyResult.data.deviceLabel,
        status: 'active',
        lastUsedAt: now,
        createdAt: now,
      });

      await tx.insert(activityEvents).values({
        id: newId(),
        workspaceId: ctx.workspace.id,
        projectId: null,
        eventType: 'security_key_enrolled',
        title: `Browser security key enrolled (${bodyResult.data.deviceLabel})`,
        detail: `ECDSA P-256 · ${fingerprint.slice(0, 12)}…`,
        createdAt: now,
      });
    });

    return withRateLimitHeaders(
      Response.json(
        {
          keyId,
          fingerprint,
          workspaceId: ctx.workspace.id,
          actorScope: ctx.actorScope,
        },
        { status: 201 },
      ),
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
