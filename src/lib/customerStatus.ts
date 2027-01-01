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

export interface MonthlyResetResult {
  executed: boolean;
  skipped: boolean;
  reason?: string;
  cycleKey: string;
  customersReset: number;
  executedAt: string;
}

/**
 * Idempotent monthly reset (GREEN -> WHITE ONLY).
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
      cycleKey: parts.cycleKey,
      customersReset: existingLog.customersReset,
      executedAt: existingLog.executedAt.toISOString(),
    };
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const updateRes = await tx.customer.updateMany({
      where: { colourStatus: "GREEN" },
      data: { colourStatus: "WHITE" },
    });

    const log = await tx.monthlyResetLog.create({
      data: {
        cycleKey: parts.cycleKey,
        customersReset: updateRes.count,
        triggerSource,
      },
    });

    return log;
  });

  return {
    executed: true,
    skipped: false,
    cycleKey: txResult.cycleKey,
    customersReset: txResult.customersReset,
    executedAt: txResult.executedAt.toISOString(),
  };
}
