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

export interface ImportFieldWarning {
  row: number;
  loanNumber: string;
  customerName: string;
  field: string;
  originalValue: string;
  action: "NULL" | "PRESERVED";
  message: string;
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
    warningCount: number;
  };
  diagnostics: {
    unmappedHeaders: string[];
    sampleRows: ImportDiagnosticRow[];
  };
  oldCustomers: PreviewOldCustomer[];
  newCustomers: PreviewNewCustomer[];
  errors: ImportRowError[];
  warnings: ImportFieldWarning[];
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

const MAX_PG_INT4 = 2147483647;
const MAX_PG_DECIMAL_14_2 = 999999999999.99;

export function parseExcelNumber(
  value: unknown,
  options?: { isInt?: boolean }
): { value: number | null; invalid: boolean } {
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
  if (options?.isInt) {
    const rounded = Math.round(num);
    if (!Number.isSafeInteger(rounded) || rounded > MAX_PG_INT4) {
      return { value: null, invalid: true };
    }
    return { value: rounded, invalid: false };
  }
  if (num > MAX_PG_DECIMAL_14_2) {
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

function isReasonableYear(year: number): boolean {
  return Number.isInteger(year) && year >= 1900 && year <= 2100;
}

function makeSafeUtcDate(
  year: number,
  month1Based: number,
  day: number
): { value: Date | null; invalid: boolean } {
  if (
    !isReasonableYear(year) ||
    month1Based < 1 ||
    month1Based > 12 ||
    day < 1 ||
    day > 31
  ) {
    return { value: null, invalid: true };
  }
  const date = new Date(Date.UTC(year, month1Based - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month1Based - 1 ||
    date.getUTCDate() !== day
  ) {
    return { value: null, invalid: true };
  }
  return { value: date, invalid: false };
}

function parseExcelSerialDate(
  serial: number
): { value: Date | null; invalid: boolean } {
  // Valid Excel 1900 date serials for years 1900..2099 lie within 1..73050
  if (!Number.isFinite(serial) || serial < 1 || serial > 73050) {
    return { value: null, invalid: true };
  }
  const parsed = XLSX.SSF.parse_date_code(serial);
  if (!parsed || !parsed.y || !parsed.m || !parsed.d) {
    return { value: null, invalid: true };
  }
  return makeSafeUtcDate(parsed.y, parsed.m, parsed.d);
}

export function parseExcelDate(
  value: unknown,
  preferredFormat: string = "DD/MM/YYYY"
): { value: Date | null; invalid: boolean } {
  if (isNullLikeValue(value)) {
    return { value: null, invalid: false };
  }

  // JavaScript Date object (e.g. from SheetJS cellDates: true)
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime()) || !isReasonableYear(value.getFullYear())) {
      return { value: null, invalid: true };
    }
    return makeSafeUtcDate(
      value.getFullYear(),
      value.getMonth() + 1,
      value.getDate()
    );
  }

  // Raw Excel numeric serial
  if (typeof value === "number") {
    return parseExcelSerialDate(value);
  }

  const str = cleanExcelText(value);
  if (!str) return { value: null, invalid: false };

  // Excel serial number stored/formatted as plain numeric string (e.g. "45658")
  if (/^\d{1,6}(?:\.\d+)?$/.test(str)) {
    return parseExcelSerialDate(Number(str));
  }

  // DD/MMM/YY or DD/MMM/YYYY (e.g. 30/Jun/22, 11-Feb-19, 01 Mar 2019)
  const dMonY = str.match(/^(\d{1,2})[\/\-\s]([a-zA-Z]{3,9})[\/\-\s](\d{2,4})$/);
  if (dMonY) {
    const day = Number(dMonY[1]);
    const monthKey = dMonY[2].toLowerCase();
    const yearRaw = Number(dMonY[3]);
    const year =
      dMonY[3].length === 2 ? (yearRaw < 50 ? 2000 + yearRaw : 1900 + yearRaw) : yearRaw;
    if (!(monthKey in MONTH_NAME_MAP)) {
      return { value: null, invalid: true };
    }
    return makeSafeUtcDate(year, MONTH_NAME_MAP[monthKey] + 1, day);
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const ymd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    return makeSafeUtcDate(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  }

  // Numeric slash/dash date: DD/MM/YYYY or MM/DD/YYYY (respects Settings dateFormat)
  const slash = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (slash) {
    const p1 = Number(slash[1]);
    const p2 = Number(slash[2]);
    const yearRaw = Number(slash[3]);
    const year =
      slash[3].length === 2 ? (yearRaw < 50 ? 2000 + yearRaw : 1900 + yearRaw) : yearRaw;
    if (preferredFormat === "MM/DD/YYYY") {
      return makeSafeUtcDate(year, p1, p2);
    }
    return makeSafeUtcDate(year, p2, p1);
  }

  // Fallback native parse only with reasonable year check
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime()) || !isReasonableYear(parsed.getFullYear())) {
    return { value: null, invalid: true };
  }
  return makeSafeUtcDate(
    parsed.getFullYear(),
    parsed.getMonth() + 1,
    parsed.getDate()
  );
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

  const [setting, branches, users] = await Promise.all([
    prisma.companySetting.findUnique({ where: { id: "default" } }),
    prisma.branch.findMany(),
    prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, isActive: true },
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
            assignments: {
              orderBy: { user: { name: "asc" } },
              select: { user: { select: { id: true, name: true } } },
            },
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
  const warnings: ImportFieldWarning[] = [];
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

    const pushFieldWarning = (fieldKey: ImportFieldKey, rawVal: unknown) => {
      const fieldLabel = getFieldLabel(fieldKey);
      const formatted = formatOriginalValue(rawVal);
      const action: "NULL" | "PRESERVED" = existing ? "PRESERVED" : "NULL";
      const message = existing
        ? `${fieldLabel} contains an invalid value ("${formatted}"). Existing database value will be preserved.`
        : `${fieldLabel} contains an invalid value ("${formatted}"). This field will be imported as blank.`;
      warnings.push({
        row: rowNum,
        loanNumber,
        customerName: customerName || existing?.customerName || "—",
        field: fieldLabel,
        originalValue: formatted,
        action,
        message,
      });
    };

    // ONLY Loan_no is mandatory — invalid optional fields fall back safely to NULL (or preserve existing for OLD)!
    let phoneNumber = getStr(row, "phoneNumber");
    if (phoneNumber && !isValidMobile(phoneNumber)) {
      pushFieldWarning("phoneNumber", getRaw(row, "phoneNumber"));
      phoneNumber = "";
    }

    const branchName = getStr(row, "branchName");
    const residenceAddress = getStr(row, "residenceAddress");

    const numChecks = {
      dpd: parseExcelNumber(getRaw(row, "dpd"), { isInt: true }),
      totalBounce: parseExcelNumber(getRaw(row, "totalBounce"), { isInt: true }),
      noOfEmiReceived: parseExcelNumber(getRaw(row, "noOfEmiReceived"), { isInt: true }),
      tenor: parseExcelNumber(getRaw(row, "tenor"), { isInt: true }),
      pos: parseExcelNumber(getRaw(row, "pos")),
      totalAmountOverdue: parseExcelNumber(getRaw(row, "totalAmountOverdue")),
      emiAmountOverdue: parseExcelNumber(getRaw(row, "emiAmountOverdue")),
      emi: parseExcelNumber(getRaw(row, "emi")),
      lppBccDue: parseExcelNumber(getRaw(row, "lppBccDue")),
      totalFinance: parseExcelNumber(getRaw(row, "totalFinance")),
      lastPaymentAmount: parseExcelNumber(getRaw(row, "lastPaymentAmount")),
    };

    for (const [k, r] of Object.entries(numChecks)) {
      if (r.invalid) {
        pushFieldWarning(k as ImportFieldKey, getRaw(row, k as ImportFieldKey));
      }
    }

    const dateChecks = {
      dateOfBirth: parseExcelDate(getRaw(row, "dateOfBirth"), dateFormat),
      disbDate: parseExcelDate(getRaw(row, "disbDate"), dateFormat),
      emiStartDate: parseExcelDate(getRaw(row, "emiStartDate"), dateFormat),
      lastEmiDate: parseExcelDate(getRaw(row, "lastEmiDate"), dateFormat),
      lastPaymentDate: parseExcelDate(getRaw(row, "lastPaymentDate"), dateFormat),
      feedbackDate: parseExcelDate(getRaw(row, "feedbackDate"), dateFormat),
    };

    for (const [k, r] of Object.entries(dateChecks)) {
      if (r.invalid) {
        pushFieldWarning(k as ImportFieldKey, getRaw(row, k as ImportFieldKey));
      }
    }

    const assignedToRaw = getStr(row, "assignedTo");
    let assignedToUserId: string | null = null;
    let assignedToName: string | null = null;
    if (assignedToRaw) {
      if (assignedToRaw.includes(",")) {
        // Round-trip protection: exported Excel files join multi-user assignments as "Ali, Burhan".
        // Never fail the row or overwrite existing assignments.
        warnings.push({
          row: rowNum,
          loanNumber,
          customerName: customerName || existing?.customerName || "—",
          field: getFieldLabel("assignedTo"),
          originalValue: assignedToRaw,
          action: existing ? "PRESERVED" : "NULL",
          message: existing
            ? `Assigned To contains multiple names ("${assignedToRaw}"). Existing assignments will be preserved.`
            : `Assigned To contains multiple names ("${assignedToRaw}"). Assign users manually after import.`,
        });
      } else {
        const matchedUser = userByKey.get(assignedToRaw.toLowerCase());
        if (!matchedUser) {
          pushFieldWarning("assignedTo", getRaw(row, "assignedTo"));
        } else {
          assignedToUserId = matchedUser.id;
          assignedToName = matchedUser.name;
        }
      }
    }

    let ref1Mobile = getStr(row, "reference1Mobile");
    let ref2Mobile = getStr(row, "reference2Mobile");
    if (ref1Mobile && !isValidMobile(ref1Mobile)) {
      pushFieldWarning("reference1Mobile", getRaw(row, "reference1Mobile"));
      ref1Mobile = "";
    }
    if (ref2Mobile && !isValidMobile(ref2Mobile)) {
      pushFieldWarning("reference2Mobile", getRaw(row, "reference2Mobile"));
      ref2Mobile = "";
    }

    const branchMatch = branchName
      ? branchByName.get(branchName.toLowerCase().trim())
      : undefined;

    // Manual customer-wise assignment model:
    // NEVER automatically assign customers based on branch during Excel import.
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
      const existingAssignedNames = existing.assignments
        .map((a) => a.user.name)
        .join(", ");
      if (parsed.assignedToName) {
        const alreadyAssigned = existing.assignments.some(
          (a) => a.user.id === parsed.assignedToUserId
        );
        if (!alreadyAssigned) {
          changes.push({
            field: "assignedTo",
            label: "Assigned To (add)",
            oldValue: existingAssignedNames || "Unassigned",
            newValue: existingAssignedNames
              ? `${existingAssignedNames}, ${parsed.assignedToName}`
              : parsed.assignedToName,
          });
        }
      }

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
        assignedTo: parsed.assignedToName,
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
      warningCount: warnings.length,
    },
    diagnostics: {
      unmappedHeaders,
      sampleRows,
    },
    oldCustomers,
    newCustomers,
    errors,
    warnings,
    parsedByRow,
    dateFormat,
  };
}
