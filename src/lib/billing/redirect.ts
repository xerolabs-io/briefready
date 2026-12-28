/**
 * Accepts only same-origin relative paths (e.g. "/plans" or "/plans?plan=pro")
 * and blocks protocol-relative ("//evil.com"), backslash, or external URLs.
 */
export function sanitizeRelativeRedirectUrl(
  raw: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (/[\r\n]/.test(trimmed)) return fallback;
  return trimmed;
}
