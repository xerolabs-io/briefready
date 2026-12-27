export interface SearchableProjectRow {
  triageStatus: string;
  title: string;
  clientName: string;
  rawMessage: string;
}

/**
 * Filters already-decrypted workspace project rows by triage status and
 * case-insensitive substring match across title, client name, and raw message.
 */
export function filterDecryptedProjects<T extends SearchableProjectRow>(
  rows: T[],
  statusFilter: string,
  query: string,
): T[] {
  const cleanSearch = query.trim().toLowerCase();

  return rows.filter((p) => {
    if (statusFilter !== 'all' && p.triageStatus !== statusFilter) {
      return false;
    }
    if (cleanSearch) {
      const hay = `${p.title} ${p.clientName} ${p.rawMessage}`.toLowerCase();
      if (!hay.includes(cleanSearch)) {
        return false;
      }
    }
    return true;
  });
}
