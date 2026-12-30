import * as XLSX from "xlsx";
import officecrypto from "officecrypto-tool";
import { prisma } from "@/lib/prisma";
import { isValidMobile } from "@/lib/validation";
import {
  autoMapHeaders,
  cleanExcelText,
  IMPORT_FIELDS,
  ImportFieldKey,
} from "@/lib/excelMapping";
import { formatDate } from "@/lib/format";

export type RawExcelRow = Record<string, unknown>;

export interface FieldChange {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export interface PreviewOldCustomer {
  row: number;
  customerId: string;
  loanNumber: string;
  customerName: string;
  changes: FieldChange[];
  hasChanges: boolean;
  feedbackAction: "APPEND" | "DUPLICATE_SKIPPED" | "NONE";
  feedbackPreview: string | null;
  feedbackDateStr: string | null;
}

export interface PreviewNewCustomer {
  row: number;
  loanNumber: string;
  customerName: string;
  mobile: string;
  branchName: string;
  assignedTo: string | null;
  feedbackPreview: string | null;
}

export type ImportErrorStage =
  | "EXCEL_PARSING"
  | "VALIDATION"
  | "DATA_CONVERSION"
  | "DATABASE_INSERT"
  | "DATABASE_UPDATE";

export interface ImportRowError {
  row: number;
  loanNumber: string;
  customerName: string;
  field: string;
  originalValue: string;
  reason: string;
  status: "FAILED";
  stage?: ImportErrorStage;
  prismaCode?: string;
  sqlState?: string;
  dbMessage?: string;
  diagnosticId?: string;
}

export interface ParsedValidRow {
  row: number;
  loanNumber: string;
  customerName: string;
  fatherName: string | null;
  spouseName: string | null;
  motherName: string | null;
  dateOfBirth: Date | null;
  phoneNumber: string;
  companyName: string | null;
  branchName: string;
  branchId: string | null;
  hub: string | null;
  residenceAddress: string;
  officeAddress: string | null;
  landmark: string | null;
  dpd: number | null;
  totalBounce: number | null;
  noOfEmiReceived: number | null;
  tenor: number | null;
  disbDate: Date | null;
  emiStartDate: Date | null;
  lastEmiDate: Date | null;
  pos: number | null;
  totalAmountOverdue: number | null;
  emiAmountOverdue: number | null;
  emi: number | null;
  lppBccDue: number | null;
  totalFinance: number | null;
  lastPaymentAmount: number | null;
  lastPaymentDate: Date | null;
  ref1Name: string | null;
  ref1Mobile: string | null;
  ref2Name: string | null;
  ref2Mobile: string | null;
  feedback: string | null;
  feedbackDate: Date | null;
  assignedToUserId: string | null;
  assignedToName: string | null;
}

export interface ImportDiagnosticRow {
  row: number;
  loanNumber: string;
  fields: Array<{
    excelHeader: string;
    erpField: string;
    parsedValue: string;
  }>;
  status: "OLD" | "NEW" | "ERROR";
  message: string;
}

export interface SmartImportAnalysis {
  summary: {
    totalRows: number;
    oldCount: number;
    newCount: number;
    withChangesCount: number;
    withoutChangesCount: number;
    errorCount: number;
  };
  diagnostics: {
    unmappedHeaders: string[];
    sampleRows: ImportDiagnosticRow[];
  };
  oldCustomers: PreviewOldCustomer[];
  newCustomers: PreviewNewCustomer[];
  errors: ImportRowError[];
  parsedByRow: Map<number, ParsedValidRow>;
  dateFormat: string;
}

const NULL_TOKENS = new Set([
  "",
  "null",
  "n/a",
  "na",
  "nil",
  "none",
  "-",
  "--",
  "—",
]);

function isNullLikeValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const cleaned = cleanExcelText(value).toLowerCase();
  return NULL_TOKENS.has(cleaned);
}

function parseExcelNumber(value: unknown): { value: number | null; invalid: boolean } {
  if (isNullLikeValue(value)) {
    return { value: null, invalid: false };
  }
  const cleaned = cleanExcelText(value).replace(/[₹,\s]/g, "");
  if (cleaned === "" || NULL_TOKENS.has(cleaned.toLowerCase())) {
    return { value: null, invalid: false };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { value: null, invalid: true };
  }
  return { value: num, invalid: false };
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function parseExcelDate(value: unknown): { value: Date | null; invalid: boolean } {
  if (isNullLikeValue(value)) {
    return { value: null, invalid: false };
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return { value: new Date(parsed.y, parsed.m - 1, parsed.d), invalid: false };
    }
    return { value: null, invalid: true };
  }

  const str = cleanExcelText(value);
  if (!str) return { value: null, invalid: false };

  // DD/MMM/YY or DD/MMM/YYYY (e.g. 30/Jun/22, 11-Feb-19, 01 Mar 2019)
  const dMonY = str.match(/^(\d{1,2})[\/\-\s]([a-zA-Z]{3,9})[\/\-\s](\d{2,4})$/);
  if (dMonY) {
    const day = Number(dMonY[1]);
    const monthKey = dMonY[2].toLowerCase();
    const yearRaw = Number(dMonY[3]);
    const year =
      dMonY[3].length === 2 ? (yearRaw < 50 ? 2000 + yearRaw : 1900 + yearRaw) : yearRaw;
    if (monthKey in MONTH_NAME_MAP && day >= 1 && day <= 31) {
      const month = MONTH_NAME_MAP[monthKey];
      const date = new Date(year, month, day);
      if (
        date.getFullYear() === year &&
        date.getMonth() === month &&
        date.getDate() === day
      ) {
        return { value: date, invalid: false };
      }
    }
    return { value: null, invalid: true };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const yearRaw = Number(dmy[3]);
    const year =
      dmy[3].length === 2 ? (yearRaw < 50 ? 2000 + yearRaw : 1900 + yearRaw) : yearRaw;
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return { value: null, invalid: true };
    }
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return { value: null, invalid: true };
    }
    return { value: date, invalid: false };
  }

  // YYYY-MM-DD
  const ymd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return { value: null, invalid: true };
    }
    const date = new Date(year, month - 1, day);
    if (Number.isNaN(date.getTime())) return { value: null, invalid: true };
    return { value: date, invalid: false };
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) {
    return { value: null, invalid: true };
  }
  return { value: parsed, invalid: false };
}

export function dateKey(d: Date | null | undefined): string {
  if (!d) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function normalizeFeedbackText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export class ExcelPasswordError extends Error {
  code: "PASSWORD_REQUIRED" | "INCORRECT_PASSWORD" | "UNSUPPORTED_ENCRYPTION";
  constructor(
    code: "PASSWORD_REQUIRED" | "INCORRECT_PASSWORD" | "UNSUPPORTED_ENCRYPTION",
    message: string
  ) {
    super(message);
    this.name = "ExcelPasswordError";
    this.code = code;
  }
}

export async function decryptExcelBufferIfNeeded(
  buffer: Buffer,
  password?: string
): Promise<Buffer> {
  let encrypted = false;
  try {
    encrypted = officecrypto.isEncrypted(buffer);
  } catch {
    encrypted = false;
  }

  if (!encrypted) {
    return buffer;
  }

  const pwd = typeof password === "string" ? password : "";
  if (pwd.length === 0) {
    throw new ExcelPasswordError(
      "PASSWORD_REQUIRED",
      "This Excel file is password-protected. Please enter the password to continue."
    );
  }

  try {
    return await officecrypto.decrypt(buffer, { password: pwd });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    // Never log the password value!
    if (msg.includes("password") || msg.includes("incorrect") || msg.includes("wrong")) {
      throw new ExcelPasswordError(
        "INCORRECT_PASSWORD",
        "Incorrect Excel file password. Please try again."
      );
    }
    throw new ExcelPasswordError(
      "UNSUPPORTED_ENCRYPTION",
      "Unable to decrypt workbook. The file may be corrupted or use an unsupported encryption format."
    );
  }
}

export const MAX_EXCEL_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

export function validateExcelUpload(file: File, buffer: Buffer): string | null {
  const lowerName = (file.name || "").toLowerCase();
  if (lowerName.endsWith(".csv")) {
    return "Unsupported file format: CSV files are not accepted. Please upload a .xlsx or .xls Excel workbook.";
  }
  const isXlsxExt = lowerName.endsWith(".xlsx");
  const isXlsExt = lowerName.endsWith(".xls");
  if (!isXlsxExt && !isXlsExt) {
    return "Unsupported file format. Please upload a valid .xlsx or .xls Excel workbook.";
  }
  if (file.size === 0 || buffer.length === 0) {
    return "Empty workbook: the uploaded file has no content.";
  }
  if (file.size > MAX_EXCEL_FILE_BYTES) {
    return "File too large. Maximum allowed Excel file size is 20 MB.";
  }

  // Verify magic bytes match actual Excel binary format
  if (buffer.length < 4) {
    return "Corrupted workbook: file is too small to be a valid Excel file.";
  }
  const isZipMagic =
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
  const isOleMagic =
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0;

  if (!isZipMagic && !isOleMagic) {
    return "Corrupted workbook: file content does not match a valid .xlsx or .xls Excel workbook.";
  }
  return null;
}

export function readExcelWorkbookMeta(
  buffer: Buffer,
  requestedSheetName?: string
): {
  sheetNames: string[];
  selectedSheet: string;
  headers: string[];
  rows: RawExcelRow[];
} {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch (err) {
    console.error("SheetJS read error:", err);
    throw new Error(
      "Unable to parse workbook. The file may be corrupted or password-protected."
    );
  }

  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error("No worksheet found in the uploaded Excel workbook.");
  }

  const selectedSheet =
    requestedSheetName && sheetNames.includes(requestedSheetName)
      ? requestedSheetName
      : sheetNames[0];

  const sheet = workbook.Sheets[selectedSheet];
  if (!sheet || !sheet["!ref"]) {
    throw new Error(`Empty workbook: worksheet "${selectedSheet}" contains no data.`);
  }

  // Extract explicit header row from row 1 and normalize hidden/non-breaking spaces
  const headerMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  });
  if (headerMatrix.length === 0) {
    throw new Error(`Empty workbook: worksheet "${selectedSheet}" has no header row.`);
  }
  const rawHeaders = (headerMatrix[0] || [])
    .map((h) => cleanExcelText(h))
    .filter((h) => h.length > 0);
  if (rawHeaders.length === 0) {
    throw new Error(
      `No header row found in worksheet "${selectedSheet}". Put column names in row 1.`
    );
  }

  // raw: false preserves leading zeros in Loan_no and formatted dates as text
  const rawRows = XLSX.utils.sheet_to_json<RawExcelRow>(sheet, {
    defval: "",
    raw: false,
  });

  // Normalize EVERY object key and text value (strips \u00A0, trims leading/trailing, collapses repeated spaces)
  const normalizedRows: RawExcelRow[] = rawRows
    .map((r) => {
      const cleaned: RawExcelRow = {};
      for (const [k, v] of Object.entries(r)) {
        const cleanKey = cleanExcelText(k);
        if (!cleanKey || cleanKey.startsWith("__EMPTY")) continue;
        cleaned[cleanKey] =
          typeof v === "string" ? cleanExcelText(v) : v;
      }
      return cleaned;
    })
    .filter((r) =>
      Object.values(r).some((v) => cleanExcelText(v) !== "")
    );

  if (normalizedRows.length === 0) {
    throw new Error(
      `Empty workbook: worksheet "${selectedSheet}" has headers but no customer rows.`
    );
  }

  const uniqueHeaders = Array.from(
    new Set([
      ...rawHeaders,
      ...Object.keys(normalizedRows[0] || {}).filter(
        (k) => k && !k.startsWith("__EMPTY")
      ),
    ])
  );

  return {
    sheetNames,
    selectedSheet,
    headers: uniqueHeaders,
    rows: normalizedRows,
  };
}

export function readExcelRowsFromBuffer(
  buffer: Buffer,
  requestedSheetName?: string
): {
  headers: string[];
  rows: RawExcelRow[];
  sheetNames: string[];
  selectedSheet: string;
} {
  return readExcelWorkbookMeta(buffer, requestedSheetName);
}

export async function analyzeSmartImport(
  rows: RawExcelRow[],
  headers: string[],
  customMapping?: Partial<Record<ImportFieldKey, string>>
): Promise<SmartImportAnalysis> {
  const cleanHeaders = headers.map((h) => cleanExcelText(h)).filter(Boolean);
  const auto = autoMapHeaders(cleanHeaders);
  const mapping: Record<ImportFieldKey, string> = { ...auto };
  if (customMapping) {
    for (const [k, v] of Object.entries(customMapping)) {
      if (v) {
        mapping[k as ImportFieldKey] = cleanExcelText(v);
      }
    }
  }

  const mappedHeadersSet = new Set(
    Object.values(mapping).filter((v) => v && v.length > 0)
  );
  const unmappedHeaders = cleanHeaders.filter(
    (h) => !mappedHeadersSet.has(h)
  );

  const getRaw = (row: RawExcelRow, key: ImportFieldKey): unknown => {
    const col = mapping[key];
    if (!col) return "";
    if (col in row) return row[col];
    // Fallback lookup in case raw row key still has stray whitespace
    const cleanedCol = cleanExcelText(col).toLowerCase();
    for (const [rk, rv] of Object.entries(row)) {
      if (cleanExcelText(rk).toLowerCase() === cleanedCol) return rv;
    }
    return "";
  };
  const getStr = (row: RawExcelRow, key: ImportFieldKey): string => {
    const raw = getRaw(row, key);
    if (isNullLikeValue(raw)) return "";
    return cleanExcelText(raw);
  };

  const [setting, branches, users, userBranches] = await Promise.all([
    prisma.companySetting.findUnique({ where: { id: "default" } }),
    prisma.branch.findMany(),
    prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, isActive: true },
    }),
    prisma.userBranch.findMany({
      where: {
        user: { role: "STAFF", isActive: true },
      },
      select: {
        branchId: true,
        user: { select: { id: true, name: true } },
      },
    }),
  ]);

  const dateFormat = setting?.excelDateFormat || "DD/MM/YYYY";
  const branchByName = new Map<string, { id: string; name: string }>();
  for (const b of branches) {
    branchByName.set(b.branchName.toLowerCase().trim(), {
      id: b.id,
      name: b.branchName,
    });
  }

  // Group active STAFF users by branchId for deterministic auto-assignment
  const staffByBranchId = new Map<string, Array<{ id: string; name: string }>>();
  for (const ub of userBranches) {
    const list = staffByBranchId.get(ub.branchId) || [];
    if (!list.some((u) => u.id === ub.user.id)) {
      list.push(ub.user);
    }
    staffByBranchId.set(ub.branchId, list);
  }

  const userByKey = new Map<string, { id: string; name: string; isActive: boolean }>();
  for (const u of users) {
    const entry = { id: u.id, name: u.name, isActive: u.isActive };
    userByKey.set(u.email.toLowerCase().trim(), entry);
    userByKey.set(u.name.toLowerCase().trim(), entry);
  }

  // Preload all referenced Loan_no records in ONE query for speed and consistency
  const loanNumbers = Array.from(
    new Set(
      rows
        .map((r) => getStr(r, "loanNumber"))
        .filter((ln) => ln.length > 0)
    )
  );

  const existingCustomers =
    loanNumbers.length > 0
      ? await prisma.customer.findMany({
          where: { loanNumber: { in: loanNumbers } },
          include: {
            branch: { select: { branchName: true } },
            assignedTo: { select: { id: true, name: true } },
            references: { orderBy: { referenceNumber: "asc" } },
            feedbacks: {
              select: { feedback: true, feedbackDate: true },
            },
          },
        })
      : [];

  const existingByLoan = new Map(
    existingCustomers.map((c) => [c.loanNumber.trim(), c])
  );

  const seenLoanNumbers = new Set<string>();
  const oldCustomers: PreviewOldCustomer[] = [];
  const newCustomers: PreviewNewCustomer[] = [];
  const errors: ImportRowError[] = [];
  const parsedByRow = new Map<number, ParsedValidRow>();
  const sampleRows: ImportDiagnosticRow[] = [];

  const diagKeys: ImportFieldKey[] = [
    "loanNumber",
    "customerName",
    "mobile" as ImportFieldKey,
    "phoneNumber",
    "branchName",
    "residenceAddress",
    "officeAddress",
    "dpd",
    "lastPaymentDate",
    "lppBccDue",
    "assignedTo",
  ].filter((k): k is ImportFieldKey =>
    IMPORT_FIELDS.some((f) => f.key === k)
  );

  const pushDiagnostic = (
    rowNum: number,
    loanNumber: string,
    row: RawExcelRow,
    status: "OLD" | "NEW" | "ERROR",
    message: string
  ) => {
    if (sampleRows.length >= 5) return;
    sampleRows.push({
      row: rowNum,
      loanNumber: loanNumber || "—",
      fields: diagKeys
        .filter((k) => Boolean(mapping[k]))
        .map((k) => ({
          excelHeader: mapping[k],
          erpField: IMPORT_FIELDS.find((f) => f.key === k)?.label || k,
          parsedValue: getStr(row, k) || "—",
        })),
      status,
      message,
    });
  };

function getFieldLabel(key: ImportFieldKey): string {
  return IMPORT_FIELDS.find((f) => f.key === key)?.label || key;
}

function formatOriginalValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  const str = cleanExcelText(value);
  return str === "" ? "—" : str;
}

function makeRowError(params: {
  row: number;
  loanNumber?: string;
  customerName?: string;
  field: string;
  originalValue?: unknown;
  reason: string;
  stage?: ImportErrorStage;
}): ImportRowError {
  return {
    row: params.row,
    loanNumber: params.loanNumber?.trim() || "—",
    customerName: params.customerName?.trim() || "—",
    field: params.field,
    originalValue: formatOriginalValue(params.originalValue),
    reason: params.reason,
    status: "FAILED",
    stage: params.stage ?? "VALIDATION",
  };
}

let totalNonEmptyRows = 0;

  for (let i = 0; i < rows.length; i++) {
    const rowNum = i + 2;
    const row = rows[i];

    const loanNumber = getStr(row, "loanNumber");
    const customerName = getStr(row, "customerName");
    if (!loanNumber && !customerName) continue;
    totalNonEmptyRows++;

    if (!loanNumber) {
      const reason = "Missing Loan_no";
      errors.push(
        makeRowError({
          row: rowNum,
          loanNumber: "—",
          customerName,
          field: getFieldLabel("loanNumber"),
          originalValue: getRaw(row, "loanNumber"),
          reason,
        })
      );
      pushDiagnostic(rowNum, "", row, "ERROR", reason);
      continue;
    }

    if (seenLoanNumbers.has(loanNumber)) {
      const reason = "Duplicate Loan_no in uploaded Excel file";
      errors.push(
        makeRowError({
          row: rowNum,
          loanNumber,
          customerName,
          field: getFieldLabel("loanNumber"),
          originalValue: getRaw(row, "loanNumber"),
          reason,
        })
      );
      pushDiagnostic(rowNum, loanNumber, row, "ERROR", reason);
      continue;
    }
    seenLoanNumbers.add(loanNumber);

    const existing = existingByLoan.get(loanNumber);

    const phoneNumber = getStr(row, "phoneNumber");
    const branchName = getStr(row, "branchName");
    const residenceAddress = getStr(row, "residenceAddress");

    // ONLY Loan_no is mandatory — all other fields are optional!
    if (phoneNumber && !isValidMobile(phoneNumber)) {
      const reason = "Invalid phone number";
      errors.push(
        makeRowError({
          row: rowNum,
          loanNumber,
          customerName: customerName || existing?.customerName,
          field: getFieldLabel("phoneNumber"),
          originalValue: getRaw(row, "phoneNumber"),
          reason,
        })
      );
      pushDiagnostic(rowNum, loanNumber, row, "ERROR", reason);
      continue;
    }

    const numChecks = {
      dpd: parseExcelNumber(getRaw(row, "dpd")),
      totalBounce: parseExcelNumber(getRaw(row, "totalBounce")),
      noOfEmiReceived: parseExcelNumber(getRaw(row, "noOfEmiReceived")),
      tenor: parseExcelNumber(getRaw(row, "tenor")),
      pos: parseExcelNumber(getRaw(row, "pos")),
      totalAmountOverdue: parseExcelNumber(getRaw(row, "totalAmountOverdue")),
      emiAmountOverdue: parseExcelNumber(getRaw(row, "emiAmountOverdue")),
      emi: parseExcelNumber(getRaw(row, "emi")),
      lppBccDue: parseExcelNumber(getRaw(row, "lppBccDue")),
      totalFinance: parseExcelNumber(getRaw(row, "totalFinance")),
      lastPaymentAmount: parseExcelNumber(getRaw(row, "lastPaymentAmount")),
    };

    const badNum = Object.entries(numChecks).find(([, r]) => r.invalid);
    if (badNum) {
      const fieldKey = badNum[0] as ImportFieldKey;
      const fieldLabel = getFieldLabel(fieldKey);
      const rawVal = formatOriginalValue(getRaw(row, fieldKey));
      const reason = `${fieldLabel}: Invalid numeric value "${rawVal}".`;
      errors.push(
        makeRowError({
          row: rowNum,
          loanNumber,
          customerName: customerName || existing?.customerName,
          field: fieldLabel,
          originalValue: getRaw(row, fieldKey),
          reason,
          stage: "DATA_CONVERSION",
        })
      );
      pushDiagnostic(rowNum, loanNumber, row, "ERROR", reason);
      continue;
    }

    const dateChecks = {
      dateOfBirth: parseExcelDate(getRaw(row, "dateOfBirth")),
      disbDate: parseExcelDate(getRaw(row, "disbDate")),
      emiStartDate: parseExcelDate(getRaw(row, "emiStartDate")),
      lastEmiDate: parseExcelDate(getRaw(row, "lastEmiDate")),
      lastPaymentDate: parseExcelDate(getRaw(row, "lastPaymentDate")),
      feedbackDate: parseExcelDate(getRaw(row, "feedbackDate")),
    };

    const badDate = Object.entries(dateChecks).find(([, r]) => r.invalid);
    if (badDate) {
      const fieldKey = badDate[0] as ImportFieldKey;
      const fieldLabel = getFieldLabel(fieldKey);
      const rawVal = formatOriginalValue(getRaw(row, fieldKey));
      const reason = `${fieldLabel}: Invalid date value "${rawVal}".`;
      errors.push(
        makeRowError({
          row: rowNum,
          loanNumber,
          customerName: customerName || existing?.customerName,
          field: fieldLabel,
          originalValue: getRaw(row, fieldKey),
          reason,
          stage: "DATA_CONVERSION",
        })
      );
      pushDiagnostic(rowNum, loanNumber, row, "ERROR", reason);
      continue;
    }

    const assignedToRaw = getStr(row, "assignedTo");
    let assignedToUserId: string | null = null;
    let assignedToName: string | null = null;
    if (assignedToRaw) {
      const matchedUser = userByKey.get(assignedToRaw.toLowerCase());
      if (!matchedUser) {
        const reason = "Invalid Assigned To user";
        errors.push(
          makeRowError({
            row: rowNum,
            loanNumber,
            customerName: customerName || existing?.customerName,
            field: getFieldLabel("assignedTo"),
            originalValue: getRaw(row, "assignedTo"),
            reason,
          })
        );
        pushDiagnostic(rowNum, loanNumber, row, "ERROR", reason);
        continue;
      }
      assignedToUserId = matchedUser.id;
      assignedToName = matchedUser.name;
    }

    const ref1Mobile = getStr(row, "reference1Mobile");
    const ref2Mobile = getStr(row, "reference2Mobile");
    if (ref1Mobile && !isValidMobile(ref1Mobile)) {
      const reason = "Invalid phone number";
      errors.push(
        makeRowError({
          row: rowNum,
          loanNumber,
          customerName: customerName || existing?.customerName,
          field: getFieldLabel("reference1Mobile"),
          originalValue: getRaw(row, "reference1Mobile"),
          reason,
        })
      );
      pushDiagnostic(rowNum, loanNumber, row, "ERROR", reason);
      continue;
    }
    if (ref2Mobile && !isValidMobile(ref2Mobile)) {
      const reason = "Invalid phone number";
      errors.push(
        makeRowError({
          row: rowNum,
          loanNumber,
          customerName: customerName || existing?.customerName,
          field: getFieldLabel("reference2Mobile"),
          originalValue: getRaw(row, "reference2Mobile"),
          reason,
        })
      );
      pushDiagnostic(rowNum, loanNumber, row, "ERROR", reason);
      continue;
    }

    const branchMatch = branchName
      ? branchByName.get(branchName.toLowerCase().trim())
      : undefined;

    // Auto-assign NEW customers when Excel Assigned To is blank:
    // ONLY auto-assign when EXACTLY 1 active STAFF user is assigned to the branch.
    // Never randomly pick when multiple staff share the same branch.
    let multipleStaffConflict = false;
    if (!existing && !assignedToUserId && branchMatch) {
      const candidates = staffByBranchId.get(branchMatch.id) || [];
      if (candidates.length === 1) {
        assignedToUserId = candidates[0].id;
        assignedToName = candidates[0].name;
      } else if (candidates.length > 1) {
        multipleStaffConflict = true;
      }
    }

    const feedbackText = getStr(row, "feedback") || null;

    const parsed: ParsedValidRow = {
      row: rowNum,
      loanNumber,
      customerName,
      fatherName: getStr(row, "fatherName") || null,
      spouseName: getStr(row, "spouseName") || null,
      motherName: getStr(row, "motherName") || null,
      dateOfBirth: dateChecks.dateOfBirth.value,
      phoneNumber,
      companyName: getStr(row, "companyName") || null,
      branchName,
      branchId: branchMatch?.id || null,
      hub: getStr(row, "hub") || null,
      residenceAddress,
      officeAddress: getStr(row, "officeAddress") || null,
      landmark: getStr(row, "landmark") || null,
      dpd:
        numChecks.dpd.value !== null ? Math.round(numChecks.dpd.value) : null,
      totalBounce:
        numChecks.totalBounce.value !== null
          ? Math.round(numChecks.totalBounce.value)
          : null,
      noOfEmiReceived:
        numChecks.noOfEmiReceived.value !== null
          ? Math.round(numChecks.noOfEmiReceived.value)
          : null,
      tenor:
        numChecks.tenor.value !== null
          ? Math.round(numChecks.tenor.value)
          : null,
      disbDate: dateChecks.disbDate.value,
      emiStartDate: dateChecks.emiStartDate.value,
      lastEmiDate: dateChecks.lastEmiDate.value,
      pos: numChecks.pos.value,
      totalAmountOverdue: numChecks.totalAmountOverdue.value,
      emiAmountOverdue: numChecks.emiAmountOverdue.value,
      emi: numChecks.emi.value,
      lppBccDue: numChecks.lppBccDue.value,
      totalFinance: numChecks.totalFinance.value,
      lastPaymentAmount: numChecks.lastPaymentAmount.value,
      lastPaymentDate: dateChecks.lastPaymentDate.value,
      ref1Name: getStr(row, "reference1Name") || null,
      ref1Mobile: ref1Mobile || null,
      ref2Name: getStr(row, "reference2Name") || null,
      ref2Mobile: ref2Mobile || null,
      feedback: feedbackText,
      feedbackDate: dateChecks.feedbackDate.value,
      assignedToUserId,
      assignedToName,
    };

    parsedByRow.set(rowNum, parsed);

    if (existing) {
      const changes: FieldChange[] = [];
      const cmpStr = (
        field: string,
        label: string,
        oldVal: string | null | undefined,
        newVal: string | null | undefined
      ) => {
        if (!newVal) return; // Blank Excel cell NEVER overwrites existing value
        const o = (oldVal || "").trim();
        const n = newVal.trim();
        if (o !== n) changes.push({ field, label, oldValue: o || "—", newValue: n });
      };
      const cmpNum = (
        field: string,
        label: string,
        oldVal: number | null | undefined,
        newVal: number | null | undefined
      ) => {
        if (newVal === null || newVal === undefined) return;
        const o = oldVal === null || oldVal === undefined ? null : Number(oldVal);
        if (o !== newVal) {
          changes.push({
            field,
            label,
            oldValue: o === null ? "—" : String(o),
            newValue: String(newVal),
          });
        }
      };
      const cmpDate = (
        field: string,
        label: string,
        oldVal: Date | null | undefined,
        newVal: Date | null | undefined
      ) => {
        if (!newVal) return;
        if (dateKey(oldVal) !== dateKey(newVal)) {
          changes.push({
            field,
            label,
            oldValue: oldVal ? formatDate(oldVal, dateFormat) : "—",
            newValue: formatDate(newVal, dateFormat),
          });
        }
      };

      cmpStr("customerName", "CustomerName", existing.customerName, parsed.customerName || null);
      cmpStr("fatherName", "Father's_Name", existing.fatherName, parsed.fatherName);
      cmpStr("spouseName", "Spouse_Name", existing.spouseName, parsed.spouseName);
      cmpStr("motherName", "Mother_Name", existing.motherName, parsed.motherName);
      cmpDate("dateOfBirth", "Date of Birth", existing.dateOfBirth, parsed.dateOfBirth);
      cmpStr("phoneNumber", "Mobile", existing.phoneNumber, parsed.phoneNumber || null);
      cmpStr("companyName", "Company_Name", existing.companyName, parsed.companyName);
      cmpStr("branchName", "Branch", existing.branch.branchName, parsed.branchName || null);
      cmpStr("hub", "Hub", existing.hub, parsed.hub);
      cmpStr("residenceAddress", "Res Add", existing.residenceAddress, parsed.residenceAddress || null);
      cmpStr("officeAddress", "Off Add", existing.officeAddress, parsed.officeAddress);
      cmpStr("landmark", "Landmark", existing.landmark, parsed.landmark);
      cmpNum("dpd", "CURRENT_DPD", existing.dpd, parsed.dpd);
      cmpNum("totalBounce", "Total_Bounce", existing.totalBounce, parsed.totalBounce);
      cmpNum("noOfEmiReceived", "No_Of_EMI_Received", existing.noOfEmiReceived, parsed.noOfEmiReceived);
      cmpNum("tenor", "Tenor", existing.tenor, parsed.tenor);
      cmpDate("disbDate", "DisbDate", existing.disbDate, parsed.disbDate);
      cmpDate("emiStartDate", "EMI Start Date", existing.emiStartDate, parsed.emiStartDate);
      cmpDate("lastEmiDate", "Last EMI Date", existing.lastEmiDate, parsed.lastEmiDate);
      cmpNum("pos", "POS", existing.pos ? Number(existing.pos) : null, parsed.pos);
      cmpNum("totalAmountOverdue", "TOTAL_AMOUNT_OVERDUE", existing.totalAmountOverdue ? Number(existing.totalAmountOverdue) : null, parsed.totalAmountOverdue);
      cmpNum("emiAmountOverdue", "EMI_AMT_OVERDUE", existing.emiAmountOverdue ? Number(existing.emiAmountOverdue) : null, parsed.emiAmountOverdue);
      cmpNum("emi", "INSTALLMENT_AMT", Number(existing.emi), parsed.emi);
      cmpNum("lppBccDue", "LPP+BCC_Due", existing.lppBccDue ? Number(existing.lppBccDue) : null, parsed.lppBccDue);
      cmpNum("totalFinance", "TotalFinanceAmt", existing.totalFinance ? Number(existing.totalFinance) : null, parsed.totalFinance);
      cmpNum("lastPaymentAmount", "LastpayAmount", existing.lastPaymentAmount ? Number(existing.lastPaymentAmount) : null, parsed.lastPaymentAmount);
      cmpDate("lastPaymentDate", "LAST PAY DATE", existing.lastPaymentDate, parsed.lastPaymentDate);
      cmpStr("assignedTo", "Assigned To", existing.assignedTo?.name ?? null, parsed.assignedToName);

      const ref1 = existing.references.find((r) => r.referenceNumber === 1);
      const ref2 = existing.references.find((r) => r.referenceNumber === 2);
      cmpStr("ref1Name", "REFERENCE1_NAME", ref1?.name, parsed.ref1Name);
      cmpStr("ref1Mobile", "REF1_PHONE1", ref1?.mobileNumber, parsed.ref1Mobile);
      cmpStr("ref2Name", "REFERENCE2_NAME", ref2?.name, parsed.ref2Name);
      cmpStr("ref2Mobile", "REF_PHONE1", ref2?.mobileNumber, parsed.ref2Mobile);

      let feedbackAction: "APPEND" | "DUPLICATE_SKIPPED" | "NONE" = "NONE";
      const fbDate = parsed.feedbackDate || new Date();
      if (parsed.feedback) {
        const normNew = normalizeFeedbackText(parsed.feedback);
        const newDateKey = dateKey(fbDate);
        const alreadyExists = existing.feedbacks.some(
          (f) =>
            normalizeFeedbackText(f.feedback) === normNew &&
            dateKey(f.feedbackDate) === newDateKey
        );
        feedbackAction = alreadyExists ? "DUPLICATE_SKIPPED" : "APPEND";
      }

      oldCustomers.push({
        row: rowNum,
        customerId: existing.id,
        loanNumber,
        customerName: parsed.customerName || existing.customerName,
        changes,
        hasChanges: changes.length > 0 || feedbackAction === "APPEND",
        feedbackAction,
        feedbackPreview: parsed.feedback,
        feedbackDateStr: parsed.feedback ? formatDate(fbDate, dateFormat) : null,
      });
      pushDiagnostic(
        rowNum,
        loanNumber,
        row,
        "OLD",
        changes.length > 0
          ? `${changes.length} field(s) changed`
          : "No changes"
      );
    } else {
      newCustomers.push({
        row: rowNum,
        loanNumber,
        customerName: parsed.customerName || parsed.loanNumber,
        mobile: parsed.phoneNumber || "—",
        branchName: parsed.branchName || "Unassigned",
        assignedTo:
          parsed.assignedToName ||
          (multipleStaffConflict ? "Unassigned (multiple staff)" : null),
        feedbackPreview: parsed.feedback,
      });
      pushDiagnostic(rowNum, loanNumber, row, "NEW", "Ready to create");
    }
  }

  const withChangesCount = oldCustomers.filter((c) => c.hasChanges).length;
  const withoutChangesCount = oldCustomers.length - withChangesCount;

  return {
    summary: {
      totalRows: totalNonEmptyRows,
      oldCount: oldCustomers.length,
      newCount: newCustomers.length,
      withChangesCount,
      withoutChangesCount,
      errorCount: errors.length,
    },
    diagnostics: {
      unmappedHeaders,
      sampleRows,
    },
    oldCustomers,
    newCustomers,
    errors,
    parsedByRow,
    dateFormat,
  };
}
