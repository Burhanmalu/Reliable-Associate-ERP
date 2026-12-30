import crypto from "crypto";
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

const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes

const globalForJobs = globalThis as unknown as {
  __raImportJobs?: Map<string, ImportJobState>;
};

function getJobMap(): Map<string, ImportJobState> {
  if (!globalForJobs.__raImportJobs) {
    globalForJobs.__raImportJobs = new Map<string, ImportJobState>();
  }
  return globalForJobs.__raImportJobs;
}

function pruneExpiredJobs(map: Map<string, ImportJobState>): void {
  const now = Date.now();
  for (const [id, job] of map.entries()) {
    if (job.finishedAt) {
      const age = now - new Date(job.finishedAt).getTime();
      if (age > JOB_TTL_MS) {
        map.delete(id);
      }
    }
  }
}

export function createImportJob(params: {
  ownerUserId: string;
  totalRecords: number;
  initialErrors: ImportRowError[];
}): ImportJobState {
  const map = getJobMap();
  pruneExpiredJobs(map);

  const nowIso = new Date().toISOString();
  const initialFailed = params.initialErrors.length;
  const total = params.totalRecords;
  const job: ImportJobState = {
    jobId: crypto.randomUUID(),
    ownerUserId: params.ownerUserId,
    status: "running",
    totalRecords: total,
    processed: initialFailed,
    successful: 0,
    failed: initialFailed,
    remaining: Math.max(0, total - initialFailed),
    oldUpdated: 0,
    newCreated: 0,
    unchanged: 0,
    feedbackAdded: 0,
    errors: [...params.initialErrors],
    errorMessage: null,
    startedAt: nowIso,
    updatedAt: nowIso,
    finishedAt: null,
  };

  map.set(job.jobId, job);
  return job;
}

export function getImportJob(jobId: string): ImportJobState | undefined {
  const map = getJobMap();
  pruneExpiredJobs(map);
  return map.get(jobId);
}

export function updateImportJob(
  jobId: string,
  updater: (job: ImportJobState) => void
): void {
  const map = getJobMap();
  const job = map.get(jobId);
  if (!job) return;
  updater(job);
  job.remaining = Math.max(0, job.totalRecords - job.processed);
  job.updatedAt = new Date().toISOString();
}
