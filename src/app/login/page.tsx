import { ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { DEFAULT_LOGO_URL, resolveLogoUrl } from "@/lib/branding";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  let companyName = "RELIABLE ASSOCIATE";
  let logoUrl: string = DEFAULT_LOGO_URL;

  try {
    const setting = await prisma.companySetting.findUnique({
      where: { id: "default" },
      select: { companyName: true, logoUrl: true },
    });
    if (setting) {
      companyName = setting.companyName;
      logoUrl = resolveLogoUrl(setting.logoUrl);
    }
  } catch {
    // Database may not be connected yet; use default branding
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream p-4">
      <div className="w-full max-w-md rounded-2xl border border-border-warm bg-surface p-8 shadow-sm">
        <div className="mb-7 flex flex-col items-center text-center">
          <img
            src={logoUrl}
            alt={companyName}
            className="mb-4 h-20 w-20 rounded-xl border border-border-warm bg-white object-contain p-1 shadow-xs"
          />
          <h1 className="text-xl font-bold tracking-wide text-brown uppercase">
            {companyName}
          </h1>
          <p className="mt-1 text-sm text-brown-muted">
            Loan Write-off &amp; Recovery ERP
          </p>
        </div>

        <LoginForm />

        <div className="mt-6 flex items-center justify-center gap-1.5 border-t border-border-warm pt-5 text-xs text-brown-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-olive" />
          <span>Authorized personnel only</span>
        </div>
      </div>
    </div>
  );
}
