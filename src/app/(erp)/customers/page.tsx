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
    ? { assignments: { some: { userId: session.userId } } }
    : {};

  const [branches, users, setting, distinctHubBranches] = await Promise.all([
    isStaff
      ? prisma.branch.findMany({
          where: {
            customers: {
              some: {
                assignments: { some: { userId: session.userId } },
              },
            },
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
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, email: true, role: true },
        }),
    prisma.companySetting.findUnique({
      where: { id: "default" },
      select: { excelDuplicatePolicy: true, excelDateFormat: true },
    }),
    prisma.customer.findMany({
      where: { ...staffCustomerWhere, hub: { not: null } },
      distinct: ["hub", "branchId"],
      select: { hub: true, branchId: true },
      orderBy: { hub: "asc" },
    }),
  ]);

  const hubBranchMap: Record<string, string[]> = {};
  for (const row of distinctHubBranches) {
    const h = row.hub?.trim() || "";
    if (!h) continue;
    if (!hubBranchMap[h]) {
      hubBranchMap[h] = [];
    }
    if (!hubBranchMap[h].includes(row.branchId)) {
      hubBranchMap[h].push(row.branchId);
    }
  }

  const hubs = Object.keys(hubBranchMap).sort((a, b) => a.localeCompare(b));

  return (
    <CustomerListClient
      branches={branches}
      hubs={hubs}
      hubBranchMap={hubBranchMap}
      users={users}
      userRole={session.role}
      defaultDuplicatePolicy={setting?.excelDuplicatePolicy || "SKIP"}
      dateFormat={setting?.excelDateFormat || "DD/MM/YYYY"}
    />
  );
}
