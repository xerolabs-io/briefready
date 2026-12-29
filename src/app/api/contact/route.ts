import { NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { contactMessages } from '@/db/schema';
import { contactSubmissionSchema } from '@/lib/contact/schema';
import { newId } from '@/lib/ids';
import { computeIpHash } from '@/lib/security/integrity';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  withRateLimitHeaders,
} from '@/lib/security/rate-limit';
import {
  enforceSameOrigin,
  extractClientIp,
  readBoundedJsonBody,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';
import { getWorkspaceContext } from '@/lib/workspace';

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          'Contact service is temporarily unavailable. Please try again later.',
      },
      { status: 503 },
    );
  }

  try {
    enforceSameOrigin(request);

    const ip = extractClientIp(request);
    const rl = await checkRateLimit('contact_submit', ip, { isIp: true });
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        'Too many messages sent from your network. Please wait a few minutes before sending another message.',
      );
    }

    const { parsed } = await readBoundedJsonBody(request, 16 * 1024);
    const validation = contactSubmissionSchema.safeParse(parsed);

    if (!validation.success) {
      const firstError =
        validation.error.issues[0]?.message ??
        'Please complete all required fields cleanly.';
      return withRateLimitHeaders(
        NextResponse.json({ error: firstError }, { status: 400 }),
        rl,
      );
    }

    let workspaceId: string | null = null;
    try {
      const ctx = await getWorkspaceContext();
      workspaceId = ctx?.workspace.id ?? null;
    } catch {
      workspaceId = null;
    }

    const id = newId();
    const createdAt = new Date();
    const db = getDb();

    await db.insert(contactMessages).values({
      id,
      name: validation.data.name,
      email: validation.data.email,
      subject: validation.data.subject || 'General inquiry',
      message: validation.data.message,
      source: validation.data.source,
      workspaceId,
      ipHash: computeIpHash(ip),
      createdAt,
    });

    return withRateLimitHeaders(
      NextResponse.json(
        {
          ok: true,
          id,
          createdAt: createdAt.toISOString(),
        },
        { status: 201 },
      ),
      rl,
    );
  } catch (error) {
    return toSecurityErrorResponse(error);
  }
}
