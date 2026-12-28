export const OVERDUE_LINK_THRESHOLD_HOURS = 48;
export const OVERDUE_REMINDER_COOLDOWN_HOURS = 24;

export interface LinkTimingLike {
  status: string;
  activatedAt?: Date | string | null;
  createdAt: Date | string;
}

function toTimestampMs(value: Date | string | null | undefined): number {
  if (!value) return Number.NaN;
  if (value instanceof Date) return value.getTime();
  return new Date(value).getTime();
}

export function getLinkSentAtMs(link: LinkTimingLike): number {
  const activatedMs = toTimestampMs(link.activatedAt);
  if (!Number.isNaN(activatedMs)) {
    return activatedMs;
  }
  return toTimestampMs(link.createdAt);
}

export function getLinkOverdueHours(
  link: LinkTimingLike,
  referenceNowMs: number = Date.now(),
): number {
  if (link.status !== 'active') return 0;
  const sentMs = getLinkSentAtMs(link);
  if (Number.isNaN(sentMs)) return 0;
  const diffMs = Math.max(0, referenceNowMs - sentMs);
  return Math.floor(diffMs / 3_600_000);
}

export function isLinkOverdue(
  link: LinkTimingLike,
  referenceNowMs: number = Date.now(),
  thresholdHours: number = OVERDUE_LINK_THRESHOLD_HOURS,
): boolean {
  if (link.status !== 'active') return false;
  return getLinkOverdueHours(link, referenceNowMs) >= thresholdHours;
}

export function formatOverdueElapsed(hours: number): string {
  const safeHours = Math.max(1, Math.floor(hours));
  if (safeHours < 72) {
    return `${safeHours}h`;
  }
  const days = Math.floor(safeHours / 24);
  const remHours = safeHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export function buildFollowUpReminderMessage(params: {
  clientName: string;
  projectTitle: string;
  token: string;
  origin?: string;
}): string {
  const cleanOrigin = params.origin ? params.origin.replace(/\/+$/, '') : '';
  const url = cleanOrigin
    ? `${cleanOrigin}/q/${params.token}`
    : `/q/${params.token}`;
  return `Hi ${params.clientName} — quick follow-up on the clarification link for "${params.projectTitle}". Whenever you have 2 minutes, please answer those quick questions here so we can lock scope and timelines: ${url}`;
}
