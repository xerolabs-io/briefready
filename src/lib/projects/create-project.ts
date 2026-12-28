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
import {
  signBriefVersion,
  signClarificationLink,
} from '@/lib/security/integrity';
import {
  decryptClarificationLinkRow,
  decryptProjectRow,
  encryptBriefItemFields,
  encryptBriefVersionFields,
  encryptClarificationLinkFields,
  encryptClarificationQuestionFields,
  encryptProjectFields,
  encryptProjectMessageFields,
} from '@/lib/security/project-crypto';

export interface CreateProjectInput {
  workspaceId: string;
  rawMessage: string;
  clientName?: string;
  title?: string;
  leadMemberId?: string | null;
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
  const cleanRawMessage = input.rawMessage.trim();

  return db.transaction(async (tx) => {
    const [projectRow] = await tx
      .insert(projects)
      .values({
        id: projectId,
        workspaceId: input.workspaceId,
        ...encryptProjectFields(projectId, input.workspaceId, {
          title: analysis.title,
          clientName: analysis.clientName,
          rawMessage: cleanRawMessage,
          summary: analysis.summary,
          deadlineText: analysis.deadlineText,
          budgetText: analysis.budgetText,
        }),
        sourceChannel: input.sourceChannel ?? 'paste',
        triageStatus: analysis.triageStatus,
        riskLevel: analysis.riskLevel,
        priorityScore: analysis.priorityScore,
        estimatedHoursMin: analysis.estimatedHoursMin,
        estimatedHoursMax: analysis.estimatedHoursMax,
        isCommitted: false,
        leadMemberId: input.leadMemberId ?? null,
        currentVersion: 1,
        lastAnalyzedAt: now,
      })
      .returning();

    const plainItemRows = analysis.items.map((item) => ({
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

    if (plainItemRows.length > 0) {
      await tx.insert(briefItems).values(
        plainItemRows.map((row) => ({
          ...row,
          ...encryptBriefItemFields(row.id, projectId, {
            label: row.label,
            value: row.value,
            verbatimQuote: row.verbatimQuote,
          }),
        })),
      );
    }

    const fieldKeyToItemId = new Map<string, string>();
    for (const row of plainItemRows) {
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
      items: plainItemRows.map((row) => ({
        id: row.id,
        category: row.category,
        fieldKey: row.fieldKey,
        label: row.label,
        value: row.value,
        status: row.status,
        verbatimQuote: row.verbatimQuote,
      })),
    };

    const v1IntegritySig = signBriefVersion({
      projectId,
      versionNumber: 1,
      sourceType: 'initial_analysis',
      snapshotJson: snapshot,
      diffJson: null,
    });

    const versionId = newId();
    const encVersionFields = encryptBriefVersionFields(versionId, projectId, {
      snapshotJson: snapshot,
      diffJson: null,
    });

    await tx.insert(briefVersions).values({
      id: versionId,
      projectId,
      versionNumber: 1,
      sourceType: 'initial_analysis',
      snapshotJson: encVersionFields.snapshotJson as BriefSnapshot,
      diffJson: null,
      integritySig: v1IntegritySig,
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
      const linkToken = newClarificationToken();
      const introMessage = `Hi ${analysis.clientName} — thanks for sharing your request for "${analysis.title}". To avoid guesswork and lock scope accurately, could you answer these quick questions?`;
      const linkSig = signClarificationLink({
        id: linkId,
        projectId,
        token: linkToken,
        roundNumber: 1,
        introMessage,
      });

      const [insertedLink] = await tx
        .insert(clarificationLinks)
        .values({
          id: linkId,
          projectId,
          token: linkToken,
          roundNumber: 1,
          status: 'draft',
          ...encryptClarificationLinkFields(linkId, projectId, {
            introMessage,
          }),
          integritySig: linkSig,
          expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        })
        .returning();

      activeLink = decryptClarificationLinkRow(insertedLink);

      await tx.insert(clarificationQuestions).values(
        analysis.questions.map((q) => {
          const questionId = newId();
          return {
            id: questionId,
            linkId,
            briefItemId: q.linkedFieldKey
              ? (fieldKeyToItemId.get(q.linkedFieldKey) ?? null)
              : null,
            priorityOrder: q.priorityOrder,
            ...encryptClarificationQuestionFields(questionId, linkId, {
              questionText: q.questionText,
              whyItMatters: q.whyItMatters,
            }),
          };
        }),
      );
    }

    const confirmedCount = plainItemRows.filter(
      (i) => i.status === 'confirmed',
    ).length;
    const unresolvedCount = plainItemRows.length - confirmedCount;
    const contradictionCount = plainItemRows.filter(
      (i) => i.category === 'contradiction',
    ).length;

    const assistantSummary = [
      `I reviewed ${analysis.clientName}'s message for "${analysis.title}".`,
      `Confirmed ${confirmedCount} requirement${confirmedCount === 1 ? '' : 's'} and spotted ${unresolvedCount} open detail${unresolvedCount === 1 ? '' : 's'}${contradictionCount > 0 ? ` (including ${contradictionCount} timeline or budget conflict)` : ''}.`,
      activeLink
        ? `I prepared ${analysis.questions.length} draft clarification question${analysis.questions.length === 1 ? '' : 's'} on the right. Edit them inline, ask me to adjust the tone or clarify any client term, and approve when you're ready to create the client link.`
        : 'Everything in the brief looks clear—you can confirm tasks or ask me anything about the requirements.',
    ].join(' ');

    const intakeMsgId = newId();
    const aiMsgId = newId();
    const encAiMsg = encryptProjectMessageFields(aiMsgId, projectId, {
      content: assistantSummary,
      metadataJson: {
        providerUsed: analysis.providerUsed,
        riskLevel: analysis.riskLevel,
        priorityScore: analysis.priorityScore,
        confirmedCount,
        unresolvedCount,
      },
    });

    await tx.insert(projectMessages).values([
      {
        id: intakeMsgId,
        projectId,
        role: 'freelancer',
        messageKind: 'intake_note',
        ...encryptProjectMessageFields(intakeMsgId, projectId, {
          content: cleanRawMessage,
        }),
        createdAt: now,
      },
      {
        id: aiMsgId,
        projectId,
        role: 'assistant',
        messageKind: 'ai_analysis',
        content: encAiMsg.content,
        metadataJson: encAiMsg.metadataJson as Record<string, unknown>,
        createdAt: new Date(now.getTime() + 1000),
      },
    ]);

    const project = decryptProjectRow(projectRow);

    await tx.insert(activityEvents).values({
      id: newId(),
      workspaceId: input.workspaceId,
      projectId,
      eventType: unresolvedCount > 0 ? 'gaps_flagged' : 'project_created',
      title:
        unresolvedCount > 0
          ? `Flagged ${unresolvedCount} missing detail${unresolvedCount === 1 ? '' : 's'} for ${analysis.clientName}`
          : `Created project for ${analysis.clientName}`,
      detail: `${analysis.title} · ${confirmedCount} confirmed`,
      createdAt: now,
    });

    return { project, activeLink, analysis };
  });
}
