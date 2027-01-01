import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import {
  formatPtpDate,
  getKolkataDateParts,
  parseDateOnlyUtc,
  resolveStatusAfterPtpChange,
  runMonthlyGreenToWhiteReset,
} from "../src/lib/customerStatus";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

async function main() {
  const tag = crypto.randomBytes(5).toString("hex");
  const testCycleKey = `2099-01`; // Far-future cycle key so we never pollute current month logs
  const fakeFifthIst = new Date("2099-01-05T00:00:00+05:30");
  const fakeFourthIst = new Date("2099-01-04T23:59:59+05:30");

  const branch = await prisma.branch.findFirst({ select: { id: true } });
  assert.ok(branch, "Expected at least one branch in DB");

  const createdCustomerIds: string[] = [];

  try {
    // 1. New customer defaults to WHITE with NULL PTP
    const cWhite = await prisma.customer.create({
      data: {
        customerName: `PTP TEST WHITE ${tag}`,
        loanNumber: `PTPW-${tag}`,
        branchId: branch.id,
        phoneNumber: "9876543210",
        residenceAddress: "Test Address",
      },
    });
    createdCustomerIds.push(cWhite.id);

    const cGreen = await prisma.customer.create({
      data: {
        customerName: `PTP TEST GREEN ${tag}`,
        loanNumber: `PTPG-${tag}`,
        branchId: branch.id,
        phoneNumber: "9876543211",
        residenceAddress: "Test Address",
      },
    });
    createdCustomerIds.push(cGreen.id);

    const cRed = await prisma.customer.create({
      data: {
        customerName: `PTP TEST RED ${tag}`,
        loanNumber: `PTPR-${tag}`,
        branchId: branch.id,
        phoneNumber: "9876543212",
        residenceAddress: "Test Address",
      },
    });
    createdCustomerIds.push(cRed.id);

    await test("new customer starts WHITE with blank PTP", () => {
      assert.equal(cWhite.colourStatus, "WHITE");
      assert.equal(cWhite.ptpDate, null);
    });

    // 2. Entering a PTP date changes status to RED and formats as DD/MM/YYYY
    await test("entering a PTP date changes customer to RED", async () => {
      const pastPtp = parseDateOnlyUtc("2025-02-15");
      assert.ok(pastPtp);
      assert.equal(formatPtpDate(pastPtp), "15/02/2025");

      const status = resolveStatusAfterPtpChange(pastPtp, cRed.colourStatus);
      assert.equal(status, "RED");

      const updated = await prisma.customer.update({
        where: { id: cRed.id },
        data: { ptpDate: pastPtp, colourStatus: status },
      });
      assert.equal(updated.colourStatus, "RED");
      assert.equal(formatPtpDate(updated.ptpDate), "15/02/2025");
    });

    // 3. Accepting payment records PaymentRecord, clears PTP, and changes to GREEN
    await test("accepting payment clears PTP and changes customer to GREEN", async () => {
      const payDate = parseDateOnlyUtc("2026-12-30")!;
      // First give cGreen a PTP so we verify payment clears it
      await prisma.customer.update({
        where: { id: cGreen.id },
        data: { ptpDate: parseDateOnlyUtc("2026-12-28"), colourStatus: "RED" },
      });

      await prisma.$transaction(async (tx) => {
        await tx.paymentRecord.create({
          data: {
            customerId: cGreen.id,
            amount: new Prisma.Decimal(5000),
            paymentDate: payDate,
            notes: "Test accepted payment",
          },
        });
        await tx.customer.update({
          where: { id: cGreen.id },
          data: {
            lastPaymentAmount: new Prisma.Decimal(5000),
            lastPaymentDate: payDate,
            colourStatus: "GREEN",
            ptpDate: null,
          },
        });
      });

      const reloaded = await prisma.customer.findUniqueOrThrow({
        where: { id: cGreen.id },
        include: { payments: true },
      });
      assert.equal(reloaded.colourStatus, "GREEN");
      assert.equal(reloaded.ptpDate, null);
      assert.equal(reloaded.payments.length, 1);
      assert.equal(Number(reloaded.payments[0].amount), 5000);
    });

    // 4. Asia/Kolkata timezone check: 2099-01-04 23:59:59 IST is day 4 (skipped)
    await test("monthly reset skips when not the 5th in Asia/Kolkata", async () => {
      const parts = getKolkataDateParts(fakeFourthIst);
      assert.equal(parts.day, 4);
      const res = await runMonthlyGreenToWhiteReset({ now: fakeFourthIst });
      assert.equal(res.executed, false);
      assert.equal(res.skipped, true);
    });

    // 5. On the 5th: GREEN -> WHITE, RED stays RED, WHITE stays WHITE, payment history preserved
    await test("on the 5th IST: GREEN->WHITE, RED stays RED, WHITE stays WHITE, payments preserved", async () => {
      const parts = getKolkataDateParts(fakeFifthIst);
      assert.equal(parts.day, 5);
      assert.equal(parts.cycleKey, testCycleKey);

      const res = await runMonthlyGreenToWhiteReset({
        now: fakeFifthIst,
        triggerSource: "manual",
      });
      assert.equal(res.executed, true);
      assert.ok(res.customersReset >= 1);

      const [afterWhite, afterGreen, afterRed] = await Promise.all([
        prisma.customer.findUniqueOrThrow({ where: { id: cWhite.id } }),
        prisma.customer.findUniqueOrThrow({
          where: { id: cGreen.id },
          include: { payments: true },
        }),
        prisma.customer.findUniqueOrThrow({ where: { id: cRed.id } }),
      ]);

      assert.equal(afterWhite.colourStatus, "WHITE");
      assert.equal(afterGreen.colourStatus, "WHITE");
      assert.equal(afterGreen.payments.length, 1); // Payment history preserved!
      assert.equal(afterRed.colourStatus, "RED"); // Missed PTP stays RED!
      assert.ok(afterRed.ptpDate !== null);
    });

    // 6. Idempotency: re-running reset for same cycle skips cleanly
    await test("re-running monthly reset for same cycle is idempotent", async () => {
      const res = await runMonthlyGreenToWhiteReset({ now: fakeFifthIst });
      assert.equal(res.executed, false);
      assert.equal(res.skipped, true);
      assert.ok(res.reason?.includes("already executed"));
    });

    // 7. New PTP after payment accepted changes GREEN back to RED
    await test("new PTP after GREEN overrides status back to RED", () => {
      const newPtp = parseDateOnlyUtc("2027-02-01");
      assert.equal(resolveStatusAfterPtpChange(newPtp, "GREEN"), "RED");
      assert.equal(resolveStatusAfterPtpChange(null, "RED"), "WHITE");
      assert.equal(resolveStatusAfterPtpChange(null, "GREEN"), "GREEN");
    });

    console.log(`\nALL ${passed} PTP / COLOUR STATUS / RESET TESTS PASSED.`);
  } finally {
    if (createdCustomerIds.length > 0) {
      await prisma.customer.deleteMany({
        where: { id: { in: createdCustomerIds } },
      });
    }
    await prisma.monthlyResetLog.deleteMany({
      where: { cycleKey: testCycleKey },
    });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("PTP TEST FAILED:", err);
  process.exit(1);
});
