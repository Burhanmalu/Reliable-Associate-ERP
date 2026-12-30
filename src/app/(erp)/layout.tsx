import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function ErpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getVerifiedSession();
  if (!session) {
    redirect("/login");
  }

  let company = {
    companyName: "RELIABLE ASSOCIATE",
    logoUrl: null as string | null,
  };

  try {
    const row = await prisma.companySetting.findUnique({
      where: { id: "default" },
      select: { companyName: true, logoUrl: true },
    });
    if (row) {
      company = row;
    }
  } catch {
    // Keep default branding if DB isn't reachable yet
  }

  return (
    <AppShell
      user={{
        name: session.name,
        email: session.email,
        role: session.role,
      }}
      company={company}
    >
      {children}
    </AppShell>
  );
}
