import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getVerifiedSession } from "@/lib/auth";
import { SettingsClient } from "@/components/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");

  const [companySetting, branches, users, resetLogs, me] = await Promise.all([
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
            customers: {
              some: {
                assignments: { some: { userId: session.userId } },
              },
            },
          },
          orderBy: { branchName: "asc" },
          include: {
            _count: {
              select: {
                customers: {
                  where: {
                    assignments: { some: { userId: session.userId } },
                  },
                },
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
            photoUrl: true,
            mobileNumber: true,
            createdAt: true,
            _count: {
              select: { customerAssignments: true },
            },
          },
        })
      : Promise.resolve([]),
    session.role === "ADMIN"
      ? prisma.monthlyResetLog.findMany({
          orderBy: { executedAt: "desc" },
          take: 12,
        })
      : Promise.resolve([]),
    prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        photoUrl: true,
        mobileNumber: true,
        alternateMobileNumber: true,
        address: true,
        city: true,
        state: true,
        pinCode: true,
        dateOfBirth: true,
        gender: true,
        emergencyContactName: true,
        emergencyContactNumber: true,
      },
    }),
  ]);

  return (
    <SettingsClient
      currentUser={{
        id: session.userId,
        name: session.name,
        email: session.email,
        role: session.role,
        photoUrl: me?.photoUrl ?? null,
        mobileNumber: me?.mobileNumber ?? "",
        alternateMobileNumber: me?.alternateMobileNumber ?? "",
        address: me?.address ?? "",
        city: me?.city ?? "",
        state: me?.state ?? "",
        pinCode: me?.pinCode ?? "",
        dateOfBirth: me?.dateOfBirth
          ? me.dateOfBirth.toISOString().slice(0, 10)
          : "",
        gender: me?.gender ?? "",
        emergencyContactName: me?.emergencyContactName ?? "",
        emergencyContactNumber: me?.emergencyContactNumber ?? "",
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
        photoUrl: u.photoUrl,
        mobileNumber: u.mobileNumber,
        createdAt: u.createdAt.toISOString(),
        assignedCustomerCount: u._count.customerAssignments,
      }))}
      initialMonthlyResets={resetLogs.map((l) => ({
        id: l.id,
        cycleKey: l.cycleKey,
        executedAt: l.executedAt.toISOString(),
        customersReset: l.customersReset,
        triggerSource: l.triggerSource,
        undoneAt: l.undoneAt?.toISOString() ?? null,
      }))}
    />
  );
}
