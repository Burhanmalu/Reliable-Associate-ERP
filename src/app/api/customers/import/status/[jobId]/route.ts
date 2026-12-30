import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getImportJob } from "@/lib/importJobStore";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { jobId } = await context.params;
  const job = await getImportJob(jobId);
  if (!job) {
    return NextResponse.json(
      { error: "Import job not found or expired." },
      { status: 404 }
    );
  }

  if (job.ownerUserId !== auth.session.userId && auth.session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const afterRaw = req.nextUrl.searchParams.get("afterErrorCount");
  if (afterRaw !== null) {
    const after = Math.max(0, Number.parseInt(afterRaw, 10) || 0);
    const newErrors = job.errors.slice(after);
    return NextResponse.json({
      job: {
        ...job,
        errors: undefined,
        newErrors,
        totalErrorCount: job.errors.length,
        errorOffset: after,
      },
    });
  }

  return NextResponse.json({
    job: {
      ...job,
      totalErrorCount: job.errors.length,
      errorOffset: 0,
    },
  });
}
