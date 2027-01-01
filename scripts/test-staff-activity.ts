import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../src/lib/prisma";
import {
  getKolkataDayBoundsUtc,
  getKolkataTodayIso,
  recordStaffActivity,
} from "../src/lib/staffActivity";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

async function main() {
  const tag = crypto.randomBytes(5).toString("hex");
  const testStaffId = `act-staff-${tag}`;
  const createdIds: string[] = [];

  try {
    // 1. Recording multiple activity types persists permanently
    await test("records business activities across multiple staff/types and counts unread", async () => {
      await recordStaffActivity({
        staffUserId: testStaffId,
        staffName: `Ali Test ${tag}`,
        loanNumber: "60755941",
        customerName: "TEST CUSTOMER",
        activityType: "FEEDBACK_ADDED",
        description: "Test feedback entry",
        newValue: "Promised to call tomorrow",
        source: "MANUAL",
      });
      await recordStaffActivity({
        staffUserId: testStaffId,
        staffName: `Ali Test ${tag}`,
        loanNumber: "60755941",
        customerName: "TEST CUSTOMER",
        activityType: "PTP_UPDATED",
        description: "PTP updated",
        previousValue: "— (WHITE)",
        newValue: "10/01/2027 (RED)",
        source: "MANUAL",
      });

      const rows = await prisma.staffActivity.findMany({
        where: { staffUserId: testStaffId },
        orderBy: { createdAt: "asc" },
      });
      assert.equal(rows.length, 2);
      createdIds.push(...rows.map((r) => r.id));
      assert.equal(rows[0].isRead, false);
      assert.equal(rows[1].activityType, "PTP_UPDATED");
    });

    // 2. Asia/Kolkata day bounds include today's activities
    await test("Asia/Kolkata day bounds accurately match today's activities", async () => {
      const todayIso = getKolkataTodayIso();
      const { start, end } = getKolkataDayBoundsUtc(todayIso);
      const count = await prisma.staffActivity.count({
        where: {
          staffUserId: testStaffId,
          createdAt: { gte: start, lte: end },
        },
      });
      assert.equal(count, 2);
    });

    // 3. Mark as read updates unread status accurately
    await test("marking activities read clears unread flag", async () => {
      await prisma.staffActivity.updateMany({
        where: { id: { in: createdIds } },
        data: { isRead: true },
      });
      const stillUnread = await prisma.staffActivity.count({
        where: { id: { in: createdIds }, isRead: false },
      });
      assert.equal(stillUnread, 0);
    });

    // 4. Transaction rollback leaves zero false activity logs
    await test("failed transaction does NOT persist a false activity log", async () => {
      const rollbackStaffId = `rb-${tag}`;
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          await recordStaffActivity(
            {
              staffUserId: rollbackStaffId,
              staffName: "Rollback User",
              activityType: "PAYMENT_RECORDED",
              description: "Should roll back",
            },
            tx
          );
          throw new Error("Simulated DB failure");
        })
      );
      const leaked = await prisma.staffActivity.count({
        where: { staffUserId: rollbackStaffId },
      });
      assert.equal(leaked, 0);
    });

    console.log(`\nALL ${passed} STAFF ACTIVITY TESTS PASSED.`);
  } finally {
    if (createdIds.length > 0) {
      await prisma.staffActivity.deleteMany({
        where: { id: { in: createdIds } },
      });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("STAFF ACTIVITY TEST FAILED:", err);
  process.exit(1);
});
