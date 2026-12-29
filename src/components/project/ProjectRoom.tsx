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
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { DeleteProjectModal } from '@/components/project/DeleteProjectModal';
import {
  DocumentEditorModal,
  type DocumentModalMode,
  type SaveDocumentPayload,
} from '@/components/project/DocumentEditorModal';
import {
  PasteClientReplyModal,
  type PastedReplyChannel,
} from '@/components/project/PasteClientReplyModal';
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
import { markWorkspaceMutated } from '@/lib/client-cache';
import { signedFetch } from '@/lib/security/signed-fetch';
import type { SerializedTeamMember } from '@/lib/team/members';
import { canDeleteProjects, type WorkspaceRole } from '@/lib/team/rbac';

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
  teamMembers?: SerializedTeamMember[];
  currentRole?: WorkspaceRole;
}

function getHeaderStatusPill(project: RoomProject, links: RoomLink[]) {
  if (
    project.triageStatus === 'ready_to_build' ||
    project.triageStatus === 'in_progress'
  ) {
    return {
      label: 'Ready to build',
      classes: 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]',
    };
  }
  const hasActive = links.some((l) => l.status === 'active');
  if (hasActive) {
    return {
      label: 'Awaiting client reply',
      classes: 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]',
    };
  }
  const hasDraft = links.some((l) => l.status === 'draft');
  if (hasDraft) {
    return {
      label: 'Questions in draft',
      classes: 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]',
    };
  }
  return {
    label: 'Needs clarification',
    classes: 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]',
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
  teamMembers = [],
  currentRole = 'owner',
}: ProjectRoomProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTabParam = searchParams.get('tab');
  const urlTab: ProjectTabId =
    requestedTabParam === 'brief' || requestedTabParam === 'questions'
      ? requestedTabParam
      : 'chat';
  const [tabOverride, setTabOverride] = useState<ProjectTabId | null>(null);
  const activeTab = tabOverride ?? urlTab;
  const setActiveTab = setTabOverride;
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
  const [pasteReplyOpen, setPasteReplyOpen] = useState(false);
  const [pasteTargetLink, setPasteTargetLink] = useState<RoomLink | null>(null);
  const [docEditorState, setDocEditorState] = useState<{
    doc: RoomDocument;
    mode: DocumentModalMode;
  } | null>(null);

  const clarificationLinksOnly = links.filter(
    (l) => l.linkType !== 'contract_approval',
  );
  const activeLink =
    clarificationLinksOnly.find((l) => l.status === 'active') ?? null;
  const statusPill = getHeaderStatusPill(project, clarificationLinksOnly);
  const unansweredCount = clarificationLinksOnly.reduce(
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
      const res = await signedFetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        setFeedback('Could not save that change. Please try again.');
        return;
      }
      const detail = await res.json();
      applyServerDetail(detail);
      if (successMessage) {
        setFeedback(successMessage);
      }
      router.refresh();
    } catch {
      setFeedback('Network error while saving changes. Please retry.');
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
      const res = await signedFetch(`/api/projects/${project.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });

      if (!res.ok) {
        setMessages((prev) =>
          prev.filter((m) => m.id !== optimisticUserMsg.id),
        );
        setFeedback('Assistant could not respond right now. Please try again.');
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
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setFeedback('Network error reaching assistant. Please try again.');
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
    setFeedback(null);
    try {
      const res = await signedFetch(`/api/tasks/${task.id}`, {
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
        router.refresh();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedback(err.error || 'Could not update task status.');
      }
    } catch {
      setFeedback('Network error while updating task status.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteConfirmed() {
    setBusyAction('delete');
    setFeedback(null);
    try {
      const res = await signedFetch(`/api/projects/${project.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        router.push('/projects');
        router.refresh();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedback(err.error || 'Could not delete project.');
      }
    } catch {
      setFeedback('Network error while deleting project.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePasteClientReplySubmit(payload: {
    replyText: string;
    channel: PastedReplyChannel;
    targetLinkId: string | null;
    markLinkSubmitted: boolean;
  }): Promise<{ ok: boolean; error?: string }> {
    setBusyAction('pasted-reply');
    setFeedback(null);
    try {
      const res = await signedFetch(
        `/api/projects/${project.id}?action=pasted_reply`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        workerStatus?: string;
        project?: RoomProject;
        items?: RoomItem[];
        links?: RoomLink[];
        versions?: RoomVersion[];
        tasks?: RoomTask[];
        messages?: RoomMessage[];
        documents?: RoomDocument[];
      };

      if (!res.ok || !data.project) {
        return {
          ok: false,
          error: data.error || 'Could not process pasted reply.',
        };
      }

      applyServerDetail({
        project: data.project,
        items: data.items ?? [],
        links: data.links ?? [],
        versions: data.versions ?? [],
        tasks: data.tasks ?? [],
        messages: data.messages,
        documents: data.documents,
      });

      markWorkspaceMutated();
      router.refresh();
      setFeedback(
        data.workerStatus === 'completed'
          ? `Brief updated to v${data.project.currentVersion} from ${project.clientName}'s reply.`
          : 'Reply saved — brief update queued and will retry automatically.',
      );
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Network error while processing that client reply.',
      };
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveDocument(
    payload: SaveDocumentPayload,
  ): Promise<{ ok: boolean; error?: string; updatedDoc?: RoomDocument }> {
    setBusyAction(`doc-${payload.docId}`);
    setFeedback(null);
    try {
      const res = await signedFetch(
        `/api/projects/${project.id}?action=document_edit`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        project?: RoomProject;
        items?: RoomItem[];
        links?: RoomLink[];
        versions?: RoomVersion[];
        tasks?: RoomTask[];
        messages?: RoomMessage[];
        documents?: RoomDocument[];
      };

      if (!res.ok || !data.project) {
        return {
          ok: false,
          error: data.error || 'Could not save document changes.',
        };
      }

      applyServerDetail({
        project: data.project,
        items: data.items ?? [],
        links: data.links ?? [],
        versions: data.versions ?? [],
        tasks: data.tasks ?? [],
        messages: data.messages,
        documents: data.documents,
      });

      const updatedDoc = data.documents?.find((d) => d.id === payload.docId);
      if (updatedDoc) {
        setDocEditorState((prev) =>
          prev ? { doc: updatedDoc, mode: 'preview' } : prev,
        );
      }

      markWorkspaceMutated();
      router.refresh();
      setFeedback(
        payload.signatureAction === 'sign'
          ? 'Document signed and ready for PDF export.'
          : 'Document saved and verified.',
      );
      return { ok: true, updatedDoc };
    } catch {
      return { ok: false, error: 'Network error while saving document.' };
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="home-enter space-y-5">
      {/* Top Project Header Card */}
      <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="flex flex-col gap-2.5">
            <Link
              href="/projects"
              className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-[var(--t-text-muted)] transition-colors hover:text-[var(--t-text-strong)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>My Projects</span>
            </Link>

            <div className="flex flex-wrap items-center gap-3">
              <h1 className="home-font-display text-[26px] leading-[1.15] font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] sm:text-[32px]">
                {project.title}
              </h1>
              <span
                className={`home-font-mono rounded-md px-2.5 py-0.5 text-[12px] font-medium ${statusPill.classes}`}
              >
                {statusPill.label}
              </span>
            </div>

            <p className="text-[14px] text-[var(--t-text-secondary)]">
              Client:{' '}
              <strong className="font-medium text-[var(--t-text-strong)]">
                {project.clientName}
              </strong>
              {project.deadlineText ? ` · Timeline: ${project.deadlineText}` : ''}
              {project.budgetText ? ` · Budget: ${project.budgetText}` : ''}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {teamMembers.length > 0 && (
              <label className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--t-text-secondary)]">
                <UserCheck
                  className="h-3.5 w-3.5 shrink-0 text-[var(--t-accent)]"
                  aria-hidden="true"
                />
                <span className="sr-only">Project Lead</span>
                <select
                  value={project.leadMemberId ?? ''}
                  disabled={busyAction === 'lead'}
                  aria-label="Project Lead"
                  onChange={(e) => {
                    const nextLeadId = e.target.value || null;
                    void patchProject(
                      { leadMemberId: nextLeadId },
                      'lead',
                      nextLeadId
                        ? 'Updated project lead.'
                        : 'Cleared project lead assignment.',
                    );
                  }}
                  className="cursor-pointer bg-transparent text-[13px] font-medium text-[var(--t-text-strong)] focus:outline-none"
                >
                  <option value="">Lead: Unassigned</option>
                  {teamMembers.map((member) => (
                    <option key={member.id} value={member.id}>
                      Lead: {member.displayName}
                      {member.specialty ? ` (${member.specialty})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {activeLink && (
              <button
                type="button"
                onClick={() => handleCopyClientMessage(activeLink)}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
              >
                {copiedLinkId === activeLink.id ? (
                  <Check
                    className="h-4 w-4 text-[var(--t-success)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                ) : (
                  <ClipboardCopy
                    className="h-4 w-4 text-[var(--t-text-muted)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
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
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium transition-colors ${
                project.isCommitted
                  ? 'bg-[var(--t-success)] text-white hover:opacity-90'
                  : 'bg-[var(--t-primary)] text-[var(--t-on-primary)] hover:bg-[var(--t-primary-hover)]'
              }`}
            >
              {busyAction === 'commit' ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <CalendarClock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span className="tabular-nums">
                {project.isCommitted
                  ? `Scheduled (${project.estimatedHoursMax ?? project.estimatedHoursMin ?? 0}h)`
                  : 'Commit to Schedule'}
              </span>
            </button>

            {canDeleteProjects(currentRole) && (
              <button
                type="button"
                onClick={() => setDeleteModalOpen(true)}
                aria-label="Delete project"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-muted)] transition-colors hover:border-[var(--t-error)]/40 hover:bg-[var(--t-error-bg)] hover:text-[var(--t-error)]"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 3 Aligned Tabs */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--t-hairline)] pt-5">
          <div
            role="tablist"
            aria-label="Project sections"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'chat'}
              onClick={() => setActiveTab('chat')}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
                activeTab === 'chat'
                  ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                  : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
              }`}
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>AI Assistant</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'brief'}
              onClick={() => setActiveTab('brief')}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
                activeTab === 'brief'
                  ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                  : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
              }`}
            >
              <FileText className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Brief Review</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'questions'}
              onClick={() => setActiveTab('questions')}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
                activeTab === 'questions'
                  ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                  : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
              }`}
            >
              <MessageSquareText className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Questions &amp; Replies</span>
              {unansweredCount > 0 && (
                <span className="home-font-mono rounded-md bg-[var(--t-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--t-on-accent-soft)] tabular-nums">
                  {unansweredCount}
                </span>
              )}
            </button>
          </div>

          {feedback && (
            <p
              role="status"
              className="text-[13px] font-medium text-[var(--t-success)]"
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
          links={clarificationLinksOnly}
          documents={documentsList}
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
          onOpenDocumentEditor={(doc, mode = 'preview') =>
            setDocEditorState({ doc, mode })
          }
        />
      )}

      {activeTab === 'brief' && (
        <ProjectBriefTab
          project={project}
          items={items}
          versions={versions}
          tasks={tasksList}
          documents={documentsList}
          messages={messages}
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
          onOpenPasteReply={() => {
            setPasteTargetLink(null);
            setPasteReplyOpen(true);
          }}
          onOpenDocumentEditor={(doc, mode = 'preview') =>
            setDocEditorState({ doc, mode })
          }
        />
      )}

      {activeTab === 'questions' && (
        <ProjectQuestionsTab
          project={project}
          links={clarificationLinksOnly}
          busyAction={busyAction}
          copiedLinkId={copiedLinkId}
          onCopyClientMessage={handleCopyClientMessage}
          onOpenChatTab={() => setActiveTab('chat')}
          onOpenPasteReplyForRound={(round) => {
            setPasteTargetLink(round);
            setPasteReplyOpen(true);
          }}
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

      {deleteModalOpen && (
        <DeleteProjectModal
          projectTitle={project.title}
          deleting={busyAction === 'delete'}
          onCancel={() => setDeleteModalOpen(false)}
          onConfirm={handleDeleteConfirmed}
        />
      )}

      <PasteClientReplyModal
        open={pasteReplyOpen}
        clientName={project.clientName}
        projectTitle={project.title}
        targetLink={pasteTargetLink}
        onClose={() => {
          setPasteReplyOpen(false);
          setPasteTargetLink(null);
        }}
        onSubmit={handlePasteClientReplySubmit}
      />

      <DocumentEditorModal
        doc={docEditorState?.doc ?? null}
        projectId={project.id}
        projectTitle={project.title}
        clientName={project.clientName}
        items={items}
        budgetText={project.budgetText}
        deadlineText={project.deadlineText}
        initialMode={docEditorState?.mode ?? 'preview'}
        onClose={() => setDocEditorState(null)}
        onSaveDocument={handleSaveDocument}
      />
    </div>
  );
}
