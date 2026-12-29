/**
 * Accepts only same-origin relative paths (e.g. "/plans" or "/plans?plan=pro")
 * and blocks protocol-relative ("//evil.com"), control-char bypasses ("/\t/"),
 * backslash, or external URLs.
 */
export function sanitizeRelativeRedirectUrl(
  raw: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return fallback;
  if (trimmed.startsWith('//')) return fallback;

  try {
    const parsed = new URL(trimmed, 'https://briefready.local');
    if (parsed.origin !== 'https://briefready.local') return fallback;
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!normalized.startsWith('/') || normalized.startsWith('//')) {
      return fallback;
    }
    return normalized;
  } catch {
    return fallback;
  }
}
