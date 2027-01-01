import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { customerSchema } from "@/lib/validation";
import { deleteUploadedFileByUrl } from "@/lib/storage";
import { recordStaffActivity } from "@/lib/staffActivity";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      branch: { select: { id: true, branchName: true } },
      assignments: {
        orderBy: { user: { name: "asc" } },
        select: { user: { select: { id: true, name: true, email: true } } },
      },
      references: { orderBy: { referenceNumber: "asc" } },
      feedbacks: {
        orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }],
      },
    },
  });

  if (!customer) {
    return NextResponse.json({ error: "Customer not found." }, { status: 404 });
  }

  // Strict backend enforcement: STAFF can only view explicitly assigned customers
  if (
    auth.session.role === "STAFF" &&
    !customer.assignments.some((a) => a.user.id === auth.session.userId)
  ) {
    return NextResponse.json(
      { error: "Forbidden: You do not have access to this customer." },
      { status: 403 }
    );
  }

  return NextResponse.json({
    customer: {
      ...customer,
      assignedUsers: customer.assignments.map((a) => a.user),
      pos: customer.pos !== null ? Number(customer.pos) : null,
      emi: Number(customer.emi),
      totalAmountOverdue:
        customer.totalAmountOverdue !== null
          ? Number(customer.totalAmountOverdue)
          : null,
      emiAmountOverdue:
        customer.emiAmountOverdue !== null
          ? Number(customer.emiAmountOverdue)
          : null,
      lpp: Number(customer.lpp),
      cbc: Number(customer.cbc),
      lppBccDue: customer.lppBccDue !== null ? Number(customer.lppBccDue) : null,
      totalFinance:
        customer.totalFinance !== null ? Number(customer.totalFinance) : null,
      foreclosure: Number(customer.foreclosure),
      lastPaymentAmount:
        customer.lastPaymentAmount !== null
          ? Number(customer.lastPaymentAmount)
          : null,
    },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  try {
    const existing = await prisma.customer.findUnique({
      where: { id },
      select: {
        id: true,
        loanNumber: true,
        customerName: true,
        phoneNumber: true,
        residenceAddress: true,
        branchId: true,
        hub: true,
        pos: true,
        dpd: true,
        emi: true,
        photoUrl: true,
        assignedToUserId: true,
        assignments: { select: { userId: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }

    // Strict backend enforcement: STAFF can only edit explicitly assigned customers
    if (
      auth.session.role === "STAFF" &&
      !existing.assignments.some((a) => a.userId === auth.session.userId)
    ) {
      return NextResponse.json(
        { error: "Forbidden: You do not have permission to edit this customer." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = customerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || "Invalid customer details.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const loanNumber = data.loanNumber.trim();

    const duplicateLoan = await prisma.customer.findFirst({
      where: { loanNumber, NOT: { id } },
      select: { id: true },
    });
    if (duplicateLoan) {
      return NextResponse.json(
        { error: `Loan number "${loanNumber}" is already used by another customer.` },
        { status: 409 }
      );
    }

    const branch = await prisma.branch.findUnique({
      where: { id: data.branchId },
      select: { id: true },
    });
    if (!branch) {
      return NextResponse.json(
        { error: "Selected branch does not exist." },
        { status: 400 }
      );
    }

    // STAFF cannot change Assigned To even via direct API manipulation
    const assignedToUserId =
      auth.session.role === "STAFF"
        ? existing.assignedToUserId
        : data.assignedToUserId && data.assignedToUserId.trim().length > 0
        ? data.assignedToUserId.trim()
        : null;
    if (auth.session.role === "ADMIN" && assignedToUserId) {
      const assignedUser = await prisma.user.findUnique({
        where: { id: assignedToUserId },
        select: { id: true },
      });
      if (!assignedUser) {
        return NextResponse.json(
          { error: "Selected assigned user does not exist." },
          { status: 400 }
        );
      }
    }

    if ((data.reference1Name || data.reference1Mobile) && (!data.reference1Name || !data.reference1Mobile)) {
      return NextResponse.json(
        { error: "Provide both Reference 1 Name and Mobile Number." },
        { status: 400 }
      );
    }
    if ((data.reference2Name || data.reference2Mobile) && (!data.reference2Name || !data.reference2Mobile)) {
      return NextResponse.json(
        { error: "Provide both Reference 2 Name and Mobile Number." },
        { status: 400 }
      );
    }

    const newPhotoUrl =
      data.photoUrl === undefined ? existing.photoUrl : data.photoUrl || null;

    // Transaction: update customer + references + optionally APPEND new feedback.
    // Never overwrite or delete existing feedback entries!
    const updated = await prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id },
        data: {
          photoUrl: newPhotoUrl,
          customerName: data.customerName,
          loanNumber,
          branchId: data.branchId,
          assignedToUserId,
          phoneNumber: data.phoneNumber,
          fatherName: data.fatherName || null,
          spouseName: data.spouseName || null,
          motherName: data.motherName || null,
          dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
          companyName: data.companyName || null,
          hub: data.hub || null,
          residenceAddress: data.residenceAddress,
          officeAddress: data.officeAddress || null,
          landmark: data.landmark || null,
          dpd: data.dpd,
          totalBounce: data.totalBounce,
          noOfEmiReceived: data.noOfEmiReceived,
          disbDate: data.disbDate ? new Date(data.disbDate) : null,
          emiStartDate: data.emiStartDate ? new Date(data.emiStartDate) : null,
          lastEmiDate: data.lastEmiDate ? new Date(data.lastEmiDate) : null,
          tenor: data.tenor,
          pos: data.pos !== null ? new Prisma.Decimal(data.pos) : null,
          emi: new Prisma.Decimal(data.emi),
          totalAmountOverdue:
            data.totalAmountOverdue !== null
              ? new Prisma.Decimal(data.totalAmountOverdue)
              : null,
          emiAmountOverdue:
            data.emiAmountOverdue !== null
              ? new Prisma.Decimal(data.emiAmountOverdue)
              : null,
          lpp: new Prisma.Decimal(data.lpp),
          cbc: new Prisma.Decimal(data.cbc),
          lppBccDue:
            data.lppBccDue !== null ? new Prisma.Decimal(data.lppBccDue) : null,
          totalFinance:
            data.totalFinance !== null
              ? new Prisma.Decimal(data.totalFinance)
              : null,
          foreclosure: new Prisma.Decimal(data.foreclosure),
          lastPaymentAmount:
            data.lastPaymentAmount !== null
              ? new Prisma.Decimal(data.lastPaymentAmount)
              : null,
          lastPaymentDate: data.lastPaymentDate
            ? new Date(data.lastPaymentDate)
            : null,
        },
      });

      if (data.reference1Name && data.reference1Mobile) {
        await tx.reference.upsert({
          where: {
            customerId_referenceNumber: { customerId: id, referenceNumber: 1 },
          },
          update: {
            name: data.reference1Name,
            mobileNumber: data.reference1Mobile,
          },
          create: {
            customerId: id,
            referenceNumber: 1,
            name: data.reference1Name,
            mobileNumber: data.reference1Mobile,
          },
        });
      } else {
        await tx.reference.deleteMany({
          where: { customerId: id, referenceNumber: 1 },
        });
      }

      if (data.reference2Name && data.reference2Mobile) {
        await tx.reference.upsert({
          where: {
            customerId_referenceNumber: { customerId: id, referenceNumber: 2 },
          },
          update: {
            name: data.reference2Name,
            mobileNumber: data.reference2Mobile,
          },
          create: {
            customerId: id,
            referenceNumber: 2,
            name: data.reference2Name,
            mobileNumber: data.reference2Mobile,
          },
        });
      } else {
        await tx.reference.deleteMany({
          where: { customerId: id, referenceNumber: 2 },
        });
      }

      if (data.initialFeedback && data.initialFeedback.trim().length > 0) {
        await tx.feedback.create({
          data: {
            customerId: id,
            feedback: data.initialFeedback.trim(),
            feedbackDate: data.initialFeedbackDate
              ? new Date(data.initialFeedbackDate)
              : new Date(),
          },
        });
      }

      if (existing.phoneNumber !== data.phoneNumber) {
        await recordStaffActivity(
          {
            staffUserId: auth.session.userId,
            staffName: auth.session.name,
            customerId: id,
            loanNumber,
            customerName: data.customerName,
            activityType: "MOBILE_UPDATED",
            description: "Updated customer mobile number",
            previousValue: existing.phoneNumber,
            newValue: data.phoneNumber,
            source: "MANUAL",
          },
          tx
        );
      } else if (existing.residenceAddress !== data.residenceAddress) {
        await recordStaffActivity(
          {
            staffUserId: auth.session.userId,
            staffName: auth.session.name,
            customerId: id,
            loanNumber,
            customerName: data.customerName,
            activityType: "ADDRESS_UPDATED",
            description: "Updated customer residence address",
            previousValue: existing.residenceAddress,
            newValue: data.residenceAddress,
            source: "MANUAL",
          },
          tx
        );
      } else if (
        existing.branchId !== data.branchId ||
        (existing.hub || "") !== (data.hub || "")
      ) {
        await recordStaffActivity(
          {
            staffUserId: auth.session.userId,
            staffName: auth.session.name,
            customerId: id,
            loanNumber,
            customerName: data.customerName,
            activityType: "BRANCH_HUB_UPDATED",
            description: "Updated customer branch or hub",
            previousValue: existing.hub || "—",
            newValue: data.hub || "—",
            source: "MANUAL",
          },
          tx
        );
      } else if (
        existing.dpd !== data.dpd ||
        Number(existing.emi) !== Number(data.emi) ||
        (existing.pos !== null ? Number(existing.pos) : null) !== data.pos
      ) {
        await recordStaffActivity(
          {
            staffUserId: auth.session.userId,
            staffName: auth.session.name,
            customerId: id,
            loanNumber,
            customerName: data.customerName,
            activityType: "LOAN_UPDATED",
            description: "Updated customer loan information",
            previousValue: `DPD ${existing.dpd} · EMI ${Number(existing.emi)}`,
            newValue: `DPD ${data.dpd} · EMI ${Number(data.emi)}`,
            source: "MANUAL",
          },
          tx
        );
      } else {
        await recordStaffActivity(
          {
            staffUserId: auth.session.userId,
            staffName: auth.session.name,
            customerId: id,
            loanNumber,
            customerName: data.customerName,
            activityType: "CUSTOMER_UPDATED",
            description: "Updated customer profile details",
            source: "MANUAL",
          },
          tx
        );
      }

      return tx.customer.findUniqueOrThrow({
        where: { id },
        include: {
          branch: { select: { id: true, branchName: true } },
          assignedTo: { select: { id: true, name: true, email: true } },
          references: { orderBy: { referenceNumber: "asc" } },
          feedbacks: {
            orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }],
          },
        },
      });
    });

    if (existing.photoUrl && existing.photoUrl !== newPhotoUrl) {
      await deleteUploadedFileByUrl(existing.photoUrl);
    }

    return NextResponse.json({
      customer: {
        ...updated,
        pos: updated.pos !== null ? Number(updated.pos) : null,
        emi: Number(updated.emi),
        totalAmountOverdue:
          updated.totalAmountOverdue !== null
            ? Number(updated.totalAmountOverdue)
            : null,
        emiAmountOverdue:
          updated.emiAmountOverdue !== null
            ? Number(updated.emiAmountOverdue)
            : null,
        lpp: Number(updated.lpp),
        cbc: Number(updated.cbc),
        lppBccDue:
          updated.lppBccDue !== null ? Number(updated.lppBccDue) : null,
        totalFinance:
          updated.totalFinance !== null ? Number(updated.totalFinance) : null,
        foreclosure: Number(updated.foreclosure),
        lastPaymentAmount:
          updated.lastPaymentAmount !== null
            ? Number(updated.lastPaymentAmount)
            : null,
      },
    });
  } catch (err) {
    console.error("Update customer error:", err);
    return NextResponse.json(
      { error: "Failed to update customer." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  try {
    const existing = await prisma.customer.findUnique({
      where: { id },
      select: {
        id: true,
        loanNumber: true,
        customerName: true,
        photoUrl: true,
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      await recordStaffActivity(
        {
          staffUserId: auth.session.userId,
          staffName: auth.session.name,
          customerId: null,
          loanNumber: existing.loanNumber,
          customerName: existing.customerName,
          activityType: "CUSTOMER_DELETED",
          description: `Deleted customer ${existing.customerName} (${existing.loanNumber})`,
          previousValue: `${existing.customerName} · ${existing.loanNumber}`,
          source: "MANUAL",
        },
        tx
      );
      await tx.customer.delete({ where: { id } });
    });
    if (existing.photoUrl) {
      await deleteUploadedFileByUrl(existing.photoUrl);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Delete customer error:", err);
    return NextResponse.json(
      { error: "Failed to delete customer." },
      { status: 500 }
    );
  }
}
