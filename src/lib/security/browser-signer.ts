import {
  buildCanonicalRequestMessage,
  buildEnrollmentPopMessage,
  SIGNATURE_HEADER_NAMES,
} from '@/lib/security/canonical';

const DB_NAME = 'briefready-security-db';
const STORE_NAME = 'signing-keys';
const RECORD_KEY = 'active-device-key';

export interface StoredDeviceKeyRecord {
  keyId: string;
  fingerprint: string;
  workspaceId: string;
  actorScope: string;
  deviceLabel: string;
  privateKey: CryptoKey;
  publicKeySpki: string;
  enrolledAtMs: number;
}

export interface DeviceSignerHandle {
  keyId: string;
  fingerprint: string;
  workspaceId: string;
  actorScope: string;
  deviceLabel: string;
  signHeaders: (
    method: string,
    url: string,
    rawBody: string,
  ) => Promise<Record<string, string>>;
}

let memoryFallbackRecord: StoredDeviceKeyRecord | null = null;
let inFlightEnrollment: Promise<StoredDeviceKeyRecord> | null = null;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = await window.crypto.subtle.digest(
    'SHA-256',
    bytes as unknown as BufferSource,
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Base64Url(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const buf = await window.crypto.subtle.digest('SHA-256', data);
  return bytesToBase64Url(new Uint8Array(buf));
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser Session';
  const ua = navigator.userAgent;
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
      ? 'Chrome'
      : ua.includes('Firefox/')
        ? 'Firefox'
        : ua.includes('Safari/')
          ? 'Safari'
          : 'Browser';

  const os = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac OS')
      ? 'macOS'
      : ua.includes('Linux')
        ? 'Linux'
        : ua.includes('Android')
          ? 'Android'
          : ua.includes('iPhone') || ua.includes('iPad')
            ? 'iOS'
            : 'Web';

  return `${browser} · ${os}`.slice(0, 80);
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function readStoredRecord(): Promise<StoredDeviceKeyRecord | null> {
  if (memoryFallbackRecord) return memoryFallbackRecord;
  if (typeof window === 'undefined') return null;

  try {
    const db = await openKeyDb();
    const record = await new Promise<StoredDeviceKeyRecord | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(RECORD_KEY);
        req.onsuccess = () =>
          resolve((req.result as StoredDeviceKeyRecord | undefined) ?? null);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    if (record) {
      memoryFallbackRecord = record;
    }
    return record;
  } catch {
    return null;
  }
}

async function writeStoredRecord(record: StoredDeviceKeyRecord): Promise<void> {
  memoryFallbackRecord = record;
  if (typeof window === 'undefined') return;

  try {
    const db = await openKeyDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record, RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Keep memoryFallbackRecord when storage quota or private mode blocks IDB
  }
}

export async function clearLocalSigningKey(onlyIfKeyId?: string): Promise<void> {
  if (onlyIfKeyId && memoryFallbackRecord && memoryFallbackRecord.keyId !== onlyIfKeyId) {
    return;
  }

  if (typeof window === 'undefined') {
    if (!onlyIfKeyId || memoryFallbackRecord?.keyId === onlyIfKeyId) {
      memoryFallbackRecord = null;
    }
    return;
  }

  try {
    const db = await openKeyDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (onlyIfKeyId) {
        const readReq = store.get(RECORD_KEY);
        readReq.onsuccess = () => {
          const existing = readReq.result as StoredDeviceKeyRecord | undefined;
          if (!existing || existing.keyId === onlyIfKeyId) {
            if (!onlyIfKeyId || memoryFallbackRecord?.keyId === onlyIfKeyId) {
              memoryFallbackRecord = null;
            }
            const delReq = store.delete(RECORD_KEY);
            delReq.onsuccess = () => resolve();
            delReq.onerror = () => reject(delReq.error);
          } else {
            resolve();
          }
        };
        readReq.onerror = () => reject(readReq.error);
      } else {
        memoryFallbackRecord = null;
        const req = store.delete(RECORD_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      }
    });
    db.close();
  } catch {
    if (!onlyIfKeyId || memoryFallbackRecord?.keyId === onlyIfKeyId) {
      memoryFallbackRecord = null;
    }
  }
}

export async function getCachedLocalKeyInfo(): Promise<{
  keyId: string;
  fingerprint: string;
  deviceLabel: string;
} | null> {
  const existing = await readStoredRecord();
  if (!existing) return null;
  return {
    keyId: existing.keyId,
    fingerprint: existing.fingerprint,
    deviceLabel: existing.deviceLabel,
  };
}

export class SigningEnrollmentError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'SigningEnrollmentError';
    this.status = status;
    this.code = code;
  }
}

async function performEnrollment(): Promise<StoredDeviceKeyRecord> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new SigningEnrollmentError(
      'WebCrypto ECDSA signing is unavailable in this browser.',
      400,
      'WEBCRYPTO_UNAVAILABLE',
    );
  }

  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign', 'verify'],
  );

  const spkiBuffer = await window.crypto.subtle.exportKey(
    'spki',
    keyPair.publicKey,
  );
  const spkiBytes = new Uint8Array(spkiBuffer);
  const publicKeySpki = bytesToBase64(spkiBytes);
  const fingerprint = await sha256Hex(spkiBytes);
  const timestamp = Date.now().toString();
  const deviceLabel = detectDeviceLabel();

  const popMsg = buildEnrollmentPopMessage({ fingerprint, timestamp });
  const popSigBuf = await window.crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    keyPair.privateKey,
    new TextEncoder().encode(popMsg),
  );
  const popSignature = bytesToBase64Url(new Uint8Array(popSigBuf));

  const res = await fetch('/api/security/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      publicKeySpki,
      deviceLabel,
      timestamp,
      popSignature,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    keyId?: string;
    fingerprint?: string;
    workspaceId?: string;
    actorScope?: string;
    error?: string;
    code?: string;
  };

  if (!res.ok || !payload.keyId || !payload.workspaceId || !payload.actorScope) {
    throw new SigningEnrollmentError(
      payload.error || 'Could not enroll browser signing key.',
      res.status,
      payload.code || 'ENROLLMENT_FAILED',
    );
  }

  const stored: StoredDeviceKeyRecord = {
    keyId: payload.keyId,
    fingerprint: payload.fingerprint ?? fingerprint,
    workspaceId: payload.workspaceId,
    actorScope: payload.actorScope,
    deviceLabel,
    privateKey: keyPair.privateKey,
    publicKeySpki,
    enrolledAtMs: Date.now(),
  };

  await writeStoredRecord(stored);
  return stored;
}

function toSignerHandle(record: StoredDeviceKeyRecord): DeviceSignerHandle {
  return {
    keyId: record.keyId,
    fingerprint: record.fingerprint,
    workspaceId: record.workspaceId,
    actorScope: record.actorScope,
    deviceLabel: record.deviceLabel,
    signHeaders: async (method: string, url: string, rawBody: string) => {
      const targetUrl = new URL(url, window.location.origin);
      const pathAndQuery = `${targetUrl.pathname}${targetUrl.search}`;
      const timestamp = Date.now().toString();
      const nonce = window.crypto.randomUUID();
      const bodySha256 = await sha256Base64Url(rawBody);

      const canonical = buildCanonicalRequestMessage({
        method,
        pathAndQuery,
        timestamp,
        nonce,
        bodySha256,
      });

      const sigBuf = await window.crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        record.privateKey,
        new TextEncoder().encode(canonical),
      );

      return {
        [SIGNATURE_HEADER_NAMES.keyId]: record.keyId,
        [SIGNATURE_HEADER_NAMES.timestamp]: timestamp,
        [SIGNATURE_HEADER_NAMES.nonce]: nonce,
        [SIGNATURE_HEADER_NAMES.bodySha256]: bodySha256,
        [SIGNATURE_HEADER_NAMES.signature]: bytesToBase64Url(new Uint8Array(sigBuf)),
      };
    },
  };
}

export async function getOrCreateDeviceKeyRecord(): Promise<DeviceSignerHandle> {
  const existing = await readStoredRecord();
  if (existing) {
    return toSignerHandle(existing);
  }

  if (!inFlightEnrollment) {
    inFlightEnrollment = performEnrollment().finally(() => {
      inFlightEnrollment = null;
    });
  }

  const enrolled = await inFlightEnrollment;
  return toSignerHandle(enrolled);
}
