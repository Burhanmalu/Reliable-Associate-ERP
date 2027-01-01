import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { recordStaffActivity } from "@/lib/staffActivity";

const bulkAssignSchema = z.object({
  customerIds: z.array(z.string().trim().min(1)).min(1).max(500),
  userIds: z.array(z.string().trim().min(1)).max(100),
  mode: z.enum(["add", "replace", "remove"]).default("add"),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = bulkAssignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid bulk assignment payload." },
        { status: 400 }
      );
    }

    const customerIds = Array.from(new Set(parsed.data.customerIds));
    const userIds = Array.from(new Set(parsed.data.userIds));
    const { mode } = parsed.data;

    if ((mode === "add" || mode === "remove") && userIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one user." },
        { status: 400 }
      );
    }

    if (userIds.length > 0) {
      const validUsers = await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true },
      });
      if (validUsers.length !== userIds.length) {
        return NextResponse.json(
          { error: "One or more selected users do not exist." },
          { status: 400 }
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      if (mode === "replace") {
        await tx.customerAssignment.deleteMany({
          where: { customerId: { in: customerIds } },
        });
        if (userIds.length > 0) {
          const rows = customerIds.flatMap((customerId) =>
            userIds.map((userId) => ({
              customerId,
              userId,
              assignedBy: auth.session.userId,
            }))
          );
          await tx.customerAssignment.createMany({
            data: rows,
            skipDuplicates: true,
          });
        }
      } else if (mode === "add") {
        const rows = customerIds.flatMap((customerId) =>
          userIds.map((userId) => ({
            customerId,
            userId,
            assignedBy: auth.session.userId,
          }))
        );
        await tx.customerAssignment.createMany({
          data: rows,
          skipDuplicates: true,
        });
      } else if (mode === "remove") {
        await tx.customerAssignment.deleteMany({
          where: {
            customerId: { in: customerIds },
            userId: { in: userIds },
          },
        });
      }

      await recordStaffActivity(
        {
          staffUserId: auth.session.userId,
          staffName: auth.session.name,
          activityType: "ASSIGNMENT_UPDATED",
          description: `Bulk assignment (${mode}) applied to ${customerIds.length} customer(s)`,
          newValue: `${userIds.length} user(s)`,
          source: "MANUAL",
        },
        tx
      );
    });

    return NextResponse.json({
      success: true,
      updatedCustomers: customerIds.length,
    });
  } catch (err) {
    console.error(
      "Bulk assign error:",
      err instanceof Error ? err.name : "Unknown"
    );
    return NextResponse.json(
      { error: "Failed to apply bulk customer assignments." },
      { status: 500 }
    );
  }
}
