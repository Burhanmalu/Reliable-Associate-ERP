import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { companySettingsSchema } from "@/lib/validation";
import { deleteUploadedFileByUrl } from "@/lib/storage";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const settings = await prisma.companySetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      companyName: "RELIABLE ASSOCIATE",
      excelDuplicatePolicy: "SKIP",
      excelDateFormat: "DD/MM/YYYY",
    },
  });

  return NextResponse.json({ settings });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = companySettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings." },
        { status: 400 }
      );
    }

    const existing = await prisma.companySetting.findUnique({
      where: { id: "default" },
    });

    const newLogoUrl =
      parsed.data.logoUrl === undefined
        ? existing?.logoUrl ?? null
        : parsed.data.logoUrl || null;

    const settings = await prisma.companySetting.upsert({
      where: { id: "default" },
      update: {
        companyName: parsed.data.companyName,
        logoUrl: newLogoUrl,
        excelDuplicatePolicy: parsed.data.excelDuplicatePolicy,
        excelDateFormat: parsed.data.excelDateFormat,
      },
      create: {
        id: "default",
        companyName: parsed.data.companyName,
        logoUrl: newLogoUrl,
        excelDuplicatePolicy: parsed.data.excelDuplicatePolicy,
        excelDateFormat: parsed.data.excelDateFormat,
      },
    });

    if (existing?.logoUrl && existing.logoUrl !== newLogoUrl) {
      await deleteUploadedFileByUrl(existing.logoUrl);
    }

    return NextResponse.json({ settings });
  } catch (err) {
    console.error("Update settings error:", err);
    return NextResponse.json(
      { error: "Failed to save company settings." },
      { status: 500 }
    );
  }
}
