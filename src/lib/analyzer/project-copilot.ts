import { z } from 'zod';

const questionItemInputSchema = z.union([
  z.string().trim().min(3).max(400),
  z.object({
    questionText: z.string().trim().min(3).max(400),
    whyItMatters: z.string().trim().max(300).nullable().optional(),
  }),
]);

const rawCopilotResponseSchema = z.object({
  reply: z.string().trim().min(1).max(6000),
  updatedIntroMessage: z.string().nullable().optional(),
  questionDrafts: z.array(questionItemInputSchema).nullable().optional(),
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
  providerUsed: 'gemini' | 'openrouter' | 'fallback';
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
  };
}

function parseModelText(rawText: string): Omit<CopilotResult, 'providerUsed'> | null {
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
    } catch {
      // Ignore parse failure and try brace extraction or plain-text fallback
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

  // If the model answered directly in clean prose without JSON wrappers, preserve its real answer
  if (!cleaned.startsWith('{') && cleaned.length >= 4) {
    return {
      reply: cleaned.slice(0, 6000),
      updatedIntroMessage: null,
      questionDrafts: null,
    };
  }

  return null;
}

function buildSystemPrompt(): string {
  return `You are BriefReady's private AI advisor helping a FREELANCER analyze and manage a client project.

AUDIENCE & VOICE (CRITICAL):
- You are ALWAYS speaking privately TO THE FREELANCER ("you"), NEVER speaking to the client.
- Refer to the client in the third person (e.g., "the client" or their name).

TWO MODES OF HELP:
1. EXPLAINING DOUBTS, EXTRA CONTEXT, OR CLIENT REQUIREMENTS:
   - If the freelancer shares extra client context (e.g., "they also want an admin page to edit listings/flags/content") or asks what a client phrase means (e.g., "what is Stripe Connect payouts?", "is this budget realistic?"):
   - Explain clearly in practical engineering & freelance scope terms what this means, whether it expands scope/effort beyond what was originally mentioned, what edge cases or permissions are involved, and whether they should add a clarifying question for the client.
   - Keep "questionDrafts": null and "updatedIntroMessage": null UNLESS the freelancer explicitly asked you to modify, add, remove, or rewrite the client questions or greeting!
2. REFINING CLARIFICATION QUESTIONS:
   - ONLY when the freelancer asks to update, add, remove, shorten, reword, or soften the client clarification questions or greeting message:
   - Return the full updated list in "questionDrafts" as objects [{"questionText": "...", "whyItMatters": "..."}] (max 10 items) and summarize what you changed in "reply".

STRICT OUTPUT FORMAT (valid JSON only):
{
  "reply": "Clear, direct advice to the freelancer (plain text with line breaks or '-' bullets; never leak JSON)",
  "updatedIntroMessage": null,
  "questionDrafts": null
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
DEADLINE: ${ctx.deadlineText}
BUDGET: ${ctx.budgetText}
SUMMARY: ${ctx.summary ?? 'N/A'}

ORIGINAL CLIENT MESSAGE:
<<<
${ctx.rawMessage}
>>>

CURRENT BRIEF ITEMS:
${itemsBlock || 'None'}

CURRENT CLIENT QUESTIONS (status: ${ctx.linkStatus}):
Greeting: ${ctx.introMessage || 'N/A'}
${questionsBlock}

RECENT CHAT HISTORY:
${historyBlock || 'None'}

FREELANCER'S NEW MESSAGE (respond directly to this):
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
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(22_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: buildSystemPrompt() }] },
          contents: [{ role: 'user', parts: [{ text: buildContextPrompt(ctx) }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) continue;

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) continue;

      const parsed = parseModelText(text);
      if (parsed) return parsed;
    } catch {
      // Try next Gemini model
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
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer':
          process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000',
        'X-Title': 'BriefReady',
      },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: buildSystemPrompt() },
          { role: 'user', content: buildContextPrompt(ctx) },
        ],
      }),
    });

    if (!res.ok) return null;

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content;
    if (!text) return null;

    return parseModelText(text);
  } catch {
    return null;
  }
}

function buildFallbackCopilotReply(ctx: CopilotContext): CopilotResult {
  const lower = ctx.userMessage.toLowerCase();

  if (
    lower.includes('shorter') ||
    lower.includes('concise') ||
    lower.includes('friendlier') ||
    lower.includes('casual')
  ) {
    const simplified = ctx.questions.map((q) => ({
      questionText: q.questionText
        .replace(/^Could you please clarify\s+/i, '')
        .replace(/so we stay realistic on.*$/i, '?')
        .trim(),
      whyItMatters: q.whyItMatters,
    }));

    return {
      reply:
        simplified.length > 0
          ? 'I tightened your draft questions so they read more naturally and feel lighter for the client to answer.'
          : 'You have no draft questions yet—use "+ Add Question" on the right to create one.',
      updatedIntroMessage: null,
      questionDrafts: simplified.length > 0 ? simplified : null,
      providerUsed: 'fallback',
    };
  }

  return {
    reply: `I couldn't reach the AI model right now to analyze "${ctx.userMessage.slice(0, 100)}". Please try sending that again in a moment, or edit your draft questions directly on the right.`,
    updatedIntroMessage: null,
    questionDrafts: null,
    providerUsed: 'fallback',
  };
}

export async function runProjectCopilot(
  ctx: CopilotContext,
): Promise<CopilotResult> {
  const gemini = await callGeminiCopilot(ctx);
  if (gemini) {
    return {
      ...gemini,
      providerUsed: 'gemini',
    };
  }

  const openRouter = await callOpenRouterCopilot(ctx);
  if (openRouter) {
    return {
      ...openRouter,
      providerUsed: 'openrouter',
    };
  }

  return buildFallbackCopilotReply(ctx);
}
