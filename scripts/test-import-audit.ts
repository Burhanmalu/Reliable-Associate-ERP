import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import { analyzeSmartImport } from "../src/lib/smartImport";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

async function main() {
  const tag = crypto.randomBytes(5).toString("hex");
  const createdUserIds: string[] = [];
  const createdCustomerIds: string[] = [];

  try {
    const branches = await prisma.branch.findMany({ take: 2, select: { id: true, branchName: true } });
    assert.ok(branches.length >= 2, "Need at least 2 branches in DB");
    const [b1, b2] = branches;

    const hash = await bcrypt.hash("AuditPass@123", 8);
    const ali = await prisma.user.create({
      data: { name: `Audit Ali ${tag}`, email: `aali-${tag}@test.local`, passwordHash: hash, role: "STAFF" },
    });
    const burhan = await prisma.user.create({
      data: { name: `Audit Burhan ${tag}`, email: `aburhan-${tag}@test.local`, passwordHash: hash, role: "STAFF" },
    });
    createdUserIds.push(ali.id, burhan.id);

    const cust = await prisma.customer.create({
      data: {
        customerName: `AUDIT CUST ${tag}`,
        loanNumber: `AUD-${tag}`,
        branchId: b1.id,
        hub: "OLD HUB",
        phoneNumber: "9876543210",
        residenceAddress: "Old Addr",
        pos: new Prisma.Decimal(10000),
        ptpDate: new Date("2027-01-15T00:00:00.000Z"),
        colourStatus: "RED",
        assignments: {
          create: [{ userId: ali.id }, { userId: burhan.id }],
        },
        references: {
          create: [{ referenceNumber: 1, name: "Ref One", mobileNumber: "9111111111" }],
        },
        feedbacks: {
          create: [{ feedback: "Initial audit remark", feedbackDate: new Date("2027-01-01T00:00:00.000Z") }],
        },
        payments: {
          create: [{ amount: new Prisma.Decimal(2500), paymentDate: new Date("2027-01-01T00:00:00.000Z"), notes: "Audit payment" }],
        },
      },
    });
    createdCustomerIds.push(cust.id);

    const headers = [
      "Loan_no",
      "CustomerName",
      "POS",
      "Branch",
      "Hub",
      "Assigned To",
      "LAST PAY DATE",
      "Feedback",
      "Feedback_Date",
    ];

    // 1. Blank / "-" / missing Assigned To preserves multi-user assignments and reports no removal
    await test("OLD customer with blank/dash Assigned To & changed Branch/Hub preserves all assignments", async () => {
      const analysis = await analyzeSmartImport(
        [
          {
            Loan_no: cust.loanNumber,
            CustomerName: `AUDIT CUST UPDATED ${tag}`,
            POS: "15000",
            Branch: b2.branchName,
            Hub: "NEW HUB",
            "Assigned To": "-",
            "LAST PAY DATE": "invalid-date",
            Feedback: "Initial audit remark",
            Feedback_Date: "01/01/2027",
          },
        ],
        headers
      );
      assert.equal(analysis.summary.oldCount, 1);
      assert.equal(analysis.summary.errorCount, 0);
      const old = analysis.oldCustomers[0];
      // Must NOT propose removing or changing Assigned To
      assert.equal(old.changes.some((c) => c.field === "assignedTo"), false);
      // Duplicate feedback skipped
      assert.equal(old.feedbackAction, "DUPLICATE_SKIPPED");
      // Invalid date warned as PRESERVED
      assert.ok(analysis.warnings.some((w) => w.field === "LAST PAY DATE" && w.action === "PRESERVED"));
      const parsed = analysis.parsedByRow.get(2)!;
      assert.equal(parsed.assignedToUserId, null);
      assert.equal(parsed.lastPaymentDate, null);
    });

    // 2. Round-trip multi-user comma-separated export string does NOT fail the row
    await test("round-trip comma-separated Assigned To preserves assignments with warning", async () => {
      const analysis = await analyzeSmartImport(
        [
          {
            Loan_no: cust.loanNumber,
            CustomerName: cust.customerName,
            "Assigned To": `${ali.name}, ${burhan.name}`,
          },
        ],
        headers
      );
      assert.equal(analysis.summary.oldCount, 1);
      assert.equal(analysis.summary.errorCount, 0);
      assert.ok(analysis.warnings.some((w) => w.field === "Assigned To" && w.action === "PRESERVED"));
    });

    // 3. Invalid single Assigned To emits warning, does NOT fail row
    await test("invalid single Assigned To warns and preserves existing assignments", async () => {
      const analysis = await analyzeSmartImport(
        [
          {
            Loan_no: cust.loanNumber,
            CustomerName: cust.customerName,
            "Assigned To": "Nonexistent Person",
          },
        ],
        headers
      );
      assert.equal(analysis.summary.oldCount, 1);
      assert.equal(analysis.summary.errorCount, 0);
      assert.ok(analysis.warnings.some((w) => w.field === "Assigned To" && w.action === "PRESERVED"));
    });

    // 4. NEW customer without Assigned To gets ZERO automatic assignment
    await test("NEW customer without Assigned To stays unassigned even when Branch exists", async () => {
      const analysis = await analyzeSmartImport(
        [
          {
            Loan_no: `AUDNEW-${tag}`,
            CustomerName: "NEW UNASSIGNED",
            Branch: b1.branchName,
            "Assigned To": "",
          },
        ],
        headers
      );
      assert.equal(analysis.summary.newCount, 1);
      assert.equal(analysis.newCustomers[0].assignedTo, null);
      assert.equal(analysis.parsedByRow.get(2)?.assignedToUserId, null);
    });

    // 5. Verify existing customer protected fields remain completely intact in DB
    await test("existing customer assignments, PTP, colour status, references, feedback & payments untouched", async () => {
      const dbCust = await prisma.customer.findUniqueOrThrow({
        where: { id: cust.id },
        include: { assignments: true, references: true, feedbacks: true, payments: true },
      });
      assert.equal(dbCust.assignments.length, 2);
      assert.equal(dbCust.colourStatus, "RED");
      assert.ok(dbCust.ptpDate !== null);
      assert.equal(dbCust.references.length, 1);
      assert.equal(dbCust.feedbacks.length, 1);
      assert.equal(dbCust.payments.length, 1);
    });

    console.log(`\nALL ${passed} IMPORT/EXPORT AUDIT TESTS PASSED.`);
  } finally {
    if (createdCustomerIds.length > 0) {
      await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("AUDIT TEST FAILED:", err);
  process.exit(1);
});
