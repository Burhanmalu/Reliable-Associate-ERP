import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const customer = await prisma.customer.findUnique({
    where: { id },
    select: { id: true, assignments: { select: { userId: true } } },
  });
  if (!customer) {
    return NextResponse.json({ error: "Customer not found." }, { status: 404 });
  }
  if (
    auth.session.role === "STAFF" &&
    !customer.assignments.some((a) => a.userId === auth.session.userId)
  ) {
    return NextResponse.json(
      { error: "Forbidden: You do not have access to this customer." },
      { status: 403 }
    );
  }

  const audits = await prisma.statusChangeAudit.findMany({
    where: { customerId: id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    audits: audits.map((a) => ({
      id: a.id,
      customerId: a.customerId,
      loanNumber: a.loanNumber,
      actionType: a.actionType,
      previousPtpDate: a.previousPtpDate?.toISOString() ?? null,
      newPtpDate: a.newPtpDate?.toISOString() ?? null,
      previousStatus: a.previousStatus,
      newStatus: a.newStatus,
      changedByName: a.changedByName,
      reason: a.reason,
      source: a.source,
      batchId: a.batchId,
      undoneAt: a.undoneAt?.toISOString() ?? null,
      undoneByName: a.undoneByName,
      revertedLogId: a.revertedLogId,
      createdAt: a.createdAt.toISOString(),
    })),
  });
}
