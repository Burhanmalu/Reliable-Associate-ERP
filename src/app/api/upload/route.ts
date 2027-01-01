import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { saveUploadedImage, UploadFolder } from "@/lib/storage";

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const folderRaw = formData.get("folder");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select an image file to upload." },
        { status: 400 }
      );
    }

    const folder: UploadFolder =
      folderRaw === "branding"
        ? "branding"
        : folderRaw === "profiles"
        ? "profiles"
        : "customers";

    if (folder === "branding" && auth.session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only administrators can update the company logo." },
        { status: 403 }
      );
    }

    const url = await saveUploadedImage(file, folder);
    return NextResponse.json({ url }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to upload image.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
