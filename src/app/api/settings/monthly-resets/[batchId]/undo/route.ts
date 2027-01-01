import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { undoMonthlyResetBatch } from "@/lib/customerStatus";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ batchId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { batchId } = await context.params;
  try {
    const result = await undoMonthlyResetBatch({
      batchId,
      adminId: auth.session.userId,
      adminName: auth.session.name,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("NOT_FOUND:")) {
      return NextResponse.json(
        { error: msg.replace("NOT_FOUND: ", "") },
        { status: 404 }
      );
    }
    if (msg.startsWith("ALREADY_UNDONE:")) {
      return NextResponse.json(
        { error: msg.replace("ALREADY_UNDONE: ", "") },
        { status: 409 }
      );
    }
    console.error("Undo monthly reset error:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json(
      { error: "Failed to undo monthly reset batch." },
      { status: 500 }
    );
  }
}
