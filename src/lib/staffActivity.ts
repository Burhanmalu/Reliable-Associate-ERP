import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type ActivitySource = "MANUAL" | "EXCEL_IMPORT" | "AUTOMATED_SYSTEM";

export type StaffActivityType =
  | "CUSTOMER_CREATED"
  | "CUSTOMER_UPDATED"
  | "MOBILE_UPDATED"
  | "ADDRESS_UPDATED"
  | "BRANCH_HUB_UPDATED"
  | "LOAN_UPDATED"
  | "CUSTOMER_DELETED"
  | "ASSIGNMENT_UPDATED"
  | "FEEDBACK_ADDED"
  | "PTP_UPDATED"
  | "COLOUR_STATUS_CHANGED"
  | "PAYMENT_RECORDED"
  | "LOAN_FORECLOSED"
  | "LOAN_SETTLED"
  | "REFERENCE_UPDATED"
  | "EXCEL_IMPORT"
  | "MONTHLY_RESET";

export interface RecordActivityInput {
  staffUserId?: string | null;
  staffName: string;
  customerId?: string | null;
  loanNumber?: string | null;
  customerName?: string | null;
  activityType: StaffActivityType;
  description: string;
  previousValue?: string | null;
  newValue?: string | null;
  source?: ActivitySource;
}

type DbClient = Prisma.TransactionClient | typeof prisma;

/**
 * Records a permanent StaffActivity row inside an optional transaction client
 * so failed DB operations never produce false activity logs.
 */
export async function recordStaffActivity(
  input: RecordActivityInput,
  db: DbClient = prisma
): Promise<void> {
  await db.staffActivity.create({
    data: {
      staffUserId: input.staffUserId ?? null,
      staffName: input.staffName,
      customerId: input.customerId ?? null,
      loanNumber: input.loanNumber ?? null,
      customerName: input.customerName ?? null,
      activityType: input.activityType,
      description: input.description,
      previousValue: input.previousValue ?? null,
      newValue: input.newValue ?? null,
      source: input.source ?? "MANUAL",
    },
  });
}

/**
 * Returns start and end UTC Date bounds for a given YYYY-MM-DD date in Asia/Kolkata (+05:30).
 */
export function getKolkataDayBoundsUtc(dateStr: string): {
  start: Date;
  end: Date;
} {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const base = m
    ? `${m[1]}-${m[2]}-${m[3]}`
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());

  const start = new Date(`${base}T00:00:00.000+05:30`);
  const end = new Date(`${base}T23:59:59.999+05:30`);
  return { start, end };
}

export function getKolkataTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  CUSTOMER_CREATED: "Customer Created",
  CUSTOMER_UPDATED: "Customer Updated",
  MOBILE_UPDATED: "Mobile Updated",
  ADDRESS_UPDATED: "Address Updated",
  BRANCH_HUB_UPDATED: "Branch / Hub Updated",
  LOAN_UPDATED: "Loan Updated",
  CUSTOMER_DELETED: "Customer Deleted",
  ASSIGNMENT_UPDATED: "Assignment Updated",
  FEEDBACK_ADDED: "Feedback Added",
  PTP_UPDATED: "PTP Updated",
  COLOUR_STATUS_CHANGED: "Status Changed",
  PAYMENT_RECORDED: "Payment Recorded",
  LOAN_FORECLOSED: "Loan Foreclosed",
  LOAN_SETTLED: "Loan Settled",
  REFERENCE_UPDATED: "Reference Updated",
  EXCEL_IMPORT: "Excel Import",
  MONTHLY_RESET: "Monthly Reset",
};
