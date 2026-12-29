import { and, desc, eq, inArray } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import {
  briefItems,
  clarificationLinks,
  projects,
  workspaceMembers,
} from '@/db/schema';
import { createAnalyzedProject } from '@/lib/projects/create-project';
import { filterDecryptedProjects } from '@/lib/projects/search';
import { requireSecuredWorkspaceRequest } from '@/lib/security/api-guard';
import {
  decryptBriefItemRow,
  decryptProjectRow,
} from '@/lib/security/project-crypto';
import { withRateLimitHeaders } from '@/lib/security/rate-limit';

const createProjectSchema = z.object({
  rawMessage: z
    .string()
    .trim()
    .min(12, 'Paste at least 12 characters of client message text.')
    .max(8000, 'Message is too long (max 8000 characters).'),
  clientName: z.string().trim().max(100).optional(),
  title: z.string().trim().max(120).optional(),
  leadMemberId: z.string().uuid().nullable().optional(),
});

export async function GET(request: NextRequest) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'workspace_write',
  });
  if (!guard.ok) return guard.response;
  const { ctx, rateLimit } = guard;

  const statusFilter = request.nextUrl.searchParams.get('status') ?? 'all';
  const search = (request.nextUrl.searchParams.get('q') ?? '').trim().toLowerCase();

  const db = getDb();
  const rawProjects = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, ctx.workspace.id))
    .orderBy(desc(projects.priorityScore), desc(projects.createdAt));

  const allProjects = rawProjects.map((p) => decryptProjectRow(p));
  const projectIds = allProjects.map((p) => p.id);
  const [rawItems, links] = projectIds.length
    ? await Promise.all([
        db
          .select()
          .from(briefItems)
          .where(inArray(briefItems.projectId, projectIds)),
        db
          .select()
          .from(clarificationLinks)
          .where(inArray(clarificationLinks.projectId, projectIds)),
      ])
    : [[], []];

  const items = rawItems.map((i) => decryptBriefItemRow(i));

  const enriched = filterDecryptedProjects(allProjects, statusFilter, search)
    .map((p) => {
      const pItems = items.filter((i) => i.projectId === p.id);
      const activeLink = links.find(
        (l) =>
          l.projectId === p.id &&
          l.status === 'active' &&
          l.linkType !== 'contract_approval',
      );
      return {
        ...p,
        counts: {
          confirmed: pItems.filter((i) => i.status === 'confirmed').length,
          unclear: pItems.filter((i) => i.status === 'unclear').length,
          missing: pItems.filter((i) => i.status === 'missing').length,
          contradictions: pItems.filter(
            (i) => i.category === 'contradiction' && i.status !== 'confirmed',
          ).length,
        },
        activeLinkToken: activeLink?.token ?? null,
      };
    });

  const committedHours = allProjects
    .filter(
      (p) =>
        p.isCommitted &&
        p.triageStatus !== 'completed' &&
        p.triageStatus !== 'archived',
    )
    .reduce(
      (sum, p) => sum + (p.estimatedHoursMax ?? p.estimatedHoursMin ?? 0),
      0,
    );

  return withRateLimitHeaders(
    Response.json({
      projects: enriched,
      capacity: {
        committedHours,
        weeklyCapacityHours: ctx.workspace.weeklyCapacityHours,
      },
    }),
    rateLimit,
  );
}

export async function POST(request: Request) {
  const guard = await requireSecuredWorkspaceRequest(request, {
    rateLimitPool: 'ai_intake',
    readJsonBody: true,
    maxBodyBytes: 32 * 1024,
  });
  if (!guard.ok) return guard.response;
  const { ctx, parsed: rawBody, rateLimit } = guard;

  const parsed = createProjectSchema.safeParse(rawBody);
  if (!parsed.success) {
    return withRateLimitHeaders(
      Response.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid client brief payload.',
          details: parsed.error.flatten(),
        },
        { status: 400 },
      ),
      rateLimit,
    );
  }

  let validatedLeadMemberId: string | null = null;
  if (parsed.data.leadMemberId) {
    const db = getDb();
    const [member] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, parsed.data.leadMemberId),
          eq(workspaceMembers.workspaceId, ctx.workspace.id),
          eq(workspaceMembers.status, 'active'),
        ),
      )
      .limit(1);
    if (!member) {
      return withRateLimitHeaders(
        Response.json(
          { error: 'Selected project lead is not an active workspace member.' },
          { status: 400 },
        ),
        rateLimit,
      );
    }
    validatedLeadMemberId = member.id;
  }

  const result = await createAnalyzedProject({
    workspaceId: ctx.workspace.id,
    rawMessage: parsed.data.rawMessage,
    clientName: parsed.data.clientName,
    title: parsed.data.title,
    leadMemberId: validatedLeadMemberId,
    sourceChannel: 'paste',
  });

  return withRateLimitHeaders(
    Response.json(
      {
        project: result.project,
        activeLinkToken: result.activeLink?.token ?? null,
        providerUsed: result.analysis.providerUsed,
      },
      { status: 201 },
    ),
    rateLimit,
  );
}
