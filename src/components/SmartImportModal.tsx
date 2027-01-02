"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Download,
  ArrowLeft,
  RefreshCw,
  UserPlus,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  WifiOff,
  Search,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { IMPORT_FIELDS, ImportFieldKey } from "@/lib/excelMapping";

interface FieldChange {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

interface PreviewOldCustomer {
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

interface PreviewNewCustomer {
  row: number;
  loanNumber: string;
  customerName: string;
  mobile: string;
  branchName: string;
  assignedTo: string | null;
  feedbackPreview: string | null;
}

interface ImportRowError {
  row: number;
  loanNumber: string;
  customerName: string;
  field: string;
  originalValue: string;
  reason: string;
  status: "FAILED";
  stage?: string;
  prismaCode?: string;
  sqlState?: string;
  dbMessage?: string;
  diagnosticId?: string;
}

interface ImportDiagnosticRow {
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

interface ImportFieldWarning {
  row: number;
  loanNumber: string;
  customerName: string;
  field: string;
  originalValue: string;
  action: "NULL" | "PRESERVED";
  message: string;
}

interface PreviewData {
  summary: {
    totalRows: number;
    oldCount: number;
    newCount: number;
    withChangesCount: number;
    withoutChangesCount: number;
    errorCount: number;
    warningCount?: number;
  };
  diagnostics?: {
    unmappedHeaders: string[];
    sampleRows: ImportDiagnosticRow[];
  };
  oldCustomers: PreviewOldCustomer[];
  newCustomers: PreviewNewCustomer[];
  errors: ImportRowError[];
  warnings?: ImportFieldWarning[];
}

interface LiveImportJob {
  jobId: string;
  status: "running" | "completed" | "partial" | "failed";
  totalRecords: number;
  processed: number;
  successful: number;
  failed: number;
  remaining: number;
  oldUpdated: number;
  newCreated: number;
  unchanged: number;
  feedbackAdded: number;
  errors: ImportRowError[];
  newErrors?: ImportRowError[];
  totalErrorCount?: number;
  errorOffset?: number;
  errorMessage: string | null;
}

function getErrorKey(err: ImportRowError): string {
  return `${err.row}|${err.loanNumber}|${err.field}|${err.reason}`;
}

interface FailedRecordsPanelProps {
  errors: ImportRowError[];
  onDownload: () => void;
  title?: string;
  emptyMessage?: string;
}

function FailedRecordsPanel({
  errors,
  onDownload,
  title = "Failed Records",
  emptyMessage = "No failed records so far.",
}: FailedRecordsPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredErrors = trimmedQuery
    ? errors.filter((e) => e.loanNumber.toLowerCase().includes(trimmedQuery))
    : errors;

  const toggleRow = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <section className="overflow-hidden rounded-lg border border-[#E9C2C2] bg-white">
      <div className="flex flex-col gap-2.5 border-b border-[#F0D5D5] bg-[#FDF2F2] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#9B2C2C]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            {title} ({errors.length.toLocaleString("en-IN")})
          </span>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {errors.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9B2C2C]/70" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Loan_no..."
                aria-label="Search failed records by Loan_no"
                className="w-full rounded-md border border-[#E9C2C2] bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#22354A] placeholder:text-[#94A3B8] focus:border-[#9B2C2C] focus:outline-none focus:ring-1 focus:ring-[#9B2C2C]/30 sm:w-44"
              />
            </div>
          )}
          <button
            type="button"
            disabled={errors.length === 0}
            onClick={onDownload}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-[#E9C2C2] bg-white px-3 py-1.5 text-xs font-semibold text-[#9B2C2C] transition hover:bg-[#F9E1E1] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download Failed Records
          </button>
        </div>
      </div>

      {errors.length === 0 ? (
        <div className="px-4 py-4 text-center text-xs text-brown-muted">
          {emptyMessage}
        </div>
      ) : filteredErrors.length === 0 ? (
        <div className="px-4 py-4 text-center text-xs text-brown-muted">
          No failed records match Loan_no &ldquo;{searchQuery.trim()}&rdquo;.
        </div>
      ) : (
        <div className="max-h-[300px] overflow-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#FCE8E8] text-[#7D2121] shadow-[0_1px_0_#E9C2C2]">
              <tr>
                <th className="w-8 px-2 py-2.5" aria-label="Expand row" />
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                  Excel Row
                </th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                  Loan_no
                </th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                  Customer Name
                </th>
                <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                  Failed Field
                </th>
                <th className="px-3 py-2.5 font-semibold">Actual Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5DDDD]">
              {filteredErrors.map((err, idx) => {
                const rowKey = `${getErrorKey(err)}-${idx}`;
                const isExpanded = expandedKeys.has(rowKey);
                return (
                  <React.Fragment key={rowKey}>
                    <tr
                      onClick={() => toggleRow(rowKey)}
                      className="cursor-pointer transition-colors hover:bg-[#FDF6F6]"
                    >
                      <td className="px-2 py-2 text-center text-[#9B2C2C]">
                        {isExpanded ? (
                          <ChevronDown className="inline h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="inline h-3.5 w-3.5" />
                        )}
                      </td>
                      <td className="px-3 py-2 tabular-nums font-medium text-[#22354A]">
                        {err.row}
                      </td>
                      <td className="px-3 py-2 tabular-nums font-semibold text-[#22354A]">
                        {err.loanNumber || "—"}
                      </td>
                      <td className="px-3 py-2 text-[#22354A]">
                        {err.customerName || "—"}
                      </td>
                      <td className="px-3 py-2">
                        <span className="rounded border border-[#E9C2C2] bg-[#FDF2F2] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#9B2C2C]">
                          {err.field || "—"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[#7D2121]">{err.reason}</td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-[#FFF9F9]">
                        <td colSpan={6} className="px-4 py-3">
                          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                                Excel Row Number
                              </div>
                              <div className="mt-0.5 font-medium text-[#22354A] tabular-nums">
                                {err.row}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                                Loan_no
                              </div>
                              <div className="mt-0.5 font-semibold text-[#22354A] tabular-nums">
                                {err.loanNumber || "—"}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                                Customer Name
                              </div>
                              <div className="mt-0.5 text-[#22354A]">
                                {err.customerName || "—"}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                                Failed Field
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] font-medium text-[#9B2C2C]">
                                {err.field || "—"}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                                Original Excel Value
                              </div>
                              <div className="mt-0.5 break-all rounded border border-[#E9C2C2] bg-white px-2 py-0.5 font-mono text-[11px] text-[#22354A]">
                                {err.originalValue || "—"}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                                Processing Status
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="inline-block rounded bg-[#9B2C2C] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                  {err.status || "FAILED"}
                                </span>
                                {err.stage && (
                                  <span className="inline-block rounded border border-[#E9C2C2] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#7D2121]">
                                    {err.stage}
                                  </span>
                                )}
                              </div>
                            </div>
                            {(err.prismaCode || err.sqlState || err.diagnosticId) && (
                              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-x-5 gap-y-1.5 rounded border border-[#F0D5D5] bg-white px-2.5 py-2 text-[11px]">
                                {err.prismaCode && (
                                  <div>
                                    <span className="font-semibold text-brown-muted">
                                      Prisma Code:{" "}
                                    </span>
                                    <span className="font-mono font-semibold text-[#9B2C2C]">
                                      {err.prismaCode}
                                    </span>
                                  </div>
                                )}
                                {err.sqlState && (
                                  <div>
                                    <span className="font-semibold text-brown-muted">
                                      SQLSTATE:{" "}
                                    </span>
                                    <span className="font-mono font-semibold text-[#9B2C2C]">
                                      {err.sqlState}
                                    </span>
                                  </div>
                                )}
                                {err.diagnosticId && (
                                  <div>
                                    <span className="font-semibold text-brown-muted">
                                      Diagnostic Ref:{" "}
                                    </span>
                                    <span className="font-mono text-[#22354A]">
                                      {err.diagnosticId}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}
                            <div className="sm:col-span-2 lg:col-span-3">
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                                Actual Error
                              </div>
                              <div className="mt-0.5 break-words font-medium text-[#7D2121]">
                                {err.reason}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {trimmedQuery && errors.length > 0 && (
        <div className="border-t border-[#F0D5D5] bg-[#FDF9F9] px-4 py-1.5 text-[11px] text-brown-muted">
          Showing {filteredErrors.length} of {errors.length} failed record(s).
          Excel download includes all {errors.length} failed record(s).
        </div>
      )}
    </section>
  );
}

interface SmartImportModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

type ModalStep = "upload" | "preview" | "importing" | "result";

export function SmartImportModal({
  open,
  onClose,
  onSuccess,
}: SmartImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const pollJobRef = useRef<((jobId: string, attempt?: number) => Promise<void>) | null>(null);
  const errorCursorRef = useRef<number>(0);
  const seenErrorKeysRef = useRef<Set<string>>(new Set());

  const [step, setStep] = useState<ModalStep>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [excelPassword, setExcelPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordNeeded, setPasswordNeeded] = useState(false);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [sheetHeaders, setSheetHeaders] = useState<string[]>([]);
  const [sheetRowCount, setSheetRowCount] = useState(0);
  const [inspecting, setInspecting] = useState(false);
  const [columnMapping, setColumnMapping] = useState<
    Record<ImportFieldKey, string>
  >({} as Record<ImportFieldKey, string>);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [liveJob, setLiveJob] = useState<LiveImportJob | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  // Browser exit protection while importing is active
  useEffect(() => {
    if (!open || step !== "importing") return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        "Customer data is being imported. Are you sure you want to leave this page?";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [open, step]);

  // Cleanup polling timer on unmount
  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  const pollJobStatus = useCallback(
    async (jobId: string, attempt = 0) => {
      if (activeJobIdRef.current !== jobId) return;
      try {
        const cursor = errorCursorRef.current;
        const res = await fetch(
          `/api/customers/import/status/${jobId}?afterErrorCount=${cursor}`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { job: LiveImportJob };
        if (activeJobIdRef.current !== jobId) return;

        setReconnecting(false);

        const incomingErrors = data.job.newErrors ?? data.job.errors ?? [];
        const uniqueNewErrors: ImportRowError[] = [];
        for (const err of incomingErrors) {
          const key = getErrorKey(err);
          if (!seenErrorKeysRef.current.has(key)) {
            seenErrorKeysRef.current.add(key);
            uniqueNewErrors.push(err);
          }
        }
        if (typeof data.job.totalErrorCount === "number") {
          errorCursorRef.current = Math.max(
            errorCursorRef.current,
            data.job.totalErrorCount
          );
        } else {
          errorCursorRef.current += incomingErrors.length;
        }

        setLiveJob((prev) => ({
          ...data.job,
          errors:
            uniqueNewErrors.length > 0
              ? [...(prev?.errors ?? []), ...uniqueNewErrors]
              : prev?.errors ?? [],
        }));

        if (data.job.status === "running") {
          pollTimerRef.current = setTimeout(() => {
            void pollJobRef.current?.(jobId, 0);
          }, 400);
        } else {
          stopPolling();
          activeJobIdRef.current = null;
          setStep("result");
          if (data.job.status === "completed") {
            onSuccess(
              `Customer data imported successfully! ${data.job.oldUpdated} OLD updated, ${data.job.newCreated} NEW created.`
            );
          } else if (data.job.status === "partial") {
            onSuccess(
              `Import completed with ${data.job.failed} failed row(s). ${data.job.successful} succeeded.`
            );
          }
        }
      } catch {
        // Temporary network interruption: do NOT start a duplicate import, keep polling same jobId
        if (activeJobIdRef.current !== jobId) return;
        setReconnecting(true);
        const delay = Math.min(4000, 800 + attempt * 500);
        pollTimerRef.current = setTimeout(() => {
          void pollJobRef.current?.(jobId, attempt + 1);
        }, delay);
      }
    },
    [onSuccess, stopPolling]
  );

  useEffect(() => {
    pollJobRef.current = pollJobStatus;
  }, [pollJobStatus]);

  if (!open) return null;

  const isImporting = step === "importing";

  const resetAll = () => {
    stopPolling();
    activeJobIdRef.current = null;
    errorCursorRef.current = 0;
    seenErrorKeysRef.current = new Set();
    setStep("upload");
    setFile(null);
    setExcelPassword("");
    setShowPassword(false);
    setPasswordNeeded(false);
    setSheetNames([]);
    setSelectedSheet("");
    setSheetHeaders([]);
    setSheetRowCount(0);
    setInspecting(false);
    setColumnMapping({} as Record<ImportFieldKey, string>);
    setLoading(false);
    setError(null);
    setPreview(null);
    setLiveJob(null);
    setReconnecting(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClose = () => {
    if (isImporting) return; // Prevent accidental close during active import
    resetAll();
    onClose();
  };

  const inspectWorkbook = async (
    targetFile: File,
    sheetName?: string,
    passwordOverride?: string
  ) => {
    setInspecting(true);
    setError(null);
    setSheetHeaders([]);
    setSheetRowCount(0);
    try {
      const fd = new FormData();
      fd.append("file", targetFile);
      if (sheetName) fd.append("sheetName", sheetName);
      const pwd =
        passwordOverride !== undefined ? passwordOverride : excelPassword;
      if (pwd) fd.append("password", pwd);

      const res = await fetch("/api/customers/import/inspect", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        if (
          data.code === "PASSWORD_REQUIRED" ||
          data.code === "INCORRECT_PASSWORD"
        ) {
          setPasswordNeeded(true);
        }
        setError(data.error || "Unable to parse workbook.");
        return;
      }

      setPasswordNeeded(false);
      setSheetNames(data.sheetNames || []);
      setSelectedSheet(data.selectedSheet || "");
      setSheetHeaders(data.headers || []);
      setSheetRowCount(data.rowCount || 0);
      setColumnMapping(
        data.autoMapping || ({} as Record<ImportFieldKey, string>)
      );
    } catch {
      setError("Network error while reading Excel workbook on the server.");
    } finally {
      setInspecting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] || null;
    setFile(selected);
    setError(null);
    setPreview(null);
    setLiveJob(null);
    setPasswordNeeded(false);
    setSheetNames([]);
    setSelectedSheet("");
    setSheetHeaders([]);
    setSheetRowCount(0);
    if (!selected) return;

    const lower = selected.name.toLowerCase();
    if (lower.endsWith(".csv")) {
      setError(
        "Unsupported file format: CSV files are not accepted. Please upload a .xlsx or .xls Excel workbook."
      );
      return;
    }
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
      setError(
        "Unsupported file format. Please upload a valid .xlsx or .xls Excel workbook."
      );
      return;
    }

    await inspectWorkbook(selected);
  };

  const handleSheetChange = async (newSheet: string) => {
    setSelectedSheet(newSheet);
    if (file) {
      await inspectWorkbook(file, newSheet);
    }
  };

  const handlePreview = async () => {
    if (!file) return;
    if (!columnMapping.loanNumber) {
      setError(
        "Missing Loan_no column mapping. Please select which Excel column maps to Loan_no."
      );
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (selectedSheet) fd.append("sheetName", selectedSheet);
      if (excelPassword) fd.append("password", excelPassword);
      fd.append("columnMapping", JSON.stringify(columnMapping));

      const res = await fetch("/api/customers/import/preview", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to generate import preview.");
        return;
      }
      setPreview(data);
      setStep("preview");
    } catch {
      setError("Network error while generating preview.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!file || isImporting || loading) return;
    setLoading(true);
    setError(null);
    setReconnecting(false);

    // Reset incremental error cursor & deduplication state
    errorCursorRef.current = 0;
    seenErrorKeysRef.current = new Set();

    // Immediately show live importing screen starting from 0 / total
    const expectedTotal = preview?.summary.totalRows ?? 0;
    setLiveJob({
      jobId: "starting",
      status: "running",
      totalRecords: expectedTotal,
      processed: 0,
      successful: 0,
      failed: 0,
      remaining: expectedTotal,
      oldUpdated: 0,
      newCreated: 0,
      unchanged: 0,
      feedbackAdded: 0,
      errors: [],
      errorMessage: null,
    });
    setStep("importing");

    try {
      const fd = new FormData();
      fd.append("file", file);
      if (selectedSheet) fd.append("sheetName", selectedSheet);
      if (excelPassword) fd.append("password", excelPassword);
      fd.append("columnMapping", JSON.stringify(columnMapping));

      const res = await fetch("/api/customers/import", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.job?.jobId) {
        setError(data.error || "Failed to start Excel import.");
        setStep("preview");
        return;
      }

      const job: LiveImportJob = data.job;
      activeJobIdRef.current = job.jobId;
      seenErrorKeysRef.current = new Set(job.errors.map(getErrorKey));
      errorCursorRef.current = job.errors.length;
      setLiveJob(job);
      pollTimerRef.current = setTimeout(() => {
        void pollJobStatus(job.jobId, 0);
      }, 300);
    } catch {
      setError(
        "Could not start the import due to a network error. Please verify your connection and try again."
      );
      setStep("preview");
    } finally {
      setLoading(false);
    }
  };

  const downloadErrorReport = async (errs: ImportRowError[]) => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(
      errs.map((e) => ({
        "Excel Row Number": e.row,
        Loan_no: e.loanNumber || "—",
        CustomerName: e.customerName || "—",
        "Failed Field": e.field || "—",
        "Original Value": e.originalValue || "—",
        Stage: e.stage || "—",
        "Prisma Code": e.prismaCode || "—",
        SQLSTATE: e.sqlState || "—",
        "Diagnostic Ref": e.diagnosticId || "—",
        "Actual Error": e.reason,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Failed Records");
    XLSX.writeFile(
      wb,
      `reliable-associate-failed-records-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const progressPct =
    liveJob && liveJob.totalRecords > 0
      ? Math.min(100, (liveJob.processed / liveJob.totalRecords) * 100)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#22354A]/55 p-2 backdrop-blur-[1px] sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-border-warm bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border-warm px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-olive-soft text-[#0082C8]">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#22354A]">
                {step === "importing"
                  ? "Importing Customer Data..."
                  : "Smart Excel Import (Automatic Loan_no Matching)"}
              </h2>
              <p className="text-xs text-brown-muted">
                {step === "upload" &&
                  "Step 1 of 3 — Upload workbook and confirm column mapping."}
                {step === "preview" &&
                  "Step 2 of 3 — Review OLD vs NEW matches and diagnostics before importing."}
                {step === "importing" &&
                  "Please do not close or refresh this page while records are being processed."}
                {step === "result" &&
                  "Step 3 of 3 — Import complete. Review final summary below."}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isImporting}
            onClick={handleClose}
            className="rounded-lg p-1.5 text-brown-muted hover:bg-cream-soft hover:text-[#22354A] disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-5 sm:px-6">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-[#E9C2C2] bg-[#FDF2F2] px-3.5 py-2.5 text-sm text-[#7D2121]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Upload & Mapping */}
          {step === "upload" && (
            <div className="space-y-4">
              <div className="rounded-lg border border-olive-border bg-olive-soft/70 px-4 py-3 text-xs text-[#22354A]">
                Matching is automatic using <strong>Loan_no</strong>: existing
                records are classified as <strong>OLD</strong> (only changed
                non-blank fields updated; feedback history preserved) and new
                records as <strong>NEW</strong>.
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-brown-muted">
                  Select Excel File (.xlsx or .xls)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  onChange={handleFileChange}
                  className="w-full rounded-lg border border-border-warm bg-white px-3 py-2 text-sm text-[#22354A] file:mr-3 file:rounded-md file:border-0 file:bg-olive-soft file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#0082C8]"
                />
                {inspecting && (
                  <p className="mt-2 text-xs font-medium text-[#0082C8]">
                    Reading workbook and detecting worksheets...
                  </p>
                )}
              </div>

              {/* Password (Optional) */}
              <div>
                <label
                  htmlFor="excel-password-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-brown-muted"
                >
                  Password (Optional)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brown-muted" />
                    <input
                      id="excel-password-input"
                      type={showPassword ? "text" : "password"}
                      autoComplete="off"
                      value={excelPassword}
                      onChange={(e) => setExcelPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && file) {
                          e.preventDefault();
                          void inspectWorkbook(
                            file,
                            selectedSheet || undefined,
                            excelPassword
                          );
                        }
                      }}
                      placeholder="Enter Excel file password"
                      className={`min-h-[42px] w-full rounded-lg border bg-white py-2 pl-9 pr-10 text-base text-[#22354A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 sm:text-sm ${
                        passwordNeeded
                          ? "border-[#0082C8] focus:border-[#0082C8] focus:ring-[#0082C8]/25"
                          : "border-border-warm focus:border-[#0082C8] focus:ring-[#0082C8]/20"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-brown-muted hover:text-[#22354A]"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {file &&
                    (passwordNeeded ||
                      (excelPassword && sheetHeaders.length === 0)) && (
                      <button
                        type="button"
                        disabled={inspecting || !excelPassword}
                        onClick={() =>
                          void inspectWorkbook(
                            file,
                            selectedSheet || undefined,
                            excelPassword
                          )
                        }
                        className="min-h-[42px] shrink-0 rounded-lg bg-[#0082C8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#006EA9] disabled:opacity-60"
                      >
                        {inspecting ? "Unlocking..." : "Unlock & Read"}
                      </button>
                    )}
                </div>
                <p className="mt-1 text-[11px] text-brown-muted">
                  Leave blank for unprotected Excel files. Passwords are never
                  saved or logged.
                </p>
              </div>

              {sheetNames.length > 1 && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-brown-muted">
                    Select Worksheet ({sheetNames.length} sheets found)
                  </label>
                  <select
                    value={selectedSheet}
                    disabled={inspecting}
                    onChange={(e) => void handleSheetChange(e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-border-warm bg-white px-3 py-2 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none focus:ring-2 focus:ring-[#0082C8]/20"
                  >
                    {sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {sheetHeaders.length > 0 && (
                <div className="rounded-lg border border-border-warm bg-cream/70 p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#22354A]">
                      Confirm Column Mapping
                    </h3>
                    <span className="rounded-full border border-olive-border bg-olive-soft px-2.5 py-0.5 text-[11px] font-semibold text-[#0082C8]">
                      {sheetRowCount} rows detected
                    </span>
                  </div>
                  <div className="grid max-h-72 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                    {IMPORT_FIELDS.map((field) => (
                      <div key={field.key} className="space-y-1">
                        <label className="block text-[11px] font-semibold text-[#22354A]">
                          {field.label}
                          {field.required && (
                            <span className="ml-0.5 text-[#9B2C2C]">*</span>
                          )}
                        </label>
                        <select
                          value={columnMapping[field.key] || ""}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({
                              ...prev,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="w-full rounded-md border border-border-warm bg-white px-2 py-1.5 text-xs text-[#22354A] focus:border-[#0082C8] focus:outline-none"
                        >
                          <option value="">— Not mapped —</option>
                          {sheetHeaders.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Preview */}
          {step === "preview" && preview && (
            <div className="space-y-5">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: "Total Excel Rows", val: preview.summary.totalRows, cls: "text-[#22354A]" },
                  { label: "OLD Customers", val: preview.summary.oldCount, cls: "text-[#22354A]" },
                  { label: "NEW Customers", val: preview.summary.newCount, cls: "text-[#0082C8]" },
                  { label: "With Changes", val: preview.summary.withChangesCount, cls: "text-[#0082C8]" },
                  { label: "Without Changes", val: preview.summary.withoutChangesCount, cls: "text-brown-muted" },
                  { label: "Invalid Rows", val: preview.summary.errorCount, cls: "text-[#9B2C2C]" },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-lg border border-border-warm bg-cream/60 px-3 py-2.5"
                  >
                    <div className="text-[11px] font-medium text-brown-muted">
                      {s.label}
                    </div>
                    <div className={`mt-0.5 text-lg font-bold tabular-nums ${s.cls}`}>
                      {s.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* Unmapped Columns Notice */}
              {preview.diagnostics &&
                preview.diagnostics.unmappedHeaders.length > 0 && (
                  <div className="rounded-lg border border-[#EAD5AE] bg-[#FEF6E7] px-4 py-3 text-xs text-[#7A4E10]">
                    <strong>Unmapped Excel columns detected:</strong>{" "}
                    {preview.diagnostics.unmappedHeaders.join(", ")}. Go back to
                    Step 1 if any of these should be mapped.
                  </div>
                )}

              {/* Diagnostic Preview (First 5 Rows) */}
              {preview.diagnostics &&
                preview.diagnostics.sampleRows.length > 0 && (
                  <section className="overflow-hidden rounded-lg border border-border-warm">
                    <div className="bg-cream-soft px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#22354A]">
                      Import Diagnostics — First{" "}
                      {preview.diagnostics.sampleRows.length} Row(s)
                    </div>
                    <div className="max-h-56 overflow-auto">
                      <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                        <thead className="bg-cream/80 text-brown-muted">
                          <tr>
                            <th className="px-3 py-2">Row</th>
                            <th className="px-3 py-2">Status</th>
                            <th className="px-3 py-2">
                              Original Header → ERP Field: Parsed Value
                            </th>
                            <th className="px-3 py-2">Result</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-warm">
                          {preview.diagnostics.sampleRows.map((d) => (
                            <tr key={d.row} className="align-top">
                              <td className="px-3 py-2 tabular-nums text-brown-muted">
                                {d.row}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                    d.status === "OLD"
                                      ? "bg-[#22354A] text-white"
                                      : d.status === "NEW"
                                      ? "border border-olive-border bg-olive-soft text-[#0082C8]"
                                      : "border border-[#E9C2C2] bg-[#FDF2F2] text-[#9B2C2C]"
                                  }`}
                                >
                                  {d.status}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                <div className="space-y-1">
                                  {d.fields.map((f) => (
                                    <div
                                      key={f.erpField}
                                      className="flex flex-wrap items-baseline gap-x-1.5 text-[#22354A]"
                                    >
                                      <span className="font-semibold text-[#22354A]">
                                        {f.erpField}:
                                      </span>
                                      <span className="break-words text-[#22354A]">
                                        {f.parsedValue}
                                      </span>
                                      {f.excelHeader &&
                                        f.excelHeader !== f.erpField && (
                                          <span className="text-[10px] text-brown-muted">
                                            ({f.excelHeader})
                                          </span>
                                        )}
                                    </div>
                                  ))}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-brown-muted">
                                {d.message}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

              {/* Section 1: OLD Customers */}
              <section className="overflow-hidden rounded-lg border border-border-warm">
                <div className="flex items-center justify-between bg-[#22354A] px-4 py-2.5 text-white">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                    <RefreshCw className="h-3.5 w-3.5" />
                    Section 1 — OLD Customers ({preview.oldCustomers.length})
                  </div>
                </div>
                {preview.oldCustomers.length === 0 ? (
                  <p className="px-4 py-5 text-center text-xs text-brown-muted">
                    No matching existing Loan_no records found.
                  </p>
                ) : (
                  <div className="max-h-60 overflow-auto">
                    <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                      <thead className="bg-cream-soft text-brown-muted">
                        <tr>
                          <th className="px-3 py-2">Loan_no</th>
                          <th className="px-3 py-2">CustomerName</th>
                          <th className="px-3 py-2">
                            Fields Changed (Existing → Imported)
                          </th>
                          <th className="px-3 py-2">Feedback Update</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-warm">
                        {preview.oldCustomers.map((o) => (
                          <tr key={o.row} className="align-top">
                            <td className="px-3 py-2 font-semibold text-[#22354A] tabular-nums">
                              <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
                                <span>{o.loanNumber}</span>
                                <span className="inline-flex shrink-0 items-center rounded bg-[#22354A] px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white">
                                  OLD
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-[#22354A]">
                              {o.customerName}
                            </td>
                            <td className="px-3 py-2">
                              {o.changes.length === 0 ? (
                                <span className="text-brown-muted">
                                  No field changes
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  {o.changes.map((ch) => (
                                    <div key={ch.field} className="text-[#22354A]">
                                      <strong>{ch.label}:</strong>{" "}
                                      <span className="text-brown-muted line-through">
                                        {ch.oldValue}
                                      </span>{" "}
                                      →{" "}
                                      <span className="font-semibold text-[#0082C8]">
                                        {ch.newValue}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2">
                              {o.feedbackAction === "APPEND" && (
                                <span className="rounded border border-olive-border bg-olive-soft px-2 py-0.5 font-medium text-[#0082C8]">
                                  Append ({o.feedbackDateStr})
                                </span>
                              )}
                              {o.feedbackAction === "DUPLICATE_SKIPPED" && (
                                <span className="rounded bg-cream-soft px-2 py-0.5 text-brown-muted">
                                  Already exists (skipped)
                                </span>
                              )}
                              {o.feedbackAction === "NONE" && (
                                <span className="text-brown-muted">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Section 2: NEW Customers */}
              <section className="overflow-hidden rounded-lg border border-border-warm">
                <div className="flex items-center justify-between bg-[#0082C8] px-4 py-2.5 text-white">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                    <UserPlus className="h-3.5 w-3.5" />
                    Section 2 — NEW Customers ({preview.newCustomers.length})
                  </div>
                </div>
                {preview.newCustomers.length === 0 ? (
                  <p className="px-4 py-5 text-center text-xs text-brown-muted">
                    No new Loan_no records to create.
                  </p>
                ) : (
                  <div className="max-h-52 overflow-auto">
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                      <thead className="bg-cream-soft text-brown-muted">
                        <tr>
                          <th className="px-3 py-2">Loan_no</th>
                          <th className="px-3 py-2">CustomerName</th>
                          <th className="px-3 py-2">Mobile</th>
                          <th className="px-3 py-2">Branch</th>
                          <th className="px-3 py-2">Assigned To</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-warm">
                        {preview.newCustomers.map((n) => (
                          <tr key={n.row}>
                            <td className="px-3 py-2 font-semibold text-[#22354A] tabular-nums">
                              <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
                                <span>{n.loanNumber}</span>
                                <span className="inline-flex shrink-0 items-center rounded border border-olive-border bg-olive-soft px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#0082C8]">
                                  NEW
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-[#22354A]">
                              {n.customerName}
                            </td>
                            <td className="px-3 py-2 text-[#22354A] tabular-nums">
                              {n.mobile}
                            </td>
                            <td className="px-3 py-2 text-brown-muted">
                              {n.branchName}
                            </td>
                            <td className="px-3 py-2 text-brown-muted">
                              {n.assignedTo || "Unassigned"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Invalid Optional Fields Warnings (Imported as NULL / Existing Preserved) */}
              {preview.warnings && preview.warnings.length > 0 && (
                <section className="overflow-hidden rounded-lg border border-[#EAD5AE] bg-white">
                  <div className="flex items-center justify-between bg-[#FEF6E7] px-4 py-2.5 text-[#7A4E10]">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Invalid Fields — Safely Handled ({preview.warnings.length})
                    </div>
                    <span className="text-[11px] font-medium">
                      Rows will still import
                    </span>
                  </div>
                  <div className="max-h-52 overflow-auto">
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-[#FDF3DC] text-[#7A4E10]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Row</th>
                          <th className="px-3 py-2 font-semibold">Loan_no</th>
                          <th className="px-3 py-2 font-semibold">Field</th>
                          <th className="px-3 py-2 font-semibold">Original Value</th>
                          <th className="px-3 py-2 font-semibold">Action</th>
                          <th className="px-3 py-2 font-semibold">Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0DFBA]">
                        {preview.warnings.map((w, idx) => (
                          <tr key={`${w.row}-${w.field}-${idx}`}>
                            <td className="px-3 py-2 tabular-nums">{w.row}</td>
                            <td className="px-3 py-2 font-semibold text-[#22354A] tabular-nums">
                              {w.loanNumber}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-[#7A4E10]">
                              {w.field}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-[#22354A]">
                              {w.originalValue}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  w.action === "NULL"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-[#22354A]"
                                }`}
                              >
                                {w.action === "NULL"
                                  ? "Blank (NULL)"
                                  : "Keep Existing"}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[#7A4E10]">
                              {w.message}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Section 3: Import Errors */}
              {preview.errors.length > 0 && (
                <FailedRecordsPanel
                  errors={preview.errors}
                  title="Section 3 — Import Errors"
                  onDownload={() => void downloadErrorReport(preview.errors)}
                />
              )}
            </div>
          )}

          {/* LIVE IMPORTING SCREEN */}
          {step === "importing" && liveJob && (
            <div className="space-y-6 py-4">
              <div className="flex flex-col items-center text-center">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-olive-soft text-[#0082C8]">
                  <Loader2 className="h-7 w-7 animate-spin" />
                </div>
                <h3 className="text-xl font-bold text-[#22354A]">
                  Importing Customer Data...
                </h3>
                <p className="mt-1.5 max-w-md text-sm text-brown-muted">
                  Your customer data is being imported. Please wait while we
                  process your records. Do not close or refresh this page.
                </p>
              </div>

              {reconnecting && (
                <div className="flex items-center justify-center gap-2 rounded-lg border border-[#EAD5AE] bg-[#FEF6E7] px-4 py-2.5 text-xs font-medium text-[#7A4E10]">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  <span>
                    Connection interrupted. Reconnecting to your import job...
                  </span>
                </div>
              )}

              {/* Live Counter + Progress Bar */}
              <div className="rounded-xl border border-border-warm bg-cream/60 p-5">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="text-lg font-bold text-[#22354A] tabular-nums">
                    {liveJob.processed.toLocaleString("en-IN")} /{" "}
                    {liveJob.totalRecords.toLocaleString("en-IN")} Records
                    Processed
                  </div>
                  <div className="text-sm font-bold text-[#0082C8] tabular-nums">
                    {progressPct.toFixed(2)}%
                  </div>
                </div>
                <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#E5EDF4]">
                  <div
                    className="h-full rounded-full bg-[#0082C8] transition-all duration-300 ease-out"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Live Statistics */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  { label: "Total Records", val: liveJob.totalRecords, cls: "text-[#22354A]" },
                  { label: "Processed", val: liveJob.processed, cls: "text-[#0082C8]" },
                  { label: "Successful", val: liveJob.successful, cls: "text-[#0F766E]" },
                  { label: "Failed", val: liveJob.failed, cls: "text-[#9B2C2C]" },
                  { label: "Remaining", val: liveJob.remaining, cls: "text-brown-muted" },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-lg border border-border-warm bg-white p-3.5 text-center"
                  >
                    <div className="text-[11px] font-medium text-brown-muted">
                      {stat.label}
                    </div>
                    <div
                      className={`mt-1 text-xl font-bold tabular-nums ${stat.cls}`}
                    >
                      {stat.val.toLocaleString("en-IN")}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: "OLD Updated", val: liveJob.oldUpdated },
                  { label: "NEW Created", val: liveJob.newCreated },
                  { label: "Unchanged", val: liveJob.unchanged },
                  { label: "Feedback Added", val: liveJob.feedbackAdded },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-lg border border-border-warm bg-cream/50 px-3 py-2 text-center text-xs"
                  >
                    <span className="text-brown-muted">{s.label}: </span>
                    <strong className="font-semibold text-[#22354A] tabular-nums">
                      {s.val.toLocaleString("en-IN")}
                    </strong>
                  </div>
                ))}
              </div>

              {/* Live Failed Records Panel */}
              <FailedRecordsPanel
                errors={liveJob.errors}
                title="Failed Records"
                emptyMessage="No failed records so far. Any row that fails validation or saving will appear here immediately."
                onDownload={() => void downloadErrorReport(liveJob.errors)}
              />
            </div>
          )}

          {/* STEP 3: Final Summary */}
          {step === "result" && liveJob && (
            <div className="space-y-4">
              <div
                className={`flex items-center gap-2.5 rounded-lg border px-4 py-3 text-sm font-semibold ${
                  liveJob.status === "completed"
                    ? "border-olive-border bg-olive-soft text-[#0082C8]"
                    : liveJob.status === "partial"
                    ? "border-[#EAD5AE] bg-[#FEF6E7] text-[#7A4E10]"
                    : "border-[#E9C2C2] bg-[#FDF2F2] text-[#9B2C2C]"
                }`}
              >
                {liveJob.status === "completed" ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                ) : (
                  <AlertCircle className="h-5 w-5 shrink-0" />
                )}
                <span>
                  {liveJob.status === "completed" &&
                    "Customer data imported successfully!"}
                  {liveJob.status === "partial" &&
                    "Import completed, but some records could not be imported. Please review the failed records."}
                  {liveJob.status === "failed" &&
                    (liveJob.errorMessage ||
                      "Import could not be completed. Please check the error details and try again safely.")}
                </span>
              </div>

              <div className="overflow-hidden rounded-lg border border-border-warm">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-cream-soft text-xs font-semibold uppercase tracking-wide text-brown-muted">
                    <tr>
                      <th className="px-4 py-2.5 text-left">Import Summary</th>
                      <th className="px-4 py-2.5 text-right">Count</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-warm">
                    {[
                      { label: "Total Records", val: liveJob.totalRecords },
                      { label: "Successful", val: liveJob.successful },
                      { label: "Failed", val: liveJob.failed },
                      { label: "OLD Customers Updated", val: liveJob.oldUpdated },
                      { label: "NEW Customers Created", val: liveJob.newCreated },
                      { label: "Unchanged", val: liveJob.unchanged },
                      { label: "Feedback Added", val: liveJob.feedbackAdded },
                    ].map((row) => (
                      <tr key={row.label}>
                        <td className="px-4 py-2.5 text-[#22354A]">
                          {row.label}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-[#22354A] tabular-nums">
                          {row.val.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {liveJob.errors.length > 0 && (
                <FailedRecordsPanel
                  errors={liveJob.errors}
                  title="Failed Records"
                  onDownload={() => void downloadErrorReport(liveJob.errors)}
                />
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2.5 border-t border-border-warm bg-cream/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            {step === "preview" && (
              <button
                type="button"
                disabled={loading}
                onClick={() => setStep("upload")}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-warm bg-white px-4 py-2 text-sm font-medium text-[#22354A] hover:bg-cream-soft disabled:opacity-60 sm:w-auto"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Mapping
              </button>
            )}
            {step === "result" && (
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-warm bg-white px-4 py-2 text-sm font-medium text-[#22354A] hover:bg-cream-soft sm:w-auto"
              >
                <Upload className="h-4 w-4" />
                Import Another File
              </button>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            {step !== "importing" && (
              <button
                type="button"
                disabled={loading}
                onClick={handleClose}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-60 ${
                  step === "result"
                    ? "bg-[#0082C8] font-semibold text-white hover:bg-[#006EA9]"
                    : "border border-border-warm bg-white text-[#22354A] hover:bg-cream-soft"
                }`}
              >
                {step === "result" ? "View Customers" : "Cancel"}
              </button>
            )}
            {step === "upload" && (
              <button
                type="button"
                disabled={
                  !file || sheetHeaders.length === 0 || loading || inspecting
                }
                onClick={() => void handlePreview()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0082C8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#006EA9] disabled:opacity-60"
              >
                {loading ? "Analyzing..." : "Preview Import"}
              </button>
            )}
            {step === "preview" && (
              <button
                type="button"
                disabled={
                  loading ||
                  ((preview?.oldCustomers.length ?? 0) === 0 &&
                    (preview?.newCustomers.length ?? 0) === 0)
                }
                onClick={() => void handleConfirmImport()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0082C8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#006EA9] disabled:opacity-60"
              >
                <Upload className="h-4 w-4" />
                {loading ? "Starting..." : "Import"}
              </button>
            )}
            {step === "importing" && (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-brown-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0082C8]" />
                Import in progress...
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
