import crypto from "crypto";
import { Prisma } from "@prisma/client";
import type { ImportErrorStage, ParsedValidRow } from "@/lib/smartImport";

const DB_COLUMN_TO_LABEL: Record<string, string> = {
  loanNumber: "Loan_no",
  loan_number: "Loan_no",
  customerName: "CustomerName",
  fatherName: "Father's_Name",
  spouseName: "Spouse_Name",
  motherName: "Mother_Name",
  dateOfBirth: "Date of Birth",
  phoneNumber: "Mobile",
  companyName: "Company_Name",
  branchId: "Branch",
  branchName: "Branch",
  hub: "Hub",
  residenceAddress: "Res Add",
  officeAddress: "Off Add",
  landmark: "Landmark",
  dpd: "CURRENT_DPD",
  totalBounce: "Total_Bounce",
  noOfEmiReceived: "No_Of_EMI_Received",
  tenor: "Tenor",
  disbDate: "DisbDate",
  emiStartDate: "EMI Start Date",
  lastEmiDate: "Last EMI Date",
  pos: "POS",
  totalAmountOverdue: "TOTAL_AMOUNT_OVERDUE",
  emiAmountOverdue: "EMI_AMT_OVERDUE",
  emi: "INSTALLMENT_AMT",
  lppBccDue: "LPP+BCC_Due",
  totalFinance: "TotalFinanceAmt",
  lastPaymentAmount: "LastpayAmount",
  lastPaymentDate: "LAST PAY DATE",
  feedback: "Feedback",
  feedbackDate: "Feedback_Date",
  assignedToUserId: "Assigned To",
  assignedTo: "Assigned To",
  ref1Name: "REFERENCE1_NAME",
  ref1Mobile: "REF1_PHONE1",
  ref2Name: "REFERENCE2_NAME",
  ref2Mobile: "REF_PHONE1",
};

const PARSED_ROW_KEY_BY_LABEL: Record<string, keyof ParsedValidRow> = {
  Loan_no: "loanNumber",
  CustomerName: "customerName",
  "Father's_Name": "fatherName",
  Spouse_Name: "spouseName",
  Mother_Name: "motherName",
  "Date of Birth": "dateOfBirth",
  Mobile: "phoneNumber",
  Company_Name: "companyName",
  Branch: "branchName",
  Hub: "hub",
  "Res Add": "residenceAddress",
  "Off Add": "officeAddress",
  Landmark: "landmark",
  CURRENT_DPD: "dpd",
  Total_Bounce: "totalBounce",
  No_Of_EMI_Received: "noOfEmiReceived",
  Tenor: "tenor",
  DisbDate: "disbDate",
  "EMI Start Date": "emiStartDate",
  "Last EMI Date": "lastEmiDate",
  POS: "pos",
  TOTAL_AMOUNT_OVERDUE: "totalAmountOverdue",
  EMI_AMT_OVERDUE: "emiAmountOverdue",
  INSTALLMENT_AMT: "emi",
  "LPP+BCC_Due": "lppBccDue",
  TotalFinanceAmt: "totalFinance",
  LastpayAmount: "lastPaymentAmount",
  "LAST PAY DATE": "lastPaymentDate",
  Feedback: "feedback",
  Feedback_Date: "feedbackDate",
  "Assigned To": "assignedToName",
  REFERENCE1_NAME: "ref1Name",
  REF1_PHONE1: "ref1Mobile",
  REFERENCE2_NAME: "ref2Name",
  REF_PHONE1: "ref2Mobile",
};

export interface ClassifiedImportError {
  field: string;
  originalValue: string;
  reason: string;
  stage: ImportErrorStage;
  prismaCode?: string;
  sqlState?: string;
  dbMessage?: string;
  diagnosticId: string;
}

/**
 * Strips stack traces, credentials, connection strings, SQL parameter arrays,
 * and Prisma invocation boilerplate while keeping the real diagnostic message.
 */
export function sanitizeDbErrorMessage(raw: string): string {
  if (!raw) return "";
  let text = String(raw);

  // Drop JS stack traces
  const stackIdx = text.search(/\r?\n\s+at\s+/);
  if (stackIdx !== -1) {
    text = text.slice(0, stackIdx);
  }

  // Strip PostgreSQL / DB connection strings and inline secrets
  text = text
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "[REDACTED_DB_URL]")
    .replace(/(password|passwd|secret|token|apikey|api_key)\s*[=:]\s*[^\s,;'"`]+/gi, "$1=[REDACTED]")
    .replace(/\bparams?\s*:\s*\[[^\]]*\]/gi, "params: [REDACTED]")
    .replace(/\bbindings?\s*:\s*\[[^\]]*\]/gi, "bindings: [REDACTED]");

  // Prisma errors often include a multi-line invocation preview before the actual cause.
  // Keep the most informative trailing lines (starting from "Error occurred", "Argument ", "ERROR:", or the last non-empty line).
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return "";

  const meaningfulLines = lines.filter((l) => {
    if (l.startsWith("→")) return false;
    if (/^\d+\s+/.test(l)) return false;
    if (/^Invalid `.*` invocation:?$/i.test(l)) return false;
    if (/^in\s+.*:\d+:\d+$/.test(l)) return false;
    return true;
  });

  const joined = (meaningfulLines.length > 0 ? meaningfulLines : lines).join(" ");
  const collapsed = joined.replace(/\s+/g, " ").trim();
  return collapsed.length > 360 ? `${collapsed.slice(0, 357)}...` : collapsed;
}

function formatParsedValue(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return "Invalid Date";
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  return s === "" ? "—" : s;
}

function extractSqlState(err: unknown, rawMessage: string): string | undefined {
  if (err && typeof err === "object") {
    const obj = err as Record<string, unknown>;
    if (typeof obj.code === "string" && /^[0-9A-Z]{5}$/.test(obj.code) && !obj.code.startsWith("P")) {
      return obj.code;
    }
    const meta = obj.meta as Record<string, unknown> | undefined;
    if (meta) {
      if (typeof meta.sqlState === "string" && /^[0-9A-Z]{5}$/.test(meta.sqlState)) {
        return meta.sqlState;
      }
      const driverErr = meta.driverAdapterError as Record<string, unknown> | undefined;
      const cause = driverErr?.cause as Record<string, unknown> | undefined;
      if (typeof cause?.code === "string" && /^[0-9A-Z]{5}$/.test(cause.code)) {
        return cause.code;
      }
    }
    const directCause = obj.cause as Record<string, unknown> | undefined;
    if (typeof directCause?.code === "string" && /^[0-9A-Z]{5}$/.test(directCause.code)) {
      return directCause.code;
    }
  }

  // Match explicit SQLSTATE / PostgreSQL code in message text (e.g. `code: "22003"` or `SQLSTATE 22007`)
  const codeMatch =
    rawMessage.match(/\bSQLSTATE\s*[:=]?\s*"?([0-9A-Z]{5})"?/i) ||
    rawMessage.match(/\bcode\s*[:=]\s*["']([0-9A-Z]{5})["']/i);
  if (codeMatch && !codeMatch[1].startsWith("P")) {
    return codeMatch[1];
  }
  return undefined;
}

function resolveFieldLabel(rawName: string): string {
  const cleaned = rawName.replace(/[`"'"]/g, "").trim();
  if (!cleaned) return "Record-level error";
  if (cleaned in DB_COLUMN_TO_LABEL) return DB_COLUMN_TO_LABEL[cleaned];
  // Check case-insensitive match
  const lower = cleaned.toLowerCase();
  for (const [k, v] of Object.entries(DB_COLUMN_TO_LABEL)) {
    if (k.toLowerCase() === lower) return v;
  }
  // Handle Prisma nested field names like "customers_branchId_fkey (index)"
  if (lower.includes("branch")) return "Branch";
  if (lower.includes("assignedto")) return "Assigned To";
  if (lower.includes("loannumber") || lower.includes("loan_no")) return "Loan_no";
  return cleaned;
}

function extractFieldFromError(
  err: unknown,
  rawMessage: string
): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const meta = err.meta as Record<string, unknown> | undefined;
    if (meta) {
      if (typeof meta.column_name === "string" && meta.column_name.trim()) {
        return resolveFieldLabel(meta.column_name);
      }
      if (typeof meta.field_name === "string" && meta.field_name.trim()) {
        return resolveFieldLabel(meta.field_name);
      }
      if (Array.isArray(meta.target) && meta.target.length > 0) {
        return resolveFieldLabel(String(meta.target[0]));
      }
      if (typeof meta.target === "string" && meta.target.trim()) {
        return resolveFieldLabel(meta.target);
      }
      if (typeof meta.details === "string") {
        const argInDetail = meta.details.match(/column\s+["'`]?([a-zA-Z0-9_]+)["'`]?/i);
        if (argInDetail) return resolveFieldLabel(argInDetail[1]);
      }
    }
  }

  // Prisma validation message: `Argument \`lastEmiDate\`: ...` or `Invalid value for argument \`dpd\``
  const prismaArgMatch =
    rawMessage.match(/Argument\s+`([a-zA-Z0-9_]+)`/i) ||
    rawMessage.match(/for argument\s+`([a-zA-Z0-9_]+)`/i) ||
    rawMessage.match(/Unknown argument\s+`([a-zA-Z0-9_]+)`/i);
  if (prismaArgMatch) {
    return resolveFieldLabel(prismaArgMatch[1]);
  }

  // PostgreSQL column reference: `column "dpd"`
  const pgColMatch = rawMessage.match(/column\s+"([a-zA-Z0-9_]+)"/i);
  if (pgColMatch) {
    return resolveFieldLabel(pgColMatch[1]);
  }

  // Check if message specifically names a known customer field for integer/date/numeric errors
  for (const key of Object.keys(DB_COLUMN_TO_LABEL)) {
    const exactMatch = new RegExp(`\\b${key}\\b`).test(rawMessage);
    if (exactMatch && key !== "hub" && key !== "pos" && key !== "emi" && key !== "dpd") {
      return DB_COLUMN_TO_LABEL[key];
    }
  }

  return "Record-level error";
}

function getOriginalValueForField(
  fieldLabel: string,
  parsedRow: ParsedValidRow | undefined,
  rawMessage: string
): string {
  if (parsedRow && fieldLabel in PARSED_ROW_KEY_BY_LABEL) {
    const key = PARSED_ROW_KEY_BY_LABEL[fieldLabel];
    const formatted = formatParsedValue(parsedRow[key]);
    if (formatted !== "—") return formatted;
  }

  // If PostgreSQL reports the exact offending value, e.g. `out of range: "20250-01-01"`
  const pgValMatch = rawMessage.match(
    /(?:value out of range|invalid input syntax[^:]*|Got)\s*:\s*["']?([^"',\n]+)["']?/i
  );
  if (pgValMatch && pgValMatch[1].trim()) {
    return pgValMatch[1].trim();
  }

  return "—";
}

function shortDiagnosticId(): string {
  return crypto.randomUUID().slice(0, 8);
}

export function classifyImportRowException(params: {
  err: unknown;
  stage: ImportErrorStage;
  row: number;
  parsedRow?: ParsedValidRow;
}): ClassifiedImportError {
  const { err, stage, row, parsedRow } = params;
  const diagnosticId = shortDiagnosticId();
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const dbMessage = sanitizeDbErrorMessage(rawMessage);
  const sqlState = extractSqlState(err, rawMessage);
  const field = extractFieldFromError(err, rawMessage);
  const originalValue = getOriginalValueForField(field, parsedRow, rawMessage);

  let prismaCode: string | undefined;
  let reason: string;
  let resolvedStage: ImportErrorStage = stage;

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    prismaCode = err.code;
    const codeTag = sqlState ? `${prismaCode} / SQLSTATE ${sqlState}` : prismaCode;
    const metaDetails =
      typeof err.meta?.details === "string"
        ? sanitizeDbErrorMessage(err.meta.details)
        : "";
    const detailText = metaDetails || dbMessage || "No additional database message returned.";

    if (field !== "Record-level error") {
      reason = `${field}: ${detailText} [${codeTag}]`;
    } else {
      reason = `${detailText} [${codeTag}]`;
    }
  } else if (err instanceof Prisma.PrismaClientValidationError) {
    resolvedStage = "DATA_CONVERSION";
    const detailText = dbMessage || "Invalid data passed to database client.";
    reason =
      field !== "Record-level error"
        ? `${field}: ${detailText}`
        : detailText;
  } else if (err instanceof Prisma.PrismaClientInitializationError) {
    prismaCode = err.errorCode;
    const codeTag = prismaCode ? ` [${prismaCode}]` : "";
    reason = `Database initialization error${codeTag}: ${dbMessage || "Unable to connect to database."}`;
  } else if (err instanceof Prisma.PrismaClientUnknownRequestError) {
    const codeTag = sqlState ? ` [SQLSTATE ${sqlState}]` : "";
    const detailText = dbMessage || "Unexpected database error.";
    reason =
      field !== "Record-level error"
        ? `${field}: ${detailText}${codeTag}`
        : `${detailText}${codeTag}`;
  } else if (err instanceof RangeError) {
    resolvedStage = "DATA_CONVERSION";
    reason =
      field !== "Record-level error"
        ? `${field}: ${dbMessage || err.message}`
        : dbMessage || err.message;
  } else if (dbMessage) {
    const codeTag = sqlState ? ` [SQLSTATE ${sqlState}]` : "";
    reason =
      field !== "Record-level error"
        ? `${field}: ${dbMessage}${codeTag} (Ref: ${diagnosticId})`
        : `Unknown error (Ref: ${diagnosticId}): ${dbMessage}${codeTag}`;
  } else {
    reason = `Unknown error (Ref: ${diagnosticId})`;
  }

  // Secure server-side diagnostic log (NO customer names, phone numbers, addresses, credentials, or SQL params)
  console.error(
    `[ImportError] ref=${diagnosticId} stage=${resolvedStage} row=${row} field="${field}" prismaCode=${prismaCode ?? "none"} sqlState=${sqlState ?? "none"} msg="${dbMessage || "empty"}"`
  );

  return {
    field,
    originalValue,
    reason,
    stage: resolvedStage,
    prismaCode,
    sqlState,
    dbMessage: dbMessage || undefined,
    diagnosticId,
  };
}
