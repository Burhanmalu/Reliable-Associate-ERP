import { prisma } from "@/lib/prisma";
import { getVerifiedSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CustomerListClient } from "@/components/CustomerListClient";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");

  const isStaff = session.role === "STAFF";
  const staffCustomerWhere = isStaff
    ? { assignedToUserId: session.userId }
    : {};

  const [branches, users, setting, distinctHubs, distinctCompanies] =
    await Promise.all([
      isStaff
        ? prisma.branch.findMany({
            where: {
              OR: [
                { assignedUsers: { some: { userId: session.userId } } },
                { customers: { some: { assignedToUserId: session.userId } } },
              ],
            },
            orderBy: { branchName: "asc" },
            select: { id: true, branchName: true },
          })
        : prisma.branch.findMany({
            orderBy: { branchName: "asc" },
            select: { id: true, branchName: true },
          }),
      isStaff
        ? Promise.resolve([])
        : prisma.user.findMany({
            orderBy: { name: "asc" },
            select: { id: true, name: true, email: true },
          }),
      prisma.companySetting.findUnique({
        where: { id: "default" },
        select: { excelDuplicatePolicy: true, excelDateFormat: true },
      }),
      prisma.customer.findMany({
        where: { ...staffCustomerWhere, hub: { not: null } },
        distinct: ["hub"],
        select: { hub: true },
        orderBy: { hub: "asc" },
      }),
      prisma.customer.findMany({
        where: { ...staffCustomerWhere, companyName: { not: null } },
        distinct: ["companyName"],
        select: { companyName: true },
        orderBy: { companyName: "asc" },
      }),
    ]);

  const hubs = distinctHubs
    .map((h) => h.hub)
    .filter((h): h is string => Boolean(h && h.trim()));
  const companies = distinctCompanies
    .map((c) => c.companyName)
    .filter((c): c is string => Boolean(c && c.trim()));

  return (
    <CustomerListClient
      branches={branches}
      users={users}
      hubs={hubs}
      companies={companies}
      userRole={session.role}
      defaultDuplicatePolicy={setting?.excelDuplicatePolicy || "SKIP"}
      dateFormat={setting?.excelDateFormat || "DD/MM/YYYY"}
    />
  );
}
