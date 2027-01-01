import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

const markReadSchema = z.object({
  ids: z.array(z.string().trim().min(1)).max(500).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = markReadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const ids = parsed.data.ids;
    const res = await prisma.staffActivity.updateMany({
      where:
        ids && ids.length > 0
          ? { id: { in: ids }, isRead: false }
          : { isRead: false },
      data: { isRead: true },
    });

    const unreadCount = await prisma.staffActivity.count({
      where: { isRead: false },
    });

    return NextResponse.json({ updated: res.count, unreadCount });
  } catch (err) {
    console.error(
      "Mark activity read error:",
      err instanceof Error ? err.name : "Unknown"
    );
    return NextResponse.json(
      { error: "Failed to mark activities as read." },
      { status: 500 }
    );
  }
}
