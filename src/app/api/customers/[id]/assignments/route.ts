import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

const assignSchema = z.object({
  userIds: z.array(z.string().trim().min(1)).max(100),
});

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: customerId } = await context.params;
  try {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true },
    });
    if (!customer) {
      return NextResponse.json(
        { error: "Customer not found." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const parsed = assignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid user IDs." },
        { status: 400 }
      );
    }

    const uniqueUserIds = Array.from(new Set(parsed.data.userIds));
    if (uniqueUserIds.length > 0) {
      const validUsers = await prisma.user.findMany({
        where: { id: { in: uniqueUserIds } },
        select: { id: true },
      });
      if (validUsers.length !== uniqueUserIds.length) {
        return NextResponse.json(
          { error: "One or more selected users do not exist." },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.customerAssignment.deleteMany({
        where: {
          customerId,
          ...(uniqueUserIds.length > 0
            ? { userId: { notIn: uniqueUserIds } }
            : {}),
        },
      });

      if (uniqueUserIds.length > 0) {
        await tx.customerAssignment.createMany({
          data: uniqueUserIds.map((userId) => ({
            customerId,
            userId,
            assignedBy: auth.session.userId,
          })),
          skipDuplicates: true,
        });
      }

      // Keep legacy single FK synced with first assigned user (or null) for backward compatibility
      await tx.customer.update({
        where: { id: customerId },
        data: { assignedToUserId: uniqueUserIds[0] ?? null },
      });

      return tx.customerAssignment.findMany({
        where: { customerId },
        orderBy: { user: { name: "asc" } },
        select: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
      });
    });

    return NextResponse.json({
      customerId,
      assignments: updated.map((a) => a.user),
    });
  } catch (err) {
    console.error(
      "Update customer assignments error:",
      err instanceof Error ? err.name : "Unknown"
    );
    return NextResponse.json(
      { error: "Failed to update customer assignments." },
      { status: 500 }
    );
  }
}
