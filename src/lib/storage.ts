import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_IMAGE_DIMENSION = 4096; // 4096 x 4096 px max

export type UploadFolder = "customers" | "branding" | "profiles";

export interface DetectedImageInfo {
  format: "jpeg" | "png" | "webp";
  ext: ".jpg" | ".png" | ".webp";
  mime: "image/jpeg" | "image/png" | "image/webp";
  width: number | null;
  height: number | null;
}

export function getUploadRoot(): string {
  const configured = process.env.UPLOAD_DIR;
  if (configured && configured.trim().length > 0) {
    return path.resolve(configured.trim());
  }
  return path.resolve(process.cwd(), "uploads");
}

function parsePngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  // IHDR chunk starts at byte 12 ("IHDR")
  if (buf.toString("ascii", 12, 16) !== "IHDR") return null;
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function parseJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buf[offset + 1];
    // Standalone markers
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segmentLen = buf.readUInt16BE(offset + 2);
    if (segmentLen < 2) break;

    // SOF0..SOF3 contain frame dimensions
    if (marker >= 0xc0 && marker <= 0xc3) {
      if (offset + 9 <= buf.length) {
        return {
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7),
        };
      }
      return null;
    }
    offset += 2 + segmentLen;
  }
  return null;
}

function parseWebpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  const chunkType = buf.toString("ascii", 12, 16);
  if (chunkType === "VP8X" && buf.length >= 30) {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width, height };
  }
  if (chunkType === "VP8 " && buf.length >= 30) {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunkType === "VP8L" && buf.length >= 25) {
    const b1 = buf[21];
    const b2 = buf[22];
    const b3 = buf[23];
    const b4 = buf[24];
    const width = 1 + (((b2 & 0x3f) << 8) | b1);
    const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
    return { width, height };
  }
  return null;
}

/**
 * Verifies real binary magic bytes (never trusts browser-supplied MIME type).
 * Supports JPEG, PNG, and WebP only. Rejects renamed executables, SVG, HTML, etc.
 */
export function detectImageSignature(buffer: Buffer): DetectedImageInfo | null {
  if (!buffer || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    const dims = parsePngDimensions(buffer);
    return {
      format: "png",
      ext: ".png",
      mime: "image/png",
      width: dims?.width ?? null,
      height: dims?.height ?? null,
    };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    const dims = parseJpegDimensions(buffer);
    return {
      format: "jpeg",
      ext: ".jpg",
      mime: "image/jpeg",
      width: dims?.width ?? null,
      height: dims?.height ?? null,
    };
  }

  // WebP: "RIFF" <4 bytes> "WEBP"
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    const dims = parseWebpDimensions(buffer);
    return {
      format: "webp",
      ext: ".webp",
      mime: "image/webp",
      width: dims?.width ?? null,
      height: dims?.height ?? null,
    };
  }

  return null;
}

export function validateImageBuffer(
  buffer: Buffer
): { info?: DetectedImageInfo; error?: string } {
  if (!buffer || buffer.length === 0) {
    return { error: "Selected file is empty." };
  }
  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return { error: "Image size must be 5 MB or less." };
  }

  const info = detectImageSignature(buffer);
  if (!info) {
    return {
      error:
        "Invalid image file. Only genuine JPG, PNG, and WebP images are allowed.",
    };
  }

  if (
    info.width !== null &&
    info.height !== null &&
    (info.width === 0 ||
      info.height === 0 ||
      info.width > MAX_IMAGE_DIMENSION ||
      info.height > MAX_IMAGE_DIMENSION)
  ) {
    return {
      error: `Image dimensions must be between 1×1 and ${MAX_IMAGE_DIMENSION}×${MAX_IMAGE_DIMENSION} pixels.`,
    };
  }

  return { info };
}

export function validateImageFile(file: File): string | null {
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
  const precheckError = validateImageFile(file);
  if (precheckError) {
    throw new Error(precheckError);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const { info, error } = validateImageBuffer(buffer);
  if (error || !info) {
    throw new Error(error || "Invalid image file.");
  }

  // Always derive extension from verified binary signature, never client header
  const fileName = `${Date.now()}-${crypto.randomBytes(10).toString("hex")}${info.ext}`;
  const targetDir = path.join(/*turbopackIgnore: true*/ getUploadRoot(), folder);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, fileName), buffer);

  return `/api/files/${folder}/${fileName}`;
}

export function resolveSafeUploadPath(segments: string[]): string | null {
  if (segments.length !== 2) return null;
  const [folder, fileName] = segments;
  if (folder !== "customers" && folder !== "branding" && folder !== "profiles") {
    return null;
  }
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
