import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

const ENC_PREFIX = 'enc:v1:';
const AAD_PREFIX = 'briefready:aad:v1';
const DEV_FALLBACK_KEY = 'briefready-local-dev-project-encryption-key-32b';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

const HEX_64_RE = /^[0-9a-fA-F]{64}$/;
const B64_STRICT_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export type ProjectCryptoErrorCode =
  | 'DATA_ENCRYPTION_KEY_MISSING'
  | 'PROJECT_ENCRYPTION_INVALID_INPUT'
  | 'PROJECT_DECRYPTION_FAILED';

export class ProjectCryptoError extends Error {
  readonly code: ProjectCryptoErrorCode;

  constructor(code: ProjectCryptoErrorCode, message: string) {
    super(message);
    this.name = 'ProjectCryptoError';
    this.code = code;
  }
}

export interface EncryptedJsonEnvelope {
  __br_enc: 'v1';
  v: string;
}

export interface ProjectEncryptedSubset {
  id: string;
  workspaceId: string;
  title?: string;
  clientName?: string;
  rawMessage?: string;
  summary?: string | null;
  deadlineText?: string;
  budgetText?: string;
}

export interface BriefItemEncryptedSubset {
  id: string;
  projectId: string;
  label?: string;
  value?: string;
  verbatimQuote?: string | null;
}

export interface BriefVersionEncryptedSubset {
  id: string;
  projectId: string;
  snapshotJson?: unknown;
  diffJson?: unknown;
}

export interface ClarificationLinkEncryptedSubset {
  id: string;
  projectId: string;
  introMessage?: string;
  clientNote?: string | null;
}

export interface ClarificationQuestionEncryptedSubset {
  id: string;
  linkId: string;
  questionText?: string;
  whyItMatters?: string | null;
  answerText?: string | null;
}

export interface ProjectMessageEncryptedSubset {
  id: string;
  projectId: string;
  content?: string;
  metadataJson?: unknown;
}

export interface ProjectDocumentEncryptedSubset {
  id: string;
  projectId: string;
  title?: string;
  subtitle?: string | null;
  sectionsJson?: unknown;
  deliverablesJson?: unknown;
  milestonesJson?: unknown;
  disclaimer?: string | null;
  signatureDataUrl?: string | null;
  signedByName?: string | null;
  signedByRole?: string | null;
  clientSignatureDataUrl?: string | null;
  clientSignedByName?: string | null;
}

let cachedMaster: { raw: string; key: Buffer } | null = null;

function parseKeyMaterial(raw: string): Buffer {
  if (HEX_64_RE.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  if (B64_STRICT_RE.test(raw) && raw.length % 4 === 0) {
    const decoded = Buffer.from(raw, 'base64');
    if (decoded.byteLength === 32) {
      return decoded;
    }
  }
  return Buffer.from(raw, 'utf8');
}

function getMasterEncryptionKey(): Buffer {
  const configured = process.env.DATA_ENCRYPTION_KEY?.trim();

  if (!configured) {
    if (process.env.NODE_ENV === 'production') {
      throw new ProjectCryptoError(
        'DATA_ENCRYPTION_KEY_MISSING',
        'DATA_ENCRYPTION_KEY must be set in production.',
      );
    }
    const devKey = DEV_FALLBACK_KEY;
    if (cachedMaster && cachedMaster.raw === devKey) {
      return cachedMaster.key;
    }
    const derived = Buffer.from(
      hkdfSync(
        'sha256',
        Buffer.from(devKey, 'utf8'),
        'briefready:project-crypto:v1',
        'aes-256-gcm-project-data',
        32,
      ),
    );
    cachedMaster = { raw: devKey, key: derived };
    return derived;
  }

  if (cachedMaster && cachedMaster.raw === configured) {
    return cachedMaster.key;
  }

  const ikm = parseKeyMaterial(configured);
  if (ikm.byteLength < 32) {
    throw new ProjectCryptoError(
      'DATA_ENCRYPTION_KEY_MISSING',
      'DATA_ENCRYPTION_KEY must provide at least 32 bytes of key material.',
    );
  }

  const derived = Buffer.from(
    hkdfSync(
      'sha256',
      ikm,
      'briefready:project-crypto:v1',
      'aes-256-gcm-project-data',
      32,
    ),
  );
  cachedMaster = { raw: configured, key: derived };
  return derived;
}

export function buildFieldAad(
  table: string,
  column: string,
  rowId: string,
  scopeId: string,
): string {
  return `${AAD_PREFIX}|${table}|${column}|${rowId}|${scopeId}`;
}

const ENC_VALUE_RE =
  /^enc:v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]*$/;

export function isEncryptedString(value: unknown): value is string {
  return typeof value === 'string' && ENC_VALUE_RE.test(value);
}

function hasEncryptedJsonMarker(value: unknown): boolean {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.prototype.hasOwnProperty.call(value, '__br_enc')
  );
}

export function isEncryptedJsonEnvelope(
  value: unknown,
): value is EncryptedJsonEnvelope {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return obj.__br_enc === 'v1' && typeof obj.v === 'string';
}

export function encryptStringField(plaintext: string, aad: string): string {
  if (typeof plaintext !== 'string') {
    throw new ProjectCryptoError(
      'PROJECT_ENCRYPTION_INVALID_INPUT',
      'Expected string plaintext to encrypt.',
    );
  }
  if (isEncryptedString(plaintext)) {
    throw new ProjectCryptoError(
      'PROJECT_ENCRYPTION_INVALID_INPUT',
      'Refusing to double-encrypt an already encrypted string value.',
    );
  }

  const key = getMasterEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString('base64url')}:${authTag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptStringField(value: string, aad: string): string {
  if (typeof value !== 'string') {
    throw new ProjectCryptoError(
      'PROJECT_DECRYPTION_FAILED',
      'Expected string column when decrypting field.',
    );
  }

  if (!isEncryptedString(value)) {
    // Legacy unencrypted plaintext column prior to backfill
    return value;
  }

  const rest = value.slice(ENC_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) {
    throw new ProjectCryptoError(
      'PROJECT_DECRYPTION_FAILED',
      'Malformed encrypted string payload.',
    );
  }

  const [ivB64, tagB64, ctB64] = parts;
  let iv: Buffer;
  let tag: Buffer;
  let ciphertext: Buffer;
  try {
    iv = Buffer.from(ivB64, 'base64url');
    tag = Buffer.from(tagB64, 'base64url');
    ciphertext = ctB64 ? Buffer.from(ctB64, 'base64url') : Buffer.alloc(0);
  } catch {
    throw new ProjectCryptoError(
      'PROJECT_DECRYPTION_FAILED',
      'Invalid encrypted base64url payload.',
    );
  }

  if (iv.byteLength !== IV_BYTES || tag.byteLength !== AUTH_TAG_BYTES) {
    throw new ProjectCryptoError(
      'PROJECT_DECRYPTION_FAILED',
      'Invalid encrypted IV or GCM auth tag length.',
    );
  }

  try {
    const key = getMasterEncryptionKey();
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    const plainBuf = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plainBuf.toString('utf8');
  } catch {
    throw new ProjectCryptoError(
      'PROJECT_DECRYPTION_FAILED',
      'Authenticated decryption failed (wrong key, tampered data, or AAD mismatch).',
    );
  }
}

export function encryptJsonField<T>(
  value: T,
  aad: string,
): EncryptedJsonEnvelope {
  if (isEncryptedJsonEnvelope(value)) {
    throw new ProjectCryptoError(
      'PROJECT_ENCRYPTION_INVALID_INPUT',
      'Refusing to double-encrypt an already encrypted JSON envelope.',
    );
  }
  const serialized = JSON.stringify(value);
  return {
    __br_enc: 'v1',
    v: encryptStringField(serialized, aad),
  };
}

export function decryptJsonField<T>(
  value: T | EncryptedJsonEnvelope,
  aad: string,
): T {
  if (!hasEncryptedJsonMarker(value)) {
    // Legacy unencrypted JSONB object/array prior to backfill
    return value as T;
  }
  if (!isEncryptedJsonEnvelope(value) || !isEncryptedString(value.v)) {
    throw new ProjectCryptoError(
      'PROJECT_DECRYPTION_FAILED',
      'Malformed encrypted JSON envelope payload.',
    );
  }
  const jsonText = decryptStringField(value.v, aad);
  try {
    return JSON.parse(jsonText) as T;
  } catch {
    throw new ProjectCryptoError(
      'PROJECT_DECRYPTION_FAILED',
      'Decrypted JSON envelope payload is not valid JSON.',
    );
  }
}

function applyEncryptFields<T extends Record<string, unknown>>(
  table: string,
  rowId: string,
  scopeId: string,
  fields: T,
  stringCols: readonly string[],
  jsonCols: readonly string[],
): T {
  const out: Record<string, unknown> = { ...fields };

  for (const col of stringCols) {
    if (Object.prototype.hasOwnProperty.call(out, col)) {
      const val = out[col];
      if (val !== undefined && val !== null) {
        out[col] = encryptStringField(
          val as string,
          buildFieldAad(table, col, rowId, scopeId),
        );
      }
    }
  }

  for (const col of jsonCols) {
    if (Object.prototype.hasOwnProperty.call(out, col)) {
      const val = out[col];
      if (val !== undefined && val !== null) {
        out[col] = encryptJsonField(
          val,
          buildFieldAad(table, col, rowId, scopeId),
        );
      }
    }
  }

  return out as T;
}

function applyDecryptFields<T extends Record<string, unknown>>(
  row: T,
  table: string,
  rowId: string,
  scopeId: string,
  stringCols: readonly string[],
  jsonCols: readonly string[],
): T {
  const out: Record<string, unknown> = { ...row };

  for (const col of stringCols) {
    if (Object.prototype.hasOwnProperty.call(out, col)) {
      const val = out[col];
      if (val !== undefined && val !== null) {
        out[col] = decryptStringField(
          val as string,
          buildFieldAad(table, col, rowId, scopeId),
        );
      }
    }
  }

  for (const col of jsonCols) {
    if (Object.prototype.hasOwnProperty.call(out, col)) {
      const val = out[col];
      if (val !== undefined && val !== null) {
        out[col] = decryptJsonField(
          val,
          buildFieldAad(table, col, rowId, scopeId),
        );
      }
    }
  }

  return out as T;
}

const PROJECT_STR_COLS = [
  'title',
  'clientName',
  'rawMessage',
  'summary',
  'deadlineText',
  'budgetText',
] as const;
const BRIEF_ITEM_STR_COLS = ['label', 'value', 'verbatimQuote'] as const;
const BRIEF_VERSION_JSON_COLS = ['snapshotJson', 'diffJson'] as const;
const LINK_STR_COLS = ['introMessage', 'clientNote'] as const;
const QUESTION_STR_COLS = ['questionText', 'whyItMatters', 'answerText'] as const;
const MSG_STR_COLS = ['content'] as const;
const MSG_JSON_COLS = ['metadataJson'] as const;
const DOC_STR_COLS = [
  'title',
  'subtitle',
  'disclaimer',
  'signatureDataUrl',
  'signedByName',
  'signedByRole',
  'clientSignatureDataUrl',
  'clientSignedByName',
] as const;
const DOC_JSON_COLS = [
  'sectionsJson',
  'deliverablesJson',
  'milestonesJson',
] as const;
const EMPTY_COLS = [] as const;

export function encryptProjectFields<
  T extends {
    title?: string;
    clientName?: string;
    rawMessage?: string;
    summary?: string | null;
    deadlineText?: string;
    budgetText?: string;
  },
>(id: string, workspaceId: string, fields: T): T {
  return applyEncryptFields(
    'projects',
    id,
    workspaceId,
    fields as Record<string, unknown>,
    PROJECT_STR_COLS,
    EMPTY_COLS,
  ) as T;
}

export function decryptProjectFields<T extends ProjectEncryptedSubset>(row: T): T {
  return applyDecryptFields(
    row as Record<string, unknown>,
    'projects',
    row.id,
    row.workspaceId,
    PROJECT_STR_COLS,
    EMPTY_COLS,
  ) as T;
}
export const decryptProjectRow = decryptProjectFields;

export function encryptBriefItemFields<
  T extends {
    label?: string;
    value?: string;
    verbatimQuote?: string | null;
  },
>(id: string, projectId: string, fields: T): T {
  return applyEncryptFields(
    'brief_items',
    id,
    projectId,
    fields as Record<string, unknown>,
    BRIEF_ITEM_STR_COLS,
    EMPTY_COLS,
  ) as T;
}

export function decryptBriefItemFields<T extends BriefItemEncryptedSubset>(
  row: T,
): T {
  return applyDecryptFields(
    row as Record<string, unknown>,
    'brief_items',
    row.id,
    row.projectId,
    BRIEF_ITEM_STR_COLS,
    EMPTY_COLS,
  ) as T;
}
export const decryptBriefItemRow = decryptBriefItemFields;

export function encryptBriefVersionFields<
  T extends {
    snapshotJson?: unknown;
    diffJson?: unknown;
  },
>(id: string, projectId: string, fields: T): T {
  return applyEncryptFields(
    'brief_versions',
    id,
    projectId,
    fields as Record<string, unknown>,
    EMPTY_COLS,
    BRIEF_VERSION_JSON_COLS,
  ) as T;
}

export function decryptBriefVersionFields<T extends BriefVersionEncryptedSubset>(
  row: T,
): T {
  return applyDecryptFields(
    row as Record<string, unknown>,
    'brief_versions',
    row.id,
    row.projectId,
    EMPTY_COLS,
    BRIEF_VERSION_JSON_COLS,
  ) as T;
}
export const decryptBriefVersionRow = decryptBriefVersionFields;

export function encryptClarificationLinkFields<
  T extends {
    introMessage?: string;
    clientNote?: string | null;
  },
>(id: string, projectId: string, fields: T): T {
  return applyEncryptFields(
    'clarification_links',
    id,
    projectId,
    fields as Record<string, unknown>,
    LINK_STR_COLS,
    EMPTY_COLS,
  ) as T;
}

export function decryptClarificationLinkFields<
  T extends ClarificationLinkEncryptedSubset,
>(row: T): T {
  return applyDecryptFields(
    row as Record<string, unknown>,
    'clarification_links',
    row.id,
    row.projectId,
    LINK_STR_COLS,
    EMPTY_COLS,
  ) as T;
}
export const decryptClarificationLinkRow = decryptClarificationLinkFields;

export function encryptClarificationQuestionFields<
  T extends {
    questionText?: string;
    whyItMatters?: string | null;
    answerText?: string | null;
  },
>(id: string, linkId: string, fields: T): T {
  return applyEncryptFields(
    'clarification_questions',
    id,
    linkId,
    fields as Record<string, unknown>,
    QUESTION_STR_COLS,
    EMPTY_COLS,
  ) as T;
}

export function decryptClarificationQuestionFields<
  T extends ClarificationQuestionEncryptedSubset,
>(row: T): T {
  return applyDecryptFields(
    row as Record<string, unknown>,
    'clarification_questions',
    row.id,
    row.linkId,
    QUESTION_STR_COLS,
    EMPTY_COLS,
  ) as T;
}
export const decryptClarificationQuestionRow = decryptClarificationQuestionFields;

export function encryptProjectMessageFields<
  T extends {
    content?: string;
    metadataJson?: unknown;
  },
>(id: string, projectId: string, fields: T): T {
  return applyEncryptFields(
    'project_messages',
    id,
    projectId,
    fields as Record<string, unknown>,
    MSG_STR_COLS,
    MSG_JSON_COLS,
  ) as T;
}

export function decryptProjectMessageFields<
  T extends ProjectMessageEncryptedSubset,
>(row: T): T {
  return applyDecryptFields(
    row as Record<string, unknown>,
    'project_messages',
    row.id,
    row.projectId,
    MSG_STR_COLS,
    MSG_JSON_COLS,
  ) as T;
}
export const decryptProjectMessageRow = decryptProjectMessageFields;

export function encryptProjectDocumentFields<
  T extends {
    title?: string;
    subtitle?: string | null;
    sectionsJson?: unknown;
    deliverablesJson?: unknown;
    milestonesJson?: unknown;
    disclaimer?: string | null;
    signatureDataUrl?: string | null;
    signedByName?: string | null;
    signedByRole?: string | null;
    clientSignatureDataUrl?: string | null;
    clientSignedByName?: string | null;
  },
>(id: string, projectId: string, fields: T): T {
  return applyEncryptFields(
    'project_documents',
    id,
    projectId,
    fields as Record<string, unknown>,
    DOC_STR_COLS,
    DOC_JSON_COLS,
  ) as T;
}

export function decryptProjectDocumentFields<
  T extends ProjectDocumentEncryptedSubset,
>(row: T): T {
  return applyDecryptFields(
    row as Record<string, unknown>,
    'project_documents',
    row.id,
    row.projectId,
    DOC_STR_COLS,
    DOC_JSON_COLS,
  ) as T;
}
export const decryptProjectDocumentRow = decryptProjectDocumentFields;

export function encryptWorkerJobPayload(
  jobId: string,
  projectId: string,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  return encryptJsonField(
    payload,
    buildFieldAad('worker_jobs', 'payload', jobId, projectId),
  ) as unknown as Record<string, unknown>;
}

export function decryptWorkerJobPayload(
  jobId: string,
  projectId: string,
  payload: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {};
  }
  return decryptJsonField<Record<string, unknown>>(
    payload as Record<string, unknown> | EncryptedJsonEnvelope,
    buildFieldAad('worker_jobs', 'payload', jobId, projectId),
  );
}
