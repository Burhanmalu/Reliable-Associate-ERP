import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { readExcelRowsFromBuffer, analyzeSmartImport } from "../src/lib/smartImport";
import { prisma } from "../src/lib/prisma";
import { autoMapHeaders } from "../src/lib/excelMapping";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

function buildWorkbookBuffer(
  rows: Array<Record<string, unknown>>,
  bookType: "xlsx" | "biff8" = "xlsx"
): Buffer {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType }) as Buffer;
}

async function main() {
  try {
    // 1. Auto-mapping & header normalization
    await test("autoMapHeaders maps standard ERP columns accurately", () => {
      const mapping = autoMapHeaders([
        "Loan_no",
        "CustomerName",
        "Mobile",
        "No_Of_EMI_Received",
        "LAST PAY DATE",
        "LPP+BCC_Due",
        "Branch",
        "CURRENT_DPD",
      ]);
      assert.equal(mapping.loanNumber, "Loan_no");
      assert.equal(mapping.customerName, "CustomerName");
      assert.equal(mapping.phoneNumber, "Mobile");
      assert.equal(mapping.noOfEmiReceived, "No_Of_EMI_Received");
      assert.equal(mapping.lastPaymentDate, "LAST PAY DATE");
      assert.equal(mapping.lppBccDue, "LPP+BCC_Due");
      assert.equal(mapping.branchName, "Branch");
      assert.equal(mapping.dpd, "CURRENT_DPD");
    });

    // 2. .xlsx parsing: preserves leading zeros, handles "-", "N/A", blank, dates
    await test("parses .xlsx with leading zeros, blank/dash values, and dates", () => {
      const buf = buildWorkbookBuffer(
        [
          {
            Loan_no: "00123456",
            CustomerName: "TEST ALPHA",
            Mobile: "9876543210",
            Branch: "INDORE-SF",
            No_Of_EMI_Received: "-",
            CURRENT_DPD: "N/A",
            "LAST PAY DATE": "15/06/2025",
          },
        ],
        "xlsx"
      );
      const res = readExcelRowsFromBuffer(buf);
      assert.equal(res.rows.length, 1);
      assert.equal(res.rows[0].Loan_no, "00123456");
      assert.equal(res.rows[0].No_Of_EMI_Received, "-");
    });

    // 3. Legacy .xls (BIFF8) parsing
    await test("parses legacy .xls (BIFF8) workbook cleanly", () => {
      const buf = buildWorkbookBuffer(
        [
          {
            Loan_no: "00998877",
            CustomerName: "LEGACY XLS TEST",
            Mobile: "9123456789",
            Branch: "MHOW-SF",
          },
        ],
        "biff8"
      );
      const res = readExcelRowsFromBuffer(buf);
      assert.equal(res.rows.length, 1);
      assert.equal(res.rows[0].Loan_no, "00998877");
      assert.equal(res.rows[0].CustomerName, "LEGACY XLS TEST");
    });

    // 4. Read-only analyzeSmartImport regression test (no DB writes!)
    await test("analyzeSmartImport detects OLD/NEW, duplicates, invalid phone/numeric/date", async () => {
      const existing = await prisma.customer.findFirst({
        select: { loanNumber: true, customerName: true },
      });
      assert.ok(existing, "Expected at least one customer in DB for read-only OLD match test");

      const testRows = [
        // Row 2: OLD match with blank fields (must NOT flag errors)
        {
          Loan_no: existing.loanNumber,
          CustomerName: existing.customerName,
          Mobile: "",
          No_Of_EMI_Received: "-",
        },
        // Row 3: NEW valid record
        {
          Loan_no: "SYNTH-NEW-99999999",
          CustomerName: "SYNTHETIC NEW",
          Mobile: "9876543210",
          Branch: "INDORE-SF",
        },
        // Row 4: Duplicate Loan_no within file
        {
          Loan_no: "SYNTH-NEW-99999999",
          CustomerName: "SYNTHETIC DUP",
          Mobile: "9876543210",
        },
        // Row 5: Missing Loan_no
        {
          Loan_no: "",
          CustomerName: "NO LOAN NO",
        },
        // Row 6: Invalid Mobile
        {
          Loan_no: "SYNTH-BAD-PHONE",
          CustomerName: "BAD PHONE",
          Mobile: "12345",
        },
        // Row 7: Invalid numeric No_Of_EMI_Received
        {
          Loan_no: "SYNTH-BAD-NUM",
          CustomerName: "BAD NUM",
          No_Of_EMI_Received: "abc",
        },
        // Row 8: Invalid date
        {
          Loan_no: "SYNTH-BAD-DATE",
          CustomerName: "BAD DATE",
          "LAST PAY DATE": "99/99/2025",
        },
      ];

      const headers = [
        "Loan_no",
        "CustomerName",
        "Mobile",
        "Branch",
        "No_Of_EMI_Received",
        "LAST PAY DATE",
      ];

      const analysis = await analyzeSmartImport(testRows, headers);
      assert.equal(analysis.summary.oldCount, 1);
      assert.equal(analysis.summary.newCount, 1);
      assert.equal(analysis.summary.errorCount, 5);

      const errByRow = new Map(analysis.errors.map((e) => [e.row, e]));
      assert.equal(errByRow.get(4)?.reason, "Duplicate Loan_no in uploaded Excel file");
      assert.equal(errByRow.get(5)?.reason, "Missing Loan_no");
      assert.equal(errByRow.get(6)?.field, "Mobile");
      assert.equal(errByRow.get(6)?.originalValue, "12345");
      assert.equal(errByRow.get(7)?.field, "No_Of_EMI_Received");
      assert.equal(errByRow.get(7)?.originalValue, "abc");
      assert.equal(errByRow.get(8)?.field, "LAST PAY DATE");
      assert.equal(errByRow.get(8)?.originalValue, "99/99/2025");
    });

    console.log(`\nALL ${passed} PHASE 3 EXCEL REGRESSION TESTS PASSED.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("PHASE 3 TEST FAILED:", err);
  process.exit(1);
});
