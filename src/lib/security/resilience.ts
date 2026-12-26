export class TimeoutError extends Error {
  readonly code = 'PROCESS_TIMEOUT';
  readonly status = 504;
  readonly retryable = true;
  readonly timeoutMs: number;
  readonly operation: string;

  constructor(operation: string, timeoutMs: number) {
    super(`${operation} timed out after ${timeoutMs}ms`);
    this.name = 'TimeoutError';
    this.operation = operation;
    this.timeoutMs = timeoutMs;
  }
}

export class HttpStatusError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'HttpStatusError';
    this.status = status;
  }
}

export function isTransientError(error: unknown): boolean {
  if (error instanceof TimeoutError) return true;
  if (!error || typeof error !== 'object') return false;

  const record = error as { name?: unknown; status?: unknown; code?: unknown };
  if (record.name === 'AbortError') return true;

  if (typeof record.status === 'number') {
    return (
      record.status === 408 ||
      record.status === 429 ||
      record.status === 502 ||
      record.status === 503 ||
      record.status === 504
    );
  }

  if (
    typeof record.code === 'string' &&
    ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN'].includes(
      record.code,
    )
  ) {
    return true;
  }

  return error instanceof TypeError;
}

/**
 * Executes an async operation with a hard AbortController timeout and throws a
 * typed TimeoutError if the deadline elapses before completion. Also honors an
 * optional parent AbortSignal so outer deadlines cancel inner work immediately.
 */
export async function withTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  operation: string,
  parentSignal?: AbortSignal,
): Promise<T> {
  if (parentSignal?.aborted) {
    throw parentSignal.reason instanceof Error
      ? parentSignal.reason
      : new TimeoutError(operation, timeoutMs);
  }

  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;
  let onParentAbort: (() => void) | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timerId = setTimeout(() => {
      const err = new TimeoutError(operation, timeoutMs);
      controller.abort(err);
      reject(err);
    }, timeoutMs);

    if (parentSignal) {
      onParentAbort = () => {
        const err =
          parentSignal.reason instanceof Error
            ? parentSignal.reason
            : new TimeoutError(operation, timeoutMs);
        controller.abort(err);
        reject(err);
      };
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  });

  try {
    return await Promise.race([fn(controller.signal), timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
    if (parentSignal && onParentAbort) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}

export interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  signal?: AbortSignal;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason instanceof Error
        ? signal.reason
        : new TimeoutError('retry_backoff', ms),
    );
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timerId);
      reject(
        signal?.reason instanceof Error
          ? signal.reason
          : new TimeoutError('retry_backoff', ms),
      );
    };
    const timerId = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: RetryOptions,
): Promise<T> {
  const attemptsLimit = Math.max(1, opts.maxAttempts);
  const canRetry = opts.shouldRetry ?? ((err: unknown) => isTransientError(err));

  let lastError: unknown;

  for (let attempt = 1; attempt <= attemptsLimit; attempt += 1) {
    if (opts.signal?.aborted) {
      throw opts.signal.reason instanceof Error
        ? opts.signal.reason
        : new TimeoutError('retry_aborted', 0);
    }

    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (
        opts.signal?.aborted ||
        attempt >= attemptsLimit ||
        !canRetry(error, attempt)
      ) {
        throw error;
      }

      const expDelay = Math.min(
        opts.maxDelayMs,
        opts.baseDelayMs * Math.pow(2, attempt - 1),
      );
      const jitterFactor = 0.75 + Math.random() * 0.5;
      await sleep(Math.max(1, Math.round(expDelay * jitterFactor)), opts.signal);
    }
  }

  throw lastError;
}
