import type {
  AnalyzedBriefResult,
  GeneratedTaskDraft,
  PrioritizedQuestion,
  RuleSignalReport,
  VerifiedBriefItem,
} from '@/lib/analyzer/types';

const URGENCY_PATTERNS = [
  /\basap\b/gi,
  /\burgent(?:ly)?\b/gi,
  /\bimmediately\b/gi,
  /\btomorrow\b/gi,
  /\btonight\b/gi,
  /\btoday\b/gi,
  /\bthis\s+(?:friday|monday|week|weekend)\b/gi,
  /\bby\s+eod\b/gi,
  /\bquickly\b/gi,
  /\brush\b/gi,
  /\bsoon(?:ish)?\b/gi,
  /\bfast\b/gi,
];

const VAGUE_PATTERNS = [
  /\bmodern\b/gi,
  /\bclean\b/gi,
  /\bsimple\b/gi,
  /\bnice\b/gi,
  /\bawesome\b/gi,
  /\bsomething\s+like\b/gi,
  /\bfigure\s+(?:it\s+)?out\s+later\b/gi,
  /\btbd\b/gi,
  /\bmaybe\b/gi,
  /\bprobably\b/gi,
  /\bkind\s+of\b/gi,
  /\betc\.?\b/gi,
  /\bbudget\s+is\s+tight\b/gi,
  /\bkeep\s+it\s+(?:simple|quick|cheap|tight)\b/gi,
  /\bneed\s+advice\b/gi,
];

const EXPLICIT_DATE_PATTERN =
  /\b(?:\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s*\d{4})?|\d{4}-\d{2}-\d{2})\b/i;

const EXPLICIT_BUDGET_PATTERN =
  /(?:[$€£₹]\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*[kK])?|\b\d[\d,]*(?:\.\d{1,2})?\s*(?:usd|eur|inr|dollars?|bucks)\b)/i;

function collectMatches(
  rawMessage: string,
  patterns: RegExp[],
): Array<{ phrase: string; start: number; end: number }> {
  const found: Array<{ phrase: string; start: number; end: number }> = [];
  const seenRanges = new Set<string>();

  for (const baseRegex of patterns) {
    const regex = new RegExp(baseRegex.source, baseRegex.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(rawMessage)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const key = `${start}:${end}`;
      if (!seenRanges.has(key)) {
        seenRanges.add(key);
        found.push({ phrase: match[0], start, end });
      }
    }
  }

  return found.sort((a, b) => a.start - b.start);
}

/**
 * Deterministic rule scanner: catches urgency keywords, vague wording, and
 * explicit date/budget anchors before and alongside AI analysis.
 */
export function scanMessageSignals(rawMessage: string): RuleSignalReport {
  const urgencyMatches = collectMatches(rawMessage, URGENCY_PATTERNS);
  const vagueMatches = collectMatches(rawMessage, VAGUE_PATTERNS);
  const hasExplicitDate = EXPLICIT_DATE_PATTERN.test(rawMessage);
  const hasExplicitBudget = EXPLICIT_BUDGET_PATTERN.test(rawMessage);

  let ruleScore = 15;
  ruleScore += Math.min(25, urgencyMatches.length * 10);
  ruleScore += Math.min(25, vagueMatches.length * 8);
  if (!hasExplicitDate) ruleScore += 18;
  if (!hasExplicitBudget) ruleScore += 12;
  if (rawMessage.trim().length < 120) ruleScore += 10;

  return {
    urgencyMatches,
    vagueMatches,
    hasExplicitDate,
    hasExplicitBudget,
    ruleScore: Math.min(100, ruleScore),
  };
}

/**
 * Strictly verifies that an AI-claimed verbatim quote exists in `rawMessage`.
 * Strips surrounding quotation marks and falls back to whitespace-collapsed
 * matching, returning exact character offsets or null if ungrounded.
 */
export function verifyQuoteInText(
  rawMessage: string,
  candidateQuote: string | null | undefined,
): { verbatimQuote: string; quoteStart: number; quoteEnd: number } | null {
  if (!candidateQuote) return null;

  const cleaned = candidateQuote
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .trim();

  if (cleaned.length < 2) return null;

  // 1. Exact substring match
  const exactIdx = rawMessage.indexOf(cleaned);
  if (exactIdx !== -1) {
    return {
      verbatimQuote: rawMessage.slice(exactIdx, exactIdx + cleaned.length),
      quoteStart: exactIdx,
      quoteEnd: exactIdx + cleaned.length,
    };
  }

  // 2. Case-insensitive exact match
  const lowerIdx = rawMessage.toLowerCase().indexOf(cleaned.toLowerCase());
  if (lowerIdx !== -1) {
    return {
      verbatimQuote: rawMessage.slice(lowerIdx, lowerIdx + cleaned.length),
      quoteStart: lowerIdx,
      quoteEnd: lowerIdx + cleaned.length,
    };
  }

  // 3. Whitespace-tolerant regex match mapped back to exact rawMessage span
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    const escaped = tokens.map((t) =>
      t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    );
    const flexPattern = new RegExp(escaped.join('\\s+'), 'i');
    const flexMatch = flexPattern.exec(rawMessage);
    if (flexMatch) {
      return {
        verbatimQuote: flexMatch[0],
        quoteStart: flexMatch.index,
        quoteEnd: flexMatch.index + flexMatch[0].length,
      };
    }
  }

  return null;
}

export function computePriorityAndRisk(
  signals: RuleSignalReport,
  items: VerifiedBriefItem[],
): {
  priorityScore: number;
  riskLevel: 'high' | 'medium' | 'low';
  triageStatus: 'needs_reply' | 'ready_to_build';
} {
  const unclearCount = items.filter((i) => i.status === 'unclear').length;
  const missingCount = items.filter((i) => i.status === 'missing').length;
  const contradictionCount = items.filter(
    (i) => i.category === 'contradiction' && i.status !== 'confirmed',
  ).length;
  const unresolvedCount = unclearCount + missingCount;

  // Once all brief items are confirmed cleanly, raw-message ambiguity signals
  // from the initial email no longer hold the brief in a high-risk state.
  const baseRuleWeight =
    unresolvedCount === 0 && contradictionCount === 0
      ? Math.min(20, Math.round(signals.ruleScore * 0.2))
      : Math.round(signals.ruleScore * 0.45);

  let score = baseRuleWeight;
  score += Math.min(24, missingCount * 8);
  score += Math.min(24, unclearCount * 8);
  score += Math.min(20, contradictionCount * 15);
  score = Math.max(10, Math.min(99, score));

  const riskLevel: 'high' | 'medium' | 'low' =
    score >= 70 || contradictionCount > 0 || unresolvedCount >= 3
      ? 'high'
      : score >= 40 || unresolvedCount >= 1
        ? 'medium'
        : 'low';

  const triageStatus: 'needs_reply' | 'ready_to_build' =
    unresolvedCount > 0 ? 'needs_reply' : 'ready_to_build';

  return { priorityScore: score, riskLevel, triageStatus };
}

/**
 * Deterministic fallback analyzer when neither Gemini nor OpenRouter is
 * configured or reachable. Guarantees BriefReady stays functional offline
 * without ever inventing facts.
 */
export function buildRuleOnlyAnalysis(
  rawMessage: string,
  signals: RuleSignalReport,
  overrides?: { title?: string; clientName?: string },
): AnalyzedBriefResult {
  const items: VerifiedBriefItem[] = [];
  let sortOrder = 1;

  // Capture detected deliverables/sentences conservatively
  const sentences = rawMessage
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);

  if (sentences.length > 0) {
    const firstSentence = sentences[0].slice(0, 180);
    const verified = verifyQuoteInText(rawMessage, firstSentence);
    items.push({
      category: 'deliverable',
      fieldKey: 'primary_request',
      label: 'Primary Client Request',
      value: firstSentence,
      status: signals.vagueMatches.length > 0 ? 'unclear' : 'confirmed',
      verbatimQuote: verified?.verbatimQuote ?? null,
      quoteStart: verified?.quoteStart ?? null,
      quoteEnd: verified?.quoteEnd ?? null,
      sortOrder: sortOrder++,
    });
  }

  for (const u of signals.urgencyMatches.slice(0, 2)) {
    items.push({
      category: 'vague_term',
      fieldKey: 'deadline',
      label: 'Vague Timeline / Urgency',
      value: `To be confirmed (vague urgency: "${u.phrase}")`,
      status: 'unclear',
      verbatimQuote: u.phrase,
      quoteStart: u.start,
      quoteEnd: u.end,
      sortOrder: sortOrder++,
    });
  }

  for (const v of signals.vagueMatches.slice(0, 2)) {
    items.push({
      category: 'vague_term',
      fieldKey: `vague_${sortOrder}`,
      label: 'Ambiguous Scope Phrase',
      value: `To be confirmed ("${v.phrase}" lacks measurable spec)`,
      status: 'unclear',
      verbatimQuote: v.phrase,
      quoteStart: v.start,
      quoteEnd: v.end,
      sortOrder: sortOrder++,
    });
  }

  if (!signals.hasExplicitDate && signals.urgencyMatches.length === 0) {
    items.push({
      category: 'missing_info',
      fieldKey: 'deadline',
      label: 'Delivery Deadline',
      value: 'To be confirmed',
      status: 'missing',
      verbatimQuote: null,
      quoteStart: null,
      quoteEnd: null,
      sortOrder: sortOrder++,
    });
  }

  if (!signals.hasExplicitBudget) {
    items.push({
      category: 'missing_info',
      fieldKey: 'budget',
      label: 'Approved Budget Range',
      value: 'To be confirmed',
      status: 'missing',
      verbatimQuote: null,
      quoteStart: null,
      quoteEnd: null,
      sortOrder: sortOrder++,
    });
  }

  const hasContentOwnerCue =
    /\b(copy|content|logo|figma|assets|branding|designs?)\b/i.test(rawMessage);
  if (!hasContentOwnerCue || /\blater\b/i.test(rawMessage)) {
    items.push({
      category: 'missing_info',
      fieldKey: 'content_owner',
      label: 'Content, Brand Assets & Copy Owner',
      value: 'To be confirmed',
      status: 'missing',
      verbatimQuote: null,
      quoteStart: null,
      quoteEnd: null,
      sortOrder: sortOrder++,
    });
  }

  const budgetMatch = EXPLICIT_BUDGET_PATTERN.exec(rawMessage);
  const dateMatch = EXPLICIT_DATE_PATTERN.exec(rawMessage);

  const deadlineText = dateMatch
    ? dateMatch[0]
    : signals.urgencyMatches.length > 0
      ? `To be confirmed (client wrote "${signals.urgencyMatches[0].phrase}")`
      : 'To be confirmed';

  const budgetText = budgetMatch ? budgetMatch[0] : 'To be confirmed';

  const questions: PrioritizedQuestion[] = [];
  if (!dateMatch) {
    questions.push({
      priorityOrder: questions.length + 1,
      questionText:
        'What exact calendar date do you need the final project launched, and when would you like a staging review?',
      whyItMatters: 'Replaces vague urgency with a firm milestone date.',
      linkedFieldKey: 'deadline',
    });
  }
  if (!budgetMatch) {
    questions.push({
      priorityOrder: questions.length + 1,
      questionText:
        'What is your target budget range for this initial release?',
      whyItMatters: 'Ensures scope and engineering depth match your budget.',
      linkedFieldKey: 'budget',
    });
  }
  questions.push({
    priorityOrder: questions.length + 1,
    questionText:
      'Which exact pages, core features, or integrations must be included in v1 (and what can wait for v2)?',
    whyItMatters: 'Prevents hidden feature creep mid-build.',
    linkedFieldKey: 'primary_request',
  });
  questions.push({
    priorityOrder: questions.length + 1,
    questionText:
      'Who is providing the final copy, logos, and design references, and when will they be ready?',
    whyItMatters: 'Avoids project stalls waiting on client content.',
    linkedFieldKey: 'content_owner',
  });
  questions.push({
    priorityOrder: questions.length + 1,
    questionText:
      'What specific outcome or acceptance criteria will tell us this project is 100% done?',
    whyItMatters: 'Establishes a clear definition of done before kickoff.',
    linkedFieldKey: 'acceptance_criteria',
  });

  const { priorityScore, riskLevel, triageStatus } = computePriorityAndRisk(
    signals,
    items,
  );

  const tasks: GeneratedTaskDraft[] = items.slice(0, 4).map((item) => ({
    title:
      item.status === 'confirmed'
        ? `Execute: ${item.label}`
        : `Clarify with client: ${item.label}`,
    status:
      item.status === 'confirmed'
        ? 'ready_to_start'
        : 'blocked_waiting_on_client',
    estimatedHours: item.status === 'confirmed' ? 4 : 1,
    linkedFieldKey: item.fieldKey,
  }));

  const wordCount = rawMessage.trim().split(/\s+/).length;
  const estMin = Math.max(4, Math.min(32, Math.round(wordCount / 6) * 2));
  const estMax = estMin + 8;

  const fallbackTitle =
    overrides?.title?.trim() ||
    sentences[0]?.slice(0, 56).replace(/[.,;:!?]+$/, '') ||
    'New Client Request';

  return {
    title: fallbackTitle,
    clientName: overrides?.clientName?.trim() || 'Client',
    summary:
      'Rule-scanned brief created without silent assumptions. Review highlighted quotes and confirm open "To be confirmed" items before committing.',
    deadlineText,
    budgetText,
    estimatedHoursMin: estMin,
    estimatedHoursMax: estMax,
    priorityScore,
    riskLevel,
    triageStatus,
    items,
    questions: questions.slice(0, 5),
    tasks,
    signals,
    providerUsed: 'rules_fallback',
  };
}
