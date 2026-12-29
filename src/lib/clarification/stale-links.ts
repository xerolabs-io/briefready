import { and, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { DashboardActivityItem } from '@/components/dashboard/types';
import { getDb } from '@/db';
import {
  activityEvents,
  clarificationLinks,
  projectMessages,
  projects,
} from '@/db/schema';
import {
  buildFollowUpReminderMessage,
  formatOverdueElapsed,
  getLinkOverdueHours,
  getLinkSentAtMs,
  isLinkOverdue,
  OVERDUE_LINK_THRESHOLD_HOURS,
  OVERDUE_REMINDER_COOLDOWN_HOURS,
  type LinkTimingLike,
} from '@/lib/clarification/overdue-utils';
import { newId } from '@/lib/ids';
import {
  decryptProjectRow,
  encryptProjectMessageFields,
} from '@/lib/security/project-crypto';

export {
  buildFollowUpReminderMessage,
  formatOverdueElapsed,
  getLinkOverdueHours,
  getLinkSentAtMs,
  isLinkOverdue,
  OVERDUE_LINK_THRESHOLD_HOURS,
  OVERDUE_REMINDER_COOLDOWN_HOURS,
};

export interface OverdueAlertLinkInput extends LinkTimingLike {
  id: string;
  projectId: string;
  token: string;
}

export interface OverdueAlertProjectInput {
  id: string;
  title: string;
  clientName: string;
}

export function buildOverdueDashboardAlerts(
  links: readonly OverdueAlertLinkInput[],
  projectById: ReadonlyMap<string, OverdueAlertProjectInput>,
  referenceNowMs: number = Date.now(),
): DashboardActivityItem[] {
  const alerts: Array<{ hours: number; item: DashboardActivityItem }> = [];

  for (const link of links) {
    if (!isLinkOverdue(link, referenceNowMs)) continue;
    const project = projectById.get(link.projectId);
    if (!project) continue;

    const hours = getLinkOverdueHours(link, referenceNowMs);
    const elapsed = formatOverdueElapsed(hours);
    const sentAtIso = new Date(getLinkSentAtMs(link)).toISOString();

    alerts.push({
      hours,
      item: {
        id: `overdue-link-${link.id}`,
        projectId: project.id,
        eventType: 'link_overdue',
        isUrgent: true,
        overdueHours: hours,
        linkToken: link.token,
        clientName: project.clientName,
        projectTitle: project.title,
        title: `No reply from ${project.clientName} (${elapsed} overdue)`,
        detail: `${project.title} — Client clarification link has gone unanswered for over 48 hours. Send a follow-up nudge.`,
        createdAtIso: sentAtIso,
      },
    });
  }

  alerts.sort((a, b) => b.hours - a.hours);
  return alerts.map((entry) => entry.item);
}

export async function sweepOverdueClarificationLinks(options?: {
  now?: Date;
  limit?: number;
}): Promise<{ scanned: number; reminded: number; linkIds: string[] }> {
  const db = getDb();
  const now = options?.now ?? new Date();
  const limit = Math.min(100, Math.max(1, options?.limit ?? 25));
  const thresholdDate = new Date(
    now.getTime() - OVERDUE_LINK_THRESHOLD_HOURS * 3_600_000,
  );
  const cooldownDate = new Date(
    now.getTime() - OVERDUE_REMINDER_COOLDOWN_HOURS * 3_600_000,
  );

  const candidates = await db
    .select()
    .from(clarificationLinks)
    .where(
      and(
        eq(clarificationLinks.status, 'active'),
        eq(clarificationLinks.linkType, 'clarification'),
        or(
          isNull(clarificationLinks.expiresAt),
          gt(clarificationLinks.expiresAt, now),
        ),
        or(
          lte(clarificationLinks.activatedAt, thresholdDate),
          and(
            isNull(clarificationLinks.activatedAt),
            lte(clarificationLinks.createdAt, thresholdDate),
          ),
        ),
        or(
          isNull(clarificationLinks.lastRemindedAt),
          lte(clarificationLinks.lastRemindedAt, cooldownDate),
        ),
      ),
    )
    .limit(limit);

  if (candidates.length === 0) {
    return { scanned: 0, reminded: 0, linkIds: [] };
  }

  const projectIds = [...new Set(candidates.map((c) => c.projectId))];
  const rawProjects = await db
    .select()
    .from(projects)
    .where(inArray(projects.id, projectIds));

  const projectById = new Map(
    rawProjects.map((row) => {
      const dec = decryptProjectRow(row);
      return [dec.id, dec];
    }),
  );

  const remindedIds: string[] = [];

  for (const link of candidates) {
    if (!isLinkOverdue(link, now.getTime())) continue;
    const proj = projectById.get(link.projectId);
    if (!proj) continue;

    const hours = getLinkOverdueHours(link, now.getTime());
    const elapsed = formatOverdueElapsed(hours);
    const followUpCopy = buildFollowUpReminderMessage({
      clientName: proj.clientName,
      projectTitle: proj.title,
      token: link.token,
    });

    const claimed = await db.transaction(async (tx) => {
      const updated = await tx
        .update(clarificationLinks)
        .set({
          lastRemindedAt: now,
          reminderCount: sql`${clarificationLinks.reminderCount} + 1`,
        })
        .where(
          and(
            eq(clarificationLinks.id, link.id),
            eq(clarificationLinks.status, 'active'),
            eq(clarificationLinks.linkType, 'clarification'),
            or(
              isNull(clarificationLinks.expiresAt),
              gt(clarificationLinks.expiresAt, now),
            ),
            or(
              isNull(clarificationLinks.lastRemindedAt),
              lte(clarificationLinks.lastRemindedAt, cooldownDate),
            ),
          ),
        )
        .returning({ id: clarificationLinks.id });

      if (updated.length === 0) return false;

      await tx.insert(activityEvents).values({
        id: newId(),
        workspaceId: proj.workspaceId,
        projectId: proj.id,
        eventType: 'link_overdue',
        title: `No reply from ${proj.clientName} (${elapsed} overdue)`,
        detail: `${proj.title} · Clarification link unanswered past 48 hours`,
        createdAt: now,
      });

      const msgId = newId();
      await tx.insert(projectMessages).values({
        id: msgId,
        projectId: proj.id,
        role: 'assistant',
        messageKind: 'follow_up_draft',
        ...encryptProjectMessageFields(msgId, proj.id, {
          content: `**48h Auto-Reminder:** **${proj.clientName}** still hasn't replied after **${elapsed}**. You can send this ready follow-up nudge:\n\n> ${followUpCopy}`,
          metadataJson: {
            kind: 'overdue_follow_up_48h',
            linkId: link.id,
            overdueHours: hours,
          },
        }),
        createdAt: now,
      });
      return true;
    });

    if (claimed) {
      remindedIds.push(link.id);
    }
  }

  return {
    scanned: candidates.length,
    reminded: remindedIds.length,
    linkIds: remindedIds,
  };
}
