import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { updateUserSchema } from "@/lib/validation";

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  assignedBranches: {
    orderBy: { branch: { branchName: "asc" as const } },
    select: {
      branch: {
        select: { id: true, branchName: true },
      },
    },
  },
  _count: {
    select: { assignedCustomers: true },
  },
};

function formatUserResponse(u: {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "STAFF";
  isActive: boolean;
  createdAt: Date;
  assignedBranches: Array<{ branch: { id: string; branchName: string } }>;
  _count: { assignedCustomers: number };
}) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
    assignedBranches: u.assignedBranches.map((ab) => ab.branch),
    assignedCustomerCount: u._count.assignedCustomers,
  };
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  try {
    const existingUser = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, isActive: true },
    });
    if (!existingUser) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid user data." },
        { status: 400 }
      );
    }

    if (id === auth.session.userId && parsed.data.isActive === false) {
      return NextResponse.json(
        { error: "You cannot deactivate your own account while signed in." },
        { status: 400 }
      );
    }

    if (id === auth.session.userId && parsed.data.role !== "ADMIN") {
      return NextResponse.json(
        { error: "You cannot remove your own ADMIN role while signed in." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const duplicate = await prisma.user.findFirst({
      where: { email, NOT: { id } },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "That email address is already registered." },
        { status: 409 }
      );
    }

    const branchIdsProvided = parsed.data.branchIds !== undefined;
    const uniqueBranchIds = branchIdsProvided
      ? Array.from(new Set(parsed.data.branchIds))
      : undefined;

    if (uniqueBranchIds && uniqueBranchIds.length > 0) {
      const validBranches = await prisma.branch.findMany({
        where: { id: { in: uniqueBranchIds } },
        select: { id: true },
      });
      if (validBranches.length !== uniqueBranchIds.length) {
        return NextResponse.json(
          { error: "One or more selected branches do not exist." },
          { status: 400 }
        );
      }
    }

    const updateData: {
      name: string;
      email: string;
      role: "ADMIN" | "STAFF";
      isActive?: boolean;
      passwordHash?: string;
    } = {
      name: parsed.data.name,
      email,
      role: parsed.data.role,
    };

    if (parsed.data.isActive !== undefined) {
      updateData.isActive = parsed.data.isActive;
    }

    if (parsed.data.password && parsed.data.password.trim().length > 0) {
      updateData.passwordHash = await bcrypt.hash(parsed.data.password, 12);
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: updateData,
      });

      if (uniqueBranchIds !== undefined) {
        await tx.userBranch.deleteMany({
          where: { userId: id },
        });
        if (uniqueBranchIds.length > 0) {
          await tx.userBranch.createMany({
            data: uniqueBranchIds.map((branchId) => ({
              userId: id,
              branchId,
            })),
            skipDuplicates: true,
          });
        }
      }

      let reassignedCount = 0;
      if (
        parsed.data.reassignCustomers &&
        parsed.data.role === "STAFF" &&
        uniqueBranchIds &&
        uniqueBranchIds.length > 0
      ) {
        const updateRes = await tx.customer.updateMany({
          where: { branchId: { in: uniqueBranchIds } },
          data: { assignedToUserId: id },
        });
        reassignedCount = updateRes.count;
      }

      const fullUser = await tx.user.findUniqueOrThrow({
        where: { id },
        select: userSelect,
      });

      return { fullUser, reassignedCount };
    });

    return NextResponse.json({
      user: formatUserResponse(result.fullUser),
      reassignedCount: result.reassignedCount,
    });
  } catch (err) {
    console.error("Update user error:", err);
    return NextResponse.json(
      { error: "Failed to update user." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (id === auth.session.userId) {
    return NextResponse.json(
      { error: "You cannot delete your own account while signed in." },
      { status: 400 }
    );
  }

  try {
    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Delete user error:", err);
    return NextResponse.json(
      { error: "Failed to delete user." },
      { status: 500 }
    );
  }
}
