'use client';

import {
  AlertTriangle,
  KeyRound,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { clearLocalSigningKey } from '@/lib/security/browser-signer';
import {
  SECURITY_EVENT_NAME,
  signedFetch,
  type SecurityStateEventDetail,
} from '@/lib/security/signed-fetch';

interface ListedSigningKey {
  id: string;
  deviceLabel: string;
  fingerprint: string;
  status: 'active' | 'revoked' | string;
  lastUsedAtIso: string | null;
  revokedAtIso: string | null;
  createdAtIso: string;
}

interface SecurityKeyModalProps {
  open: boolean;
  onClose: () => void;
}

function formatKeyTimestamp(iso: string | null): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SecurityKeyModal({ open, onClose }: SecurityKeyModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reauthBlocked, setReauthBlocked] = useState(false);
  const [currentKeyId, setCurrentKeyId] = useState<string | null>(null);
  const [keys, setKeys] = useState<ListedSigningKey[]>([]);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const handleRetryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReauthBlocked(false);
    setReloadTick((t) => t + 1);
  }, []);

  const handleClose = useCallback(() => {
    if (revokingId) return;
    setConfirmRevokeId(null);
    onClose();
  }, [onClose, revokingId]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void signedFetch('/api/security/keys', { method: 'GET' })
      .then(async (res) => {
        if (cancelled) return;
        const data = (await res.json().catch(() => ({}))) as {
          currentKeyId?: string;
          keys?: ListedSigningKey[];
          error?: string;
          code?: string;
        };
        if (cancelled) return;

        if (!res.ok) {
          if (
            res.status === 401 &&
            (data.code === 'REAUTH_REQUIRED' ||
              data.code === 'SIGNING_KEY_REVOKED')
          ) {
            setReauthBlocked(true);
            setError(
              data.error ||
                'A signing key on this session was revoked. Sign in again using the banner above to issue a fresh browser key.',
            );
          } else {
            setError(
              data.error || 'Could not load enrolled browser security keys.',
            );
          }
          return;
        }

        setCurrentKeyId(data.currentKeyId ?? null);
        setKeys(data.keys ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while checking browser signing keys.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, reloadTick]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !revokingId) {
        handleClose();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, handleClose, revokingId]);

  async function handleConfirmRevoke(keyId: string) {
    if (revokingId) return;
    setRevokingId(keyId);
    setError(null);
    try {
      const res = await signedFetch(`/api/security/keys/${keyId}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        revokedKeyId?: string;
        revokedCurrentKey?: boolean;
        reauthRequired?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || 'Could not revoke that security key.');
        return;
      }

      setConfirmRevokeId(null);
      const nowIso = new Date().toISOString();
      setKeys((prev) =>
        prev.map((k) =>
          k.id === keyId
            ? { ...k, status: 'revoked', revokedAtIso: nowIso }
            : k,
        ),
      );

      if (data.revokedCurrentKey) {
        setCurrentKeyId(null);
        await clearLocalSigningKey().catch(() => undefined);
      }

      if (data.reauthRequired) {
        setReauthBlocked(true);
        const detail: SecurityStateEventDetail = {
          type: 'reauth_required',
          code: 'REAUTH_REQUIRED',
          message:
            'A signing key was revoked. Sign in again to start a fresh session and enroll a new key.',
        };
        window.dispatchEvent(new CustomEvent(SECURITY_EVENT_NAME, { detail }));
      }
    } catch {
      setError('Network error while revoking browser key.');
    } finally {
      setRevokingId(null);
    }
  }

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const activeCount = keys.filter((k) => k.status === 'active').length;

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pt-24 pb-8 backdrop-blur-md sm:pt-28"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-keys-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div className="animate-modal-in bento-card relative w-full max-w-xl rounded-[28px] bg-white p-6 text-[#111827] shadow-2xl sm:p-7 dark:bg-[#131520] dark:text-[#f5f6fa]">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="security-keys-title"
                className="text-lg font-semibold tracking-tight sm:text-xl"
              >
                Browser Security Keys
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                Non-extractable ECDSA P-256 keys sign workspace reads and edits from this device.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={revokingId !== null}
            aria-label="Close security keys dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:text-[var(--text-main)] disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="bg-subtle/60 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] px-4 py-3 text-[12.5px]">
            <span className="font-medium text-muted">
              Private key material never leaves browser IndexedDB.
            </span>
            <span className="font-mono text-[11.5px] font-semibold text-indigo-600 dark:text-indigo-400">
              {activeCount} active {activeCount === 1 ? 'key' : 'keys'}
            </span>
          </div>

          {reauthBlocked && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-[13px] text-rose-700 dark:text-rose-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">Fresh login needed to resume writes</p>
                <p className="leading-relaxed">
                  {error ||
                    'Because a key on this session was revoked, start a new session from the top banner before enrolling another key.'}
                </p>
              </div>
            </div>
          )}

          {error && !reauthBlocked && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-[13px] text-rose-700 dark:text-rose-300">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={handleRetryLoad}
                className="shrink-0 font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2.5 py-10 text-[13.5px] text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" aria-hidden="true" />
              <span>Verifying device signature &amp; loading keys…</span>
            </div>
          ) : keys.length === 0 ? (
            <div className="bg-subtle/50 rounded-2xl border border-[var(--border-subtle)] px-4 py-8 text-center text-[13.5px] text-muted">
              No browser signing keys recorded yet for this workspace session.
            </div>
          ) : (
            <ul className="subtle-scrollbar max-h-[50vh] space-y-2.5 overflow-y-auto pr-1">
              {keys.map((item) => {
                const isCurrent = item.id === currentKeyId && item.status === 'active';
                const isActive = item.status === 'active';
                const isConfirming = confirmRevokeId === item.id;
                const isRevoking = revokingId === item.id;

                return (
                  <li
                    key={item.id}
                    className="bg-subtle/45 rounded-2xl border border-[var(--border-subtle)] p-4 transition hover:border-indigo-500/30"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            isActive
                              ? 'bg-indigo-500/15 text-indigo-500'
                              : 'bg-zinc-500/15 text-muted'
                          }`}
                        >
                          <KeyRound className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[14px] font-semibold">
                              {item.deviceLabel}
                            </span>
                            {isCurrent ? (
                              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                Current Browser
                              </span>
                            ) : isActive ? (
                              <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                                Active
                              </span>
                            ) : (
                              <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                Revoked
                              </span>
                            )}
                          </div>

                          <p
                            title={`SHA-256 SPKI: ${item.fingerprint}`}
                            className="font-mono text-[11.5px] text-muted"
                          >
                            fp:{item.fingerprint.slice(0, 16)}&hellip;{item.fingerprint.slice(-6)}
                          </p>

                          <p className="text-[12px] text-muted">
                            Enrolled {formatKeyTimestamp(item.createdAtIso)}
                            {isActive
                              ? ` · Last used ${formatKeyTimestamp(item.lastUsedAtIso)}`
                              : ` · Revoked ${formatKeyTimestamp(item.revokedAtIso)}`}
                          </p>
                        </div>
                      </div>

                      {isActive && (
                        <div className="flex shrink-0 items-center gap-2">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                disabled={isRevoking}
                                className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleConfirmRevoke(item.id)}
                                disabled={isRevoking}
                                className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1 text-[12px] font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                              >
                                {isRevoking && (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                )}
                                <span>{isRevoking ? 'Revoking…' : 'Confirm Revoke'}</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(item.id)}
                              disabled={revokingId !== null}
                              className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/8 px-3 py-1 text-[12px] font-medium text-rose-600 transition hover:bg-rose-500/15 disabled:opacity-50 dark:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Revoke</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
