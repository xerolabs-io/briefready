import type {
  DashboardClientReply,
  DashboardProjectSummary,
} from './types';

export interface PaginationResult<T> {
  pageItems: T[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
}

export type ClientFeedFilter = 'all' | 'answered' | 'waiting';

export type ClientFeedItem =
  | { kind: 'answered'; reply: DashboardClientReply }
  | { kind: 'waiting'; project: DashboardProjectSummary };

/**
 * Slices an item list for a requested 1-based page, clamping out-of-range
 * page numbers safely so filtering or deleting items never leaves an empty page.
 */
export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number,
): PaginationResult<T> {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  if (totalItems === 0) {
    return {
      pageItems: [],
      currentPage: 1,
      totalPages: 1,
      totalItems: 0,
      startIndex: 0,
      endIndex: 0,
    };
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const currentPage = Math.min(Math.max(1, Math.trunc(requestedPage)), totalPages);
  const offset = (currentPage - 1) * safePageSize;
  const pageItems = items.slice(offset, offset + safePageSize);

  return {
    pageItems,
    currentPage,
    totalPages,
    totalItems,
    startIndex: offset + 1,
    endIndex: offset + pageItems.length,
  };
}

/**
 * Combines submitted client replies and projects with active awaiting links
 * into one bounded feed so pending items paginate uniformly alongside replies.
 */
export function buildClientFeedItems(
  clientReplies: readonly DashboardClientReply[],
  pendingReplyProjects: readonly DashboardProjectSummary[],
  filter: ClientFeedFilter = 'all',
): ClientFeedItem[] {
  const answeredItems: ClientFeedItem[] =
    filter === 'waiting'
      ? []
      : clientReplies.map((reply) => ({ kind: 'answered', reply }));
  const waitingItems: ClientFeedItem[] =
    filter === 'answered'
      ? []
      : pendingReplyProjects.map((project) => ({ kind: 'waiting', project }));

  return [...answeredItems, ...waitingItems];
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function formatRelativeTime(iso: string, baselineIso: string): string {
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

export function formatDueDate(iso: string | null, baselineIso: string): string {
  if (!iso) return 'Flexible';
  const diffDays = Math.ceil(
    (new Date(iso).getTime() - new Date(baselineIso).getTime()) / 86_400_000,
  );
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return `In ${diffDays} days`;
}

export function getEventBadge(eventType: string): {
  label: string;
  classes: string;
} {
  switch (eventType) {
    case 'client_replied':
      return {
        label: 'Client replied',
        classes: 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]',
      };
    case 'task_completed':
      return {
        label: 'Completed',
        classes: 'bg-[var(--t-success-bg)] text-[var(--t-on-success-bg)]',
      };
    case 'gaps_flagged':
      return {
        label: 'Needs details',
        classes: 'bg-[var(--t-warning-bg)] text-[var(--t-on-warning-bg)]',
      };
    case 'link_overdue':
      return {
        label: 'Overdue · 48h+',
        classes: 'bg-[var(--t-error)] text-white',
      };
    case 'link_generated':
      return {
        label: 'Questions sent',
        classes: 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]',
      };
    case 'scope_committed':
    case 'version_updated':
      return {
        label: 'Updated',
        classes: 'bg-[var(--t-accent-soft)] text-[var(--t-on-accent-soft)]',
      };
    default:
      return {
        label: 'New',
        classes:
          'border border-[var(--t-hairline)] bg-[var(--t-surface-low)] text-[var(--t-text-secondary)]',
      };
  }
}

export function getProjectStatusLabel(project: DashboardProjectSummary): {
  label: string;
  classes: string;
} {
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
