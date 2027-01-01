import { prisma } from "@/lib/prisma";

export type ColourStatusValue = "WHITE" | "GREEN" | "RED";

/**
 * Returns the current date parts in Asia/Kolkata (IST) timezone.
 */
export function getKolkataDateParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  cycleKey: string;
  isoDate: string;
} {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? 1970);
  const month = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? 1);
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return {
    year,
    month,
    day,
    cycleKey: `${year}-${mm}`,
    isoDate: `${year}-${mm}-${dd}`,
  };
}

/**
 * Formats a Date or ISO date string strictly as DD/MM/YYYY.
 */
export function formatPtpDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Parses a YYYY-MM-DD string into a UTC midnight Date safe for PostgreSQL @db.Date columns.
 */
export function parseDateOnlyUtc(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    if (
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    ) {
      return d;
    }
    return null;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
  );
}

/**
 * Priority rules for colour status:
 * 1. Active PTP entered -> RED
 * 2. Payment accepted -> GREEN (handled atomically in payment transaction, clearing PTP)
 * 3. Clearing PTP when currently RED -> WHITE
 * 4. Otherwise keep existing status (default WHITE)
 */
export function resolveStatusAfterPtpChange(
  newPtpDate: Date | null,
  currentStatus: ColourStatusValue
): ColourStatusValue {
  if (newPtpDate !== null) {
    return "RED";
  }
  if (currentStatus === "RED") {
    return "WHITE";
  }
  return currentStatus;
}

export function dateOnlyKey(d: Date | null | undefined): string {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

export interface MonthlyResetResult {
  executed: boolean;
  skipped: boolean;
  reason?: string;
  batchId?: string;
  cycleKey: string;
  customersReset: number;
  executedAt: string;
}

/**
 * Idempotent monthly reset (GREEN -> WHITE ONLY).
 * Records a MonthlyResetLog batch AND a permanent StatusChangeAudit row per affected customer.
 * Never modifies RED or WHITE customers, loan amounts, DPD, or payment records.
 */
export async function runMonthlyGreenToWhiteReset(options?: {
  now?: Date;
  triggerSource?: "cron" | "manual";
  forceIgnoreDayCheck?: boolean;
}): Promise<MonthlyResetResult> {
  const now = options?.now ?? new Date();
  const triggerSource = options?.triggerSource ?? "cron";
  const parts = getKolkataDateParts(now);

  if (!options?.forceIgnoreDayCheck && parts.day !== 5) {
    return {
      executed: false,
      skipped: true,
      reason: `Today is day ${parts.day} in Asia/Kolkata; reset runs only on the 5th.`,
      cycleKey: parts.cycleKey,
      customersReset: 0,
      executedAt: now.toISOString(),
    };
  }

  // Idempotency check: skip if this monthly cycle has already been reset
  const existingLog = await prisma.monthlyResetLog.findUnique({
    where: { cycleKey: parts.cycleKey },
  });
  if (existingLog) {
    return {
      executed: false,
      skipped: true,
      reason: `Monthly reset for cycle ${parts.cycleKey} already executed.`,
      batchId: existingLog.id,
      cycleKey: parts.cycleKey,
      customersReset: existingLog.customersReset,
      executedAt: existingLog.executedAt.toISOString(),
    };
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const greenCustomers = await tx.customer.findMany({
      where: { colourStatus: "GREEN" },
      select: { id: true, loanNumber: true, ptpDate: true },
    });

    const log = await tx.monthlyResetLog.create({
      data: {
        cycleKey: parts.cycleKey,
        customersReset: greenCustomers.length,
        triggerSource,
      },
    });

    if (greenCustomers.length > 0) {
      await tx.customer.updateMany({
        where: { id: { in: greenCustomers.map((c) => c.id) } },
        data: { colourStatus: "WHITE" },
      });

      await tx.statusChangeAudit.createMany({
        data: greenCustomers.map((c) => ({
          customerId: c.id,
          loanNumber: c.loanNumber,
          actionType: "MONTHLY_RESET",
          previousPtpDate: c.ptpDate,
          newPtpDate: c.ptpDate,
          previousStatus: "GREEN",
          newStatus: "WHITE",
          changedById: null,
          changedByName: "System (Monthly Reset)",
          reason: `Automatic monthly reset (${parts.cycleKey})`,
          source: "AUTO",
          batchId: log.id,
        })),
      });
    }

    return log;
  });

  return {
    executed: true,
    skipped: false,
    batchId: txResult.id,
    cycleKey: txResult.cycleKey,
    customersReset: txResult.customersReset,
    executedAt: txResult.executedAt.toISOString(),
  };
}

export interface BatchUndoResult {
  batchId: string;
  cycleKey: string;
  restoredCount: number;
  skipped: Array<{
    customerId: string;
    loanNumber: string;
    reason: string;
  }>;
}

/**
 * Safely undoes a monthly reset batch.
 * Only restores customers that have NOT been subsequently changed.
 * Preserves all payment records and audit history permanently.
 */
export async function undoMonthlyResetBatch(params: {
  batchId: string;
  adminId: string;
  adminName: string;
}): Promise<BatchUndoResult> {
  const { batchId, adminId, adminName } = params;

  return prisma.$transaction(async (tx) => {
    const batch = await tx.monthlyResetLog.findUnique({
      where: { id: batchId },
    });
    if (!batch) {
      throw new Error("NOT_FOUND: Monthly reset batch not found.");
    }
    if (batch.undoneAt) {
      throw new Error(
        "ALREADY_UNDONE: This monthly reset batch has already been undone."
      );
    }

    const audits = await tx.statusChangeAudit.findMany({
      where: {
        batchId,
        actionType: "MONTHLY_RESET",
        undoneAt: null,
      },
      orderBy: { createdAt: "asc" },
    });

    const skipped: BatchUndoResult["skipped"] = [];
    let restoredCount = 0;

    for (const audit of audits) {
      const customer = await tx.customer.findUnique({
        where: { id: audit.customerId },
        select: { id: true, loanNumber: true, colourStatus: true, ptpDate: true },
      });
      if (!customer) {
        skipped.push({
          customerId: audit.customerId,
          loanNumber: audit.loanNumber,
          reason: "Customer record no longer exists.",
        });
        continue;
      }

      // Check for any newer non-undone audit entry after the reset
      const newerAudit = await tx.statusChangeAudit.findFirst({
        where: {
          customerId: audit.customerId,
          createdAt: { gt: audit.createdAt },
          undoneAt: null,
        },
        select: { id: true, actionType: true },
      });

      if (newerAudit) {
        skipped.push({
          customerId: customer.id,
          loanNumber: customer.loanNumber,
          reason: `Customer had a newer change (${newerAudit.actionType}) after the reset.`,
        });
        continue;
      }

      // Optimistic concurrency check: current state must still match the reset output
      if (
        customer.colourStatus !== audit.newStatus ||
        dateOnlyKey(customer.ptpDate) !== dateOnlyKey(audit.newPtpDate)
      ) {
        skipped.push({
          customerId: customer.id,
          loanNumber: customer.loanNumber,
          reason: `Customer status/PTP changed since reset (currently ${customer.colourStatus}).`,
        });
        continue;
      }

      const now = new Date();
      await tx.customer.update({
        where: { id: customer.id },
        data: {
          colourStatus: audit.previousStatus,
          ptpDate: audit.previousPtpDate,
        },
      });

      await tx.statusChangeAudit.update({
        where: { id: audit.id },
        data: {
          undoneAt: now,
          undoneById: adminId,
          undoneByName: adminName,
        },
      });

      await tx.statusChangeAudit.create({
        data: {
          customerId: customer.id,
          loanNumber: customer.loanNumber,
          actionType: "UNDO",
          previousPtpDate: customer.ptpDate,
          newPtpDate: audit.previousPtpDate,
          previousStatus: customer.colourStatus,
          newStatus: audit.previousStatus,
          changedById: adminId,
          changedByName: adminName,
          reason: `Undo monthly reset batch (${batch.cycleKey})`,
          source: "MANUAL",
          batchId: batch.id,
          revertedLogId: audit.id,
        },
      });

      restoredCount++;
    }

    await tx.monthlyResetLog.update({
      where: { id: batchId },
      data: {
        undoneAt: new Date(),
        undoneById: adminId,
      },
    });

    return {
      batchId: batch.id,
      cycleKey: batch.cycleKey,
      restoredCount,
      skipped,
    };
  });
}
