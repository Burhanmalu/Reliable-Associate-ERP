import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { createUserSchema } from "@/lib/validation";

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

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: userSelect,
  });

  return NextResponse.json({
    users: users.map(formatUserResponse),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid user details." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "A user with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);

    // Creating a user ONLY creates the user account.
    // No customers are ever assigned automatically.
    const created = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email,
        passwordHash,
        role: parsed.data.role,
        isActive: true,
      },
      select: userSelect,
    });

    return NextResponse.json(
      { user: formatUserResponse(created) },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create user error:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json(
      { error: "Failed to create user." },
      { status: 500 }
    );
  }
}
