import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";

const ALLOWED_MIME_TYPES = new Map<string, string>([
  ["image/jpeg", ".jpg"],
  ["image/jpg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export type UploadFolder = "customers" | "branding";

export function getUploadRoot(): string {
  const configured = process.env.UPLOAD_DIR;
  if (configured && configured.trim().length > 0) {
    return path.resolve(configured.trim());
  }
  return path.resolve(process.cwd(), "uploads");
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return "Only JPG, PNG, and WebP images are allowed.";
  }
  if (file.size === 0) {
    return "Selected file is empty.";
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return "Image size must be 5 MB or less.";
  }
  return null;
}

export async function saveUploadedImage(
  file: File,
  folder: UploadFolder
): Promise<string> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const ext = ALLOWED_MIME_TYPES.get(file.type) || ".jpg";
  const fileName = `${Date.now()}-${crypto.randomBytes(10).toString("hex")}${ext}`;
  const targetDir = path.join(getUploadRoot(), folder);
  await fs.mkdir(targetDir, { recursive: true });

  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(path.join(targetDir, fileName), buffer);

  return `/api/files/${folder}/${fileName}`;
}

export function resolveSafeUploadPath(segments: string[]): string | null {
  if (segments.length !== 2) return null;
  const [folder, fileName] = segments;
  if (folder !== "customers" && folder !== "branding") return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) return null;

  const root = getUploadRoot();
  const resolved = path.resolve(root, folder, fileName);
  if (!resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

export async function deleteUploadedFileByUrl(
  fileUrl: string | null | undefined
): Promise<void> {
  if (!fileUrl || !fileUrl.startsWith("/api/files/")) return;
  const rel = fileUrl.replace("/api/files/", "");
  const segments = rel.split("/").filter(Boolean);
  const fullPath = resolveSafeUploadPath(segments);
  if (!fullPath) return;
  try {
    await fs.unlink(fullPath);
  } catch {
    // Ignore missing file errors
  }
}

export function getContentTypeForFileName(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}
