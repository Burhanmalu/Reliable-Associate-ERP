import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getVerifiedSession } from "@/lib/auth";
import { CustomerProfileClient } from "@/components/CustomerProfileClient";

export const dynamic = "force-dynamic";

export default async function CustomerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");

  const { id } = await params;

  const [customer, setting] = await Promise.all([
    prisma.customer.findUnique({
      where: { id },
      include: {
        branch: { select: { branchName: true } },
        assignments: {
          orderBy: { user: { name: "asc" } },
          select: { user: { select: { id: true, name: true, email: true } } },
        },
        references: { orderBy: { referenceNumber: "asc" } },
        feedbacks: {
          orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }],
        },
        payments: {
          orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        },
        statusAudits: {
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    }),
    prisma.companySetting.findUnique({
      where: { id: "default" },
      select: { excelDateFormat: true },
    }),
  ]);

  if (!customer) notFound();

  // Strict server-side access control: STAFF can only view explicitly assigned customers
  if (
    session.role === "STAFF" &&
    !customer.assignments.some((a) => a.user.id === session.userId)
  ) {
    redirect("/customers");
  }

  const assignedUsers = customer.assignments.map((a) => a.user);

  // Resolve legacy recordedByName from users table for older payment rows
  const missingPaymentUserIds = Array.from(
    new Set(
      customer.payments
        .filter((p) => !p.recordedByName && p.recordedById)
        .map((p) => p.recordedById as string)
    )
  );
  const paymentUserNameMap = new Map<string, string>();
  if (missingPaymentUserIds.length > 0) {
    const payUsers = await prisma.user.findMany({
      where: { id: { in: missingPaymentUserIds } },
      select: { id: true, name: true },
    });
    for (const u of payUsers) paymentUserNameMap.set(u.id, u.name);
  }

  return (
    <CustomerProfileClient
      userRole={session.role}
      dateFormat={setting?.excelDateFormat || "DD/MM/YYYY"}
      customer={{
        id: customer.id,
        photoUrl: customer.photoUrl,
        customerName: customer.customerName,
        loanNumber: customer.loanNumber,
        customerType: customer.customerType,
        branchName: customer.branch.branchName,
        assignedToName:
          assignedUsers.length > 0
            ? assignedUsers.map((u) => u.name).join(", ")
            : null,
        assignedToEmail:
          assignedUsers.length === 1 ? assignedUsers[0].email : null,
        phoneNumber: customer.phoneNumber,
        fatherName: customer.fatherName,
        spouseName: customer.spouseName,
        motherName: customer.motherName,
        dateOfBirth: customer.dateOfBirth
          ? customer.dateOfBirth.toISOString()
          : null,
        companyName: customer.companyName,
        hub: customer.hub,
        residenceAddress: customer.residenceAddress,
        officeAddress: customer.officeAddress,
        landmark: customer.landmark,
        dpd: customer.dpd,
        totalBounce: customer.totalBounce,
        noOfEmiReceived: customer.noOfEmiReceived,
        disbDate: customer.disbDate ? customer.disbDate.toISOString() : null,
        emiStartDate: customer.emiStartDate
          ? customer.emiStartDate.toISOString()
          : null,
        lastEmiDate: customer.lastEmiDate
          ? customer.lastEmiDate.toISOString()
          : null,
        tenor: customer.tenor,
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
        lppBccDue:
          customer.lppBccDue !== null ? Number(customer.lppBccDue) : null,
        totalFinance:
          customer.totalFinance !== null ? Number(customer.totalFinance) : null,
        foreclosure: Number(customer.foreclosure),
        lastPaymentAmount:
          customer.lastPaymentAmount !== null
            ? Number(customer.lastPaymentAmount)
            : null,
        lastPaymentDate: customer.lastPaymentDate
          ? customer.lastPaymentDate.toISOString()
          : null,
        ptpDate: customer.ptpDate ? customer.ptpDate.toISOString() : null,
        colourStatus: customer.colourStatus,
        loanStatus: customer.loanStatus,
        closedAt: customer.closedAt ? customer.closedAt.toISOString() : null,
        references: customer.references,
        feedbacks: customer.feedbacks.map((f) => ({
          id: f.id,
          feedback: f.feedback,
          feedbackDate: f.feedbackDate.toISOString(),
          createdAt: f.createdAt.toISOString(),
        })),
        payments: customer.payments.map((p) => ({
          id: p.id,
          paymentType: p.paymentType,
          amount: Number(p.amount),
          paymentDate: p.paymentDate.toISOString(),
          notes: p.notes,
          recordedByName:
            p.recordedByName ||
            (p.recordedById ? paymentUserNameMap.get(p.recordedById) ?? null : null),
          createdAt: p.createdAt.toISOString(),
        })),
        statusAudits: customer.statusAudits.map((a) => ({
          id: a.id,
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
      }}
    />
  );
}
