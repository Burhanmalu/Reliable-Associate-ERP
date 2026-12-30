import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getVerifiedSession } from "@/lib/auth";
import { CustomerForm } from "@/components/CustomerForm";

export const dynamic = "force-dynamic";

export default async function NewCustomerPage() {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");

  const isStaff = session.role === "STAFF";
  const [branches, users] = await Promise.all([
    isStaff
      ? prisma.branch.findMany({
          where: {
            assignedUsers: { some: { userId: session.userId } },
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
  ]);

  return (
    <CustomerForm
      mode="create"
      userRole={session.role}
      assignedToLabel={
        isStaff ? `${session.name} (${session.email})` : undefined
      }
      branches={branches}
      users={users}
    />
  );
}
