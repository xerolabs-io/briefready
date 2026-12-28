'use client';

import {
  ArrowUpRight,
  Calendar,
  Check,
  Copy,
  FolderPlus,
  Loader2,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type MouseEvent } from 'react';
import { NewProjectModal } from '@/components/dashboard/NewProjectModal';
import { DeleteProjectModal } from '@/components/project/DeleteProjectModal';
import { signedFetch } from '@/lib/security/signed-fetch';
import type { AgencyCapacitySummary } from '@/lib/team/capacity';

export interface ProjectCardItem {
  id: string;
  title: string;
  clientName: string;
  triageStatus: string;
  riskLevel: string;
  summary: string | null;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  isCommitted: boolean;
  confirmedCount: number;
  unresolvedCount: number;
  totalTasks: number;
  readyTasks: number;
  activeLinkToken: string | null;
  hasSubmittedReply: boolean;
  updatedAtIso: string;
}

interface ProjectsDirectoryProps {
  projects: ProjectCardItem[];
  renderedAtIso: string;
  teamCapacity?: AgencyCapacitySummary | null;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatRelativeTime(iso: string, baselineIso: string): string {
  const diffMs = Math.max(
    0,
    new Date(baselineIso).getTime() - new Date(iso).getTime(),
  );
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function getStatusPill(project: ProjectCardItem): {
  label: string;
  classes: string;
} {
  if (project.triageStatus === 'completed') {
    return {
      label: 'Completed',
      classes:
        'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)]',
    };
  }
  if (
    project.triageStatus === 'ready_to_build' ||
    project.triageStatus === 'in_progress'
  ) {
    return {
      label: 'Ready to build',
      classes: 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]',
    };
  }
  if (project.activeLinkToken) {
    return {
      label: 'Awaiting reply',
      classes: 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]',
    };
  }
  return {
    label: 'Needs details',
    classes: 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]',
  };
}

export function ProjectsDirectory({
  projects,
  renderedAtIso,
  teamCapacity = null,
}: ProjectsDirectoryProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'needs_reply' | 'ready_to_build' | 'completed'
  >('all');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Record<string, boolean>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const visibleProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (deletedIds[p.id]) return false;

      if (statusFilter === 'needs_reply' && p.triageStatus !== 'needs_reply') {
        return false;
      }
      if (
        statusFilter === 'ready_to_build' &&
        p.triageStatus !== 'ready_to_build' &&
        p.triageStatus !== 'in_progress'
      ) {
        return false;
      }
      if (statusFilter === 'completed' && p.triageStatus !== 'completed') {
        return false;
      }

      if (q) {
        const hay =
          `${p.title} ${p.clientName} ${p.summary ?? ''} ${p.deadlineText} ${p.budgetText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [projects, deletedIds, statusFilter, searchQuery]);

  async function handleCopyLink(e: MouseEvent, token: string) {
    e.stopPropagation();
    const url = `${window.location.origin}/q/${token}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopiedToken(token);
    window.setTimeout(() => {
      setCopiedToken((prev) => (prev === token ? null : prev));
    }, 2000);
  }

  function requestDeleteProject(
    e: MouseEvent,
    projectId: string,
    title: string,
  ) {
    e.stopPropagation();
    if (deletingId) return;
    setNotice(null);
    setDeleteTarget({ id: projectId, title });
  }

  async function handleConfirmDeleteProject() {
    if (!deleteTarget || deletingId) return;
    const { id: projectId, title } = deleteTarget;
    setDeletingId(projectId);
    setNotice(null);

    try {
      const res = await signedFetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setNotice({ type: 'error', text: `Could not delete "${title}".` });
        return;
      }
      setDeletedIds((prev) => ({ ...prev, [projectId]: true }));
      setDeleteTarget(null);
      setNotice({ type: 'success', text: `Removed "${title}".` });
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="home-enter space-y-6">
      {/* Header & Controls Card */}
      <section className="flex flex-col gap-6 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-col gap-2">
            <h1 className="home-font-display text-[28px] leading-[1.15] font-semibold tracking-[-0.025em] text-[var(--t-text-strong)] sm:text-[32px]">
              My Projects
            </h1>
            <p className="max-w-2xl text-[15px] leading-[1.6] text-[var(--t-text-secondary)] text-pretty">
              Each client brief lives in its own project space. Select any
              project to review details, chat with the assistant, or inspect
              client Q&amp;A.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-2 self-start rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[14px] font-medium text-[var(--t-on-primary)] transition-colors duration-150 hover:bg-[var(--t-primary-hover)] active:scale-[0.98] lg:self-auto"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>New Project</span>
          </button>
        </div>

        <div className="flex flex-col justify-between gap-3 border-t border-[var(--t-hairline)] pt-5 md:flex-row md:items-center">
          <div
            role="group"
            aria-label="Filter projects by status"
            className="inline-flex flex-wrap items-center gap-1 self-start rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-1"
          >
            {(
              [
                { id: 'all', label: 'All Projects' },
                { id: 'needs_reply', label: 'Needs Clarification' },
                { id: 'ready_to_build', label: 'Ready to Build' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((tab) => {
              const isActive = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-8 cursor-pointer rounded-lg px-3 py-1 text-[13px] font-medium transition-colors duration-150 ${
                    isActive
                      ? 'bg-[var(--t-surface-card)] text-[var(--t-text-strong)] shadow-xs'
                      : 'text-[var(--t-text-muted)] hover:text-[var(--t-text-strong)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <search className="w-full md:w-72">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--t-text-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search projects"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search project or client"
                className="min-h-10 w-full rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] pr-4 pl-10 text-[13px] text-[var(--t-text-strong)] placeholder:text-[var(--t-text-muted)] transition-colors duration-150 focus:border-[var(--t-accent)] focus:outline-none"
              />
            </div>
          </search>
        </div>

        {notice && (
          <div
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[13px] font-medium ${
              notice.type === 'error'
                ? 'border-[var(--t-error)]/30 bg-[var(--t-error-bg)] text-[var(--t-on-error-bg)]'
                : 'border-[var(--t-success)]/30 bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="cursor-pointer underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* Project Cards Grid */}
      {visibleProjects.length === 0 ? (
        <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-10 text-center shadow-[var(--t-shadow-card)] sm:p-14">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-accent)]">
            <FolderPlus
              className="h-5 w-5"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
          <h2 className="home-font-display mt-4 text-[20px] font-semibold tracking-[-0.02em] text-[var(--t-text-strong)]">
            {projects.length === 0
              ? 'No client projects yet'
              : 'No matching projects'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-[14px] leading-[1.6] text-[var(--t-text-secondary)]">
            {projects.length === 0
              ? 'Create your first project from a client message to track requirements, questions, and tasks.'
              : 'Try clearing your search or switching status filters to see other projects.'}
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {projects.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="min-h-10 cursor-pointer rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-2 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
              >
                Clear filters
              </button>
            )}
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {visibleProjects.map((project) => {
            const pill = getStatusPill(project);
            const totalItems = project.confirmedCount + project.unresolvedCount;
            const clarityPct = totalItems
              ? Math.round((project.confirmedCount / totalItems) * 100)
              : 100;

            return (
              <article
                key={project.id}
                onClick={() => router.push(`/projects/${project.id}`)}
                className="group flex h-full cursor-pointer flex-col justify-between gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] transition-colors duration-150 hover:border-[var(--t-accent)]"
              >
                <div className="flex flex-1 flex-col gap-5">
                  {/* Card Top Meta Row */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="home-font-mono flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[12px] font-medium text-[var(--t-text-strong)]">
                        {getInitials(project.clientName)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium leading-[1.35] text-[var(--t-text-strong)]">
                          {project.clientName}
                        </p>
                        <p className="home-font-mono text-[12px] text-[var(--t-text-muted)] tabular-nums">
                          Updated{' '}
                          {formatRelativeTime(
                            project.updatedAtIso,
                            renderedAtIso,
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`home-font-mono rounded-md px-2.5 py-0.5 text-[12px] font-medium ${pill.classes}`}
                      >
                        {pill.label}
                      </span>
                      <button
                        type="button"
                        onClick={(e) =>
                          requestDeleteProject(e, project.id, project.title)
                        }
                        disabled={deletingId === project.id}
                        aria-label={`Delete ${project.title}`}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--t-text-muted)] transition-colors hover:bg-[var(--t-error-bg)] hover:text-[var(--t-error)] disabled:opacity-50"
                      >
                        {deletingId === project.id ? (
                          <Loader2
                            className="h-4 w-4 animate-spin"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2
                            className="h-4 w-4"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Title & Brief Summary */}
                  <div className="flex flex-1 flex-col gap-2">
                    <Link
                      href={`/projects/${project.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="home-font-display block text-[18px] font-semibold leading-[1.35] tracking-[-0.015em] text-[var(--t-text-strong)] transition-colors group-hover:text-[var(--t-accent)]"
                    >
                      {project.title}
                    </Link>
                    {project.summary && (
                      <p className="line-clamp-2 text-[14px] leading-[1.55] text-[var(--t-text-secondary)]">
                        {project.summary}
                      </p>
                    )}
                  </div>

                  {/* Timeline & Budget Sub-Boxes */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-3">
                      <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--t-text-muted)]">
                        <Calendar
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>Timeline</span>
                      </div>
                      <p className="mt-1 truncate text-[13px] font-medium text-[var(--t-text-strong)]">
                        {project.deadlineText}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3.5 py-3">
                      <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--t-text-muted)]">
                        <Wallet
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>Budget</span>
                      </div>
                      <p className="mt-1 truncate text-[13px] font-medium text-[var(--t-text-strong)]">
                        {project.budgetText}
                      </p>
                    </div>
                  </div>

                  {/* Brief Progress Bar */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="home-font-mono text-[var(--t-text-muted)] tabular-nums">
                        {project.confirmedCount} of {totalItems} details
                        confirmed
                      </span>
                      <span className="home-font-mono font-medium text-[var(--t-text-strong)] tabular-nums">
                        {project.totalTasks} task
                        {project.totalTasks === 1 ? '' : 's'}
                        {project.estimatedHoursMax
                          ? ` · ${project.estimatedHoursMax}h`
                          : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--t-surface-high)]">
                      <div
                        className={`h-full rounded-full transition-[width,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          clarityPct >= 80
                            ? 'bg-[var(--t-success)]'
                            : clarityPct >= 50
                              ? 'bg-[var(--t-accent)]'
                              : 'bg-[var(--t-warning)]'
                        }`}
                        style={{ width: `${clarityPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="flex min-h-9 items-center justify-between gap-3 border-t border-[var(--t-hairline)] pt-4">
                  {project.activeLinkToken ? (
                    <button
                      type="button"
                      onClick={(e) =>
                        handleCopyLink(e, project.activeLinkToken!)
                      }
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-3 py-1 text-[13px] font-medium text-[var(--t-text-strong)] transition-colors hover:border-[var(--t-control-border)]"
                    >
                      {copiedToken === project.activeLinkToken ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-[var(--t-success)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>Copied link</span>
                        </>
                      ) : (
                        <>
                          <Copy
                            className="h-3.5 w-3.5 text-[var(--t-text-muted)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>Copy client link</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="text-[13px] text-[var(--t-text-muted)] tabular-nums">
                      {project.hasSubmittedReply
                        ? 'Client replied'
                        : project.unresolvedCount === 0
                          ? 'All details confirmed'
                          : `${project.unresolvedCount} detail${project.unresolvedCount === 1 ? '' : 's'} missing`}
                    </span>
                  )}

                  <Link
                    href={`/projects/${project.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-[var(--t-accent)] hover:underline"
                  >
                    <span>Open Project</span>
                    <ArrowUpRight
                      className="h-4 w-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <NewProjectModal
          open
          teamCapacity={teamCapacity}
          onClose={() => setModalOpen(false)}
          onBatchComplete={(msg) => setNotice({ type: 'success', text: msg })}
        />
      )}

      {deleteTarget && (
        <DeleteProjectModal
          projectTitle={deleteTarget.title}
          deleting={deletingId === deleteTarget.id}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDeleteProject}
        />
      )}
    </div>
  );
}
