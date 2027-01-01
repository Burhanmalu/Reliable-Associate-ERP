import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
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

  const [folder, fileName] = segments;

  // Validate safe path first to prevent path traversal
  const fullPath = resolveSafeUploadPath(segments);
  if (!fullPath) {
    return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
  }

  // Branding logo is allowed on the login screen; customer photos require auth + ownership
  if (folder !== "branding") {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    if (folder === "customers") {
      const photoUrl = `/api/files/customers/${fileName}`;
      const customer = await prisma.customer.findFirst({
        where: { photoUrl },
        select: { id: true, assignments: { select: { userId: true } } },
      });

      if (!customer) {
        return NextResponse.json(
          { error: "Customer photo not found." },
          { status: 404 }
        );
      }

      if (
        auth.session.role === "STAFF" &&
        !customer.assignments.some((a) => a.userId === auth.session.userId)
      ) {
        return NextResponse.json(
          { error: "Forbidden: You do not have access to this customer photo." },
          { status: 403 }
        );
      }
    } else if (folder === "profiles") {
      const photoUrl = `/api/files/profiles/${fileName}`;
      const profileOwner = await prisma.user.findFirst({
        where: { photoUrl },
        select: { id: true },
      });
      if (!profileOwner) {
        return NextResponse.json(
          { error: "Profile photo not found." },
          { status: 404 }
        );
      }
      if (
        auth.session.role !== "ADMIN" &&
        profileOwner.id !== auth.session.userId
      ) {
        return NextResponse.json(
          { error: "Forbidden: You do not have access to this profile photo." },
          { status: 403 }
        );
      }
    }
  }

  try {
    const fileBuffer = await fs.readFile(fullPath);
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": getContentTypeForFileName(fileName),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
