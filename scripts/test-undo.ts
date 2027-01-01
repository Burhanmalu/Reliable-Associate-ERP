import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import {
  dateOnlyKey,
  parseDateOnlyUtc,
  runMonthlyGreenToWhiteReset,
  undoMonthlyResetBatch,
} from "../src/lib/customerStatus";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

async function main() {
  const tag = crypto.randomBytes(5).toString("hex");
  const testCycleKey = "2098-05";
  const fakeFifth = new Date("2098-05-05T01:00:00+05:30");

  const branch = await prisma.branch.findFirst({ select: { id: true } });
  assert.ok(branch);

  const createdCustomerIds: string[] = [];
  let createdBatchId: string | null = null;

  try {
    const c1 = await prisma.customer.create({
      data: {
        customerName: `UNDO TEST 1 ${tag}`,
        loanNumber: `UNDO1-${tag}`,
        branchId: branch.id,
        phoneNumber: "9876543210",
        residenceAddress: "Test Addr",
      },
    });
    createdCustomerIds.push(c1.id);

    const c2 = await prisma.customer.create({
      data: {
        customerName: `UNDO TEST 2 ${tag}`,
        loanNumber: `UNDO2-${tag}`,
        branchId: branch.id,
        phoneNumber: "9876543211",
        residenceAddress: "Test Addr",
        colourStatus: "GREEN",
      },
    });
    createdCustomerIds.push(c2.id);

    const c3 = await prisma.customer.create({
      data: {
        customerName: `UNDO TEST 3 ${tag}`,
        loanNumber: `UNDO3-${tag}`,
        branchId: branch.id,
        phoneNumber: "9876543212",
        residenceAddress: "Test Addr",
        colourStatus: "GREEN",
      },
    });
    createdCustomerIds.push(c3.id);

    // 1. Undo an incorrect PTP date (WHITE -> RED, then back to WHITE + null PTP)
    await test("undoes an incorrect PTP date and records permanent UNDO audit", async () => {
      const ptpDate = parseDateOnlyUtc("2027-01-10")!;
      await prisma.customer.update({
        where: { id: c1.id },
        data: { ptpDate, colourStatus: "RED" },
      });
      const audit = await prisma.statusChangeAudit.create({
        data: {
          customerId: c1.id,
          loanNumber: c1.loanNumber,
          actionType: "PTP_SET",
          previousPtpDate: null,
          newPtpDate: ptpDate,
          previousStatus: "WHITE",
          newStatus: "RED",
          changedByName: "Test Admin",
          source: "MANUAL",
        },
      });

      // Perform undo transaction (same logic as API)
      const current = await prisma.customer.findUniqueOrThrow({ where: { id: c1.id } });
      assert.equal(current.colourStatus, audit.newStatus);
      assert.equal(dateOnlyKey(current.ptpDate), dateOnlyKey(audit.newPtpDate));

      await prisma.$transaction([
        prisma.customer.update({
          where: { id: c1.id },
          data: { ptpDate: audit.previousPtpDate, colourStatus: audit.previousStatus },
        }),
        prisma.statusChangeAudit.update({
          where: { id: audit.id },
          data: { undoneAt: new Date(), undoneByName: "Test Admin" },
        }),
        prisma.statusChangeAudit.create({
          data: {
            customerId: c1.id,
            loanNumber: c1.loanNumber,
            actionType: "UNDO",
            previousPtpDate: current.ptpDate,
            newPtpDate: audit.previousPtpDate,
            previousStatus: current.colourStatus,
            newStatus: audit.previousStatus,
            changedByName: "Test Admin",
            revertedLogId: audit.id,
            source: "MANUAL",
          },
        }),
      ]);

      const after = await prisma.customer.findUniqueOrThrow({
        where: { id: c1.id },
        include: { statusAudits: true },
      });
      assert.equal(after.colourStatus, "WHITE");
      assert.equal(after.ptpDate, null);
      assert.equal(after.statusAudits.length, 2); // Original + UNDO both preserved
    });

    // 2. Payment record is NOT deleted when reverting status
    await test("payment records remain intact when colour status changes are undone", async () => {
      await prisma.paymentRecord.create({
        data: {
          customerId: c2.id,
          amount: new Prisma.Decimal(2500),
          paymentDate: parseDateOnlyUtc("2027-01-01")!,
          notes: "Keep me",
        },
      });
      const resetRes = await runMonthlyGreenToWhiteReset({
        now: fakeFifth,
        triggerSource: "manual",
      });
      assert.equal(resetRes.executed, true);
      assert.ok(resetRes.batchId);
      createdBatchId = resetRes.batchId;

      // Simulate a subsequent manual PTP change on c3 AFTER the reset
      const newPtp = parseDateOnlyUtc("2027-01-20")!;
      await prisma.customer.update({
        where: { id: c3.id },
        data: { ptpDate: newPtp, colourStatus: "RED" },
      });
      await prisma.statusChangeAudit.create({
        data: {
          customerId: c3.id,
          loanNumber: c3.loanNumber,
          actionType: "PTP_SET",
          previousPtpDate: null,
          newPtpDate: newPtp,
          previousStatus: "WHITE",
          newStatus: "RED",
          changedByName: "Staff After Reset",
          source: "MANUAL",
        },
      });

      // Undo the entire monthly reset batch
      const undoRes = await undoMonthlyResetBatch({
        batchId: createdBatchId,
        adminId: "test-admin",
        adminName: "Test Admin",
      });

      assert.ok(undoRes.restoredCount >= 1);
      // c3 MUST be skipped because it received a newer PTP after reset
      assert.ok(undoRes.skipped.some((s) => s.customerId === c3.id));

      const afterC2 = await prisma.customer.findUniqueOrThrow({
        where: { id: c2.id },
        include: { payments: true },
      });
      const afterC3 = await prisma.customer.findUniqueOrThrow({
        where: { id: c3.id },
      });

      assert.equal(afterC2.colourStatus, "GREEN"); // Restored!
      assert.equal(afterC2.payments.length, 1); // Payment preserved!
      assert.equal(afterC3.colourStatus, "RED"); // NOT overwritten!
    });

    // 3. Double undo is rejected
    await test("prevents undoing an already-undone monthly reset batch twice", async () => {
      assert.ok(createdBatchId);
      await assert.rejects(
        undoMonthlyResetBatch({
          batchId: createdBatchId,
          adminId: "test-admin",
          adminName: "Test Admin",
        }),
        /ALREADY_UNDONE/
      );
    });

    console.log(`\nALL ${passed} UNDO & AUDIT SAFETY TESTS PASSED.`);
  } finally {
    if (createdCustomerIds.length > 0) {
      await prisma.customer.deleteMany({
        where: { id: { in: createdCustomerIds } },
      });
    }
    if (createdBatchId) {
      await prisma.monthlyResetLog.deleteMany({ where: { id: createdBatchId } });
    }
    await prisma.monthlyResetLog.deleteMany({
      where: { cycleKey: testCycleKey },
    });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("UNDO TEST FAILED:", err);
  process.exit(1);
});
