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
        assignedTo: { select: { id: true, name: true, email: true } },
        references: { orderBy: { referenceNumber: "asc" } },
        feedbacks: {
          orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }],
        },
      },
    }),
    prisma.companySetting.findUnique({
      where: { id: "default" },
      select: { excelDateFormat: true },
    }),
  ]);

  if (!customer) notFound();

  // Strict server-side access control: STAFF can only view customers assigned to them
  if (
    session.role === "STAFF" &&
    customer.assignedToUserId !== session.userId
  ) {
    redirect("/customers");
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
        assignedToName: customer.assignedTo?.name ?? null,
        assignedToEmail: customer.assignedTo?.email ?? null,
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
        references: customer.references,
        feedbacks: customer.feedbacks.map((f) => ({
          id: f.id,
          feedback: f.feedback,
          feedbackDate: f.feedbackDate.toISOString(),
          createdAt: f.createdAt.toISOString(),
        })),
      }}
    />
  );
}
