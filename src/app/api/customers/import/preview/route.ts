import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { ImportFieldKey } from "@/lib/excelMapping";
import {
  analyzeSmartImport,
  decryptExcelBufferIfNeeded,
  ExcelPasswordError,
  readExcelRowsFromBuffer,
  validateExcelUpload,
} from "@/lib/smartImport";

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const mappingRaw = formData.get("columnMapping");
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

    let customMapping: Partial<Record<ImportFieldKey, string>> | undefined;
    if (typeof mappingRaw === "string" && mappingRaw.trim().length > 0) {
      try {
        customMapping = JSON.parse(mappingRaw);
      } catch {
        return NextResponse.json(
          { error: "Invalid column mapping payload." },
          { status: 400 }
        );
      }
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const validationErr = validateExcelUpload(file, rawBuffer);
    if (validationErr) {
      return NextResponse.json({ error: validationErr }, { status: 400 });
    }

    const buffer = await decryptExcelBufferIfNeeded(rawBuffer, password);
    const { headers, rows } = readExcelRowsFromBuffer(buffer, requestedSheet);
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "The uploaded Excel sheet is empty." },
        { status: 400 }
      );
    }

    const analysis = await analyzeSmartImport(rows, headers, customMapping);

    return NextResponse.json({
      summary: analysis.summary,
      diagnostics: analysis.diagnostics,
      oldCustomers: analysis.oldCustomers,
      newCustomers: analysis.newCustomers,
      errors: analysis.errors,
      warnings: analysis.warnings,
    });
  } catch (err) {
    if (err instanceof ExcelPasswordError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.code === "PASSWORD_REQUIRED" ? 422 : 400 }
      );
    }
    console.error("Smart import preview error:", err instanceof Error ? err.message : "Unknown error");
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to preview Excel file.",
      },
      { status: 400 }
    );
  }
}
