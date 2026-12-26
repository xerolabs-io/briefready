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
import { SpotlightCard } from '@/components/SpotlightCard';
import { NewProjectModal } from '@/components/dashboard/NewProjectModal';
import { DeleteProjectModal } from '@/components/project/DeleteProjectModal';
import { signedFetch } from '@/lib/security/signed-fetch';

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
      classes: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300',
    };
  }
  if (
    project.triageStatus === 'ready_to_build' ||
    project.triageStatus === 'in_progress'
  ) {
    return {
      label: 'Ready to build',
      classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (project.activeLinkToken) {
    return {
      label: 'Awaiting reply',
      classes: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    };
  }
  return {
    label: 'Needs details',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  };
}

export function ProjectsDirectory({
  projects,
  renderedAtIso,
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
    <div className="space-y-4 sm:space-y-5">
      {/* Header & Controls Card */}
      <section className="bento-card rounded-[28px] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight sm:text-[34px]">
              My Projects
            </h1>
            <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-muted">
              Each client brief lives in its own project space. Select any
              project to review details, chat with the assistant, or inspect
              client Q&amp;A.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-[#18181b] px-6 py-2.5 text-[14px] font-semibold text-white transition hover:opacity-90 active:scale-95 dark:bg-white dark:text-[#0b0b0f] lg:self-auto cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Project</span>
          </button>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-3 border-t border-[var(--border-subtle)] pt-5 sm:flex-row sm:items-center">
          <div className="bg-subtle inline-flex flex-wrap items-center gap-1 self-start rounded-full border border-[var(--border-subtle)] p-1">
            {(
              [
                { id: 'all', label: 'All Projects' },
                { id: 'needs_reply', label: 'Needs Clarification' },
                { id: 'ready_to_build', label: 'Ready to Build' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-[var(--text-main)] shadow-sm dark:bg-[#1f2130]'
                    : 'text-muted hover:text-[var(--text-main)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <search className="w-full sm:w-auto">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search projects"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search project or client…"
                className="bg-subtle min-h-10 w-full rounded-full border border-[var(--border-subtle)] pr-4 pl-10 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-indigo-500/40 sm:w-64"
              />
            </div>
          </search>
        </div>

        {notice && (
          <div
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`mt-4 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-[13.5px] font-medium ${
              notice.type === 'error'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* Rectangular Project Cards Grid */}
      {visibleProjects.length === 0 ? (
        <section className="bento-card rounded-[28px] p-10 text-center sm:p-14">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/12 text-indigo-500">
            <FolderPlus className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-[20px] font-semibold tracking-tight">
            {projects.length === 0
              ? 'No client projects yet'
              : 'No matching projects'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-[14px] text-muted">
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
                className="rounded-full border border-[var(--border-subtle)] px-5 py-2.5 text-[13.5px] font-medium transition hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                Clear filters
              </button>
            )}
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-[#18181b] px-6 py-2.5 text-[13.5px] font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 sm:gap-5">
          {visibleProjects.map((project) => {
            const pill = getStatusPill(project);
            const totalItems = project.confirmedCount + project.unresolvedCount;
            const clarityPct = totalItems
              ? Math.round((project.confirmedCount / totalItems) * 100)
              : 100;

            return (
              <SpotlightCard
                key={project.id}
                className="bento-card group flex flex-col justify-between rounded-[26px] p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-500/40"
              >
                <div
                  onClick={() => router.push(`/projects/${project.id}`)}
                  className="relative z-10 cursor-pointer"
                >
                  {/* Card Top Meta Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="bg-subtle flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[13px] font-semibold text-muted">
                        {getInitials(project.clientName)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium">
                          {project.clientName}
                        </p>
                        <p className="text-[12px] text-muted">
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
                        className={`rounded-full px-3 py-1 text-[12px] font-medium ${pill.classes}`}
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
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === project.id ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Title & Brief Summary */}
                  <div className="mt-5">
                    <Link
                      href={`/projects/${project.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="block text-[19px] font-semibold leading-snug tracking-tight transition-colors group-hover:text-indigo-500"
                    >
                      {project.title}
                    </Link>
                    {project.summary && (
                      <p className="mt-2 line-clamp-2 text-[14px] leading-relaxed text-muted">
                        {project.summary}
                      </p>
                    )}
                  </div>

                  {/* Timeline & Budget Rectangular Sub-Boxes */}
                  <div className="mt-5 grid grid-cols-2 gap-2.5">
                    <div className="bg-subtle/60 rounded-2xl border border-[var(--border-subtle)] px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Timeline</span>
                      </div>
                      <p className="mt-1 truncate text-[13px] font-medium">
                        {project.deadlineText}
                      </p>
                    </div>

                    <div className="bg-subtle/60 rounded-2xl border border-[var(--border-subtle)] px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                        <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Budget</span>
                      </div>
                      <p className="mt-1 truncate text-[13px] font-medium">
                        {project.budgetText}
                      </p>
                    </div>
                  </div>

                  {/* Brief Progress Bar */}
                  <div className="mt-5 space-y-2">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-muted">
                        {project.confirmedCount} of {totalItems} details
                        confirmed
                      </span>
                      <span className="font-medium">
                        {project.totalTasks} task
                        {project.totalTasks === 1 ? '' : 's'}
                        {project.estimatedHoursMax
                          ? ` · ${project.estimatedHoursMax}h`
                          : ''}
                      </span>
                    </div>
                    <div className="bg-subtle h-2 w-full overflow-hidden rounded-full">
                      <div
                        className={`h-full rounded-full transition-all ${
                          clarityPct >= 80
                            ? 'bg-emerald-500'
                            : clarityPct >= 50
                              ? 'bg-indigo-500'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${clarityPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="relative z-10 mt-5 flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                  {project.activeLinkToken ? (
                    <button
                      type="button"
                      onClick={(e) =>
                        handleCopyLink(e, project.activeLinkToken!)
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3.5 py-1.5 text-[12.5px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
                    >
                      {copiedToken === project.activeLinkToken ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-emerald-500"
                            aria-hidden="true"
                          />
                          <span>Copied link</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy client link</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="text-[13px] text-muted">
                      {project.hasSubmittedReply
                        ? 'Client replied'
                        : project.unresolvedCount === 0
                          ? 'All details confirmed'
                          : `${project.unresolvedCount} detail${project.unresolvedCount === 1 ? '' : 's'} missing`}
                    </span>
                  )}

                  <Link
                    href={`/projects/${project.id}`}
                    className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-indigo-500 hover:underline"
                  >
                    <span>Open Project</span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <NewProjectModal
          open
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
