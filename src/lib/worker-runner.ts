import { and, asc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  activityEvents,
  briefItems,
  briefVersions,
  clarificationLinks,
  clarificationQuestions,
  projectMessages,
  projects,
  tasks,
  workerJobs,
  type BriefDiff,
  type BriefSnapshot,
  type ClarificationLink,
  type WorkerJob,
} from '@/db/schema';
import {
  analyzeClientMessage,
} from '@/lib/analyzer/analyze-brief';
import {
  resolveClientReply,
  type ReplyResolutionContext,
} from '@/lib/analyzer/resolve-reply';
import { computePriorityAndRisk, scanMessageSignals } from '@/lib/analyzer/rules';
import { newId } from '@/lib/ids';
import { signBriefVersion } from '@/lib/security/integrity';
import {
  decryptBriefItemRow,
  decryptClarificationLinkRow,
  decryptClarificationQuestionRow,
  decryptProjectRow,
  decryptWorkerJobPayload,
  encryptBriefItemFields,
  encryptBriefVersionFields,
  encryptClarificationQuestionFields,
  encryptProjectFields,
  encryptProjectMessageFields,
} from '@/lib/security/project-crypto';
import { TimeoutError, withTimeout } from '@/lib/security/resilience';
import { completeWorkerJob, failWorkerJob } from '@/lib/worker-queue';

export class WorkerLockLostError extends Error {
  readonly code = 'WORKER_LOCK_LOST';

  constructor(jobId: string) {
    super(`Worker lock lost for job ${jobId}`);
    this.name = 'WorkerLockLostError';
  }
}

function throwIfAborted(signal: AbortSignal | undefined, operation: string) {
  if (signal?.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new TimeoutError(operation, 45_000);
  }
}

async function executeResolveClientReplyJob(
  job: WorkerJob,
  signal?: AbortSignal,
): Promise<void> {
  const decryptedPayload = decryptWorkerJobPayload(
    job.id,
    job.projectId,
    job.payload,
  );
  const isPastedReply = decryptedPayload.sourceType === 'pasted_reply';
  const pastedReplyText =
    typeof decryptedPayload.pastedReplyText === 'string'
      ? decryptedPayload.pastedReplyText
      : null;

  if (!isPastedReply && !job.linkId) {
    throw new Error('resolve_client_reply job is missing linkId');
  }

  const db = getDb();

  const [rawProject] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, job.projectId))
    .limit(1);

  if (!rawProject) {
    return;
  }
  const project = decryptProjectRow(rawProject);

  let link: ClarificationLink | null = null;
  if (job.linkId) {
    const [rawLink] = await db
      .select()
      .from(clarificationLinks)
      .where(eq(clarificationLinks.id, job.linkId))
      .limit(1);
    if (rawLink) {
      link = decryptClarificationLinkRow(rawLink);
    } else if (!isPastedReply) {
      return;
    }
  }

  const [rawCurrentItems, rawRoundQuestions, projectTasks] = await Promise.all([
    db
      .select()
      .from(briefItems)
      .where(eq(briefItems.projectId, project.id))
      .orderBy(asc(briefItems.sortOrder)),
    link
      ? db
          .select()
          .from(clarificationQuestions)
          .where(eq(clarificationQuestions.linkId, link.id))
          .orderBy(asc(clarificationQuestions.priorityOrder))
      : Promise.resolve([]),
    db
      .select()
      .from(tasks)
      .where(eq(tasks.projectId, project.id))
      .orderBy(asc(tasks.position)),
  ]);

  const currentItems = rawCurrentItems.map((i) => decryptBriefItemRow(i));
  const roundQuestions = rawRoundQuestions.map((q) =>
    decryptClarificationQuestionRow(q),
  );

  const context: ReplyResolutionContext = {
    mode: isPastedReply ? 'pasted_reply' : 'client_link_reply',
    projectTitle: project.title,
    clientName: project.clientName,
    roundNumber: link?.roundNumber ?? 0,
    rawMessage: project.rawMessage,
    currentSummary: project.summary,
    currentDeadlineText: project.deadlineText,
    currentBudgetText: project.budgetText,
    clientNote: isPastedReply
      ? (pastedReplyText ?? link?.clientNote ?? null)
      : (link?.clientNote ?? null),
    items: currentItems.map((i) => ({
      id: i.id,
      category: i.category,
      fieldKey: i.fieldKey,
      label: i.label,
      value: i.value,
      status: i.status as 'confirmed' | 'unclear' | 'missing',
      isLockedByFreelancer: i.isLockedByFreelancer,
    })),
    questions: roundQuestions.map((q) => ({
      id: q.id,
      briefItemId: q.briefItemId,
      priorityOrder: q.priorityOrder,
      questionText: q.questionText,
      whyItMatters: q.whyItMatters,
      answerText: q.answerText ?? '',
    })),
    tasks: projectTasks.map((t) => ({
      id: t.id,
      briefItemId: t.briefItemId,
      title: t.title,
      status: t.status as 'ready_to_start' | 'blocked_waiting_on_client' | 'done',
      estimatedHours: t.estimatedHours,
    })),
  };

  // Run AI + deterministic resolution outside DB transaction locks;
  // timeouts throw explicitly so failed worker jobs log & re-queue cleanly.
  const resolution = await resolveClientReply(context, {
    throwOnTimeout: true,
    signal,
  });

  if (signal?.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new TimeoutError('worker_job:resolve_client_reply', 45_000);
  }

  await db.transaction(async (tx) => {
    throwIfAborted(signal, 'worker_job:resolve_client_reply');
    await tx.execute(sql`SET LOCAL statement_timeout = '35000'`);

    const [activeLock] = await tx
      .select({ id: workerJobs.id })
      .from(workerJobs)
      .where(
        and(
          eq(workerJobs.id, job.id),
          eq(workerJobs.status, 'processing'),
          job.workerId ? eq(workerJobs.workerId, job.workerId) : sql`true`,
        ),
      )
      .for('update')
      .limit(1);

    if (!activeLock) {
      throw new WorkerLockLostError(job.id);
    }

    const [rawLatestProject] = await tx
      .select()
      .from(projects)
      .where(eq(projects.id, project.id))
      .limit(1);

    if (!rawLatestProject) return;
    const latestProject = decryptProjectRow(rawLatestProject);

    const rawLatestItems = await tx
      .select()
      .from(briefItems)
      .where(eq(briefItems.projectId, project.id))
      .orderBy(asc(briefItems.sortOrder));
    const latestItems = rawLatestItems.map((i) => decryptBriefItemRow(i));

    const itemById = new Map(latestItems.map((i) => [i.id, i]));
    const nextVersion = latestProject.currentVersion + 1;
    const now = new Date();

    // 1. Update question clarity evaluations (+ extracted answers for pasted replies)
    if (link) {
      for (const ev of resolution.questionEvaluations) {
        if (ev.answerClarity === 'not_addressed') continue;
        const qPatch: Partial<typeof clarificationQuestions.$inferInsert> = {
          answerClarity: ev.answerClarity,
        };
        if (isPastedReply && ev.extractedAnswer) {
          const encAnswer = encryptClarificationQuestionFields(
            ev.questionId,
            link.id,
            { answerText: ev.extractedAnswer },
          );
          qPatch.answerText = encAnswer.answerText ?? ev.extractedAnswer;
          qPatch.answeredAt = now;
        }
        await tx
          .update(clarificationQuestions)
          .set(qPatch)
          .where(
            and(
              eq(clarificationQuestions.id, ev.questionId),
              eq(clarificationQuestions.linkId, link.id),
            ),
          );
      }
    }

    // 2. Apply verified updates to unlocked brief items & build diff
    const diff: BriefDiff = {
      flippedToConfirmed: [],
      added: [],
      changed: [],
      dropped: [],
    };

    for (const upd of resolution.itemUpdates) {
      const prev = itemById.get(upd.itemId);
      if (!prev || prev.isLockedByFreelancer) continue;

      const nextVerbatim = upd.verbatimQuote ?? prev.verbatimQuote;
      const encItemUpdate = encryptBriefItemFields(prev.id, project.id, {
        value: upd.newValue,
        verbatimQuote: nextVerbatim,
      });

      await tx
        .update(briefItems)
        .set({
          value: encItemUpdate.value,
          status: upd.newStatus,
          verbatimQuote: encItemUpdate.verbatimQuote,
          resolvedInVersion:
            upd.newStatus === 'confirmed' ? nextVersion : prev.resolvedInVersion,
          updatedAt: now,
        })
        .where(eq(briefItems.id, prev.id));

      if (prev.status !== 'confirmed' && upd.newStatus === 'confirmed') {
        diff.flippedToConfirmed.push({
          itemId: prev.id,
          label: prev.label,
          previousValue: prev.value,
          newValue: upd.newValue,
        });
      } else if (prev.value !== upd.newValue) {
        diff.changed.push({
          itemId: prev.id,
          label: prev.label,
          previousValue: prev.value,
          newValue: upd.newValue,
        });
      }
    }

    // 3. Insert newly surfaced brief items from client replies
    let maxSort = latestItems.reduce(
      (max, item) => Math.max(max, item.sortOrder),
      0,
    );
    const createdItemByFieldKey = new Map<string, string>();

    for (const added of resolution.newItems) {
      const newItemId = newId();
      maxSort += 1;

      const encNewItem = encryptBriefItemFields(newItemId, project.id, {
        label: added.label,
        value: added.value,
        verbatimQuote: added.verbatimQuote,
      });

      await tx.insert(briefItems).values({
        id: newItemId,
        projectId: project.id,
        category: added.category,
        fieldKey: added.fieldKey,
        label: encNewItem.label,
        value: encNewItem.value,
        status: added.status,
        verbatimQuote: encNewItem.verbatimQuote,
        resolvedInVersion: added.status === 'confirmed' ? nextVersion : null,
        sortOrder: maxSort,
        createdAt: now,
        updatedAt: now,
      });

      createdItemByFieldKey.set(added.fieldKey, newItemId);
      diff.added.push({
        itemId: newItemId,
        label: added.label,
        status: added.status,
        value: added.value,
      });
    }

    // 4. Sync existing tasks & insert any newly revealed tasks
    let tasksUnblockedCount = 0;
    const latestTasks = await tx
      .select()
      .from(tasks)
      .where(eq(tasks.projectId, project.id));
    const taskById = new Map(latestTasks.map((t) => [t.id, t]));

    for (const tu of resolution.taskUpdates) {
      const existingTask = taskById.get(tu.taskId);
      if (!existingTask || existingTask.status === 'done') continue;
      if (existingTask.status !== tu.newStatus) {
        await tx
          .update(tasks)
          .set({ status: tu.newStatus, updatedAt: now })
          .where(eq(tasks.id, existingTask.id));

        if (
          existingTask.status === 'blocked_waiting_on_client' &&
          tu.newStatus === 'ready_to_start'
        ) {
          tasksUnblockedCount += 1;
        }
      }
    }

    let maxTaskPos = latestTasks.reduce(
      (max, t) => Math.max(max, t.position),
      0,
    );
    const existingFieldKeyToItemId = new Map<string, string>();
    for (const i of latestItems) {
      if (i.fieldKey) existingFieldKeyToItemId.set(i.fieldKey, i.id);
    }

    for (const nt of resolution.newTasks) {
      maxTaskPos += 1;
      const linkedItemId = nt.linkedFieldKey
        ? createdItemByFieldKey.get(nt.linkedFieldKey) ??
          existingFieldKeyToItemId.get(nt.linkedFieldKey) ??
          null
        : null;

      await tx.insert(tasks).values({
        id: newId(),
        workspaceId: latestProject.workspaceId,
        projectId: project.id,
        briefItemId: linkedItemId,
        title: nt.title,
        status: nt.status,
        estimatedHours: nt.estimatedHours,
        position: maxTaskPos,
        createdAt: now,
        updatedAt: now,
      });

      if (nt.status === 'ready_to_start') {
        tasksUnblockedCount += 1;
      }
    }

    // 5. Recompute brief version snapshot & project risk/priority
    const rawRefreshedItems = await tx
      .select()
      .from(briefItems)
      .where(eq(briefItems.projectId, project.id))
      .orderBy(asc(briefItems.sortOrder));
    const refreshedItems = rawRefreshedItems.map((i) => decryptBriefItemRow(i));

    const updatedDeadlineText =
      resolution.deadlineText ?? latestProject.deadlineText;
    const updatedBudgetText = resolution.budgetText ?? latestProject.budgetText;

    const combinedSignalText = [
      latestProject.rawMessage,
      isPastedReply ? (pastedReplyText ?? '') : '',
      updatedDeadlineText !== 'To be confirmed' ? updatedDeadlineText : '',
      updatedBudgetText !== 'To be confirmed' ? updatedBudgetText : '',
    ]
      .filter(Boolean)
      .join(' ');

    const signals = scanMessageSignals(combinedSignalText);
    const recalculated = computePriorityAndRisk(
      signals,
      refreshedItems.map((i) => ({
        category: i.category as 'deliverable',
        fieldKey: i.fieldKey,
        label: i.label,
        value: i.value,
        status: i.status as 'confirmed' | 'unclear' | 'missing',
        verbatimQuote: i.verbatimQuote,
        quoteStart: i.quoteStart,
        quoteEnd: i.quoteEnd,
        sortOrder: i.sortOrder,
      })),
    );

    const snapshot: BriefSnapshot = {
      summary: resolution.summary,
      deadlineText: updatedDeadlineText,
      budgetText: updatedBudgetText,
      estimatedHoursMin: latestProject.estimatedHoursMin,
      estimatedHoursMax: latestProject.estimatedHoursMax,
      items: refreshedItems.map((i) => ({
        id: i.id,
        category: i.category,
        fieldKey: i.fieldKey,
        label: i.label,
        value: i.value,
        status: i.status as 'confirmed' | 'unclear' | 'missing',
        verbatimQuote: i.verbatimQuote,
      })),
    };

    const nextTriageStatus =
      latestProject.triageStatus === 'needs_reply' ||
      latestProject.triageStatus === 'ready_to_build'
        ? recalculated.triageStatus
        : latestProject.triageStatus;

    const encProjectPatch = encryptProjectFields(
      project.id,
      latestProject.workspaceId,
      {
        summary: resolution.summary,
        deadlineText: updatedDeadlineText,
        budgetText: updatedBudgetText,
      },
    );

    await tx
      .update(projects)
      .set({
        summary: encProjectPatch.summary,
        deadlineText: encProjectPatch.deadlineText,
        budgetText: encProjectPatch.budgetText,
        priorityScore: recalculated.priorityScore,
        riskLevel: recalculated.riskLevel,
        triageStatus: nextTriageStatus,
        currentVersion: nextVersion,
        lastAnalyzedAt: now,
        updatedAt: now,
      })
      .where(eq(projects.id, project.id));

    const versionSourceType = isPastedReply ? 'pasted_reply' : 'client_link_reply';

    const integritySig = signBriefVersion({
      projectId: project.id,
      versionNumber: nextVersion,
      sourceType: versionSourceType,
      snapshotJson: snapshot,
      diffJson: diff,
    });

    const versionId = newId();
    const encVersion = encryptBriefVersionFields(versionId, project.id, {
      snapshotJson: snapshot,
      diffJson: diff,
    });

    await tx.insert(briefVersions).values({
      id: versionId,
      projectId: project.id,
      versionNumber: nextVersion,
      sourceType: versionSourceType,
      snapshotJson: encVersion.snapshotJson as BriefSnapshot,
      diffJson: encVersion.diffJson as BriefDiff,
      integritySig,
      createdAt: now,
    });

    const summaryParts = [
      `Version ${nextVersion}`,
      diff.flippedToConfirmed.length > 0
        ? `${diff.flippedToConfirmed.length} requirement${diff.flippedToConfirmed.length === 1 ? '' : 's'} confirmed`
        : null,
      tasksUnblockedCount > 0
        ? `${tasksUnblockedCount} task${tasksUnblockedCount === 1 ? '' : 's'} ready`
        : null,
    ]
      .filter(Boolean)
      .join(' · ');

    await tx.insert(activityEvents).values({
      id: newId(),
      workspaceId: latestProject.workspaceId,
      projectId: project.id,
      eventType: 'version_updated',
      title: `Brief updated from ${latestProject.clientName}'s ${isPastedReply ? 'pasted reply' : 'reply'}`,
      detail: summaryParts,
      createdAt: now,
    });

    const messageId = newId();
    const messageMeta = {
      providerUsed: resolution.providerUsed,
      roundNumber: link?.roundNumber ?? null,
      versionNumber: nextVersion,
      sourceType: versionSourceType,
      channel:
        typeof decryptedPayload.channel === 'string'
          ? decryptedPayload.channel
          : null,
    };
    const encMessage = encryptProjectMessageFields(messageId, project.id, {
      content: resolution.freelancerDigest,
      metadataJson: messageMeta,
    });

    await tx.insert(projectMessages).values({
      id: messageId,
      projectId: project.id,
      role: 'assistant',
      messageKind: 'client_reply_summary',
      content: encMessage.content,
      metadataJson: encMessage.metadataJson as Record<string, unknown>,
      createdAt: now,
    });

    throwIfAborted(signal, 'worker_job:resolve_client_reply');
  });
}

async function executeAnalyzeBriefJob(
  job: WorkerJob,
  signal?: AbortSignal,
): Promise<void> {
  const db = getDb();
  const [rawProject] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, job.projectId))
    .limit(1);

  if (!rawProject) return;
  const project = decryptProjectRow(rawProject);

  const analysis = await analyzeClientMessage({
    rawMessage: project.rawMessage,
    clientName: project.clientName,
    title: project.title,
    signal,
  });

  if (signal?.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new TimeoutError('worker_job:analyze_brief', 45_000);
  }

  await db.transaction(async (tx) => {
    throwIfAborted(signal, 'worker_job:analyze_brief');
    await tx.execute(sql`SET LOCAL statement_timeout = '35000'`);

    const [activeLock] = await tx
      .select({ id: workerJobs.id })
      .from(workerJobs)
      .where(
        and(
          eq(workerJobs.id, job.id),
          eq(workerJobs.status, 'processing'),
          job.workerId ? eq(workerJobs.workerId, job.workerId) : sql`true`,
        ),
      )
      .for('update')
      .limit(1);

    if (!activeLock) {
      throw new WorkerLockLostError(job.id);
    }

    const [rawLatestProject] = await tx
      .select()
      .from(projects)
      .where(eq(projects.id, project.id))
      .limit(1);
    if (!rawLatestProject) return;
    const latestProject = decryptProjectRow(rawLatestProject);

    const rawExistingItems = await tx
      .select()
      .from(briefItems)
      .where(eq(briefItems.projectId, project.id));
    const existingItems = rawExistingItems.map((i) => decryptBriefItemRow(i));

    const existingByFieldKey = new Map<string, (typeof existingItems)[number]>();
    for (const item of existingItems) {
      if (item.fieldKey) existingByFieldKey.set(item.fieldKey, item);
    }

    const nextVersion = latestProject.currentVersion + 1;
    const now = new Date();
    const diff: BriefDiff = {
      flippedToConfirmed: [],
      added: [],
      changed: [],
      dropped: [],
    };
    let maxSort = existingItems.reduce(
      (max, item) => Math.max(max, item.sortOrder),
      0,
    );

    for (const item of analysis.items) {
      const existing = item.fieldKey
        ? existingByFieldKey.get(item.fieldKey)
        : undefined;
      if (existing) {
        if (existing.isLockedByFreelancer) continue;
        if (existing.value !== item.value || existing.status !== item.status) {
          const nextVerbatim = item.verbatimQuote ?? existing.verbatimQuote;
          const encExistingUpd = encryptBriefItemFields(
            existing.id,
            project.id,
            {
              value: item.value,
              verbatimQuote: nextVerbatim,
            },
          );
          await tx
            .update(briefItems)
            .set({
              value: encExistingUpd.value,
              status: item.status,
              verbatimQuote: encExistingUpd.verbatimQuote,
              quoteStart: item.quoteStart ?? existing.quoteStart,
              quoteEnd: item.quoteEnd ?? existing.quoteEnd,
              resolvedInVersion:
                item.status === 'confirmed'
                  ? nextVersion
                  : existing.resolvedInVersion,
              updatedAt: now,
            })
            .where(eq(briefItems.id, existing.id));

          if (existing.status !== 'confirmed' && item.status === 'confirmed') {
            diff.flippedToConfirmed.push({
              itemId: existing.id,
              label: existing.label,
              previousValue: existing.value,
              newValue: item.value,
            });
          } else {
            diff.changed.push({
              itemId: existing.id,
              label: existing.label,
              previousValue: existing.value,
              newValue: item.value,
            });
          }
        }
      } else {
        maxSort += 1;
        const newItemId = newId();
        const encNewItem = encryptBriefItemFields(newItemId, project.id, {
          label: item.label,
          value: item.value,
          verbatimQuote: item.verbatimQuote,
        });
        await tx.insert(briefItems).values({
          id: newItemId,
          projectId: project.id,
          category: item.category,
          fieldKey: item.fieldKey,
          label: encNewItem.label,
          value: encNewItem.value,
          status: item.status,
          verbatimQuote: encNewItem.verbatimQuote,
          quoteStart: item.quoteStart,
          quoteEnd: item.quoteEnd,
          isLockedByFreelancer: false,
          resolvedInVersion: item.status === 'confirmed' ? nextVersion : null,
          sortOrder: maxSort,
        });
        diff.added.push({
          itemId: newItemId,
          label: item.label,
          status: item.status,
          value: item.value,
        });
      }
    }

    const rawRefreshedItems = await tx
      .select()
      .from(briefItems)
      .where(eq(briefItems.projectId, project.id))
      .orderBy(asc(briefItems.sortOrder));
    const refreshedItems = rawRefreshedItems.map((i) => decryptBriefItemRow(i));

    const snapshot: BriefSnapshot = {
      summary: analysis.summary,
      deadlineText: analysis.deadlineText,
      budgetText: analysis.budgetText,
      estimatedHoursMin: analysis.estimatedHoursMin,
      estimatedHoursMax: analysis.estimatedHoursMax,
      items: refreshedItems.map((i) => ({
        id: i.id,
        category: i.category,
        fieldKey: i.fieldKey,
        label: i.label,
        value: i.value,
        status: i.status as 'confirmed' | 'unclear' | 'missing',
        verbatimQuote: i.verbatimQuote,
      })),
    };

    const integritySig = signBriefVersion({
      projectId: project.id,
      versionNumber: nextVersion,
      sourceType: 'initial_analysis',
      snapshotJson: snapshot,
      diffJson: diff,
    });

    const encProjectAnalyze = encryptProjectFields(
      project.id,
      latestProject.workspaceId,
      {
        summary: analysis.summary,
        deadlineText: analysis.deadlineText,
        budgetText: analysis.budgetText,
      },
    );

    await tx
      .update(projects)
      .set({
        summary: encProjectAnalyze.summary,
        deadlineText: encProjectAnalyze.deadlineText,
        budgetText: encProjectAnalyze.budgetText,
        priorityScore: analysis.priorityScore,
        riskLevel: analysis.riskLevel,
        currentVersion: nextVersion,
        lastAnalyzedAt: now,
        updatedAt: now,
      })
      .where(eq(projects.id, project.id));

    const versionId = newId();
    const encVersion = encryptBriefVersionFields(versionId, project.id, {
      snapshotJson: snapshot,
      diffJson: diff,
    });

    await tx.insert(briefVersions).values({
      id: versionId,
      projectId: project.id,
      versionNumber: nextVersion,
      sourceType: 'initial_analysis',
      snapshotJson: encVersion.snapshotJson as BriefSnapshot,
      diffJson: encVersion.diffJson as BriefDiff,
      integritySig,
      createdAt: now,
    });

    throwIfAborted(signal, 'worker_job:analyze_brief');
  });
}

export async function processWorkerJob(job: WorkerJob): Promise<void> {
  await withTimeout(
    async (signal) => {
      if (job.jobType === 'resolve_client_reply') {
        await executeResolveClientReplyJob(job, signal);
        return;
      }

      if (job.jobType === 'analyze_brief') {
        await executeAnalyzeBriefJob(job, signal);
      }
    },
    45_000,
    `worker_job:${job.jobType}`,
  );
}

/**
 * Atomically claims a specific pending worker job row and executes it
 * immediately inside the request lifecycle. Safe against double-claiming
 * alongside `/api/workers/process`.
 */
export async function processClaimedWorkerJobById(
  jobId: string,
  workerId: string,
): Promise<'completed' | 'skipped' | 'pending_retry' | 'failed'> {
  const db = getDb();

  const claimed = await db.execute<WorkerJob>(sql`
    update worker_jobs
    set
      status = 'processing',
      attempts = attempts + 1,
      worker_id = ${workerId},
      locked_at = now()
    where id = ${jobId}
      and status = 'pending'
    returning
      id,
      workspace_id as "workspaceId",
      project_id as "projectId",
      link_id as "linkId",
      job_type as "jobType",
      status,
      attempts,
      max_attempts as "maxAttempts",
      payload,
      last_error as "lastError",
      worker_id as "workerId",
      next_run_at as "nextRunAt",
      locked_at as "lockedAt",
      completed_at as "completedAt",
      created_at as "createdAt"
  `);

  const job = claimed.rows[0];
  if (!job) {
    return 'skipped';
  }

  try {
    await processWorkerJob(job);
    const markedCompleted = await completeWorkerJob(job.id, job.workerId);
    return markedCompleted ? 'completed' : 'skipped';
  } catch (error) {
    if (error instanceof WorkerLockLostError) {
      return 'skipped';
    }
    const message = error instanceof Error ? error.message : 'Worker job failed';
    console.error(`Worker job ${job.id} (${job.jobType}) failed:`, error);
    const nextState = await failWorkerJob(job.id, message, job.workerId);
    return nextState === 'pending' ? 'pending_retry' : 'failed';
  }
}
