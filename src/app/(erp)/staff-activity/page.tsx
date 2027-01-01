import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getVerifiedSession } from "@/lib/auth";
import { getKolkataTodayIso } from "@/lib/staffActivity";
import { StaffActivityClient } from "@/components/StaffActivityClient";

export const dynamic = "force-dynamic";

export default async function StaffActivityPage() {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN") redirect("/customers");

  const users = await prisma.user.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, role: true },
  });

  return (
    <StaffActivityClient
      users={users}
      initialDate={getKolkataTodayIso()}
    />
  );
}
