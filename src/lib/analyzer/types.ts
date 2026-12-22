import { z } from 'zod';

export const briefItemStatusSchema = z.enum(['confirmed', 'unclear', 'missing']);
export const briefItemCategorySchema = z.enum([
  'deliverable',
  'constraint',
  'vague_term',
  'missing_info',
  'contradiction',
]);

export const aiExtractedItemSchema = z.object({
  category: briefItemCategorySchema,
  fieldKey: z.string().trim().min(1).max(64).nullish(),
  label: z.string().trim().min(2).max(140),
  value: z.string().trim().min(1).max(500),
  status: briefItemStatusSchema,
  verbatimQuote: z.string().trim().max(400).nullish(),
});

export const aiQuestionSchema = z.object({
  questionText: z.string().trim().min(5).max(320),
  whyItMatters: z
    .string()
    .trim()
    .min(3)
    .max(240)
    .nullish()
    .transform((v) => v ?? 'Resolves open project risk.'),
  linkedFieldKey: z.string().trim().max(64).nullish(),
  priorityOrder: z.coerce
    .number()
    .transform((n) => Math.min(5, Math.max(1, Math.round(n)))),
});

export const aiTaskSchema = z.object({
  title: z.string().trim().min(3).max(180),
  status: z.enum(['ready_to_start', 'blocked_waiting_on_client']),
  estimatedHours: z.coerce
    .number()
    .transform((n) => Math.min(120, Math.max(1, Math.round(n)))),
  linkedFieldKey: z.string().trim().max(64).nullish(),
});

export const aiAnalysisPayloadSchema = z.object({
  title: z.string().trim().min(2).max(120),
  clientName: z.string().trim().min(1).max(100).nullish(),
  summary: z.string().trim().min(10).max(600),
  deadlineText: z.string().trim().min(1).max(160),
  budgetText: z.string().trim().min(1).max(160),
  estimatedHoursMin: z.coerce
    .number()
    .transform((n) => Math.min(500, Math.max(1, Math.round(n)))),
  estimatedHoursMax: z.coerce
    .number()
    .transform((n) => Math.min(500, Math.max(1, Math.round(n)))),
  items: z.array(aiExtractedItemSchema).min(1).max(20),
  questions: z.array(aiQuestionSchema).max(5),
  tasks: z.array(aiTaskSchema).max(10),
});

export type AIAnalysisPayload = z.infer<typeof aiAnalysisPayloadSchema>;

export interface VerifiedBriefItem {
  category: z.infer<typeof briefItemCategorySchema>;
  fieldKey: string | null;
  label: string;
  value: string;
  status: z.infer<typeof briefItemStatusSchema>;
  verbatimQuote: string | null;
  quoteStart: number | null;
  quoteEnd: number | null;
  sortOrder: number;
}

export interface PrioritizedQuestion {
  priorityOrder: number;
  questionText: string;
  whyItMatters: string;
  linkedFieldKey: string | null;
}

export interface GeneratedTaskDraft {
  title: string;
  status: 'ready_to_start' | 'blocked_waiting_on_client';
  estimatedHours: number;
  linkedFieldKey: string | null;
}

export interface RuleSignalReport {
  urgencyMatches: Array<{ phrase: string; start: number; end: number }>;
  vagueMatches: Array<{ phrase: string; start: number; end: number }>;
  hasExplicitDate: boolean;
  hasExplicitBudget: boolean;
  ruleScore: number;
}

export interface AnalyzedBriefResult {
  title: string;
  clientName: string;
  summary: string;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number;
  estimatedHoursMax: number;
  priorityScore: number;
  riskLevel: 'high' | 'medium' | 'low';
  triageStatus: 'needs_reply' | 'ready_to_build';
  items: VerifiedBriefItem[];
  questions: PrioritizedQuestion[];
  tasks: GeneratedTaskDraft[];
  signals: RuleSignalReport;
  providerUsed: 'gemini' | 'openrouter' | 'rules_fallback';
}
