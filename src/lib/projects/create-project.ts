import { getDb, type DbClient } from '@/db';
import {
  activityEvents,
  briefItems,
  briefVersions,
  clarificationLinks,
  clarificationQuestions,
  projectMessages,
  projects,
  tasks,
  type BriefSnapshot,
  type ClarificationLink,
  type Project,
} from '@/db/schema';
import { analyzeClientMessage } from '@/lib/analyzer/analyze-brief';
import type { AnalyzedBriefResult } from '@/lib/analyzer/types';
import { newClarificationToken, newId } from '@/lib/ids';

export interface CreateProjectInput {
  workspaceId: string;
  rawMessage: string;
  clientName?: string;
  title?: string;
  sourceChannel?: 'paste' | 'csv_batch';
}

export interface PersistedAnalyzedProject {
  project: Project;
  activeLink: ClarificationLink | null;
  analysis: AnalyzedBriefResult;
}

export async function createAnalyzedProject(
  input: CreateProjectInput,
  executor?: DbClient,
): Promise<PersistedAnalyzedProject> {
  const analysis = await analyzeClientMessage({
    rawMessage: input.rawMessage,
    clientName: input.clientName,
    title: input.title,
  });

  const db = executor ?? getDb();
  const now = new Date();
  const projectId = newId();

  return db.transaction(async (tx) => {
    const [project] = await tx
      .insert(projects)
      .values({
        id: projectId,
        workspaceId: input.workspaceId,
        title: analysis.title,
        clientName: analysis.clientName,
        sourceChannel: input.sourceChannel ?? 'paste',
        rawMessage: input.rawMessage.trim(),
        triageStatus: analysis.triageStatus,
        riskLevel: analysis.riskLevel,
        priorityScore: analysis.priorityScore,
        summary: analysis.summary,
        deadlineText: analysis.deadlineText,
        budgetText: analysis.budgetText,
        estimatedHoursMin: analysis.estimatedHoursMin,
        estimatedHoursMax: analysis.estimatedHoursMax,
        isCommitted: false,
        currentVersion: 1,
        lastAnalyzedAt: now,
      })
      .returning();

    const itemRows = analysis.items.map((item) => ({
      id: newId(),
      projectId,
      category: item.category,
      fieldKey: item.fieldKey,
      label: item.label,
      value: item.value,
      status: item.status,
      verbatimQuote: item.verbatimQuote,
      quoteStart: item.quoteStart,
      quoteEnd: item.quoteEnd,
      isLockedByFreelancer: false,
      resolvedInVersion: item.status === 'confirmed' ? 1 : null,
      sortOrder: item.sortOrder,
    }));

    if (itemRows.length > 0) {
      await tx.insert(briefItems).values(itemRows);
    }

    const fieldKeyToItemId = new Map<string, string>();
    for (const row of itemRows) {
      if (row.fieldKey) {
        fieldKeyToItemId.set(row.fieldKey, row.id);
      }
    }

    const snapshot: BriefSnapshot = {
      summary: analysis.summary,
      deadlineText: analysis.deadlineText,
      budgetText: analysis.budgetText,
      estimatedHoursMin: analysis.estimatedHoursMin,
      estimatedHoursMax: analysis.estimatedHoursMax,
      items: itemRows.map((row) => ({
        id: row.id,
        category: row.category,
        fieldKey: row.fieldKey,
        label: row.label,
        value: row.value,
        status: row.status,
        verbatimQuote: row.verbatimQuote,
      })),
    };

    await tx.insert(briefVersions).values({
      id: newId(),
      projectId,
      versionNumber: 1,
      sourceType: 'initial_analysis',
      snapshotJson: snapshot,
      diffJson: null,
    });

    if (analysis.tasks.length > 0) {
      await tx.insert(tasks).values(
        analysis.tasks.map((task, idx) => ({
          id: newId(),
          workspaceId: input.workspaceId,
          projectId,
          briefItemId: task.linkedFieldKey
            ? (fieldKeyToItemId.get(task.linkedFieldKey) ?? null)
            : null,
          title: task.title,
          status: task.status,
          estimatedHours: task.estimatedHours,
          position: idx + 1,
        })),
      );
    }

    let activeLink: ClarificationLink | null = null;
    if (analysis.questions.length > 0) {
      const linkId = newId();
      const [insertedLink] = await tx
        .insert(clarificationLinks)
        .values({
          id: linkId,
          projectId,
          token: newClarificationToken(),
          roundNumber: 1,
          status: 'active',
          introMessage: `Hi ${analysis.clientName} — thanks for sharing your request for "${analysis.title}". To avoid guesswork and lock scope accurately, could you answer these quick questions?`,
          expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        })
        .returning();

      activeLink = insertedLink;

      await tx.insert(clarificationQuestions).values(
        analysis.questions.map((q) => ({
          id: newId(),
          linkId,
          briefItemId: q.linkedFieldKey
            ? (fieldKeyToItemId.get(q.linkedFieldKey) ?? null)
            : null,
          priorityOrder: q.priorityOrder,
          questionText: q.questionText,
          whyItMatters: q.whyItMatters,
        })),
      );
    }

    const confirmedCount = itemRows.filter((i) => i.status === 'confirmed').length;
    const unresolvedCount = itemRows.length - confirmedCount;
    const contradictionCount = itemRows.filter(
      (i) => i.category === 'contradiction',
    ).length;

    const assistantSummary = [
      `Analyzed incoming brief from ${analysis.clientName} (${analysis.riskLevel.toUpperCase()} risk · priority ${analysis.priorityScore}/100).`,
      `Confirmed ${confirmedCount} item(s) and flagged ${unresolvedCount} open gap(s)${contradictionCount > 0 ? ` including ${contradictionCount} scope/budget contradiction(s)` : ''}.`,
      activeLink
        ? `Generated ${analysis.questions.length} client clarification question(s) on link /q/${activeLink.token}.`
        : 'All core requirements appear clear — ready to commit tasks.',
    ].join(' ');

    await tx.insert(projectMessages).values([
      {
        id: newId(),
        projectId,
        role: 'freelancer',
        messageKind: 'intake_note',
        content: input.rawMessage.trim(),
        createdAt: now,
      },
      {
        id: newId(),
        projectId,
        role: 'assistant',
        messageKind: 'ai_analysis',
        content: assistantSummary,
        metadataJson: {
          providerUsed: analysis.providerUsed,
          riskLevel: analysis.riskLevel,
          priorityScore: analysis.priorityScore,
          confirmedCount,
          unresolvedCount,
        },
        createdAt: new Date(now.getTime() + 1000),
      },
    ]);

    const eventsToInsert: Array<typeof activityEvents.$inferInsert> = [
      {
        id: newId(),
        workspaceId: input.workspaceId,
        projectId,
        eventType: unresolvedCount > 0 ? 'gaps_flagged' : 'project_created',
        title: `${analysis.title} analyzed (${analysis.clientName})`,
        detail: `${analysis.riskLevel.toUpperCase()} risk (${analysis.priorityScore}/100) · ${confirmedCount} confirmed, ${unresolvedCount} gap(s) flagged`,
        createdAt: now,
      },
    ];

    if (activeLink) {
      eventsToInsert.push({
        id: newId(),
        workspaceId: input.workspaceId,
        projectId,
        eventType: 'link_generated',
        title: `Clarification link ready for ${analysis.clientName}`,
        detail: `${analysis.questions.length} targeted question(s) awaiting client reply on /q/${activeLink.token}`,
        createdAt: new Date(now.getTime() + 1000),
      });
    }

    await tx.insert(activityEvents).values(eventsToInsert);

    return { project, activeLink, analysis };
  });
}
