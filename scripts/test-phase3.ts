import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  analyzeSmartImport,
  parseExcelDate,
  parseExcelNumber,
  readExcelRowsFromBuffer,
} from "../src/lib/smartImport";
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
      assert.equal(mapping.noOfEmiReceived, "No_Of_EMI_Received");
      assert.equal(mapping.lastPaymentDate, "LAST PAY DATE");
    });

    await test("parses .xlsx with leading zeros and legacy .xls (BIFF8)", () => {
      const xlsxBuf = buildWorkbookBuffer(
        [{ Loan_no: "00123456", CustomerName: "TEST ALPHA", No_Of_EMI_Received: "-" }],
        "xlsx"
      );
      assert.equal(readExcelRowsFromBuffer(xlsxBuf).rows[0].Loan_no, "00123456");

      const xlsBuf = buildWorkbookBuffer(
        [{ Loan_no: "00998877", CustomerName: "LEGACY XLS" }],
        "biff8"
      );
      assert.equal(readExcelRowsFromBuffer(xlsBuf).rows[0].Loan_no, "00998877");
    });

    await test("parseExcelDate handles valid dates, serials, invalid numbers, and invalid text", () => {
      const validDmy = parseExcelDate("15/06/2025", "DD/MM/YYYY");
      assert.equal(validDmy.invalid, false);
      assert.equal(validDmy.value?.toISOString().slice(0, 10), "2025-06-15");

      const validMdy = parseExcelDate("06/15/2025", "MM/DD/YYYY");
      assert.equal(validMdy.invalid, false);
      assert.equal(validMdy.value?.toISOString().slice(0, 10), "2025-06-15");

      const validSerial = parseExcelDate(45658); // 2025-01-01
      assert.equal(validSerial.invalid, false);
      assert.equal(validSerial.value?.toISOString().slice(0, 10), "2025-01-01");

      const validSerialStr = parseExcelDate("45658");
      assert.equal(validSerialStr.invalid, false);
      assert.equal(validSerialStr.value?.toISOString().slice(0, 10), "2025-01-01");

      const validJsDate = parseExcelDate(new Date("2025-03-10"));
      assert.equal(validJsDate.invalid, false);
      assert.equal(validJsDate.value?.toISOString().slice(0, 10), "2025-03-10");

      const badNum = parseExcelDate(99999999);
      assert.equal(badNum.invalid, true);
      assert.equal(badNum.value, null);

      const badText = parseExcelDate("not-a-date");
      assert.equal(badText.invalid, true);
      assert.equal(badText.value, null);

      const badCalendar = parseExcelDate("99/99/2025");
      assert.equal(badCalendar.invalid, true);
      assert.equal(badCalendar.value, null);
    });

    await test("parseExcelNumber handles currency/commas, overflow, and invalid text", () => {
      assert.equal(parseExcelNumber("₹1,25,000.50").value, 125000.5);
      assert.equal(parseExcelNumber("abc").invalid, true);
      assert.equal(parseExcelNumber("abc").value, null);
      assert.equal(parseExcelNumber("999999999999", { isInt: true }).invalid, true);
      assert.equal(parseExcelNumber("999999999999", { isInt: true }).value, null);
      assert.equal(parseExcelNumber("-").value, null);
      assert.equal(parseExcelNumber("-").invalid, false);
    });

    await test("analyzeSmartImport safely imports rows with invalid optional fields as NULL/PRESERVED", async () => {
      const existing = await prisma.customer.findFirst({
        select: { loanNumber: true, customerName: true },
      });
      assert.ok(existing);

      const testRows = [
        // Row 2: OLD match with invalid date -> must PRESERVE existing, NOT fail row!
        {
          Loan_no: existing.loanNumber,
          CustomerName: existing.customerName,
          "LAST PAY DATE": "invalid-date",
          No_Of_EMI_Received: "abc",
        },
        // Row 3: NEW with invalid optional date, numeric, and phone -> must still import with NULL!
        {
          Loan_no: "SYNTH-SAFE-001",
          CustomerName: "SYNTHETIC SAFE",
          Mobile: "12345",
          POS: "₹12,500",
          "LAST PAY DATE": "9999999",
          No_Of_EMI_Received: "xyz",
          Branch: "INDORE-SF",
        },
        // Row 4: Duplicate Loan_no -> mandatory error
        {
          Loan_no: "SYNTH-SAFE-001",
          CustomerName: "DUP",
        },
        // Row 5: Missing Loan_no -> mandatory error
        {
          Loan_no: "",
          CustomerName: "NO LOAN",
        },
      ];

      const headers = [
        "Loan_no",
        "CustomerName",
        "Mobile",
        "POS",
        "Branch",
        "No_Of_EMI_Received",
        "LAST PAY DATE",
      ];

      const analysis = await analyzeSmartImport(testRows, headers);
      // Both valid rows (OLD + NEW) succeeded despite invalid optional fields!
      assert.equal(analysis.summary.oldCount, 1);
      assert.equal(analysis.summary.newCount, 1);
      // Only mandatory errors (duplicate + missing Loan_no)
      assert.equal(analysis.summary.errorCount, 2);
      // Warnings recorded for all invalid optional fields!
      assert.equal(analysis.summary.warningCount, 5);

      const parsedNew = analysis.parsedByRow.get(3);
      assert.ok(parsedNew);
      assert.equal(parsedNew.pos, 12500); // Valid field preserved!
      assert.equal(parsedNew.lastPaymentDate, null); // Invalid date -> NULL!
      assert.equal(parsedNew.noOfEmiReceived, null); // Invalid numeric -> NULL!
      assert.equal(parsedNew.phoneNumber, ""); // Invalid phone -> blank!

      const oldWarnings = analysis.warnings.filter((w) => w.row === 2);
      assert.ok(oldWarnings.every((w) => w.action === "PRESERVED"));

      const newWarnings = analysis.warnings.filter((w) => w.row === 3);
      assert.ok(newWarnings.every((w) => w.action === "NULL"));
    });

    console.log(`\nALL ${passed} EXCEL SAFE-CONVERSION TESTS PASSED.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
