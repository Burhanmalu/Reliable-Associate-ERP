import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { dateOnlyKey } from "@/lib/customerStatus";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string; auditId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: customerId, auditId } = await context.params;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const audit = await tx.statusChangeAudit.findFirst({
        where: { id: auditId, customerId },
      });
      if (!audit) {
        return { error: "Audit record not found.", status: 404 as const };
      }
      if (audit.undoneAt) {
        return {
          error: "This change has already been undone.",
          status: 409 as const,
        };
      }
      if (audit.actionType === "UNDO") {
        return {
          error: "Cannot undo an undo action directly. Make a new update instead.",
          status: 400 as const,
        };
      }

      const customer = await tx.customer.findUnique({
        where: { id: customerId },
        select: { id: true, loanNumber: true, ptpDate: true, colourStatus: true },
      });
      if (!customer) {
        return { error: "Customer not found.", status: 404 as const };
      }

      // Optimistic concurrency check: prevent overwriting newer changes
      if (
        customer.colourStatus !== audit.newStatus ||
        dateOnlyKey(customer.ptpDate) !== dateOnlyKey(audit.newPtpDate)
      ) {
        return {
          error:
            "This customer's PTP or colour status has changed since this activity. Cannot safely undo without overwriting newer changes.",
          status: 409 as const,
        };
      }

      const now = new Date();
      const updatedCustomer = await tx.customer.update({
        where: { id: customerId },
        data: {
          ptpDate: audit.previousPtpDate,
          colourStatus: audit.previousStatus,
        },
        select: {
          id: true,
          ptpDate: true,
          colourStatus: true,
        },
      });

      await tx.statusChangeAudit.update({
        where: { id: audit.id },
        data: {
          undoneAt: now,
          undoneById: auth.session.userId,
          undoneByName: auth.session.name,
        },
      });

      // Record permanent UNDO audit entry (never delete payment records or history!)
      const undoAudit = await tx.statusChangeAudit.create({
        data: {
          customerId: customer.id,
          loanNumber: customer.loanNumber,
          actionType: "UNDO",
          previousPtpDate: customer.ptpDate,
          newPtpDate: audit.previousPtpDate,
          previousStatus: customer.colourStatus,
          newStatus: audit.previousStatus,
          changedById: auth.session.userId,
          changedByName: auth.session.name,
          reason: `Reverted ${audit.actionType}`,
          source: "MANUAL",
          revertedLogId: audit.id,
        },
      });

      return { updatedCustomer, undoAudit, status: 200 as const };
    });

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({
      customer: {
        id: result.updatedCustomer.id,
        ptpDate: result.updatedCustomer.ptpDate?.toISOString() ?? null,
        colourStatus: result.updatedCustomer.colourStatus,
      },
      undoAudit: {
        id: result.undoAudit.id,
        customerId: result.undoAudit.customerId,
        loanNumber: result.undoAudit.loanNumber,
        actionType: result.undoAudit.actionType,
        previousPtpDate: result.undoAudit.previousPtpDate?.toISOString() ?? null,
        newPtpDate: result.undoAudit.newPtpDate?.toISOString() ?? null,
        previousStatus: result.undoAudit.previousStatus,
        newStatus: result.undoAudit.newStatus,
        changedByName: result.undoAudit.changedByName,
        reason: result.undoAudit.reason,
        source: result.undoAudit.source,
        batchId: result.undoAudit.batchId,
        undoneAt: null,
        undoneByName: null,
        revertedLogId: result.undoAudit.revertedLogId,
        createdAt: result.undoAudit.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("Undo audit error:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json(
      { error: "Failed to undo status change." },
      { status: 500 }
    );
  }
}
