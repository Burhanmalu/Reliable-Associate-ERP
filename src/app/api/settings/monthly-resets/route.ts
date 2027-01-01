import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const logs = await prisma.monthlyResetLog.findMany({
    orderBy: { executedAt: "desc" },
    take: 24,
  });

  return NextResponse.json({
    resets: logs.map((l) => ({
      id: l.id,
      cycleKey: l.cycleKey,
      executedAt: l.executedAt.toISOString(),
      customersReset: l.customersReset,
      triggerSource: l.triggerSource,
      undoneAt: l.undoneAt?.toISOString() ?? null,
    })),
  });
}
