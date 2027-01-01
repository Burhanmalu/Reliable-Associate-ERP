import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { parseDateOnlyUtc } from "@/lib/customerStatus";
import { recordStaffActivity } from "@/lib/staffActivity";

const paymentSchema = z.object({
  amount: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .refine(
      (v) => Number.isFinite(v) && v > 0,
      "Payment amount must be greater than zero."
    ),
  paymentDate: z.string().trim().min(1, "Payment date is required."),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
});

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

  return NextResponse.json({
    payments: payments.map((p) => ({
      id: p.id,
      amount: Number(p.amount),
      paymentDate: p.paymentDate.toISOString(),
      notes: p.notes,
      recordedById: p.recordedById,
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

    const paymentDate = parseDateOnlyUtc(parsed.data.paymentDate);
    if (!paymentDate) {
      return NextResponse.json(
        { error: "Enter a valid payment date." },
        { status: 400 }
      );
    }

    const amountDec = new Prisma.Decimal(parsed.data.amount);

    // Atomic priority rule:
    // Record payment history + update last payment + change status to GREEN + clear active PTP.
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.paymentRecord.create({
        data: {
          customerId: id,
          amount: amountDec,
          paymentDate,
          notes: parsed.data.notes ? parsed.data.notes.trim() : null,
          recordedById: auth.session.userId,
        },
      });

      const updatedCustomer = await tx.customer.update({
        where: { id },
        data: {
          lastPaymentAmount: amountDec,
          lastPaymentDate: paymentDate,
          colourStatus: "GREEN",
          ptpDate: null,
        },
        select: {
          id: true,
          colourStatus: true,
          ptpDate: true,
          lastPaymentAmount: true,
          lastPaymentDate: true,
        },
      });

      const audit = await tx.statusChangeAudit.create({
        data: {
          customerId: customer.id,
          loanNumber: customer.loanNumber,
          actionType: "PAYMENT_ACCEPTED",
          previousPtpDate: customer.ptpDate,
          newPtpDate: null,
          previousStatus: customer.colourStatus,
          newStatus: "GREEN",
          changedById: auth.session.userId,
          changedByName: auth.session.name,
          reason: parsed.data.notes ? parsed.data.notes.trim() : "Payment accepted",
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
          activityType: "PAYMENT_RECORDED",
          description: `Accepted payment of ₹${parsed.data.amount.toLocaleString("en-IN")} (Status: GREEN, PTP cleared)`,
          previousValue: customer.colourStatus,
          newValue: `₹${parsed.data.amount.toLocaleString("en-IN")} · GREEN`,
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
          amount: Number(result.payment.amount),
          paymentDate: result.payment.paymentDate.toISOString(),
          notes: result.payment.notes,
          recordedById: result.payment.recordedById,
          createdAt: result.payment.createdAt.toISOString(),
        },
        customer: {
          id: result.updatedCustomer.id,
          colourStatus: result.updatedCustomer.colourStatus,
          ptpDate: null,
          lastPaymentAmount:
            result.updatedCustomer.lastPaymentAmount !== null
              ? Number(result.updatedCustomer.lastPaymentAmount)
              : null,
          lastPaymentDate: result.updatedCustomer.lastPaymentDate
            ? result.updatedCustomer.lastPaymentDate.toISOString()
            : null,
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
