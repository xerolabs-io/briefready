'use client';

import {
  ArrowLeft,
  CalendarClock,
  Check,
  ClipboardCopy,
  FileText,
  Loader2,
  MessageSquareText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ProjectBriefTab } from '@/components/project/ProjectBriefTab';
import { ProjectChatTab } from '@/components/project/ProjectChatTab';
import { ProjectQuestionsTab } from '@/components/project/ProjectQuestionsTab';
import type {
  RoomDocument,
  RoomItem,
  RoomLink,
  RoomMessage,
  RoomProject,
  RoomTask,
  RoomVersion,
} from '@/components/project/types';

type ProjectTabId = 'chat' | 'brief' | 'questions';

interface ProjectRoomProps {
  initialProject: RoomProject;
  initialItems: RoomItem[];
  initialLinks: RoomLink[];
  initialVersions: RoomVersion[];
  initialTasks: RoomTask[];
  initialMessages: RoomMessage[];
  initialDocuments: RoomDocument[];
  weeklyCapacityHours: number;
  committedHoursElsewhere: number;
}

function getHeaderStatusPill(project: RoomProject, links: RoomLink[]) {
  if (
    project.triageStatus === 'ready_to_build' ||
    project.triageStatus === 'in_progress'
  ) {
    return {
      label: 'Ready to build',
      classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    };
  }
  const hasActive = links.some((l) => l.status === 'active');
  if (hasActive) {
    return {
      label: 'Awaiting client reply',
      classes: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    };
  }
  const hasDraft = links.some((l) => l.status === 'draft');
  if (hasDraft) {
    return {
      label: 'Questions in draft',
      classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    };
  }
  return {
    label: 'Needs clarification',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  };
}

export function ProjectRoom({
  initialProject,
  initialItems,
  initialLinks,
  initialVersions,
  initialTasks,
  initialMessages,
  initialDocuments,
  weeklyCapacityHours,
  committedHoursElsewhere,
}: ProjectRoomProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<ProjectTabId>('chat');
  const [project, setProject] = useState(initialProject);
  const [items, setItems] = useState(initialItems);
  const [links, setLinks] = useState(initialLinks);
  const [versions, setVersions] = useState(initialVersions);
  const [tasksList, setTasksList] = useState(initialTasks);
  const [messages, setMessages] = useState(initialMessages);
  const [documentsList, setDocumentsList] = useState(initialDocuments);

  const [sendingChat, setSendingChat] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');

  const expectedDeletePhrase = `delete ${project.title}`;
  const canConfirmDelete =
    deleteConfirmInput.trim() === expectedDeletePhrase;

  useEffect(() => {
    if (!deleteModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setDeleteModalOpen(false);
        setDeleteConfirmInput('');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [deleteModalOpen]);

  const activeLink = links.find((l) => l.status === 'active') ?? null;
  const statusPill = getHeaderStatusPill(project, links);
  const unansweredCount = links.reduce(
    (sum, l) =>
      sum + l.questions.filter((q) => q.answerClarity !== 'confirmed').length,
    0,
  );

  function applyServerDetail(data: {
    project: RoomProject;
    items: RoomItem[];
    links: RoomLink[];
    versions: RoomVersion[];
    tasks: RoomTask[];
    messages?: RoomMessage[];
    documents?: RoomDocument[];
  }) {
    setProject(data.project);
    setItems(data.items);
    setLinks(data.links);
    setVersions(data.versions);
    setTasksList(data.tasks);
    if (data.messages) {
      setMessages(data.messages);
    }
    if (data.documents) {
      setDocumentsList(data.documents);
    }
  }

  async function patchProject(
    payload: Record<string, unknown>,
    actionKey: string,
    successMessage?: string,
  ) {
    setBusyAction(actionKey);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return;
      const detail = await res.json();
      applyServerDetail(detail);
      if (successMessage) {
        setFeedback(successMessage);
      }
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSendMessage(text: string) {
    if (sendingChat) return;
    setSendingChat(true);
    setFeedback(null);

    const optimisticUserMsg: RoomMessage = {
      id: `temp-${Date.now()}`,
      role: 'freelancer',
      messageKind: 'chat',
      content: text,
      metadataJson: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const res = await fetch(`/api/projects/${project.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });

      if (!res.ok) {
        setMessages((prev) =>
          prev.filter((m) => m.id !== optimisticUserMsg.id),
        );
        return;
      }

      const data = (await res.json()) as {
        userMessage: RoomMessage;
        assistantMessage: RoomMessage;
        createdDocument?: RoomDocument | null;
        latestLink: RoomLink | null;
      };

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUserMsg.id),
        data.userMessage,
        data.assistantMessage,
      ]);

      if (data.createdDocument) {
        setDocumentsList((prev) => [data.createdDocument!, ...prev]);
      }

      if (data.latestLink) {
        setLinks((prev) => {
          const exists = prev.some((l) => l.id === data.latestLink!.id);
          if (exists) {
            return prev.map((l) =>
              l.id === data.latestLink!.id ? data.latestLink! : l,
            );
          }
          return [data.latestLink!, ...prev];
        });
      }
    } finally {
      setSendingChat(false);
    }
  }

  async function handleCopyClientMessage(link: RoomLink) {
    const shareUrl = `${window.location.origin}/q/${link.token}`;
    const numbered = link.questions
      .map((q) => `${q.priorityOrder}. ${q.questionText}`)
      .join('\n');
    const fullText = `${link.introMessage}\n\n${numbered}\n\nReply easily here: ${shareUrl}`;

    await navigator.clipboard.writeText(fullText).catch(() => undefined);
    setCopiedLinkId(link.id);
    window.setTimeout(() => {
      setCopiedLinkId((prev) => (prev === link.id ? null : prev));
    }, 2200);
  }

  async function handleToggleTask(task: RoomTask) {
    if (task.status === 'blocked_waiting_on_client') return;
    const nextStatus = task.status === 'done' ? 'ready_to_start' : 'done';
    setBusyAction(`task-${task.id}`);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setTasksList((prev) =>
          prev.map((t) =>
            t.id === task.id ? { ...t, status: nextStatus } : t,
          ),
        );
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteConfirmed() {
    setBusyAction('delete');
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      router.push('/projects');
      router.refresh();
    } else {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Project Header Card */}
      <section className="bento-card rounded-[28px] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition hover:text-[var(--text-main)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>My Projects</span>
            </Link>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <h1 className="text-[26px] font-semibold tracking-tight sm:text-[32px]">
                {project.title}
              </h1>
              <span
                className={`rounded-full px-3 py-1 text-[12px] font-medium ${statusPill.classes}`}
              >
                {statusPill.label}
              </span>
            </div>

            <p className="mt-1 text-[14px] text-muted">
              Client: <strong className="font-medium text-[var(--text-main)]">{project.clientName}</strong>
              {project.deadlineText ? ` · Timeline: ${project.deadlineText}` : ''}
              {project.budgetText ? ` · Budget: ${project.budgetText}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeLink && (
              <button
                type="button"
                onClick={() => handleCopyClientMessage(activeLink)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-4 py-2 text-[13px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
              >
                {copiedLinkId === activeLink.id ? (
                  <Check
                    className="h-4 w-4 text-emerald-500"
                    aria-hidden="true"
                  />
                ) : (
                  <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {copiedLinkId === activeLink.id
                    ? 'Copied Link'
                    : 'Copy Client Link'}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={busyAction === 'commit'}
              onClick={() =>
                void patchProject(
                  { isCommitted: !project.isCommitted },
                  'commit',
                  !project.isCommitted
                    ? 'Added to your weekly schedule.'
                    : 'Removed from weekly commitments.',
                )
              }
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-5 py-2 text-[13.5px] font-semibold transition cursor-pointer ${
                project.isCommitted
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-[#18181b] text-white hover:opacity-90 dark:bg-white dark:text-[#0b0b0f]'
              }`}
            >
              {busyAction === 'commit' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {project.isCommitted
                  ? `Scheduled (${project.estimatedHoursMax ?? project.estimatedHoursMin ?? 0}h)`
                  : 'Commit to Schedule'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDeleteConfirmInput('');
                setDeleteModalOpen(true);
              }}
              aria-label="Delete project"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:border-rose-500/40 hover:text-rose-500 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 3 Clean Pill Tabs */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5">
          <div
            role="tablist"
            aria-label="Project sections"
            className="bg-subtle inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--border-subtle)] p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'chat'}
              onClick={() => setActiveTab('chat')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium transition-all cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1f2130]'
                  : 'text-muted hover:text-[var(--text-main)]'
              }`}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>AI Assistant</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'brief'}
              onClick={() => setActiveTab('brief')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium transition-all cursor-pointer ${
                activeTab === 'brief'
                  ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1f2130]'
                  : 'text-muted hover:text-[var(--text-main)]'
              }`}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>Brief Review</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'questions'}
              onClick={() => setActiveTab('questions')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium transition-all cursor-pointer ${
                activeTab === 'questions'
                  ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1f2130]'
                  : 'text-muted hover:text-[var(--text-main)]'
              }`}
            >
              <MessageSquareText className="h-4 w-4" aria-hidden="true" />
              <span>Questions &amp; Replies</span>
              {unansweredCount > 0 && (
                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                  {unansweredCount}
                </span>
              )}
            </button>
          </div>

          {feedback && (
            <p
              role="status"
              className="text-[13px] font-medium text-emerald-600 dark:text-emerald-400"
            >
              {feedback}
            </p>
          )}
        </div>
      </section>

      {/* Active Tab Content with Smooth Entrance */}
      <div key={activeTab} className="animate-tab-enter">
        {activeTab === 'chat' && (
        <ProjectChatTab
          project={project}
          messages={messages}
          links={links}
          sendingChat={sendingChat}
          busyAction={busyAction}
          onSendMessage={handleSendMessage}
          onSaveQuestionEdit={(questionId, questionText) =>
            patchProject(
              { questionEdit: { questionId, questionText } },
              `q-${questionId}`,
              'Question updated.',
            )
          }
          onAddQuestion={(questionText, linkId) =>
            patchProject(
              { questionAdd: { questionText, linkId } },
              'add-q',
              'Question added to draft.',
            )
          }
          onDeleteQuestion={(questionId) =>
            patchProject(
              { questionDelete: { questionId } },
              `del-q-${questionId}`,
              'Question removed.',
            )
          }
          onSaveIntroEdit={(linkId, introMessage) =>
            patchProject(
              { introEdit: { linkId, introMessage } },
              'intro',
              'Client greeting updated.',
            )
          }
          onApproveLink={(linkId) =>
            patchProject(
              { approveLink: { linkId } },
              'approve-link',
              'Client link approved and activated!',
            )
          }
          onCreateDraftRound={() =>
            patchProject(
              { createDraftRound: true },
              'new-round',
              'Started a new follow-up question round.',
            )
          }
          onCopyClientMessage={handleCopyClientMessage}
          copiedLinkId={copiedLinkId}
          onOpenQuestionsTab={() => setActiveTab('questions')}
        />
      )}

      {activeTab === 'brief' && (
        <ProjectBriefTab
          project={project}
          items={items}
          versions={versions}
          tasks={tasksList}
          documents={documentsList}
          weeklyCapacityHours={weeklyCapacityHours}
          committedHoursElsewhere={committedHoursElsewhere}
          busyAction={busyAction}
          onSaveItemEdit={(itemId, value, status) =>
            patchProject(
              { itemEdit: { itemId, value, status, lock: true } },
              `item-${itemId}`,
              'Requirement saved & locked.',
            )
          }
          onSaveEstimatedEffort={(estimatedHoursMin, estimatedHoursMax) =>
            patchProject(
              { estimatedHoursMin, estimatedHoursMax },
              'effort',
              'Estimated effort updated.',
            )
          }
          onToggleTask={handleToggleTask}
          onAskAiDoubt={(prompt) => {
            setActiveTab('chat');
            void handleSendMessage(prompt);
          }}
        />
      )}

      {activeTab === 'questions' && (
        <ProjectQuestionsTab
          project={project}
          links={links}
          busyAction={busyAction}
          copiedLinkId={copiedLinkId}
          onCopyClientMessage={handleCopyClientMessage}
          onOpenChatTab={() => setActiveTab('chat')}
          onCreateDraftRound={() =>
            patchProject(
              { createDraftRound: true },
              'new-round',
              'Started a new follow-up question round.',
            )
          }
        />
      )}
      </div>

      {deleteModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pt-24 pb-8 backdrop-blur-md sm:pt-28"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && busyAction !== 'delete') {
                setDeleteModalOpen(false);
                setDeleteConfirmInput('');
              }
            }}
          >
            <div className="animate-modal-in bento-card relative w-full max-w-md rounded-[28px] bg-white p-6 text-[#111827] shadow-2xl sm:p-7 dark:bg-[#131520] dark:text-[#f5f6fa]">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h2
                    id="delete-dialog-title"
                    className="text-lg font-semibold tracking-tight"
                  >
                    Delete project?
                  </h2>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#6b7280] dark:text-[#a1a1aa]">
                    This permanently removes{' '}
                    <strong className="font-semibold text-[#111827] dark:text-white">
                      {project.title}
                    </strong>
                    , its assistant conversation, client questions, and linked
                    tasks.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyAction === 'delete'}
                  onClick={() => {
                    setDeleteModalOpen(false);
                    setDeleteConfirmInput('');
                  }}
                  aria-label="Close delete dialog"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[#6b7280] transition hover:bg-black/5 hover:text-[#111827] dark:text-[#a1a1aa] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-5 space-y-2">
                <label
                  htmlFor="delete-confirm-input"
                  className="block text-[12.5px] font-medium text-[#6b7280] dark:text-[#a1a1aa]"
                >
                  Type{' '}
                  <code className="rounded-md bg-black/5 px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#111827] dark:bg-white/10 dark:text-white">
                    {expectedDeletePhrase}
                  </code>{' '}
                  to confirm:
                </label>
                <input
                  id="delete-confirm-input"
                  type="text"
                  autoFocus
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  placeholder={expectedDeletePhrase}
                  className="min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[#f4f4f6] px-3.5 py-2 text-[13.5px] text-[#111827] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-rose-500/40 dark:bg-[#1e2130] dark:text-white dark:placeholder:text-[#71717a]"
                />
              </div>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={busyAction === 'delete'}
                  onClick={() => {
                    setDeleteModalOpen(false);
                    setDeleteConfirmInput('');
                  }}
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[#111827] transition hover:bg-black/5 dark:text-[#f5f6fa] dark:hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canConfirmDelete || busyAction === 'delete'}
                  onClick={() => void handleDeleteConfirmed()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  {busyAction === 'delete' && (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>Delete Project</span>
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
