export const SIGNATURE_WINDOW_MS = 5 * 60 * 1000;

export const SIGNATURE_HEADER_NAMES = {
  keyId: 'x-br-key-id',
  timestamp: 'x-br-timestamp',
  nonce: 'x-br-nonce',
  bodySha256: 'x-br-body-sha256',
  signature: 'x-br-signature',
} as const;

export function buildCanonicalRequestMessage(parts: {
  method: string;
  pathAndQuery: string;
  timestamp: string;
  nonce: string;
  bodySha256: string;
}): string {
  return [
    parts.method.trim().toUpperCase(),
    parts.pathAndQuery.trim(),
    parts.timestamp.trim(),
    parts.nonce.trim(),
    parts.bodySha256.trim(),
  ].join('\n');
}

export function buildEnrollmentPopMessage(parts: {
  fingerprint: string;
  timestamp: string;
}): string {
  return ['ENROLL', parts.fingerprint.trim(), parts.timestamp.trim()].join('\n');
}
