export interface ParsedBatchEntry {
  rawMessage: string;
  clientName?: string;
  title?: string;
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const text = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

export function parseCsvRequests(csvText: string): ParsedBatchEntry[] {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return [];

  const firstRowLower = rows[0].map((c) => c.toLowerCase().trim());
  const msgHeaderIdx = firstRowLower.findIndex((h) =>
    ['message', 'raw_message', 'request', 'brief', 'description', 'text'].includes(
      h,
    ),
  );
  const clientHeaderIdx = firstRowLower.findIndex((h) =>
    ['client', 'client_name', 'sender', 'company'].includes(h),
  );
  const titleHeaderIdx = firstRowLower.findIndex((h) =>
    ['title', 'project', 'project_title', 'subject'].includes(h),
  );

  const hasHeader =
    msgHeaderIdx !== -1 || clientHeaderIdx !== -1 || titleHeaderIdx !== -1;
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const messageCol = msgHeaderIdx !== -1 ? msgHeaderIdx : rows[0].length - 1;

  const entries: ParsedBatchEntry[] = [];

  for (const r of dataRows) {
    const rawMessage = (r[messageCol] ?? '').trim();
    if (rawMessage.length < 10) continue;

    entries.push({
      rawMessage,
      clientName:
        clientHeaderIdx !== -1 && r[clientHeaderIdx]
          ? r[clientHeaderIdx]
          : undefined,
      title:
        titleHeaderIdx !== -1 && r[titleHeaderIdx]
          ? r[titleHeaderIdx]
          : undefined,
    });
  }

  return entries;
}

export function parseMultiPasteRequests(rawText: string): ParsedBatchEntry[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const hasSeparator = /^\s*---\s*$/m.test(normalized);
  const blocks = hasSeparator
    ? normalized.split(/^\s*---\s*$/m)
    : normalized.split(/\n{2,}/);

  return blocks
    .map((b) => b.trim())
    .filter((b) => b.length >= 10)
    .map((rawMessage) => ({ rawMessage }));
}
