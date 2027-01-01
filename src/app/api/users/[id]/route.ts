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
  _count: {
    select: { customerAssignments: true },
  },
};

function formatUserResponse(u: {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "STAFF";
  isActive: boolean;
  createdAt: Date;
  _count: { customerAssignments: number };
}) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
    assignedCustomerCount: u._count.customerAssignments,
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

    // Never automatically assign or reassign customers when updating user details.
    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
      select: userSelect,
    });

    return NextResponse.json({ user: formatUserResponse(updated) });
  } catch (err) {
    console.error("Update user error:", err instanceof Error ? err.name : "Unknown");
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
    console.error("Delete user error:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json(
      { error: "Failed to delete user." },
      { status: 500 }
    );
  }
}
