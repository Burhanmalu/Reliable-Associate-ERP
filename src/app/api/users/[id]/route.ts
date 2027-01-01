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
  photoUrl: true,
  mobileNumber: true,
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
  photoUrl: string | null;
  mobileNumber: string | null;
  createdAt: Date;
  _count: { customerAssignments: number };
}) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    photoUrl: u.photoUrl,
    mobileNumber: u.mobileNumber,
    createdAt: u.createdAt,
    assignedCustomerCount: u._count.customerAssignments,
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      photoUrl: true,
      mobileNumber: true,
      alternateMobileNumber: true,
      address: true,
      city: true,
      state: true,
      pinCode: true,
      dateOfBirth: true,
      gender: true,
      emergencyContactName: true,
      emergencyContactNumber: true,
      createdAt: true,
      customerAssignments: {
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          customer: {
            select: {
              id: true,
              loanNumber: true,
              customerName: true,
              colourStatus: true,
              branch: { select: { branchName: true } },
            },
          },
        },
      },
      _count: {
        select: { customerAssignments: true },
      },
    },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  return NextResponse.json({
    profile: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      photoUrl: user.photoUrl,
      mobileNumber: user.mobileNumber,
      alternateMobileNumber: user.alternateMobileNumber,
      address: user.address,
      city: user.city,
      state: user.state,
      pinCode: user.pinCode,
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
      gender: user.gender,
      emergencyContactName: user.emergencyContactName,
      emergencyContactNumber: user.emergencyContactNumber,
      createdAt: user.createdAt.toISOString(),
      assignedCustomerCount: user._count.customerAssignments,
      assignedCustomers: user.customerAssignments.map((a) => ({
        id: a.customer.id,
        loanNumber: a.customer.loanNumber,
        customerName: a.customer.customerName,
        branchName: a.customer.branch.branchName,
        colourStatus: a.customer.colourStatus,
      })),
    },
  });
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
