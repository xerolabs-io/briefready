import { z } from 'zod';
import {
  parseCsvRequests,
  parseMultiPasteRequests,
} from '@/lib/projects/batch-parser';
import { createAnalyzedProject } from '@/lib/projects/create-project';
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
  SignatureAuthError,
  verifyEcdsaSignatureHeaders,
} from '@/lib/security/verify-signature';
import { getWorkspaceContext } from '@/lib/workspace';

const batchPayloadSchema = z.object({
  mode: z.enum(['multi_paste', 'csv']),
  content: z
    .string()
    .trim()
    .min(12, 'Provide at least one client request (12+ characters).')
    .max(40000, 'Batch input exceeds 40,000 characters.'),
});

const MAX_BATCH_ITEMS = 12;

export async function POST(request: Request) {
  try {
    enforceSameOrigin(request);

    const ctx = await getWorkspaceContext();
    if (!ctx) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { rawText, parsed: rawBody } = await readBoundedJsonBody(
      request,
      128 * 1024,
    );

    await verifyEcdsaSignatureHeaders({
      method: request.method,
      url: request.url,
      rawBody: rawText,
      headers: request.headers,
      ctx,
    });

    const parsed = batchPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        {
          error: parsed.error.issues[0]?.message || 'Invalid batch payload.',
        },
        { status: 400 },
      );
    }

    const entries =
      parsed.data.mode === 'csv'
        ? parseCsvRequests(parsed.data.content)
        : parseMultiPasteRequests(parsed.data.content);

    if (entries.length === 0) {
      return Response.json(
        {
          error:
            parsed.data.mode === 'csv'
              ? 'No valid message rows found in CSV. Include a "message" column (at least 10 chars per row).'
              : 'No valid messages found. Separate multiple requests with --- on its own line.',
        },
        { status: 400 },
      );
    }

    const bounded = entries.slice(0, MAX_BATCH_ITEMS);

    // Deduct entire batch cost atomically upfront so partial overflow returns 429 cleanly
    const rl = await checkRateLimit('ai_intake', ctx.workspace.id, {
      cost: bounded.length,
    });
    if (!rl.allowed) return rateLimitExceededResponse(rl);

    const created = [];

    for (const entry of bounded) {
      const res = await createAnalyzedProject({
        workspaceId: ctx.workspace.id,
        rawMessage: entry.rawMessage,
        clientName: entry.clientName,
        title: entry.title,
        sourceChannel: 'csv_batch',
      });
      created.push({
        id: res.project.id,
        title: res.project.title,
        priorityScore: res.project.priorityScore,
        riskLevel: res.project.riskLevel,
        providerUsed: res.analysis.providerUsed,
      });
    }

    created.sort((a, b) => b.priorityScore - a.priorityScore);

    return withRateLimitHeaders(
      Response.json(
        {
          createdCount: created.length,
          truncated: entries.length > MAX_BATCH_ITEMS,
          projects: created,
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
