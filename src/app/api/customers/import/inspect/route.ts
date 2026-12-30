import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { autoMapHeaders } from "@/lib/excelMapping";
import {
  decryptExcelBufferIfNeeded,
  ExcelPasswordError,
  readExcelWorkbookMeta,
  validateExcelUpload,
} from "@/lib/smartImport";

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const sheetNameRaw = formData.get("sheetName");
    const passwordRaw = formData.get("password");
    const requestedSheet =
      typeof sheetNameRaw === "string" && sheetNameRaw.trim().length > 0
        ? sheetNameRaw.trim()
        : undefined;
    const password =
      typeof passwordRaw === "string" && passwordRaw.length > 0
        ? passwordRaw
        : undefined;

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select an Excel (.xlsx or .xls) file." },
        { status: 400 }
      );
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const validationErr = validateExcelUpload(file, rawBuffer);
    if (validationErr) {
      return NextResponse.json({ error: validationErr }, { status: 400 });
    }

    const buffer = await decryptExcelBufferIfNeeded(rawBuffer, password);
    const meta = readExcelWorkbookMeta(buffer, requestedSheet);
    const autoMapping = autoMapHeaders(meta.headers);

    return NextResponse.json({
      sheetNames: meta.sheetNames,
      selectedSheet: meta.selectedSheet,
      headers: meta.headers,
      rowCount: meta.rows.length,
      autoMapping,
      hasLoanNoColumn: Boolean(autoMapping.loanNumber),
    });
  } catch (err) {
    if (err instanceof ExcelPasswordError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.code === "PASSWORD_REQUIRED" ? 422 : 400 }
      );
    }
    console.error("Excel inspect error:", err instanceof Error ? err.message : "Unknown error");
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unable to parse workbook.",
      },
      { status: 400 }
    );
  }
}
