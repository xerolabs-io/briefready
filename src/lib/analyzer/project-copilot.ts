import { z } from 'zod';
import type { CopilotArtifact } from '@/components/project/types';
import {
  HttpStatusError,
  TimeoutError,
  withRetry,
  withTimeout,
} from '@/lib/security/resilience';

const questionItemInputSchema = z.union([
  z.string().trim().min(3).max(400),
  z.object({
    questionText: z.string().trim().min(3).max(400),
    whyItMatters: z.string().trim().max(300).nullable().optional(),
  }),
]);

const clientMessageArtifactSchema = z.object({
  type: z.literal('client_message'),
  title: z.string().trim().min(2).max(120),
  channel: z.enum(['email', 'whatsapp', 'chat']).optional().default('email'),
  tone: z.string().trim().max(60).optional().default('Professional'),
  subject: z.string().trim().max(160).nullable().optional(),
  body: z.string().trim().min(10).max(4000),
});

const documentPdfArtifactSchema = z.object({
  type: z.literal('document_pdf'),
  docType: z
    .enum(['agreement', 'proposal', 'scope_summary'])
    .optional()
    .default('agreement'),
  title: z.string().trim().min(3).max(140),
  subtitle: z.string().trim().max(220).nullable().optional(),
  sections: z
    .array(
      z.object({
        heading: z.string().trim().min(2).max(140),
        body: z.string().trim().min(4).max(2500),
        bullets: z.array(z.string().trim().min(2).max(300)).nullable().optional(),
      }),
    )
    .min(1)
    .max(12),
  disclaimer: z.string().trim().max(300).nullable().optional(),
});

const scopeBreakdownArtifactSchema = z.object({
  type: z.literal('scope_breakdown'),
  title: z.string().trim().min(3).max(140),
  summary: z.string().trim().min(4).max(600),
  totalHoursRange: z.string().trim().min(1).max(60),
  suggestedBudgetRange: z.string().trim().max(80).nullable().optional(),
  phases: z
    .array(
      z.object({
        phase: z.string().trim().min(2).max(120),
        hours: z.string().trim().min(1).max(40),
        deliverables: z.array(z.string().trim().min(2).max(240)).min(1),
      }),
    )
    .min(1)
    .max(8),
  warnings: z.array(z.string().trim().min(2).max(240)).nullable().optional(),
});

const copilotArtifactInputSchema = z.discriminatedUnion('type', [
  clientMessageArtifactSchema,
  documentPdfArtifactSchema,
  scopeBreakdownArtifactSchema,
]);

const rawCopilotResponseSchema = z.object({
  reply: z.string().trim().min(1).max(8000),
  updatedIntroMessage: z.string().nullable().optional(),
  questionDrafts: z.array(questionItemInputSchema).nullable().optional(),
  artifact: copilotArtifactInputSchema.nullable().optional(),
});

export interface CopilotQuestionDraft {
  questionText: string;
  whyItMatters?: string | null;
}

export interface CopilotContext {
  title: string;
  clientName: string;
  rawMessage: string;
  summary: string | null;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  items: Array<{
    label: string;
    value: string;
    status: string;
    category: string;
    verbatimQuote: string | null;
  }>;
  linkStatus: 'draft' | 'active' | 'submitted' | 'none';
  introMessage: string;
  questions: Array<{
    priorityOrder: number;
    questionText: string;
    whyItMatters: string | null;
  }>;
  recentMessages: Array<{
    role: string;
    content: string;
  }>;
  userMessage: string;
}

export interface CopilotResult {
  reply: string;
  updatedIntroMessage: string | null;
  questionDrafts: CopilotQuestionDraft[] | null;
  artifact: CopilotArtifact | null;
  providerUsed: 'gemini' | 'openrouter' | 'fallback';
}

function normalizeArtifact(
  raw: z.infer<typeof copilotArtifactInputSchema> | null | undefined,
): CopilotArtifact | null {
  if (!raw) return null;

  if (raw.type === 'client_message') {
    return {
      type: 'client_message',
      title: raw.title,
      channel: raw.channel,
      tone: raw.tone,
      subject: raw.subject?.trim() || null,
      body: raw.body,
    };
  }

  if (raw.type === 'document_pdf') {
    return {
      type: 'document_pdf',
      docType: raw.docType,
      title: raw.title,
      subtitle: raw.subtitle?.trim() || null,
      sections: raw.sections.map((s) => ({
        heading: s.heading,
        body: s.body,
        bullets: s.bullets ?? undefined,
      })),
      disclaimer:
        raw.disclaimer?.trim() ||
        'Draft prepared with BriefReady — review all scope, payment, and legal terms before signing.',
    };
  }

  return {
    type: 'scope_breakdown',
    title: raw.title,
    summary: raw.summary,
    totalHoursRange: raw.totalHoursRange,
    suggestedBudgetRange: raw.suggestedBudgetRange?.trim() || null,
    phases: raw.phases,
    warnings: raw.warnings ?? undefined,
  };
}

function normalizeCopilotPayload(
  parsed: z.infer<typeof rawCopilotResponseSchema>,
): Omit<CopilotResult, 'providerUsed'> {
  const cleanedIntro = parsed.updatedIntroMessage?.trim() ?? '';
  const updatedIntroMessage = cleanedIntro.length >= 5 ? cleanedIntro : null;

  const normalizedDrafts = (parsed.questionDrafts ?? [])
    .map((item) =>
      typeof item === 'string'
        ? { questionText: item.slice(0, 320), whyItMatters: null }
        : {
            questionText: item.questionText.slice(0, 320),
            whyItMatters: item.whyItMatters?.trim()
              ? item.whyItMatters.trim().slice(0, 240)
              : null,
          },
    )
    .filter((q) => q.questionText.length >= 3)
    .slice(0, 10);

  return {
    reply: parsed.reply,
    updatedIntroMessage,
    questionDrafts: normalizedDrafts.length > 0 ? normalizedDrafts : null,
    artifact: normalizeArtifact(parsed.artifact),
  };
}

function parseModelText(
  rawText: string,
): Omit<CopilotResult, 'providerUsed'> | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return null;

  const tryJson = (candidate: string) => {
    try {
      const json = JSON.parse(candidate);
      const parsed = rawCopilotResponseSchema.safeParse(json);
      if (parsed.success) {
        return normalizeCopilotPayload(parsed.data);
      }
      // If artifact schema alone failed validation, preserve reply + questions safely
      if (json && typeof json === 'object' && typeof json.reply === 'string') {
        const relaxed = rawCopilotResponseSchema.safeParse({
          reply: json.reply,
          updatedIntroMessage:
            typeof json.updatedIntroMessage === 'string'
              ? json.updatedIntroMessage
              : null,
          questionDrafts: Array.isArray(json.questionDrafts)
            ? json.questionDrafts
            : null,
          artifact: null,
        });
        if (relaxed.success) {
          return normalizeCopilotPayload(relaxed.data);
        }
      }
    } catch {
      // Ignore parse failure
    }
    return null;
  };

  const direct = tryJson(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = tryJson(cleaned.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  if (!cleaned.startsWith('{') && cleaned.length >= 4) {
    return {
      reply: cleaned.slice(0, 8000),
      updatedIntroMessage: null,
      questionDrafts: null,
      artifact: null,
    };
  }

  return null;
}

function buildSystemPrompt(): string {
  return `You are BriefReady's AI Copilot advising a FREELANCER privately inside their client project workspace.

AUDIENCE & FORMATTING:
- Always speak directly TO the freelancer ("you"), referring to the client by name or "the client".
- Format "reply" using crisp, readable Markdown (**bold** highlights, clean headings ###, '-' bullet lists) so advice scans effortlessly.

CAPABILITIES & INTERACTIVE ARTIFACTS:
You can include ONE rich interactive "artifact" block alongside your Markdown reply whenever the freelancer asks for a deliverable:

1. "client_message" — When asked to write/draft a formal email, WhatsApp pushback, boundary-setting note, follow-up, or quote update for the client:
   {
     "type": "client_message",
     "title": "Short card title (e.g. Budget & MVP Scope Pushback)",
     "channel": "email" | "whatsapp" | "chat",
     "tone": "Formal" | "Friendly" | "Firm",
     "subject": "Email subject or null",
     "body": "Complete ready-to-send client message grounded in real project facts"
   }

2. "document_pdf" — When asked to create an Agreement, Contract, Statement of Work (SOW), Kickoff Proposal, or Scope PDF:
   {
     "type": "document_pdf",
     "docType": "agreement" | "proposal" | "scope_summary",
     "title": "Clear Document Title (e.g. Freelance Scope & Service Agreement)",
     "subtitle": "Prepared for [Client Name] · [Project Title]",
     "sections": [
       { "heading": "Scope & Deliverables", "body": "...", "bullets": ["...", "..."] },
       { "heading": "Timeline & Milestones", "body": "...", "bullets": ["..."] },
       { "heading": "Compensation & Payment Terms", "body": "...", "bullets": ["..."] },
       { "heading": "Revisions, Assets & Ownership", "body": "...", "bullets": ["..."] }
     ],
     "disclaimer": "Draft prepared with BriefReady — please review all deliverables, payment terms, and legal clauses before signing."
   }
   Note: Never invent agreed numbers if unresolved—explicitly insert clean placeholders like "[Agreed Deposit %]" or "[Target Launch Date]"!

3. "scope_breakdown" — When asked to break down phases, implementation steps, effort hours, or budget tiers:
   {
     "type": "scope_breakdown",
     "title": "Phase-by-Phase Implementation Plan",
     "summary": "2-sentence overview",
     "totalHoursRange": "e.g. 28–40 hrs",
     "suggestedBudgetRange": "Optional or null",
     "phases": [
       { "phase": "Phase 1: Core MVP", "hours": "12–16h", "deliverables": ["...", "..."] }
     ],
     "warnings": ["Optional risk note"]
   }

4. REFINING QUESTIONS ("questionDrafts" / "updatedIntroMessage"):
   - ONLY populate "questionDrafts" (array of {"questionText": "...", "whyItMatters": "..."}) and/or "updatedIntroMessage" when the freelancer explicitly asks to modify, add, remove, or reword client clarification questions.
   - Otherwise keep both null.

Return ONLY valid JSON:
{
  "reply": "Markdown advice for the freelancer",
  "updatedIntroMessage": null,
  "questionDrafts": null,
  "artifact": null
}`;
}

function buildContextPrompt(ctx: CopilotContext): string {
  const itemsBlock = ctx.items
    .map(
      (i) =>
        `- [${i.status}/${i.category}] ${i.label}: ${i.value}${i.verbatimQuote ? ` (Quote: "${i.verbatimQuote}")` : ''}`,
    )
    .join('\n');

  const questionsBlock = ctx.questions.length
    ? ctx.questions
        .map(
          (q) =>
            `${q.priorityOrder}. ${q.questionText}${q.whyItMatters ? ` [Reason: ${q.whyItMatters}]` : ''}`,
        )
        .join('\n')
    : 'None drafted yet.';

  const historyBlock = ctx.recentMessages
    .slice(-8)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n');

  return `PROJECT: ${ctx.title}
CLIENT: ${ctx.clientName}
TIMELINE: ${ctx.deadlineText}
BUDGET: ${ctx.budgetText}
ESTIMATED HOURS: ${ctx.estimatedHoursMin ?? '?'}–${ctx.estimatedHoursMax ?? '?'}h
SUMMARY: ${ctx.summary ?? 'N/A'}

ORIGINAL CLIENT MESSAGE:
<<<
${ctx.rawMessage}
>>>

CURRENT BRIEF ITEMS:
${itemsBlock || 'None'}

CLARIFICATION QUESTIONS (status: ${ctx.linkStatus}):
Greeting: ${ctx.introMessage || 'N/A'}
${questionsBlock}

RECENT CONVERSATION:
${historyBlock || 'None'}

FREELANCER MESSAGE:
${ctx.userMessage}`;
}

async function callGeminiCopilot(
  ctx: CopilotContext,
): Promise<Omit<CopilotResult, 'providerUsed'> | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const preferred =
    process.env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite-preview';
  const models = Array.from(
    new Set([preferred, 'gemini-3-flash-preview', 'gemini-flash-latest']),
  );

  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const parsed = await withRetry(
        () =>
          withTimeout(
            async (signal) => {
              const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal,
                body: JSON.stringify({
                  systemInstruction: { parts: [{ text: buildSystemPrompt() }] },
                  contents: [
                    { role: 'user', parts: [{ text: buildContextPrompt(ctx) }] },
                  ],
                  generationConfig: {
                    temperature: 0.3,
                    responseMimeType: 'application/json',
                  },
                }),
              });

              if (!res.ok) {
                throw new HttpStatusError(
                  `Gemini copilot failed (${res.status})`,
                  res.status,
                );
              }

              const data = (await res.json()) as {
                candidates?: Array<{
                  content?: { parts?: Array<{ text?: string }> };
                }>;
              };
              const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
              if (!text) return null;

              return parseModelText(text);
            },
            20_000,
            `gemini_copilot:${model}`,
          ),
        { maxAttempts: 2, baseDelayMs: 300, maxDelayMs: 1_000 },
      );

      if (parsed) return parsed;
    } catch (error) {
      if (error instanceof TimeoutError) {
        console.warn(`Copilot Gemini timeout on ${model}; trying fallback.`);
      }
      // Try next model
    }
  }

  return null;
}

async function callOpenRouterCopilot(
  ctx: CopilotContext,
): Promise<Omit<CopilotResult, 'providerUsed'> | null> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return null;

  const model = process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free';
  try {
    return await withRetry(
      () =>
        withTimeout(
          async (signal) => {
            const res = await fetch(
              'https://openrouter.ai/api/v1/chat/completions',
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  'Content-Type': 'application/json',
                  'HTTP-Referer':
                    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
                    'http://localhost:3000',
                  'X-Title': 'BriefReady',
                },
                signal,
                body: JSON.stringify({
                  model,
                  temperature: 0.3,
                  messages: [
                    { role: 'system', content: buildSystemPrompt() },
                    { role: 'user', content: buildContextPrompt(ctx) },
                  ],
                }),
              },
            );

            if (!res.ok) {
              throw new HttpStatusError(
                `OpenRouter copilot failed (${res.status})`,
                res.status,
              );
            }

            const data = (await res.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const text = data.choices?.[0]?.message?.content;
            if (!text) return null;

            return parseModelText(text);
          },
          22_000,
          'openrouter_copilot',
        ),
      { maxAttempts: 2, baseDelayMs: 300, maxDelayMs: 1_000 },
    );
  } catch (error) {
    if (error instanceof TimeoutError) {
      console.warn('Copilot OpenRouter timed out; using deterministic fallback.');
    }
    return null;
  }
}

function buildFallbackCopilotReply(ctx: CopilotContext): CopilotResult {
  const lower = ctx.userMessage.toLowerCase();

  if (
    lower.includes('agreement') ||
    lower.includes('contract') ||
    lower.includes('pdf') ||
    lower.includes('sow')
  ) {
    const confirmedBullets = ctx.items
      .filter((i) => i.status === 'confirmed')
      .map((i) => `${i.label}: ${i.value}`);

    return {
      reply: `I prepared a structured **Project Scope & Agreement** draft for **${ctx.clientName}** grounded in your brief details. Open it to review placeholders or export directly as a PDF.`,
      updatedIntroMessage: null,
      questionDrafts: null,
      artifact: {
        type: 'document_pdf',
        docType: 'agreement',
        title: `${ctx.title} — Scope Agreement`,
        subtitle: `Prepared for ${ctx.clientName}`,
        sections: [
          {
            heading: 'Project Scope & Deliverables',
            body:
              ctx.summary ||
              `Deliverables covered under this engagement for ${ctx.title}:`,
            bullets: confirmedBullets.length
              ? confirmedBullets
              : ['Core project deliverables as confirmed in writing prior to kickoff.'],
          },
          {
            heading: 'Timeline & Schedule',
            body: `Target delivery timeline: ${ctx.deadlineText}. Work begins once initial scope details and deposit are confirmed.`,
            bullets: [
              `Estimated effort: ${ctx.estimatedHoursMin ?? 8}–${ctx.estimatedHoursMax ?? 16} hours`,
              'Delays in client feedback or asset delivery extend target dates proportionally.',
            ],
          },
          {
            heading: 'Budget & Payment Terms',
            body: `Approved budget reference: ${ctx.budgetText}.`,
            bullets: [
              '[50%] deposit prior to start, [50%] upon final staging approval.',
              'Out-of-scope additions require written approval via separate estimate.',
            ],
          },
          {
            heading: 'Revisions & Ownership',
            body: 'Includes up to 2 rounds of consolidated feedback per milestone. Full source code/assets transfer upon final settlement.',
          },
        ],
        disclaimer:
          'Draft prepared with BriefReady — review scope, payment terms, and local legal requirements before signing.',
      },
      providerUsed: 'fallback',
    };
  }

  return {
    reply: `I couldn't reach the AI model right now to respond to your prompt. Please try again in a moment, or review your brief and draft questions directly.`,
    updatedIntroMessage: null,
    questionDrafts: null,
    artifact: null,
    providerUsed: 'fallback',
  };
}

export async function runProjectCopilot(
  ctx: CopilotContext,
): Promise<CopilotResult> {
  const gemini = await callGeminiCopilot(ctx);
  if (gemini) {
    return { ...gemini, providerUsed: 'gemini' };
  }

  const openRouter = await callOpenRouterCopilot(ctx);
  if (openRouter) {
    return { ...openRouter, providerUsed: 'openrouter' };
  }

  return buildFallbackCopilotReply(ctx);
}
