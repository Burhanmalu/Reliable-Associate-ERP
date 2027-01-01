import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  formatPtpDate,
  parseDateOnlyUtc,
  resolveStatusAfterPtpChange,
} from "@/lib/customerStatus";
import { recordStaffActivity } from "@/lib/staffActivity";

const ptpSchema = z.object({
  ptpDate: z.string().trim().nullable().optional().or(z.literal("")),
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  try {
    const customer = await prisma.customer.findUnique({
      where: { id },
      select: {
        id: true,
        loanNumber: true,
        customerName: true,
        ptpDate: true,
        colourStatus: true,
        assignments: { select: { userId: true } },
      },
    });
    if (!customer) {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }

    // Enforce customer-wise assignment permission for STAFF
    if (
      auth.session.role === "STAFF" &&
      !customer.assignments.some((a) => a.userId === auth.session.userId)
    ) {
      return NextResponse.json(
        { error: "Forbidden: You do not have permission to update this customer." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = ptpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid PTP date." },
        { status: 400 }
      );
    }

    const rawDate = parsed.data.ptpDate ? parsed.data.ptpDate.trim() : "";
    let nextPtpDate: Date | null = null;
    if (rawDate.length > 0) {
      nextPtpDate = parseDateOnlyUtc(rawDate);
      if (!nextPtpDate) {
        return NextResponse.json(
          { error: "Enter a valid PTP date (YYYY-MM-DD)." },
          { status: 400 }
        );
      }
    }

    const nextStatus = resolveStatusAfterPtpChange(
      nextPtpDate,
      customer.colourStatus
    );

    const actionType =
      !customer.ptpDate && nextPtpDate
        ? "PTP_SET"
        : customer.ptpDate && !nextPtpDate
        ? "PTP_CLEARED"
        : "PTP_CHANGED";

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.customer.update({
        where: { id },
        data: {
          ptpDate: nextPtpDate,
          colourStatus: nextStatus,
        },
        select: {
          id: true,
          ptpDate: true,
          colourStatus: true,
        },
      });

      const audit = await tx.statusChangeAudit.create({
        data: {
          customerId: customer.id,
          loanNumber: customer.loanNumber,
          actionType,
          previousPtpDate: customer.ptpDate,
          newPtpDate: nextPtpDate,
          previousStatus: customer.colourStatus,
          newStatus: nextStatus,
          changedById: auth.session.userId,
          changedByName: auth.session.name,
          reason: parsed.data.reason ? parsed.data.reason.trim() : null,
          source: "MANUAL",
        },
      });

      await recordStaffActivity(
        {
          staffUserId: auth.session.userId,
          staffName: auth.session.name,
          customerId: customer.id,
          loanNumber: customer.loanNumber,
          customerName: customer.customerName,
          activityType: "PTP_UPDATED",
          description: nextPtpDate
            ? `PTP date updated to ${formatPtpDate(nextPtpDate)} (Status: ${nextStatus})`
            : `PTP date cleared (Status: ${nextStatus})`,
          previousValue: `${formatPtpDate(customer.ptpDate)} (${customer.colourStatus})`,
          newValue: `${formatPtpDate(nextPtpDate)} (${nextStatus})`,
          source: "MANUAL",
        },
        tx
      );

      return { row, audit };
    });

    return NextResponse.json({
      customer: {
        id: updated.row.id,
        ptpDate: updated.row.ptpDate ? updated.row.ptpDate.toISOString() : null,
        ptpDateFormatted: formatPtpDate(updated.row.ptpDate),
        colourStatus: updated.row.colourStatus,
      },
      audit: {
        ...updated.audit,
        previousPtpDate: updated.audit.previousPtpDate?.toISOString() ?? null,
        newPtpDate: updated.audit.newPtpDate?.toISOString() ?? null,
        undoneAt: null,
        createdAt: updated.audit.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("Update PTP error:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json(
      { error: "Failed to update PTP date." },
      { status: 500 }
    );
  }
}
