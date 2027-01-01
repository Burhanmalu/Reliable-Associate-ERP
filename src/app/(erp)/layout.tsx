import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";
import { DEFAULT_LOGO_URL, resolveLogoUrl } from "@/lib/branding";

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
    logoUrl: DEFAULT_LOGO_URL,
  };

  let unreadActivityCount = 0;

  try {
    const [row, unread] = await Promise.all([
      prisma.companySetting.findUnique({
        where: { id: "default" },
        select: { companyName: true, logoUrl: true },
      }),
      session.role === "ADMIN"
        ? prisma.staffActivity.count({ where: { isRead: false } })
        : Promise.resolve(0),
    ]);
    if (row) {
      company = {
        companyName: row.companyName,
        logoUrl: resolveLogoUrl(row.logoUrl),
      };
    }
    unreadActivityCount = unread;
  } catch {
    // Keep default branding if DB isn't reachable yet
  }

  return (
    <AppShell
      user={{
        name: session.name,
        email: session.email,
        role: session.role,
        photoUrl: session.photoUrl ?? null,
      }}
      company={company}
      unreadActivityCount={unreadActivityCount}
    >
      {children}
    </AppShell>
  );
}
