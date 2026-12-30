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

    const uniqueBranchIds = Array.from(new Set(parsed.data.branchIds || []));
    if (uniqueBranchIds.length > 0) {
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

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);

    const result = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: parsed.data.name,
          email,
          passwordHash,
          role: parsed.data.role,
          isActive: true,
          assignedBranches:
            uniqueBranchIds.length > 0
              ? {
                  create: uniqueBranchIds.map((branchId) => ({ branchId })),
                }
              : undefined,
        },
        select: { id: true },
      });

      let reassignedCount = 0;
      if (parsed.data.role === "STAFF" && uniqueBranchIds.length > 0) {
        const updateRes = await tx.customer.updateMany({
          where: { branchId: { in: uniqueBranchIds } },
          data: { assignedToUserId: created.id },
        });
        reassignedCount = updateRes.count;
      }

      const fullUser = await tx.user.findUniqueOrThrow({
        where: { id: created.id },
        select: userSelect,
      });

      return { fullUser, reassignedCount };
    });

    return NextResponse.json(
      {
        user: formatUserResponse(result.fullUser),
        reassignedCount: result.reassignedCount,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create user error:", err);
    return NextResponse.json(
      { error: "Failed to create user." },
      { status: 500 }
    );
  }
}
