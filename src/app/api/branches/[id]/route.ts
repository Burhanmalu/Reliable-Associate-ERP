import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { branchSchema } from "@/lib/validation";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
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
    const duplicate = await prisma.branch.findFirst({
      where: {
        branchName: { equals: branchName, mode: "insensitive" },
        NOT: { id },
      },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "Another branch with this name already exists." },
        { status: 409 }
      );
    }

    const updated = await prisma.branch.update({
      where: { id },
      data: { branchName },
      include: { _count: { select: { customers: true } } },
    });

    return NextResponse.json({
      branch: {
        id: updated.id,
        branchName: updated.branchName,
        createdAt: updated.createdAt,
        customerCount: updated._count.customers,
      },
    });
  } catch (err) {
    console.error("Update branch error:", err);
    return NextResponse.json(
      { error: "Failed to update branch." },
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
  try {
    const branch = await prisma.branch.findUnique({
      where: { id },
      include: { _count: { select: { customers: true } } },
    });

    if (!branch) {
      return NextResponse.json({ error: "Branch not found." }, { status: 404 });
    }

    if (branch._count.customers > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete "${branch.branchName}" because ${branch._count.customers} customer(s) are assigned to it.`,
        },
        { status: 409 }
      );
    }

    await prisma.branch.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Delete branch error:", err);
    return NextResponse.json(
      { error: "Failed to delete branch." },
      { status: 500 }
    );
  }
}
