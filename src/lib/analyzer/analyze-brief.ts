import { generateStructuredBriefAnalysis } from '@/lib/analyzer/ai-client';
import {
  buildRuleOnlyAnalysis,
  computePriorityAndRisk,
  scanMessageSignals,
  verifyQuoteInText,
} from '@/lib/analyzer/rules';
import type {
  AnalyzedBriefResult,
  GeneratedTaskDraft,
  PrioritizedQuestion,
  VerifiedBriefItem,
} from '@/lib/analyzer/types';

export interface AnalyzeBriefOptions {
  rawMessage: string;
  clientName?: string;
  title?: string;
  signal?: AbortSignal;
}

/**
 * Runs the hybrid rule + AI analysis pipeline with strict verbatim quote
 * verification so hallucinated quotes or guessed facts cannot enter Neon DB.
 */
export async function analyzeClientMessage(
  options: AnalyzeBriefOptions,
): Promise<AnalyzedBriefResult> {
  const rawMessage = options.rawMessage.trim();
  const signals = scanMessageSignals(rawMessage);

  const aiOutcome = await generateStructuredBriefAnalysis(
    rawMessage,
    signals,
    options.signal,
  );
  if (!aiOutcome) {
    return buildRuleOnlyAnalysis(rawMessage, signals, {
      title: options.title,
      clientName: options.clientName,
    });
  }

  const { payload, provider } = aiOutcome;

  // Enforce deterministic quote verification on every AI-extracted item
  const verifiedItems: VerifiedBriefItem[] = payload.items.map((item, idx) => {
    const verified = verifyQuoteInText(rawMessage, item.verbatimQuote);

    // Anti-assumption rule: a "confirmed" item MUST have a verified supporting quote
    let normalizedStatus = item.status;
    let normalizedValue = item.value;

    if (normalizedStatus === 'confirmed' && !verified) {
      normalizedStatus = 'unclear';
      if (!normalizedValue.toLowerCase().includes('to be confirmed')) {
        normalizedValue = `${normalizedValue} (quote unverified — please confirm)`;
      }
    }

    if (normalizedStatus === 'missing' && !normalizedValue.trim()) {
      normalizedValue = 'To be confirmed';
    }

    return {
      category: item.category,
      fieldKey: item.fieldKey ?? null,
      label: item.label,
      value: normalizedValue,
      status: normalizedStatus,
      verbatimQuote: verified?.verbatimQuote ?? null,
      quoteStart: verified?.quoteStart ?? null,
      quoteEnd: verified?.quoteEnd ?? null,
      sortOrder: idx + 1,
    };
  });

  // Deterministic safety net: if rules caught urgency without a date, make sure
  // an unclear deadline item exists even if the LLM overlooked it.
  const hasDeadlineItem = verifiedItems.some(
    (i) => i.fieldKey === 'deadline' || /\bdeadline|timeline|launch\b/i.test(i.label),
  );
  if (!hasDeadlineItem && (!signals.hasExplicitDate || signals.urgencyMatches.length > 0)) {
    const firstUrgency = signals.urgencyMatches[0];
    verifiedItems.push({
      category: firstUrgency ? 'vague_term' : 'missing_info',
      fieldKey: 'deadline',
      label: 'Delivery Deadline',
      value: firstUrgency
        ? `To be confirmed (vague urgency: "${firstUrgency.phrase}")`
        : 'To be confirmed',
      status: firstUrgency ? 'unclear' : 'missing',
      verbatimQuote: firstUrgency?.phrase ?? null,
      quoteStart: firstUrgency?.start ?? null,
      quoteEnd: firstUrgency?.end ?? null,
      sortOrder: verifiedItems.length + 1,
    });
  }

  const questions: PrioritizedQuestion[] = payload.questions
    .slice(0, 5)
    .sort((a, b) => a.priorityOrder - b.priorityOrder)
    .map((q, index) => ({
      priorityOrder: index + 1,
      questionText: q.questionText,
      whyItMatters: q.whyItMatters,
      linkedFieldKey: q.linkedFieldKey ?? null,
    }));

  const tasks: GeneratedTaskDraft[] = payload.tasks.map((t) => ({
    title: t.title,
    status: t.status,
    estimatedHours: t.estimatedHours,
    linkedFieldKey: t.linkedFieldKey ?? null,
  }));

  const { priorityScore, riskLevel, triageStatus } = computePriorityAndRisk(
    signals,
    verifiedItems,
  );

  const estimatedHoursMin = Math.max(1, payload.estimatedHoursMin);
  const estimatedHoursMax = Math.max(estimatedHoursMin, payload.estimatedHoursMax);

  return {
    title: options.title?.trim() || payload.title,
    clientName: options.clientName?.trim() || payload.clientName || 'Client',
    summary: payload.summary,
    deadlineText:
      !signals.hasExplicitDate &&
      payload.deadlineText.toLowerCase() !== 'to be confirmed' &&
      !payload.deadlineText.toLowerCase().includes('unclear') &&
      !payload.deadlineText.toLowerCase().includes('to be confirmed')
        ? `Unclear (${payload.deadlineText})`
        : payload.deadlineText,
    budgetText: payload.budgetText,
    estimatedHoursMin,
    estimatedHoursMax,
    priorityScore,
    riskLevel,
    triageStatus,
    items: verifiedItems,
    questions,
    tasks,
    signals,
    providerUsed: provider,
  };
}
