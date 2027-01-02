import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { ImportFieldKey } from "@/lib/excelMapping";
import {
  analyzeSmartImport,
  decryptExcelBufferIfNeeded,
  ExcelPasswordError,
  readExcelRowsFromBuffer,
  SmartImportAnalysis,
  validateExcelUpload,
} from "@/lib/smartImport";
import {
  createImportJob,
  findActiveImportJobForUser,
  flushImportJob,
  updateImportJob,
} from "@/lib/importJobStore";
import { classifyImportRowException } from "@/lib/importErrorClassifier";
import { recordStaffActivity } from "@/lib/staffActivity";
import { runInBatches, withTransientRetry } from "@/lib/dbRetry";

const IMPORT_CONCURRENCY = 5;

async function runImportJob(
  jobId: string,
  analysis: SmartImportAnalysis,
  ownerName: string,
  ownerUserId: string
) {
  try {
    const branchCache = new Map<string, string>();
    const existingBranches = await prisma.branch.findMany();
    for (const b of existingBranches) {
      branchCache.set(b.branchName.toLowerCase().trim(), b.id);
    }

    const resolveBranchId = async (name: string): Promise<string> => {
      const key = name.toLowerCase().trim();
      const hit = branchCache.get(key);
      if (hit) return hit;
      const created = await prisma.branch.create({
        data: { branchName: name.trim() },
      });
      branchCache.set(key, created.id);
      return created.id;
    };

    const toDec = (n: number | null) =>
      n !== null ? new Prisma.Decimal(n) : null;

    // 1. Process OLD customers in controlled concurrent batches (no fragile 5s interactive transaction!)
    await runInBatches(analysis.oldCustomers, IMPORT_CONCURRENCY, async (oldItem) => {
      const parsed = analysis.parsedByRow.get(oldItem.row);
      if (!parsed) {
        updateImportJob(jobId, (j) => {
          j.processed++;
          j.failed++;
          j.errors.push({
            row: oldItem.row,
            loanNumber: oldItem.loanNumber || "—",
            customerName: oldItem.customerName || "—",
            field: "Record",
            originalValue: "—",
            reason: "Parsed row missing during import execution",
            status: "FAILED",
          });
        });
        return;
      }

      // Skip unnecessary DB writes when nothing changed for this OLD customer
      if (
        oldItem.changes.length === 0 &&
        oldItem.feedbackAction !== "APPEND" &&
        !parsed.assignedToUserId
      ) {
        updateImportJob(jobId, (j) => {
          j.processed++;
          j.successful++;
          j.unchanged++;
        });
        return;
      }

      try {
        let resolvedBranchId: string | undefined;
        if (
          parsed.branchName &&
          oldItem.changes.some((c) => c.field === "branchName")
        ) {
          resolvedBranchId = await resolveBranchId(parsed.branchName);
        }

        const updateData: Prisma.CustomerUpdateInput = {
          customerType: "OLD",
        };

        if (parsed.customerName) updateData.customerName = parsed.customerName;
        if (parsed.fatherName) updateData.fatherName = parsed.fatherName;
        if (parsed.spouseName) updateData.spouseName = parsed.spouseName;
        if (parsed.motherName) updateData.motherName = parsed.motherName;
        if (parsed.dateOfBirth) updateData.dateOfBirth = parsed.dateOfBirth;
        if (parsed.phoneNumber) updateData.phoneNumber = parsed.phoneNumber;
        if (parsed.companyName) updateData.companyName = parsed.companyName;
        if (resolvedBranchId) {
          updateData.branch = { connect: { id: resolvedBranchId } };
        }
        if (parsed.hub) updateData.hub = parsed.hub;
        if (parsed.residenceAddress)
          updateData.residenceAddress = parsed.residenceAddress;
        if (parsed.officeAddress)
          updateData.officeAddress = parsed.officeAddress;
        if (parsed.landmark) updateData.landmark = parsed.landmark;
        if (parsed.dpd !== null) updateData.dpd = parsed.dpd;
        if (parsed.totalBounce !== null)
          updateData.totalBounce = parsed.totalBounce;
        if (parsed.noOfEmiReceived !== null)
          updateData.noOfEmiReceived = parsed.noOfEmiReceived;
        if (parsed.tenor !== null) updateData.tenor = parsed.tenor;
        if (parsed.disbDate) updateData.disbDate = parsed.disbDate;
        if (parsed.emiStartDate)
          updateData.emiStartDate = parsed.emiStartDate;
        if (parsed.lastEmiDate) updateData.lastEmiDate = parsed.lastEmiDate;
        if (parsed.pos !== null) updateData.pos = toDec(parsed.pos);
        if (parsed.totalAmountOverdue !== null)
          updateData.totalAmountOverdue = toDec(parsed.totalAmountOverdue);
        if (parsed.emiAmountOverdue !== null)
          updateData.emiAmountOverdue = toDec(parsed.emiAmountOverdue);
        if (parsed.emi !== null) updateData.emi = new Prisma.Decimal(parsed.emi);
        if (parsed.lppBccDue !== null)
          updateData.lppBccDue = toDec(parsed.lppBccDue);
        if (parsed.totalFinance !== null)
          updateData.totalFinance = toDec(parsed.totalFinance);
        if (parsed.lastPaymentAmount !== null)
          updateData.lastPaymentAmount = toDec(parsed.lastPaymentAmount);
        if (parsed.lastPaymentDate)
          updateData.lastPaymentDate = parsed.lastPaymentDate;

        await withTransientRetry(async () => {
          await prisma.customer.update({
            where: { id: oldItem.customerId },
            data: updateData,
          });

          const sideOps: Array<Promise<unknown>> = [];

          // Additive only: NEVER delete or replace existing CustomerAssignment rows on import
          if (parsed.assignedToUserId) {
            sideOps.push(
              prisma.customerAssignment.createMany({
                data: [
                  {
                    customerId: oldItem.customerId,
                    userId: parsed.assignedToUserId,
                  },
                ],
                skipDuplicates: true,
              })
            );
          }

          if (parsed.ref1Name || parsed.ref1Mobile) {
            sideOps.push(
              prisma.reference.upsert({
                where: {
                  customerId_referenceNumber: {
                    customerId: oldItem.customerId,
                    referenceNumber: 1,
                  },
                },
                update: {
                  ...(parsed.ref1Name ? { name: parsed.ref1Name } : {}),
                  ...(parsed.ref1Mobile ? { mobileNumber: parsed.ref1Mobile } : {}),
                },
                create: {
                  customerId: oldItem.customerId,
                  referenceNumber: 1,
                  name: parsed.ref1Name || "",
                  mobileNumber: parsed.ref1Mobile || "",
                },
              })
            );
          }

          if (parsed.ref2Name || parsed.ref2Mobile) {
            sideOps.push(
              prisma.reference.upsert({
                where: {
                  customerId_referenceNumber: {
                    customerId: oldItem.customerId,
                    referenceNumber: 2,
                  },
                },
                update: {
                  ...(parsed.ref2Name ? { name: parsed.ref2Name } : {}),
                  ...(parsed.ref2Mobile ? { mobileNumber: parsed.ref2Mobile } : {}),
                },
                create: {
                  customerId: oldItem.customerId,
                  referenceNumber: 2,
                  name: parsed.ref2Name || "",
                  mobileNumber: parsed.ref2Mobile || "",
                },
              })
            );
          }

          if (parsed.feedback && oldItem.feedbackAction === "APPEND") {
            sideOps.push(
              prisma.feedback.create({
                data: {
                  customerId: oldItem.customerId,
                  feedback: parsed.feedback,
                  feedbackDate: parsed.feedbackDate || new Date(),
                },
              })
            );
          }

          if (sideOps.length > 0) {
            await Promise.all(sideOps);
          }
        });

        updateImportJob(jobId, (j) => {
          j.processed++;
          j.successful++;
          if (oldItem.feedbackAction === "APPEND") j.feedbackAdded++;
          if (oldItem.hasChanges) j.oldUpdated++;
          else j.unchanged++;
        });
      } catch (rowErr) {
        const classified = classifyImportRowException({
          err: rowErr,
          stage: "DATABASE_UPDATE",
          row: oldItem.row,
          parsedRow: parsed,
        });
        updateImportJob(jobId, (j) => {
          j.processed++;
          j.failed++;
          j.errors.push({
            row: oldItem.row,
            loanNumber: oldItem.loanNumber || "—",
            customerName: parsed.customerName || oldItem.customerName || "—",
            field: classified.field,
            originalValue: classified.originalValue,
            reason: classified.reason,
            status: "FAILED",
            stage: classified.stage,
            prismaCode: classified.prismaCode,
            sqlState: classified.sqlState,
            dbMessage: classified.dbMessage,
            diagnosticId: classified.diagnosticId,
          });
        });
      }
    });

    // 2. Process NEW customers in controlled concurrent batches (single atomic nested create!)
    await runInBatches(analysis.newCustomers, IMPORT_CONCURRENCY, async (newItem) => {
      const parsed = analysis.parsedByRow.get(newItem.row);
      if (!parsed) {
        updateImportJob(jobId, (j) => {
          j.processed++;
          j.failed++;
          j.errors.push({
            row: newItem.row,
            loanNumber: newItem.loanNumber || "—",
            customerName: newItem.customerName || "—",
            field: "Record",
            originalValue: "—",
            reason: "Parsed row missing during import execution",
            status: "FAILED",
          });
        });
        return;
      }

      try {
        const branchId = await resolveBranchId(
          parsed.branchName || "Unassigned"
        );

        const refs: Array<{
          referenceNumber: number;
          name: string;
          mobileNumber: string;
        }> = [];
        if (parsed.ref1Name || parsed.ref1Mobile) {
          refs.push({
            referenceNumber: 1,
            name: parsed.ref1Name || "",
            mobileNumber: parsed.ref1Mobile || "",
          });
        }
        if (parsed.ref2Name || parsed.ref2Mobile) {
          refs.push({
            referenceNumber: 2,
            name: parsed.ref2Name || "",
            mobileNumber: parsed.ref2Mobile || "",
          });
        }

        const wasCreated = await withTransientRetry(async () => {
          // Verify directly against the database before creation (never trust preview classification alone)
          const alreadyCommitted = await prisma.customer.findUnique({
            where: { loanNumber: parsed.loanNumber },
            select: { id: true },
          });
          if (alreadyCommitted) {
            return false;
          }

          await prisma.customer.create({
            data: {
              loanNumber: parsed.loanNumber,
              customerType: "NEW",
              customerName: parsed.customerName,
              fatherName: parsed.fatherName,
              spouseName: parsed.spouseName,
              motherName: parsed.motherName,
              dateOfBirth: parsed.dateOfBirth,
              phoneNumber: parsed.phoneNumber,
              companyName: parsed.companyName,
              branchId,
              hub: parsed.hub,
              assignedToUserId: parsed.assignedToUserId,
              residenceAddress: parsed.residenceAddress,
              officeAddress: parsed.officeAddress,
              landmark: parsed.landmark,
              dpd: parsed.dpd ?? 0,
              totalBounce: parsed.totalBounce,
              noOfEmiReceived: parsed.noOfEmiReceived,
              tenor: parsed.tenor,
              disbDate: parsed.disbDate,
              emiStartDate: parsed.emiStartDate,
              lastEmiDate: parsed.lastEmiDate,
              pos: toDec(parsed.pos),
              totalAmountOverdue: toDec(parsed.totalAmountOverdue),
              emiAmountOverdue: toDec(parsed.emiAmountOverdue),
              emi: new Prisma.Decimal(parsed.emi ?? 0),
              lppBccDue: toDec(parsed.lppBccDue),
              totalFinance: toDec(parsed.totalFinance),
              lastPaymentAmount: toDec(parsed.lastPaymentAmount),
              lastPaymentDate: parsed.lastPaymentDate,
              assignments: parsed.assignedToUserId
                ? { create: { userId: parsed.assignedToUserId } }
                : undefined,
              references: refs.length > 0 ? { create: refs } : undefined,
              feedbacks: parsed.feedback
                ? {
                    create: {
                      feedback: parsed.feedback,
                      feedbackDate: parsed.feedbackDate || new Date(),
                    },
                  }
                : undefined,
            },
          });
          return true;
        });

        updateImportJob(jobId, (j) => {
          j.processed++;
          j.successful++;
          if (wasCreated) {
            j.newCreated++;
            if (parsed.feedback) j.feedbackAdded++;
          } else {
            j.unchanged++;
          }
        });
      } catch (rowErr) {
        const classified = classifyImportRowException({
          err: rowErr,
          stage: "DATABASE_INSERT",
          row: newItem.row,
          parsedRow: parsed,
        });
        updateImportJob(jobId, (j) => {
          j.processed++;
          j.failed++;
          j.errors.push({
            row: newItem.row,
            loanNumber: newItem.loanNumber || "—",
            customerName: parsed.customerName || newItem.customerName || "—",
            field: classified.field,
            originalValue: classified.originalValue,
            reason: classified.reason,
            status: "FAILED",
            stage: classified.stage,
            prismaCode: classified.prismaCode,
            sqlState: classified.sqlState,
            dbMessage: classified.dbMessage,
            diagnosticId: classified.diagnosticId,
          });
        });
      }
    });

    updateImportJob(
      jobId,
      (j) => {
        j.finishedAt = new Date().toISOString();
        j.status = j.failed > 0 ? (j.successful > 0 ? "partial" : "failed") : "completed";
      },
      true
    );
    await flushImportJob(jobId);

    const finalJobState = await import("@/lib/importJobStore").then((m) =>
      m.getImportJob(jobId)
    );
    if (finalJobState) {
      await recordStaffActivity({
        staffUserId: ownerUserId,
        staffName: ownerName,
        activityType: "EXCEL_IMPORT",
        description: `Excel import finished: ${finalJobState.oldUpdated} OLD updated, ${finalJobState.newCreated} NEW created, ${finalJobState.failed} failed`,
        newValue: `${finalJobState.successful}/${finalJobState.totalRecords} succeeded`,
        source: "EXCEL_IMPORT",
      });
    }
  } catch (err) {
    console.error("Import job fatal error:", err);
    updateImportJob(
      jobId,
      (j) => {
        j.status = "failed";
        j.errorMessage = "Import could not be completed due to an unexpected server error.";
        j.finishedAt = new Date().toISOString();
      },
      true
    );
    await flushImportJob(jobId);
  }
}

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

    // Concurrent / duplicate import guard: reject if this ADMIN already has a running import job
    const activeJob = await findActiveImportJobForUser(auth.session.userId);
    if (activeJob) {
      return NextResponse.json(
        {
          error:
            "An Excel import is already running for your account. Please wait for it to complete before starting another.",
          activeJobId: activeJob.jobId,
        },
        { status: 409 }
      );
    }

    const analysis = await analyzeSmartImport(rows, headers, customMapping);

    const job = await createImportJob({
      ownerUserId: auth.session.userId,
      totalRecords: analysis.summary.totalRows,
      initialErrors: analysis.errors,
    });

    // Launch real async background processing (does not block HTTP response)
    void runImportJob(
      job.jobId,
      analysis,
      auth.session.name,
      auth.session.userId
    );

    return NextResponse.json({ job }, { status: 202 });
  } catch (err) {
    if (err instanceof ExcelPasswordError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.code === "PASSWORD_REQUIRED" ? 422 : 400 }
      );
    }
    console.error(
      "Smart Excel import error:",
      err instanceof Error ? err.message : "Unknown error"
    );
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to start Excel import.",
      },
      { status: 400 }
    );
  }
}
