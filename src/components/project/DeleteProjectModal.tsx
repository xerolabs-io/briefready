'use client';

import { Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface DeleteProjectModalProps {
  projectTitle: string;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

export function DeleteProjectModal({
  projectTitle,
  deleting,
  onCancel,
  onConfirm,
}: DeleteProjectModalProps) {
  const [confirmInput, setConfirmInput] = useState('');
  const expectedPhrase = `delete ${projectTitle}`;
  const canConfirm = confirmInput.trim() === expectedPhrase;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !deleting) {
        onCancel();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [deleting, onCancel]);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pt-24 pb-8 backdrop-blur-md sm:pt-28"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) {
          onCancel();
        }
      }}
    >
      <div className="animate-modal-in bento-card relative w-full max-w-md rounded-[28px] bg-white p-6 text-[#111827] shadow-2xl sm:p-7 dark:bg-[#131520] dark:text-[#f5f6fa]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2
              id="delete-dialog-title"
              className="text-lg font-semibold tracking-tight"
            >
              Delete project?
            </h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#6b7280] dark:text-[#a1a1aa]">
              This permanently removes{' '}
              <strong className="font-semibold text-[#111827] dark:text-white">
                {projectTitle}
              </strong>
              , its assistant conversation, client questions, and linked tasks.
            </p>
          </div>

          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            aria-label="Close delete dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[#6b7280] transition hover:bg-black/5 hover:text-[#111827] dark:text-[#a1a1aa] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-2">
          <label
            htmlFor="delete-confirm-input"
            className="block text-[12.5px] font-medium text-[#6b7280] dark:text-[#a1a1aa]"
          >
            Type{' '}
            <code className="rounded-md bg-black/5 px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#111827] dark:bg-white/10 dark:text-white">
              {expectedPhrase}
            </code>{' '}
            to confirm:
          </label>
          <input
            id="delete-confirm-input"
            type="text"
            autoFocus
            value={confirmInput}
            onChange={(e) => setConfirmInput(e.target.value)}
            placeholder={expectedPhrase}
            className="min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[#f4f4f6] px-3.5 py-2 text-[13.5px] text-[#111827] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-rose-500/40 dark:bg-[#1e2130] dark:text-white dark:placeholder:text-[#71717a]"
          />
        </div>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[#111827] transition hover:bg-black/5 dark:text-[#f5f6fa] dark:hover:bg-white/10 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm || deleting}
            onClick={() => void onConfirm()}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            {deleting && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            <span>Delete Project</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
