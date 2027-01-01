import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { feedbackSchema } from "@/lib/validation";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const customer = await prisma.customer.findUnique({
    where: { id },
    select: { id: true, assignments: { select: { userId: true } } },
  });
  if (!customer) {
    return NextResponse.json({ error: "Customer not found." }, { status: 404 });
  }
  if (
    auth.session.role === "STAFF" &&
    !customer.assignments.some((a) => a.userId === auth.session.userId)
  ) {
    return NextResponse.json(
      { error: "Forbidden: You do not have access to this customer." },
      { status: 403 }
    );
  }

  const feedbacks = await prisma.feedback.findMany({
    where: { customerId: id },
    orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ feedbacks });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  try {
    const customer = await prisma.customer.findUnique({
      where: { id },
      select: { id: true, assignments: { select: { userId: true } } },
    });
    if (!customer) {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }
    if (
      auth.session.role === "STAFF" &&
      !customer.assignments.some((a) => a.userId === auth.session.userId)
    ) {
      return NextResponse.json(
        { error: "Forbidden: You do not have access to this customer." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid feedback." },
        { status: 400 }
      );
    }

    const entry = await prisma.feedback.create({
      data: {
        customerId: id,
        feedback: parsed.data.feedback,
        feedbackDate: new Date(parsed.data.feedbackDate),
      },
    });

    return NextResponse.json({ feedback: entry }, { status: 201 });
  } catch (err) {
    console.error("Add feedback error:", err);
    return NextResponse.json(
      { error: "Failed to add feedback entry." },
      { status: 500 }
    );
  }
}
