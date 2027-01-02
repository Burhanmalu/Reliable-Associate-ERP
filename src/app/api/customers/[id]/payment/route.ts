import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { parseDateOnlyUtc } from "@/lib/customerStatus";
import { recordStaffActivity } from "@/lib/staffActivity";

const paymentSchema = z.object({
  paymentType: z.enum(["EMI", "FORECLOSURE", "SETTLEMENT"], {
    message: "Please select a valid Payment Type (EMI, Foreclosure, or Settlement).",
  }),
  amount: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .refine(
      (v) => Number.isFinite(v) && v > 0,
      "Payment amount must be greater than zero."
    ),
  paymentDate: z.string().trim().min(1, "Payment date is required."),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  confirmClosure: z.boolean().optional(),
});

const PAYMENT_TYPE_LABELS: Record<"EMI" | "FORECLOSURE" | "SETTLEMENT", string> = {
  EMI: "EMI",
  FORECLOSURE: "Foreclosure",
  SETTLEMENT: "Settlement",
};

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

  const payments = await prisma.paymentRecord.findMany({
    where: { customerId: id },
    orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
  });

  // Resolve legacy recordedByName from users table if not yet stored on row
  const missingUserIds = Array.from(
    new Set(
      payments
        .filter((p) => !p.recordedByName && p.recordedById)
        .map((p) => p.recordedById as string)
    )
  );
  const userNameMap = new Map<string, string>();
  if (missingUserIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: missingUserIds } },
      select: { id: true, name: true },
    });
    for (const u of users) userNameMap.set(u.id, u.name);
  }

  return NextResponse.json({
    payments: payments.map((p) => ({
      id: p.id,
      paymentType: p.paymentType,
      amount: Number(p.amount),
      paymentDate: p.paymentDate.toISOString(),
      notes: p.notes,
      recordedById: p.recordedById,
      recordedByName:
        p.recordedByName ||
        (p.recordedById ? userNameMap.get(p.recordedById) ?? null : null),
      createdAt: p.createdAt.toISOString(),
    })),
  });
}

export async function POST(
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
        loanStatus: true,
        foreclosure: true,
        assignments: { select: { userId: true } },
      },
    });
    if (!customer) {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }
    if (
      auth.session.role === "STAFF" &&
      !customer.assignments.some((a) => a.userId === auth.session.userId)
    ) {
      return NextResponse.json(
        { error: "Forbidden: You do not have permission to record payment for this customer." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payment details." },
        { status: 400 }
      );
    }

    const { paymentType, amount, confirmClosure } = parsed.data;
    const paymentDate = parseDateOnlyUtc(parsed.data.paymentDate);
    if (!paymentDate) {
      return NextResponse.json(
        { error: "Enter a valid payment date." },
        { status: 400 }
      );
    }

    // Prevent closing an already closed/settled loan again
    if (
      (paymentType === "FORECLOSURE" || paymentType === "SETTLEMENT") &&
      customer.loanStatus !== "ACTIVE"
    ) {
      return NextResponse.json(
        {
          error: `This loan is already marked as ${customer.loanStatus}.`,
        },
        { status: 409 }
      );
    }

    // Foreclosure validation: never treat a partial payment as full foreclosure closure
    const recordedForeclosureAmt = Number(customer.foreclosure);
    if (paymentType === "FORECLOSURE") {
      if (recordedForeclosureAmt > 0 && amount < recordedForeclosureAmt) {
        return NextResponse.json(
          {
            error: `Foreclosure payment (₹${amount.toLocaleString("en-IN")}) is less than the recorded foreclosure amount (₹${recordedForeclosureAmt.toLocaleString("en-IN")}). A partial payment cannot close the loan.`,
          },
          { status: 400 }
        );
      }
      if (!confirmClosure) {
        return NextResponse.json(
          {
            error:
              "Please confirm that the full foreclosure amount is verified and the loan should be closed.",
          },
          { status: 400 }
        );
      }
    }

    // Settlement validation: requires explicit confirmation before marking settled/closed
    if (paymentType === "SETTLEMENT" && !confirmClosure) {
      return NextResponse.json(
        {
          error:
            "Please confirm that the agreed settlement amount is accepted and the loan should be marked settled.",
        },
        { status: 400 }
      );
    }

    const amountDec = new Prisma.Decimal(amount);
    const typeLabel = PAYMENT_TYPE_LABELS[paymentType];
    const nextLoanStatus =
      paymentType === "FORECLOSURE"
        ? "CLOSED"
        : paymentType === "SETTLEMENT"
        ? "SETTLED"
        : customer.loanStatus;
    const auditActionType =
      paymentType === "FORECLOSURE"
        ? "LOAN_FORECLOSED"
        : paymentType === "SETTLEMENT"
        ? "LOAN_SETTLED"
        : "PAYMENT_ACCEPTED";
    const activityType =
      paymentType === "FORECLOSURE"
        ? "LOAN_FORECLOSED"
        : paymentType === "SETTLEMENT"
        ? "LOAN_SETTLED"
        : "PAYMENT_RECORDED";

    // Atomic priority rule:
    // Record payment history + update last payment + change status to GREEN + clear active PTP
    // + close/settle loan ONLY for verified FORECLOSURE / confirmed SETTLEMENT (never for EMI).
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.paymentRecord.create({
        data: {
          customerId: id,
          paymentType,
          amount: amountDec,
          paymentDate,
          notes: parsed.data.notes ? parsed.data.notes.trim() : null,
          recordedById: auth.session.userId,
          recordedByName: auth.session.name,
        },
      });

      const updatedCustomer = await tx.customer.update({
        where: { id },
        data: {
          lastPaymentAmount: amountDec,
          lastPaymentDate: paymentDate,
          colourStatus: "GREEN",
          ptpDate: null,
          ...(paymentType === "FORECLOSURE"
            ? { loanStatus: "CLOSED", closedAt: paymentDate }
            : paymentType === "SETTLEMENT"
            ? { loanStatus: "SETTLED", closedAt: paymentDate }
            : {}),
        },
        select: {
          id: true,
          colourStatus: true,
          ptpDate: true,
          loanStatus: true,
          closedAt: true,
          lastPaymentAmount: true,
          lastPaymentDate: true,
        },
      });

      const closureSuffix =
        paymentType === "FORECLOSURE"
          ? " — Loan marked CLOSED"
          : paymentType === "SETTLEMENT"
          ? " — Loan marked SETTLED"
          : " — Loan remains ACTIVE";

      const audit = await tx.statusChangeAudit.create({
        data: {
          customerId: customer.id,
          loanNumber: customer.loanNumber,
          actionType: auditActionType,
          previousPtpDate: customer.ptpDate,
          newPtpDate: null,
          previousStatus: customer.colourStatus,
          newStatus: "GREEN",
          changedById: auth.session.userId,
          changedByName: auth.session.name,
          reason: parsed.data.notes
            ? `${typeLabel}: ${parsed.data.notes.trim()}`
            : `${typeLabel} payment accepted${closureSuffix}`,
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
          activityType,
          description: `Accepted ${typeLabel} payment of ₹${amount.toLocaleString("en-IN")} (Status: GREEN, PTP cleared${closureSuffix})`,
          previousValue: `${customer.colourStatus} · ${customer.loanStatus}`,
          newValue: `₹${amount.toLocaleString("en-IN")} (${typeLabel}) · GREEN · ${nextLoanStatus}`,
          source: "MANUAL",
        },
        tx
      );

      return { payment, updatedCustomer, audit };
    });

    return NextResponse.json(
      {
        payment: {
          id: result.payment.id,
          paymentType: result.payment.paymentType,
          amount: Number(result.payment.amount),
          paymentDate: result.payment.paymentDate.toISOString(),
          notes: result.payment.notes,
          recordedById: result.payment.recordedById,
          recordedByName: result.payment.recordedByName,
          createdAt: result.payment.createdAt.toISOString(),
        },
        customer: {
          id: result.updatedCustomer.id,
          colourStatus: result.updatedCustomer.colourStatus,
          ptpDate: null,
          loanStatus: result.updatedCustomer.loanStatus,
          closedAt: result.updatedCustomer.closedAt
            ? result.updatedCustomer.closedAt.toISOString()
            : null,
          lastPaymentAmount:
            result.updatedCustomer.lastPaymentAmount !== null
              ? Number(result.updatedCustomer.lastPaymentAmount)
              : null,
          lastPaymentDate: result.updatedCustomer.lastPaymentDate
            ? result.updatedCustomer.lastPaymentDate.toISOString()
            : null,
        },
        audit: {
          id: result.audit.id,
          actionType: result.audit.actionType,
          previousPtpDate: result.audit.previousPtpDate?.toISOString() ?? null,
          newPtpDate: result.audit.newPtpDate?.toISOString() ?? null,
          previousStatus: result.audit.previousStatus,
          newStatus: result.audit.newStatus,
          changedByName: result.audit.changedByName,
          reason: result.audit.reason,
          source: result.audit.source,
          batchId: result.audit.batchId,
          undoneAt: result.audit.undoneAt?.toISOString() ?? null,
          undoneByName: result.audit.undoneByName,
          revertedLogId: result.audit.revertedLogId,
          createdAt: result.audit.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Accept payment error:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json(
      { error: "Failed to record accepted payment." },
      { status: 500 }
    );
  }
}
