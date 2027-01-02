import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ImportRowError } from "@/lib/smartImport";

export type ImportJobStatus = "running" | "completed" | "partial" | "failed";

export interface ImportJobState {
  jobId: string;
  ownerUserId: string;
  status: ImportJobStatus;
  totalRecords: number;
  processed: number;
  successful: number;
  failed: number;
  remaining: number;
  oldUpdated: number;
  newCreated: number;
  unchanged: number;
  feedbackAdded: number;
  errors: ImportRowError[];
  errorMessage: string | null;
  startedAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

const STALE_RUNNING_MS = 5 * 60 * 1000; // 5 minutes without progress heartbeat
const FINALIZE_STALE_MS = 2 * 60 * 1000; // 2 minutes grace for already-processed jobs
const FLUSH_INTERVAL_MS = 600; // Avoid hammering Postgres on every single row
const FLUSH_ROW_BATCH = 10;

interface JobBuffer {
  state: ImportJobState;
  lastFlushedAt: number;
  rowsSinceFlush: number;
  flushPromise: Promise<void> | null;
}

const globalForJobs = globalThis as unknown as {
  __raImportJobBuffers?: Map<string, JobBuffer>;
};

function getBuffers(): Map<string, JobBuffer> {
  if (!globalForJobs.__raImportJobBuffers) {
    globalForJobs.__raImportJobBuffers = new Map<string, JobBuffer>();
  }
  return globalForJobs.__raImportJobBuffers;
}

function dbRowToState(row: {
  id: string;
  ownerUserId: string;
  status: string;
  totalRecords: number;
  processed: number;
  successful: number;
  failed: number;
  remaining: number;
  oldUpdated: number;
  newCreated: number;
  unchanged: number;
  feedbackAdded: number;
  errors: Prisma.JsonValue;
  errorMessage: string | null;
  startedAt: Date;
  updatedAt: Date;
  finishedAt: Date | null;
}): ImportJobState {
  const status =
    row.status === "completed" ||
    row.status === "partial" ||
    row.status === "failed"
      ? row.status
      : "running";

  const errors = Array.isArray(row.errors)
    ? (row.errors as unknown as ImportRowError[])
    : [];

  return {
    jobId: row.id,
    ownerUserId: row.ownerUserId,
    status,
    totalRecords: row.totalRecords,
    processed: row.processed,
    successful: row.successful,
    failed: row.failed,
    remaining: row.remaining,
    oldUpdated: row.oldUpdated,
    newCreated: row.newCreated,
    unchanged: row.unchanged,
    feedbackAdded: row.feedbackAdded,
    errors,
    errorMessage: row.errorMessage,
    startedAt: row.startedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

/**
 * Checks PostgreSQL for an active running import job owned by this user.
 * Safely recovers stuck jobs without deleting history:
 * 1. If a running job already processed all rows (remaining === 0) and has been idle >2 min,
 *    finalize it to completed/partial/failed based on its actual recorded counts.
 * 2. If a running job has had no progress update for >5 min, mark it failed as stale/interrupted.
 */
export async function findActiveImportJobForUser(
  ownerUserId: string
): Promise<ImportJobState | null> {
  const now = Date.now();
  const finalizeCutoff = new Date(now - FINALIZE_STALE_MS);
  const staleCutoff = new Date(now - STALE_RUNNING_MS);

  const runningJobs = await prisma.importJob.findMany({
    where: {
      ownerUserId,
      status: "running",
    },
    orderBy: { startedAt: "desc" },
  });

  for (const job of runningJobs) {
    // Do not touch jobs that are actively being updated inside this process
    const activeBuf = getBuffers().get(job.id);
    if (activeBuf && activeBuf.state.status === "running") {
      const memAge = now - activeBuf.lastFlushedAt;
      if (memAge < STALE_RUNNING_MS) {
        continue;
      }
    }

    const finishedProcessing =
      job.totalRecords > 0 && job.processed >= job.totalRecords;

    if (finishedProcessing && job.updatedAt < finalizeCutoff) {
      const resolvedStatus: ImportJobStatus =
        job.failed > 0 ? (job.successful > 0 ? "partial" : "failed") : "completed";
      await prisma.importJob.update({
        where: { id: job.id },
        data: {
          status: resolvedStatus,
          remaining: 0,
          finishedAt: job.finishedAt ?? job.updatedAt,
          errorMessage:
            job.errorMessage ??
            "Auto-finalized: all records were processed, but final status write did not complete.",
        },
      });
      getBuffers().delete(job.id);
      continue;
    }

    if (job.updatedAt < staleCutoff) {
      await prisma.importJob.update({
        where: { id: job.id },
        data: {
          status: "failed",
          errorMessage:
            job.errorMessage ??
            "Import job timed out or was interrupted (no progress heartbeat for over 5 minutes).",
          finishedAt: new Date(),
        },
      });
      getBuffers().delete(job.id);
    }
  }

  const active = await prisma.importJob.findFirst({
    where: {
      ownerUserId,
      status: "running",
    },
    orderBy: { startedAt: "desc" },
  });

  return active ? dbRowToState(active) : null;
}

export async function createImportJob(params: {
  ownerUserId: string;
  totalRecords: number;
  initialErrors: ImportRowError[];
}): Promise<ImportJobState> {
  const id = crypto.randomUUID();
  const initialFailed = params.initialErrors.length;
  const total = params.totalRecords;
  const remaining = Math.max(0, total - initialFailed);

  const created = await prisma.importJob.create({
    data: {
      id,
      ownerUserId: params.ownerUserId,
      status: "running",
      totalRecords: total,
      processed: initialFailed,
      successful: 0,
      failed: initialFailed,
      remaining,
      oldUpdated: 0,
      newCreated: 0,
      unchanged: 0,
      feedbackAdded: 0,
      errors: params.initialErrors as unknown as Prisma.InputJsonValue,
      errorMessage: null,
    },
  });

  const state = dbRowToState(created);
  getBuffers().set(id, {
    state,
    lastFlushedAt: Date.now(),
    rowsSinceFlush: 0,
    flushPromise: null,
  });

  return state;
}

export async function getImportJob(
  jobId: string
): Promise<ImportJobState | undefined> {
  // Fast path: live in-memory buffer on the active worker
  const buf = getBuffers().get(jobId);
  if (buf) return buf.state;

  // Persistent path: survive refreshes, restarts, and multi-instance deployments
  const row = await prisma.importJob.findUnique({
    where: { id: jobId },
  });
  if (!row) return undefined;
  return dbRowToState(row);
}

export async function flushImportJob(jobId: string): Promise<void> {
  const buf = getBuffers().get(jobId);
  if (!buf) return;

  // Wait for any in-flight flush to finish instead of silently returning early
  if (buf.flushPromise) {
    await buf.flushPromise;
    // If buffer was removed (job finished) during the in-flight flush, nothing left to write
    if (!getBuffers().has(jobId)) return;
  }

  const doFlush = async () => {
    const s = buf.state;
    try {
      await prisma.importJob.update({
        where: { id: jobId },
        data: {
          status: s.status,
          totalRecords: s.totalRecords,
          processed: s.processed,
          successful: s.successful,
          failed: s.failed,
          remaining: s.remaining,
          oldUpdated: s.oldUpdated,
          newCreated: s.newCreated,
          unchanged: s.unchanged,
          feedbackAdded: s.feedbackAdded,
          errors: s.errors as unknown as Prisma.InputJsonValue,
          errorMessage: s.errorMessage,
          finishedAt: s.finishedAt ? new Date(s.finishedAt) : null,
        },
      });
      buf.lastFlushedAt = Date.now();
      buf.rowsSinceFlush = 0;

      // Release memory buffer once finished
      if (s.status !== "running") {
        getBuffers().delete(jobId);
      }
    } catch (err) {
      console.error(
        `Failed to persist import job ${jobId}:`,
        err instanceof Error ? err.name : "Unknown"
      );
    } finally {
      buf.flushPromise = null;
    }
  };

  buf.flushPromise = doFlush();
  await buf.flushPromise;
}

export function updateImportJob(
  jobId: string,
  updater: (job: ImportJobState) => void,
  forceFlush = false
): void {
  const buf = getBuffers().get(jobId);
  if (!buf) return;

  updater(buf.state);
  buf.state.remaining = Math.max(
    0,
    buf.state.totalRecords - buf.state.processed
  );
  buf.state.updatedAt = new Date().toISOString();
  buf.rowsSinceFlush++;

  const elapsed = Date.now() - buf.lastFlushedAt;
  if (
    forceFlush ||
    buf.state.status !== "running" ||
    buf.rowsSinceFlush >= FLUSH_ROW_BATCH ||
    elapsed >= FLUSH_INTERVAL_MS
  ) {
    void flushImportJob(jobId);
  }
}
