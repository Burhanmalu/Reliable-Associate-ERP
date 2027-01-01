import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getVerifiedSession } from "@/lib/auth";
import { toInputDateValue } from "@/lib/format";
import { CustomerForm } from "@/components/CustomerForm";

export const dynamic = "force-dynamic";

export default async function EditCustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");

  const { id } = await params;

  const [customer, branches, users] = await Promise.all([
    prisma.customer.findUnique({
      where: { id },
      include: {
        assignments: {
          orderBy: { user: { name: "asc" } },
          select: { user: { select: { id: true, name: true, email: true } } },
        },
        references: { orderBy: { referenceNumber: "asc" } },
        _count: { select: { feedbacks: true } },
      },
    }),
    prisma.branch.findMany({
      orderBy: { branchName: "asc" },
      select: { id: true, branchName: true },
    }),
    session.role === "ADMIN"
      ? prisma.user.findMany({
          orderBy: { name: "asc" },
          select: { id: true, name: true, email: true },
        })
      : Promise.resolve([]),
  ]);

  if (!customer) notFound();

  // Strict server-side access control: STAFF can only edit explicitly assigned customers
  if (
    session.role === "STAFF" &&
    !customer.assignments.some((a) => a.user.id === session.userId)
  ) {
    redirect("/customers");
  }

  const ref1 = customer.references.find((r) => r.referenceNumber === 1);
  const ref2 = customer.references.find((r) => r.referenceNumber === 2);
  const assignedUsers = customer.assignments.map((a) => a.user);

  return (
    <CustomerForm
      mode="edit"
      userRole={session.role}
      assignedToLabel={
        assignedUsers.length > 0
          ? assignedUsers.map((u) => u.name).join(", ")
          : "Unassigned"
      }
      branches={branches}
      users={users}
      existingFeedbackCount={customer._count.feedbacks}
      initialData={{
        id: customer.id,
        photoUrl: customer.photoUrl,
        customerName: customer.customerName,
        loanNumber: customer.loanNumber,
        branchId: customer.branchId,
        assignedToUserId: customer.assignedToUserId ?? "",
        phoneNumber: customer.phoneNumber,
        fatherName: customer.fatherName ?? "",
        spouseName: customer.spouseName ?? "",
        motherName: customer.motherName ?? "",
        dateOfBirth: toInputDateValue(customer.dateOfBirth),
        companyName: customer.companyName ?? "",
        hub: customer.hub ?? "",
        residenceAddress: customer.residenceAddress,
        officeAddress: customer.officeAddress ?? "",
        landmark: customer.landmark ?? "",
        dpd: String(customer.dpd),
        totalBounce:
          customer.totalBounce !== null ? String(customer.totalBounce) : "",
        noOfEmiReceived:
          customer.noOfEmiReceived !== null
            ? String(customer.noOfEmiReceived)
            : "",
        disbDate: toInputDateValue(customer.disbDate),
        emiStartDate: toInputDateValue(customer.emiStartDate),
        lastEmiDate: toInputDateValue(customer.lastEmiDate),
        tenor: customer.tenor !== null ? String(customer.tenor) : "",
        pos: customer.pos !== null ? String(Number(customer.pos)) : "",
        emi: String(Number(customer.emi)),
        totalAmountOverdue:
          customer.totalAmountOverdue !== null
            ? String(Number(customer.totalAmountOverdue))
            : "",
        emiAmountOverdue:
          customer.emiAmountOverdue !== null
            ? String(Number(customer.emiAmountOverdue))
            : "",
        lpp: String(Number(customer.lpp)),
        cbc: String(Number(customer.cbc)),
        lppBccDue:
          customer.lppBccDue !== null
            ? String(Number(customer.lppBccDue))
            : "",
        totalFinance:
          customer.totalFinance !== null
            ? String(Number(customer.totalFinance))
            : "",
        foreclosure: String(Number(customer.foreclosure)),
        lastPaymentAmount:
          customer.lastPaymentAmount !== null
            ? String(Number(customer.lastPaymentAmount))
            : "",
        lastPaymentDate: toInputDateValue(customer.lastPaymentDate),
        reference1Name: ref1?.name ?? "",
        reference1Mobile: ref1?.mobileNumber ?? "",
        reference2Name: ref2?.name ?? "",
        reference2Mobile: ref2?.mobileNumber ?? "",
      }}
    />
  );
}
