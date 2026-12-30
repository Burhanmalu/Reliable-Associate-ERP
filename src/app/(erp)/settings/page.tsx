import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getVerifiedSession } from "@/lib/auth";
import { SettingsClient } from "@/components/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");

  const [companySetting, branches, users] = await Promise.all([
    prisma.companySetting.upsert({
      where: { id: "default" },
      update: {},
      create: {
        id: "default",
        companyName: "RELIABLE ASSOCIATE",
        excelDuplicatePolicy: "SKIP",
        excelDateFormat: "DD/MM/YYYY",
      },
    }),
    session.role === "ADMIN"
      ? prisma.branch.findMany({
          orderBy: { branchName: "asc" },
          include: { _count: { select: { customers: true } } },
        })
      : prisma.branch.findMany({
          where: {
            OR: [
              { assignedUsers: { some: { userId: session.userId } } },
              { customers: { some: { assignedToUserId: session.userId } } },
            ],
          },
          orderBy: { branchName: "asc" },
          include: {
            _count: {
              select: {
                customers: { where: { assignedToUserId: session.userId } },
              },
            },
          },
        }),
    session.role === "ADMIN"
      ? prisma.user.findMany({
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
            createdAt: true,
            assignedBranches: {
              orderBy: { branch: { branchName: "asc" } },
              select: {
                branch: { select: { id: true, branchName: true } },
              },
            },
            _count: {
              select: { assignedCustomers: true },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  return (
    <SettingsClient
      currentUser={{
        id: session.userId,
        name: session.name,
        email: session.email,
        role: session.role,
      }}
      initialCompany={{
        companyName: companySetting.companyName,
        logoUrl: companySetting.logoUrl,
        excelDuplicatePolicy: companySetting.excelDuplicatePolicy,
        excelDateFormat: companySetting.excelDateFormat as
          | "DD/MM/YYYY"
          | "YYYY-MM-DD"
          | "MM/DD/YYYY",
      }}
      initialBranches={branches.map((b) => ({
        id: b.id,
        branchName: b.branchName,
        customerCount: b._count.customers,
      }))}
      initialUsers={users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt.toISOString(),
        assignedBranches: u.assignedBranches.map((ab) => ab.branch),
        assignedCustomerCount: u._count.assignedCustomers,
      }))}
    />
  );
}
