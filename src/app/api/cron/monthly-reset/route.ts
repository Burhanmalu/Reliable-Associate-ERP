import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { runMonthlyGreenToWhiteReset } from "@/lib/customerStatus";

export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(req: NextRequest): boolean {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret || configuredSecret.length < 16) {
    return false;
  }
  const authHeader = req.headers.get("authorization") || "";
  const expected = `Bearer ${configuredSecret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handleReset(req: NextRequest) {
  if (!process.env.CRON_SECRET || process.env.CRON_SECRET.trim().length < 16) {
    return NextResponse.json(
      { error: "Monthly reset secret is not configured on the server." },
      { status: 503 }
    );
  }

  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const force = req.nextUrl.searchParams.get("force") === "true";
    const result = await runMonthlyGreenToWhiteReset({
      triggerSource: force ? "manual" : "cron",
      forceIgnoreDayCheck: force,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error(
      "Monthly reset error:",
      err instanceof Error ? err.name : "Unknown"
    );
    return NextResponse.json(
      { error: "Failed to execute monthly status reset." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleReset(req);
}

export async function POST(req: NextRequest) {
  return handleReset(req);
}
