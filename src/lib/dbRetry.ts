import { Prisma } from "@prisma/client";

const TRANSIENT_PRISMA_CODES = new Set([
  "P1001", // Can't reach database server
  "P1002", // Database server reached but timed out
  "P1008", // Operations timed out
  "P1017", // Server has closed the connection
  "P2024", // Timed out fetching a connection from the pool
  "P2028", // Transaction API error / expired timeout
]);

export function isTransientDbError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return TRANSIENT_PRISMA_CODES.has(err.code);
  }
  if (err instanceof Prisma.PrismaClientInitializationError) {
    if (err.errorCode && TRANSIENT_PRISMA_CODES.has(err.errorCode)) {
      return true;
    }
    const lower = err.message.toLowerCase();
    return (
      lower.includes("can't reach") ||
      lower.includes("timed out") ||
      lower.includes("connection") ||
      lower.includes("econnreset") ||
      lower.includes("etimedout")
    );
  }
  if (err instanceof Prisma.PrismaClientUnknownRequestError) {
    const lower = err.message.toLowerCase();
    return (
      lower.includes("connection reset") ||
      lower.includes("server closed the connection") ||
      lower.includes("timed out")
    );
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  onRetry?: (attempt: number, err: unknown, delayMs: number) => void;
}

/**
 * Retries ONLY transient database connectivity/timeout errors (P1001, P1002, P1008, P1017, P2024, P2028)
 * using bounded exponential backoff with jitter.
 * Never retries validation errors or permanent constraint violations (P2002, P2003, P2000, P2020).
 */
export async function withTransientRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options?: RetryOptions
): Promise<{ result: T; attempts: number }> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 300;
  const maxDelayMs = options?.maxDelayMs ?? 3000;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await fn(attempt);
      return { result, attempts: attempt };
    } catch (err) {
      lastError = err;
      const canRetry = attempt < maxAttempts && isTransientDbError(err);
      if (!canRetry) {
        throw err;
      }
      const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(3, attempt - 1));
      const jitter = Math.floor(Math.random() * 250);
      const delayMs = exp + jitter;
      options?.onRetry?.(attempt, err, delayMs);
      await sleep(delayMs);
    }
  }

  throw lastError;
}

/**
 * Executes async tasks over an array in controlled batches with bounded concurrency.
 */
export async function runInBatches<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  const limit = Math.max(1, concurrency);
  for (let i = 0; i < items.length; i += limit) {
    const slice = items.slice(i, i + limit);
    await Promise.all(slice.map((item) => worker(item)));
  }
}
