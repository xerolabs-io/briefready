'use client';

import { Eraser, PenTool, Type } from 'lucide-react';
import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { renderTypedSignaturePng } from '@/lib/contracts/contract-helpers';

export interface SignatureDraftResult {
  signedByName: string;
  signedByRole: string | null;
  signatureDataUrl: string;
}

interface SignaturePadControlProps {
  initialName?: string | null;
  initialRole?: string | null;
  showRoleInput?: boolean;
  existingSignatureUrl?: string | null;
  existingSignedByName?: string | null;
  existingSignedByRole?: string | null;
  existingSignedAt?: string | null;
  disabled?: boolean;
  submitLabel?: string;
  busy?: boolean;
  onApplySignature: (result: SignatureDraftResult) => void | Promise<void>;
  onClearExisting?: () => void | Promise<void>;
}

export function SignaturePadControl({
  initialName = '',
  initialRole = 'Freelancer',
  showRoleInput = true,
  existingSignatureUrl,
  existingSignedByName,
  existingSignedByRole,
  existingSignedAt,
  disabled = false,
  submitLabel = 'Apply signature',
  busy = false,
  onApplySignature,
  onClearExisting,
}: SignaturePadControlProps) {
  const [signMethod, setSignMethod] = useState<'draw' | 'type'>('draw');
  const [signerName, setSignerName] = useState(initialName ?? '');
  const [signerRole, setSignerRole] = useState(initialRole ?? 'Freelancer');
  const [typedText, setTypedText] = useState(initialName ?? '');
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  function getCanvasCoords(e: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / Math.max(1, rect.width)),
      y: (e.clientY - rect.top) * (canvas.height / Math.max(1, rect.height)),
    };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (disabled || busy) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = getCanvasCoords(e);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasDrawnStroke) setHasDrawnStroke(true);
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
  }

  function clearCanvasPad() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStroke(false);
  }

  function handleApplyClick() {
    setLocalError(null);
    const cleanName = signerName.trim();
    if (cleanName.length < 2) {
      setLocalError('Enter your full name to apply signature.');
      return;
    }

    let sigUrl = '';
    if (signMethod === 'draw') {
      if (!hasDrawnStroke || !canvasRef.current) {
        setLocalError('Draw your signature in the pad or switch to Type.');
        return;
      }
      sigUrl = canvasRef.current.toDataURL('image/png');
    } else {
      const typed = (typedText || cleanName).trim();
      if (typed.length < 2) {
        setLocalError('Type your signature first.');
        return;
      }
      sigUrl = renderTypedSignaturePng(typed);
    }

    void onApplySignature({
      signedByName: cleanName,
      signedByRole: showRoleInput ? signerRole.trim() || null : null,
      signatureDataUrl: sigUrl,
    });
  }

  return (
    <div className="space-y-4">
      {existingSignatureUrl && existingSignedByName && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--t-success)]/30 bg-[var(--t-success-bg)] px-4 py-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={existingSignatureUrl}
              alt={`Signature of ${existingSignedByName}`}
              className="h-10 rounded-[6px] border border-black/10 bg-white px-2 py-0.5 object-contain"
            />
            <div className="text-[13px] text-[var(--t-on-success-bg)]">
              <p className="font-medium">
                Signed by {existingSignedByName}
                {existingSignedByRole ? ` (${existingSignedByRole})` : ''}
              </p>
              {existingSignedAt && (
                <p className="text-[12px] opacity-80 tabular-nums">
                  {new Date(existingSignedAt).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>

          {onClearExisting && !disabled && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onClearExisting()}
              className="cursor-pointer rounded-[8px] border border-[var(--t-error)]/35 bg-[var(--t-surface-card)] px-3 py-1.5 text-[12px] font-medium text-[var(--t-error)] transition-colors hover:bg-[var(--t-error-bg)] disabled:opacity-50"
            >
              Remove signature
            </button>
          )}
        </div>
      )}

      <div
        className={`grid grid-cols-1 gap-3 ${
          showRoleInput ? 'sm:grid-cols-2' : ''
        }`}
      >
        <div>
          <label
            htmlFor="sig-pad-name"
            className="mb-1.5 block text-[13px] font-medium text-[var(--t-text-secondary)]"
          >
            Full name
          </label>
          <input
            id="sig-pad-name"
            type="text"
            disabled={disabled || busy}
            value={signerName}
            onChange={(e) => {
              setSignerName(e.target.value);
              if (!typedText || typedText === signerName) {
                setTypedText(e.target.value);
              }
            }}
            placeholder="Your full name"
            className="w-full rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none disabled:opacity-60"
          />
        </div>

        {showRoleInput && (
          <div>
            <label
              htmlFor="sig-pad-role"
              className="mb-1.5 block text-[13px] font-medium text-[var(--t-text-secondary)]"
            >
              Role or title
            </label>
            <input
              id="sig-pad-role"
              type="text"
              disabled={disabled || busy}
              value={signerRole}
              onChange={(e) => setSignerRole(e.target.value)}
              placeholder="Freelancer / Agency Lead"
              className="w-full rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none disabled:opacity-60"
            />
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-[12px] border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-1">
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => setSignMethod('draw')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                signMethod === 'draw'
                  ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                  : 'text-[var(--t-text-secondary)]'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Draw</span>
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => setSignMethod('type')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                signMethod === 'type'
                  ? 'bg-[var(--t-primary)] text-[var(--t-on-primary)]'
                  : 'text-[var(--t-text-secondary)]'
              }`}
            >
              <Type className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Type</span>
            </button>
          </div>

          {signMethod === 'draw' && (
            <button
              type="button"
              disabled={disabled || busy}
              onClick={clearCanvasPad}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--t-hairline)] bg-[var(--t-surface-card)] px-3 py-1.5 text-[12px] font-medium text-[var(--t-text-secondary)] hover:text-[var(--t-text-strong)]"
            >
              <Eraser className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Clear pad</span>
            </button>
          )}
        </div>

        {signMethod === 'draw' ? (
          <div>
            <canvas
              ref={canvasRef}
              width={520}
              height={140}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="h-32 w-full touch-none cursor-crosshair rounded-[8px] border border-dashed border-[var(--t-control-border)] bg-white"
            />
            <p className="mt-1.5 text-[12px] text-[var(--t-text-muted)]">
              Draw your signature above with mouse, trackpad, or touch.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <input
              type="text"
              disabled={disabled || busy}
              aria-label="Typed signature text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder="Type your signature"
              className="w-full rounded-[10px] border border-[var(--t-control-border)] bg-[var(--t-surface-card)] px-3.5 py-2 text-[14px] text-[var(--t-text-strong)] focus:border-[var(--t-accent)] focus:outline-none"
            />
            <div className="flex h-24 items-center justify-center rounded-[8px] border border-dashed border-[var(--t-control-border)] bg-white px-4">
              <span className="font-serif text-3xl text-[#111827]">
                {(typedText || signerName || 'Your signature').trim()}
              </span>
            </div>
          </div>
        )}
      </div>

      {localError && (
        <p
          role="alert"
          className="text-[13px] font-medium text-[var(--t-error)]"
        >
          {localError}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={handleApplyClick}
          className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-[10px] bg-[var(--t-primary)] px-4 py-2 text-[13px] font-medium text-[var(--t-on-primary)] transition-colors hover:bg-[var(--t-primary-hover)] disabled:opacity-55"
        >
          <PenTool className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
          <span>{busy ? 'Applying…' : submitLabel}</span>
        </button>
      </div>
    </div>
  );
}
