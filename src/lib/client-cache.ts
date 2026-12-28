const STORAGE_KEY = 'briefready:workspace-mutated-at';
let inMemoryMutated = false;

/**
 * Marks client-cached workspace routes as needing a router refresh on the
 * next navbar transition after a successful mutation (`POST`/`PATCH`/`DELETE`).
 */
export function markWorkspaceMutated(): void {
  inMemoryMutated = true;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function consumeWorkspaceMutated(): boolean {
  const wasMutated = inMemoryMutated;
  inMemoryMutated = false;
  if (typeof window === 'undefined') return wasMutated;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return true;
    }
  } catch {
    // Ignore storage access errors
  }
  return wasMutated;
}
