import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { branchSchema } from "@/lib/validation";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const isStaff = auth.session.role === "STAFF";
  const branches = await prisma.branch.findMany({
    where: isStaff
      ? {
          customers: {
            some: {
              assignments: { some: { userId: auth.session.userId } },
            },
          },
        }
      : undefined,
    orderBy: { branchName: "asc" },
    include: {
      _count: {
        select: {
          customers: isStaff
            ? {
                where: {
                  assignments: { some: { userId: auth.session.userId } },
                },
              }
            : true,
        },
      },
    },
  });

  return NextResponse.json({
    branches: branches.map((b) => ({
      id: b.id,
      branchName: b.branchName,
      createdAt: b.createdAt,
      customerCount: b._count.customers,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = branchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid branch name." },
        { status: 400 }
      );
    }

    const branchName = parsed.data.branchName.trim();
    const existing = await prisma.branch.findFirst({
      where: {
        branchName: { equals: branchName, mode: "insensitive" },
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "A branch with this name already exists." },
        { status: 409 }
      );
    }

    const branch = await prisma.branch.create({
      data: { branchName },
    });

    return NextResponse.json(
      {
        branch: {
          id: branch.id,
          branchName: branch.branchName,
          createdAt: branch.createdAt,
          customerCount: 0,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create branch error:", err);
    return NextResponse.json(
      { error: "Failed to create branch." },
      { status: 500 }
    );
  }
}
