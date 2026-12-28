'use client';

import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  ExternalLink,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ArtifactCard } from '@/components/project/ArtifactCards';
import { MarkdownMessage } from '@/components/project/MarkdownMessage';
import type {
  CopilotArtifact,
  RoomDocument,
  RoomLink,
  RoomMessage,
  RoomProject,
} from '@/components/project/types';

interface ProjectChatTabProps {
  project: RoomProject;
  messages: RoomMessage[];
  links: RoomLink[];
  documents?: RoomDocument[];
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
  onOpenDocumentEditor: (
    doc: RoomDocument,
    mode?: 'preview' | 'edit' | 'sign',
  ) => void;
}

function getContextualSuggestions(
  messages: RoomMessage[],
  linkStatus: string | null,
): string[] {
  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant');
  const lastArtifact = lastAssistant
    ? extractArtifact(lastAssistant.metadataJson)
    : null;

  if (lastArtifact?.type === 'document_pdf') {
    return [
      'Write a short email to send this document to the client',
      'Tighten the payment milestones and revision limits',
      'Break these deliverables into phase-by-phase hours',
    ];
  }

  if (lastArtifact?.type === 'client_message') {
    return [
      'Make this message shorter and warmer in tone',
      'Turn this into a formal Client Agreement PDF',
      'What risks should I watch before they reply?',
    ];
  }

  if (lastArtifact?.type === 'scope_breakdown') {
    return [
      'Draft a Client Agreement PDF using these phases',
      'Write an email proposing this phased timeline',
      'Which technical details are still risky or unclear?',
    ];
  }

  if (linkStatus === 'draft') {
    return [
      'Draft a Client Agreement PDF before we start',
      'Write a formal email about timeline & budget',
      'Make the clarification questions shorter and friendlier',
      'Explain unclear technical terms in plain English',
    ];
  }

  return [
    'Draft a Client Agreement PDF before we start',
    'Break this scope into phases and realistic hours',
    'Write a formal status email for the client',
    'Flag any hidden scope or delivery risks',
  ];
}

function extractArtifact(
  metadataJson: Record<string, unknown> | null,
): CopilotArtifact | null {
  if (!metadataJson || typeof metadataJson !== 'object') return null;
  const raw = (metadataJson as { artifact?: unknown }).artifact;
  if (!raw || typeof raw !== 'object') return null;
  const typed = raw as { type?: string };
  if (
    typed.type === 'client_message' ||
    typed.type === 'document_pdf' ||
    typed.type === 'scope_breakdown'
  ) {
    return raw as CopilotArtifact;
  }
  return null;
}

export function ProjectChatTab({
  project,
  messages,
  links,
  documents = [],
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
  onOpenDocumentEditor,
}: ProjectChatTabProps) {
  const [draftChat, setDraftChat] = useState('');
  const bottomAnchorRef = useRef<HTMLDivElement>(null);
  const prevMsgCountRef = useRef(messages.length);

  // On-demand Drawers so chat takes 100% of screen width
  const [questionsDrawerOpen, setQuestionsDrawerOpen] = useState(false);
  const [padWidth, setPadWidth] = useState(480);
  const [isResizingPad, setIsResizingPad] = useState(false);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  function resolveStoredDocument(
    doc: Extract<CopilotArtifact, { type: 'document_pdf' }>,
  ): RoomDocument | null {
    return (
      (doc.docId ? documents.find((d) => d.id === doc.docId) : undefined) ??
      documents.find((d) => d.title === doc.title && d.docType === doc.docType) ??
      null
    );
  }

  function resolveDocIntegrityStatus(
    doc: Extract<CopilotArtifact, { type: 'document_pdf' }>,
  ): 'verified' | 'tampered' | 'unsealed' {
    const matched = resolveStoredDocument(doc);
    if (!matched) {
      return doc.docId ? 'tampered' : 'unsealed';
    }
    return matched.integrityStatus ?? 'unsealed';
  }

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
    };
  }, []);

  function startPadResize(e: ReactPointerEvent<HTMLDivElement>) {
    e.preventDefault();
    resizeCleanupRef.current?.();

    const startX = e.clientX;
    const startWidth = padWidth;
    setIsResizingPad(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    function handleMove(moveEvent: PointerEvent) {
      const next = Math.min(
        720,
        Math.max(360, startWidth + (startX - moveEvent.clientX)),
      );
      setPadWidth(next);
    }

    function cleanup() {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setIsResizingPad(false);
      resizeCleanupRef.current = null;
    }

    resizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  }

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

  const contextualSuggestions = useMemo(
    () => getContextualSuggestions(messages, editableLink?.status ?? null),
    [messages, editableLink?.status],
  );

  useEffect(() => {
    if (messages.length > prevMsgCountRef.current || sendingChat) {
      bottomAnchorRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'end',
      });
    }
    prevMsgCountRef.current = messages.length;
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
    <>
      {/* Full-Width Natural-Scroll Workspace */}
      <section
        aria-label="AI Project Assistant"
        className="flex min-h-[calc(100vh-11rem)] flex-col justify-between rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] shadow-[var(--t-shadow-card)]"
      >
        {/* Top Bar with Context-Aware Questions / Invite Action */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--t-hairline)] px-6 py-4 sm:px-7 sm:py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--t-accent-soft)] text-[var(--t-accent)]">
              <Sparkles className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div>
              <h2 className="home-font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]">
                AI Project Assistant
              </h2>
              <p className="text-[13px] text-[var(--t-text-secondary)]">
                Ask doubts, generate Client Agreement PDFs, write formal emails,
                or refine clarification questions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {editableLink?.status === 'draft' && (
              <button
                type="button"
                onClick={() => setQuestionsDrawerOpen((prev) => !prev)}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
              >
                <span className="h-2 w-2 rounded-full bg-[var(--t-warning)]" />
                <span className="tabular-nums">
                  {questionsDrawerOpen
                    ? 'Hide Draft Questions'
                    : `Draft Questions (${editableLink.questions.length}) · Review & Approve`}
                </span>
              </button>
            )}

            {editableLink?.status === 'active' && (
              <>
                <button
                  type="button"
                  onClick={() => onCopyClientMessage(editableLink)}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
                >
                  {copiedLinkId === editableLink.id ? (
                    <Check
                      className="h-4 w-4 text-[var(--t-success)]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  ) : (
                    <ClipboardCopy className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  )}
                  <span>
                    {copiedLinkId === editableLink.id
                      ? 'Copied! Ready to Paste to Client'
                      : 'Copy Pre-Written Message + Link'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuestionsDrawerOpen((prev) => !prev)}
                  className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-4 py-2 text-[13px] font-medium transition-colors ${
                    questionsDrawerOpen
                      ? 'border-[var(--t-accent)] bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]'
                      : 'border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-strong)] hover:border-[var(--t-control-border)]'
                  }`}
                >
                  <ListChecks className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  <span className="tabular-nums">
                    {questionsDrawerOpen
                      ? 'Hide Questions'
                      : `Questions (${editableLink.questions.length})`}
                  </span>
                </button>
              </>
            )}

            {isSubmittedOnly && (
              <button
                type="button"
                onClick={onOpenQuestionsTab}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--t-success)]/30 bg-[var(--t-success-bg)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-success-bg)] transition-opacity hover:opacity-90"
              >
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>View Client Replies</span>
              </button>
            )}
          </div>
        </div>

        {/* Main Body: Chat Column (with inner sticky pill composer) + Smooth Floating Questions Pad */}
        <div className="relative flex flex-1 flex-col px-5 py-6 sm:px-8 sm:py-7 lg:flex-row lg:items-start lg:gap-0">
          {/* Chat Reading Column + Self-Contained Sticky Pill Composer */}
          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <div
              className={`mx-auto w-full space-y-6 pb-8 transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                questionsDrawerOpen ? 'max-w-3xl' : 'max-w-4xl'
              }`}
            >
            {messages.map((msg) => {
              const isUser = msg.role === 'freelancer';
              const isIntake = msg.messageKind === 'intake_note';
              const updatedQuestions = Boolean(
                msg.metadataJson &&
                  (msg.metadataJson as { questionsUpdated?: boolean })
                    .questionsUpdated,
              );
              const artifact = extractArtifact(msg.metadataJson);

              if (isIntake) {
                return (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 sm:p-5"
                  >
                    <p className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
                      Original client message ({project.clientName})
                    </p>
                    <p className="mt-2 text-[14px] leading-[1.6] text-[var(--t-text-strong)] whitespace-pre-wrap">
                      {msg.content}
                    </p>
                  </div>
                );
              }

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[78%] rounded-2xl rounded-tr-sm bg-[var(--t-primary)] px-5 py-3.5 text-[14px] leading-[1.6] text-[var(--t-on-primary)]">
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-3.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--t-accent-soft)] text-[var(--t-accent)]">
                    <Sparkles className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="rounded-2xl rounded-tl-sm border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-5 py-4">
                      <MarkdownMessage content={msg.content} />

                      {updatedQuestions && (
                        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--t-hairline)] pt-3">
                          <span className="home-font-mono inline-flex items-center gap-1.5 rounded-md bg-[var(--t-success-bg)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--t-on-success-bg)]">
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            Updated clarification questions
                          </span>
                          <button
                            type="button"
                            onClick={() => setQuestionsDrawerOpen(true)}
                            className="cursor-pointer text-[13px] font-medium text-[var(--t-accent)] hover:underline"
                          >
                            Review &amp; Approve &rarr;
                          </button>
                        </div>
                      )}
                    </div>

                    {artifact && (
                      <ArtifactCard
                        artifact={artifact}
                        projectId={project.id}
                        projectTitle={project.title}
                        clientName={project.clientName}
                        integrityStatus={
                          artifact.type === 'document_pdf'
                            ? resolveDocIntegrityStatus(artifact)
                            : undefined
                        }
                        liveDoc={
                          artifact.type === 'document_pdf'
                            ? resolveStoredDocument(artifact)
                            : null
                        }
                        onPreviewDocument={(doc, docMode = 'preview') => {
                          const stored = resolveStoredDocument(doc);
                          if (stored) {
                            onOpenDocumentEditor(stored, docMode);
                            return;
                          }
                          onOpenDocumentEditor(
                            {
                              id: doc.docId ?? `ephemeral-${msg.id}`,
                              docType: doc.docType,
                              title: doc.title,
                              subtitle: doc.subtitle ?? null,
                              sectionsJson: doc.sections,
                              disclaimer: doc.disclaimer ?? null,
                              integrityStatus: resolveDocIntegrityStatus(doc),
                              createdAt: msg.createdAt,
                            },
                            'preview',
                          );
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}

            {sendingChat && (
              <div className="flex items-start gap-3.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--t-accent-soft)] text-[var(--t-accent)]">
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </span>
                <div className="rounded-2xl rounded-tl-sm border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-5 py-3.5 text-[14px] text-[var(--t-text-muted)]">
                  Working on your request&hellip;
                </div>
              </div>
            )}

            {/* Context-Aware Suggestions Right After Latest Message */}
            {!sendingChat && (
              <div className="pt-2">
                <p className="home-font-mono mb-2.5 text-[12px] font-medium text-[var(--t-text-muted)]">
                  Suggested next
                </p>
                <div className="flex flex-wrap gap-2">
                  {contextualSuggestions.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void onSendMessage(prompt)}
                      className="cursor-pointer rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-2 text-[13px] font-medium text-[var(--t-text-secondary)] transition-colors hover:border-[var(--t-accent)] hover:text-[var(--t-text-strong)]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div ref={bottomAnchorRef} />
            </div>

            {/* Clean Single-Pill Sticky Composer (scoped to Chat column only) */}
            <div
              className={`sticky bottom-4 z-20 mx-auto mt-2 w-full transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                questionsDrawerOpen ? 'max-w-3xl' : 'max-w-4xl'
              }`}
            >
              <form
                onSubmit={handleSubmitChat}
                className="flex items-center gap-2 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)]/95 py-2 pr-2.5 pl-4 shadow-lg backdrop-blur-xl transition-colors duration-150 focus-within:border-[var(--t-accent)]"
              >
                <textarea
                  rows={1}
                  value={draftChat}
                  onChange={(e) => setDraftChat(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={sendingChat}
                  placeholder="Ask AI assistant — doubts, Agreement PDF, or client email..."
                  className="max-h-28 min-h-[24px] flex-1 resize-none border-0 bg-transparent py-1.5 text-[14px] leading-snug text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] !outline-none focus:!outline-none focus:ring-0 focus-visible:!outline-none"
                />

                <button
                  type="submit"
                  disabled={sendingChat || !draftChat.trim()}
                  aria-label="Send message"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[var(--t-primary)] text-[var(--t-on-primary)] transition-colors duration-150 hover:bg-[var(--t-primary-hover)] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  {sendingChat ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  ) : (
                    <Send className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* Smooth Sliding & Resizable Floating Questions Pad (stays at chat card z-level) */}
          <div
            aria-hidden={!questionsDrawerOpen}
            style={{ '--pad-width': `${padWidth}px` } as CSSProperties}
            className={`shrink-0 overflow-hidden ${
              isResizingPad
                ? 'transition-none'
                : 'transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
            } ${
              questionsDrawerOpen
                ? 'mt-5 max-h-[1400px] w-full opacity-100 lg:mt-0 lg:ml-5 lg:max-h-none lg:w-[var(--pad-width)] lg:sticky lg:top-24'
                : 'pointer-events-none mt-0 max-h-0 w-full opacity-0 lg:ml-0 lg:w-0'
            }`}
          >
            <div className="relative flex w-full items-stretch">
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Drag left edge to resize questions panel"
                title="Drag to resize · Double-click to reset"
                onPointerDown={startPadResize}
                onDoubleClick={() => setPadWidth(480)}
                className="group absolute bottom-6 left-0 top-6 z-20 hidden w-3.5 cursor-col-resize items-center justify-center lg:flex"
              >
                <span
                  className={`h-12 w-1 rounded-full transition-colors ${
                    isResizingPad
                      ? 'bg-indigo-500'
                      : 'bg-[var(--border-subtle)] group-hover:bg-indigo-500/70'
                  }`}
                />
              </div>

              <aside
                aria-label="Clarification Questions Pad"
                className={`subtle-scrollbar flex w-full flex-col justify-between rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-5 shadow-xl sm:p-6 lg:max-h-[calc(100vh-7.5rem)] lg:overflow-y-auto ${
                  isResizingPad
                    ? 'transition-none'
                    : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
                } ${
                  questionsDrawerOpen
                    ? 'translate-x-0 scale-100'
                    : 'translate-x-4 scale-[0.98]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3 border-b border-[var(--t-hairline)] pb-4">
                    <div className="min-w-0 flex-1">
                      <span className="home-font-mono inline-flex items-center rounded-md bg-[var(--t-accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--t-on-accent-soft)]">
                        {editableLink?.status === 'active'
                          ? 'Approved client link'
                          : 'Draft questions'}
                      </span>
                      <h3 className="home-font-display mt-2 text-[18px] font-semibold tracking-[-0.015em] text-[var(--t-text-strong)]">
                        {editableLink?.status === 'active'
                          ? `Round ${editableLink.roundNumber} · Ready to Share`
                          : `Review Questions (${editableLink?.questions.length ?? 0})`}
                      </h3>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPadWidth((prev) => (prev >= 560 ? 480 : 620))
                        }
                        title={
                          padWidth >= 560
                            ? 'Compact panel width'
                            : 'Expand panel width'
                        }
                        aria-label={
                          padWidth >= 560
                            ? 'Compact questions pad width'
                            : 'Expand questions pad width'
                        }
                        className="hidden h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:text-[var(--text-main)] lg:inline-flex cursor-pointer"
                      >
                        {padWidth >= 560 ? (
                          <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setQuestionsDrawerOpen(false)}
                        aria-label="Close questions pad"
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:text-[var(--text-main)] cursor-pointer"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                {isSubmittedOnly ? (
                  <div className="bg-subtle/60 mt-4 rounded-[18px] border border-[var(--border-subtle)] p-4">
                    <p className="text-[14px] font-medium">
                      Client already submitted replies.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setQuestionsDrawerOpen(false);
                          onOpenQuestionsTab();
                        }}
                        className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-[12.5px] font-medium cursor-pointer"
                      >
                        View Replies
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === 'new-round'}
                        onClick={() => void onCreateDraftRound()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 py-1.5 text-[12.5px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>New Round</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    {editableLink && (
                      <div className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="home-font-mono text-[12px] font-medium text-[var(--t-text-muted)]">
                            Client greeting
                          </span>
                          {!editingIntro && (
                            <button
                              type="button"
                              onClick={() => {
                                setIntroText(editableLink.introMessage);
                                setEditingIntro(true);
                              }}
                              className="cursor-pointer text-[12px] font-medium text-[var(--t-accent)] hover:underline"
                            >
                              Edit
                            </button>
                          )}
                        </div>

                        {editingIntro ? (
                          <div className="mt-2.5 space-y-2">
                            <textarea
                              rows={3}
                              value={introText}
                              onChange={(e) => setIntroText(e.target.value)}
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-[13.5px] leading-relaxed"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingIntro(false)}
                                className="rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-[12px] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busyAction === 'intro'}
                                onClick={async () => {
                                  await onSaveIntroEdit(
                                    editableLink.id,
                                    introText,
                                  );
                                  setEditingIntro(false);
                                }}
                                className="rounded-full bg-[#18181b] px-4 py-1.5 text-[12px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-main)]/85">
                            {editableLink.introMessage}
                          </p>
                        )}
                      </div>
                    )}

                    {editableLink && (
                      <ol className="space-y-3">
                        {editableLink.questions.map((q) => {
                          const isEditing = editingQuestionId === q.id;
                          return (
                            <li
                              key={q.id}
                              className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4 transition-colors hover:border-[var(--t-control-border)]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="home-font-mono inline-flex items-center rounded-md bg-[var(--t-accent-soft)] px-2 py-0.5 text-[12px] font-medium text-[var(--t-on-accent-soft)] tabular-nums">
                                  Q{q.priorityOrder}
                                </span>
                                {!isEditing && (
                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingQuestionId(q.id);
                                        setQuestionDraftText(q.questionText);
                                      }}
                                      className="inline-flex items-center gap-1 text-[12px] font-medium text-muted transition-colors hover:text-[var(--text-main)] cursor-pointer"
                                    >
                                      <Edit3
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Edit</span>
                                    </button>
                                    {!(
                                      editableLink.status === 'active' &&
                                      editableLink.questions.length <= 1
                                    ) && (
                                      <button
                                        type="button"
                                        disabled={busyAction === `del-q-${q.id}`}
                                        onClick={() => void onDeleteQuestion(q.id)}
                                        aria-label={`Remove question ${q.priorityOrder}`}
                                        className="text-muted transition-colors hover:text-rose-500 cursor-pointer"
                                      >
                                        <Trash2
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>

                              {isEditing ? (
                                <div className="mt-2.5 space-y-2">
                                  <textarea
                                    rows={3}
                                    value={questionDraftText}
                                    onChange={(e) =>
                                      setQuestionDraftText(e.target.value)
                                    }
                                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-[14px] leading-relaxed"
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingQuestionId(null)}
                                      className="rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-[12px] cursor-pointer"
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
                                      className="rounded-full bg-[#18181b] px-4 py-1.5 text-[12px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
                                    >
                                      Save
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="mt-2.5 text-[15px] font-medium leading-relaxed text-[var(--text-main)]">
                                  {q.questionText}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    )}

                    {addingQuestion ? (
                      <form
                        onSubmit={handleConfirmAddQuestion}
                        className="bg-subtle/60 space-y-2.5 rounded-[18px] border border-[var(--border-subtle)] p-4"
                      >
                        <textarea
                          rows={2}
                          required
                          minLength={5}
                          value={newQuestionText}
                          onChange={(e) => setNewQuestionText(e.target.value)}
                          placeholder="Add a custom question…"
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-[14px] leading-relaxed"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAddingQuestion(false);
                              setNewQuestionText('');
                            }}
                            className="rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-[12px] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={busyAction === 'add-q'}
                            className="rounded-full bg-[#18181b] px-4 py-1.5 text-[12px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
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
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-[var(--border-subtle)] py-2.5 text-[13px] font-medium text-muted transition-colors hover:border-indigo-500/40 hover:text-[var(--text-main)] cursor-pointer"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          <span>Add Question</span>
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {editableLink && editableLink.questions.length > 0 && (
                <div className="mt-6 border-t border-[var(--t-hairline)] pt-4">
                  {editableLink.status === 'draft' ? (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        disabled={busyAction === 'approve-link'}
                        onClick={async () => {
                          await onApproveLink(editableLink.id);
                        }}
                        className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:opacity-60"
                      >
                        {busyAction === 'approve-link' ? (
                          <Loader2
                            className="h-4 w-4 animate-spin"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        )}
                        <span className="tabular-nums">
                          Approve &amp; Generate Link (
                          {editableLink.questions.length})
                        </span>
                      </button>
                      <p className="text-center text-[12px] text-[var(--t-text-muted)]">
                        Link activates only after your approval.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-center text-[12px] text-[var(--t-text-muted)]">
                        Pre-written invite message + link ready to copy-paste.
                      </p>
                      <button
                        type="button"
                        onClick={() => onCopyClientMessage(editableLink)}
                        className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
                      >
                        {copiedLinkId === editableLink.id ? (
                          <Check
                            className="h-4 w-4 text-[var(--t-success)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <ClipboardCopy
                            className="h-4 w-4"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {copiedLinkId === editableLink.id
                            ? 'Copied! Ready to Paste'
                            : 'Copy Pre-Written Message + Link'}
                        </span>
                      </button>
                      <a
                        href={`/q/${editableLink.token}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
                      >
                        <ExternalLink
                          className="h-3.5 w-3.5 text-[var(--t-accent)]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>Open Live Client Link</span>
                      </a>
                    </div>
                  )}
                </div>
              )}
              </aside>
            </div>
          </div>
        </div>
      </section>

    </>
  );
}
