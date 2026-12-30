import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import { getSession } from "@/lib/auth";
import {
  getContentTypeForFileName,
  resolveSafeUploadPath,
} from "@/lib/storage";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  if (!segments || segments.length !== 2) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Branding logo is allowed on login screen; customer photos require auth
  if (segments[0] !== "branding") {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const fullPath = resolveSafeUploadPath(segments);
  if (!fullPath) {
    return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
  }

  try {
    const fileBuffer = await fs.readFile(fullPath);
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": getContentTypeForFileName(segments[1]),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
