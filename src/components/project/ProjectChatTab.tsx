'use client';

import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import type { RoomLink, RoomMessage, RoomProject } from '@/components/project/types';

interface ProjectChatTabProps {
  project: RoomProject;
  messages: RoomMessage[];
  links: RoomLink[];
  sendingChat: boolean;
  busyAction: string | null;
  onSendMessage: (text: string) => Promise<void>;
  onSaveQuestionEdit: (questionId: string, questionText: string) => Promise<void>;
  onAddQuestion: (questionText: string, linkId?: string) => Promise<void>;
  onDeleteQuestion: (questionId: string) => Promise<void>;
  onSaveIntroEdit: (linkId: string, introMessage: string) => Promise<void>;
  onApproveLink: (linkId: string) => Promise<void>;
  onCreateDraftRound: () => Promise<void>;
  onCopyClientMessage: (link: RoomLink) => void;
  copiedLinkId: string | null;
  onOpenQuestionsTab: () => void;
}

const QUICK_PROMPTS = [
  'Explain any unclear or technical phrases in the client message',
  'Make the questions shorter and friendlier in tone',
  'What hidden scope or budget risks should I double-check?',
  'Add a question about design assets, accounts, or hosting',
];

export function ProjectChatTab({
  project,
  messages,
  links,
  sendingChat,
  busyAction,
  onSendMessage,
  onSaveQuestionEdit,
  onAddQuestion,
  onDeleteQuestion,
  onSaveIntroEdit,
  onApproveLink,
  onCreateDraftRound,
  onCopyClientMessage,
  copiedLinkId,
  onOpenQuestionsTab,
}: ProjectChatTabProps) {
  const [draftChat, setDraftChat] = useState('');
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const [editingIntro, setEditingIntro] = useState(false);
  const [introText, setIntroText] = useState('');
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(
    null,
  );
  const [questionDraftText, setQuestionDraftText] = useState('');
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [newQuestionText, setNewQuestionText] = useState('');

  const editableLink =
    links.find((l) => l.status === 'draft') ??
    links.find((l) => l.status === 'active') ??
    null;

  const isSubmittedOnly =
    !editableLink && links.some((l) => l.status === 'submitted');

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, sendingChat]);

  async function handleSubmitChat(e?: FormEvent) {
    e?.preventDefault();
    const trimmed = draftChat.trim();
    if (!trimmed || sendingChat) return;
    setDraftChat('');
    await onSendMessage(trimmed);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmitChat();
    }
  }

  async function handleConfirmAddQuestion(e: FormEvent) {
    e.preventDefault();
    const trimmed = newQuestionText.trim();
    if (trimmed.length < 5) return;
    await onAddQuestion(trimmed, editableLink?.id);
    setNewQuestionText('');
    setAddingQuestion(false);
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 sm:gap-5">
      {/* LEFT: Interactive AI Assistant Chat */}
      <section
        aria-label="AI Project Assistant"
        className="bento-card flex h-[600px] flex-col rounded-[28px] p-5 sm:p-7 lg:sticky lg:top-24 lg:col-span-7 lg:h-[calc(100vh-8rem)] lg:min-h-[580px] lg:max-h-[780px]"
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[18px] font-semibold tracking-tight">
                AI Project Assistant
              </h2>
              <p className="text-[13px] text-muted">
                Ask about unclear client terms, assess risk, or reshape
                questions before sending.
              </p>
            </div>
          </div>
        </div>

        {/* Conversation Thread */}
        <div
          ref={chatScrollRef}
          className="subtle-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto py-4 pr-2"
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'freelancer';
            const isIntake = msg.messageKind === 'intake_note';
            const updatedQuestions = Boolean(
              msg.metadataJson &&
                (msg.metadataJson as { questionsUpdated?: boolean })
                  .questionsUpdated,
            );

            if (isIntake) {
              return (
                <div
                  key={msg.id}
                  className="bg-subtle/70 rounded-[20px] border border-[var(--border-subtle)] p-4"
                >
                  <p className="text-[12px] font-semibold uppercase tracking-wider text-muted">
                    Client Message ({project.clientName})
                  </p>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--text-main)] whitespace-pre-wrap">
                    {msg.content}
                  </p>
                </div>
              );
            }

            if (isUser) {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-[20px] rounded-tr-sm bg-[#18181b] px-4 py-3 text-[14px] leading-relaxed text-white dark:bg-white dark:text-[#0b0b0f]">
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-500">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div className="bg-subtle/60 max-w-[88%] rounded-[20px] rounded-tl-sm border border-[var(--border-subtle)] px-4 py-3.5">
                  <p className="text-[14.5px] leading-relaxed whitespace-pre-line">
                    {msg.content}
                  </p>
                  {updatedQuestions && (
                    <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11.5px] font-medium text-emerald-600 dark:text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Updated questions panel
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {sendingChat && (
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-500">
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              </span>
              <div className="bg-subtle/60 rounded-[20px] rounded-tl-sm border border-[var(--border-subtle)] px-4 py-3 text-[13.5px] text-muted">
                Thinking&hellip;
              </div>
            </div>
          )}
        </div>

        {/* Prompt Suggestions + Input Bar */}
        <div className="shrink-0 space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sendingChat}
                onClick={() => void onSendMessage(prompt)}
                className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] font-medium text-muted transition hover:border-indigo-500/40 hover:text-[var(--text-main)] disabled:opacity-50 cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmitChat} className="flex items-end gap-2.5">
            <textarea
              rows={2}
              value={draftChat}
              onChange={(e) => setDraftChat(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sendingChat}
              placeholder="Ask for clarification or tell the assistant to refine, add, or reword a question…"
              className="bg-subtle flex-1 resize-none rounded-2xl border border-[var(--border-subtle)] px-4 py-3 text-[14px] leading-snug focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <button
              type="submit"
              disabled={sendingChat || !draftChat.trim()}
              aria-label="Send message"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-white transition hover:opacity-90 disabled:opacity-45 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              {sendingChat ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>
        </div>
      </section>

      {/* RIGHT: Interactive Questions Draft & Link Approval */}
      <aside
        aria-label="Clarification Questions Draft"
        className="bento-card flex flex-col justify-between rounded-[28px] p-5 sm:p-7 lg:col-span-5"
      >
        <div>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[18px] font-semibold tracking-tight">
                {editableLink?.status === 'active'
                  ? 'Approved Questions'
                  : 'Clarification Questions'}
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                {editableLink?.status === 'active'
                  ? `Round ${editableLink.roundNumber} · Ready to share with ${project.clientName}`
                  : editableLink
                    ? `Round ${editableLink.roundNumber} · Review before activating link`
                    : 'Prepare follow-up questions for the client'}
              </p>
            </div>

            {editableLink && (
              <span
                className={`rounded-full px-3 py-1 text-[12px] font-medium ${
                  editableLink.status === 'active'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {editableLink.status === 'active' ? 'Link active' : 'Draft'}
              </span>
            )}
          </div>

          {isSubmittedOnly ? (
            <div className="bg-subtle/60 mt-5 rounded-[22px] border border-[var(--border-subtle)] p-5">
              <p className="text-[14.5px] font-medium">
                Previous clarification round completed
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">
                The client already answered your questions. You can inspect their
                answers or start a follow-up round.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={onOpenQuestionsTab}
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 text-[13px] font-medium cursor-pointer"
                >
                  View Replies
                </button>
                <button
                  type="button"
                  disabled={busyAction === 'new-round'}
                  onClick={() => void onCreateDraftRound()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#18181b] px-4 py-2 text-[13px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New Follow-Up Round</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {/* Editable Client Intro Note */}
              {editableLink && (
                <div className="bg-subtle/60 rounded-[18px] border border-[var(--border-subtle)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold uppercase tracking-wider text-muted">
                      Client Greeting
                    </span>
                    {!editingIntro && (
                      <button
                        type="button"
                        onClick={() => {
                          setIntroText(editableLink.introMessage);
                          setEditingIntro(true);
                        }}
                        className="text-[12px] font-medium text-indigo-500 hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  {editingIntro ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        rows={3}
                        value={introText}
                        onChange={(e) => setIntroText(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingIntro(false)}
                          className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === 'intro'}
                          onClick={async () => {
                            await onSaveIntroEdit(editableLink.id, introText);
                            setEditingIntro(false);
                          }}
                          className="rounded-full bg-[#18181b] px-3.5 py-1 text-[12px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                      {editableLink.introMessage}
                    </p>
                  )}
                </div>
              )}

              {/* Question Cards */}
              {!editableLink || editableLink.questions.length === 0 ? (
                <div className="bg-subtle/50 rounded-[18px] border border-dashed border-[var(--border-subtle)] p-5 text-center">
                  <p className="text-[14px] font-medium">No draft questions yet</p>
                  <p className="mt-1 text-[12.5px] text-muted">
                    Ask the assistant to suggest questions or add your own below.
                  </p>
                </div>
              ) : (
                <ol className="space-y-2.5">
                  {editableLink.questions.map((q) => {
                    const isEditing = editingQuestionId === q.id;
                    return (
                      <li
                        key={q.id}
                        className="bg-subtle/70 rounded-[18px] border border-[var(--border-subtle)] p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-semibold text-indigo-500">
                            Question {q.priorityOrder}
                          </span>
                          {!isEditing && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingQuestionId(q.id);
                                  setQuestionDraftText(q.questionText);
                                }}
                                aria-label={`Edit question ${q.priorityOrder}`}
                                className="inline-flex items-center gap-1 text-[12px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyAction === `del-q-${q.id}`}
                                onClick={() => void onDeleteQuestion(q.id)}
                                aria-label={`Remove question ${q.priorityOrder}`}
                                className="text-muted hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>

                        {isEditing ? (
                          <div className="mt-2 space-y-2">
                            <textarea
                              rows={3}
                              value={questionDraftText}
                              onChange={(e) =>
                                setQuestionDraftText(e.target.value)
                              }
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingQuestionId(null)}
                                className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busyAction === `q-${q.id}`}
                                onClick={async () => {
                                  await onSaveQuestionEdit(
                                    q.id,
                                    questionDraftText,
                                  );
                                  setEditingQuestionId(null);
                                }}
                                className="rounded-full bg-[#18181b] px-3.5 py-1 text-[12px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="mt-1.5 text-[14px] font-medium leading-snug">
                              {q.questionText}
                            </p>
                            {q.whyItMatters && (
                              <p className="mt-1.5 text-[12.5px] text-muted">
                                {q.whyItMatters}
                              </p>
                            )}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}

              {/* Add Question Form */}
              {addingQuestion ? (
                <form
                  onSubmit={handleConfirmAddQuestion}
                  className="bg-subtle/60 space-y-2.5 rounded-[18px] border border-[var(--border-subtle)] p-3.5"
                >
                  <textarea
                    rows={2}
                    required
                    minLength={5}
                    value={newQuestionText}
                    onChange={(e) => setNewQuestionText(e.target.value)}
                    placeholder="Write a question for your client…"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingQuestion(false);
                        setNewQuestionText('');
                      }}
                      className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busyAction === 'add-q'}
                      className="rounded-full bg-[#18181b] px-3.5 py-1 text-[12px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </form>
              ) : (
                (!editableLink || editableLink.questions.length < 10) && (
                  <button
                    type="button"
                    onClick={() => setAddingQuestion(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-[var(--border-subtle)] py-2.5 text-[13px] font-medium text-muted transition hover:border-indigo-500/50 hover:text-[var(--text-main)] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Question</span>
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom Approve / Share Footer */}
        {editableLink && editableLink.questions.length > 0 && (
          <div className="mt-6 border-t border-[var(--border-subtle)] pt-4">
            {editableLink.status === 'draft' ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={busyAction === 'approve-link'}
                  onClick={() => void onApproveLink(editableLink.id)}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#18181b] px-5 py-2.5 text-[14px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                >
                  {busyAction === 'approve-link' ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    Approve &amp; Generate Client Link ({editableLink.questions.length})
                  </span>
                </button>
                <p className="text-center text-[12px] text-muted">
                  Your shareable link is only activated after you approve these
                  questions.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-center text-[12px] text-muted">
                  A pre-written message with your questions &amp; link is ready
                  to send.
                </p>
                <button
                  type="button"
                  onClick={() => onCopyClientMessage(editableLink)}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#18181b] px-5 py-2.5 text-[13.5px] font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                >
                  {copiedLinkId === editableLink.id ? (
                    <Check
                      className="h-4 w-4 text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {copiedLinkId === editableLink.id
                      ? 'Copied! Ready to Paste to Client'
                      : 'Copy Pre-Written Message + Link'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onOpenQuestionsTab}
                  className="w-full text-center text-[12.5px] font-medium text-indigo-500 hover:underline cursor-pointer"
                >
                  Track replies in Questions &amp; Replies &rarr;
                </button>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
