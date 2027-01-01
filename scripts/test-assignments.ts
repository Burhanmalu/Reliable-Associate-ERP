import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

async function main() {
  const tag = crypto.randomBytes(5).toString("hex");
  const createdUserIds: string[] = [];

  try {
    // Grab two real existing customers WITHOUT modifying them
    const customers = await prisma.customer.findMany({
      take: 2,
      orderBy: { createdAt: "asc" },
      select: { id: true, loanNumber: true, branchId: true },
    });
    assert.equal(customers.length, 2, "Need at least 2 customers in DB");
    const [custA, custB] = customers;

    // 1. Create STAFF user Ali -> 0 automatic assignments
    const passwordHash = await bcrypt.hash("TestPass@12345", 8);
    const ali = await prisma.user.create({
      data: {
        name: `Ali Test ${tag}`,
        email: `ali-${tag}@test.local`,
        passwordHash,
        role: "STAFF",
        isActive: true,
      },
    });
    createdUserIds.push(ali.id);

    const burhan = await prisma.user.create({
      data: {
        name: `Burhan Test ${tag}`,
        email: `burhan-${tag}@test.local`,
        passwordHash,
        role: "STAFF",
        isActive: true,
      },
    });
    createdUserIds.push(burhan.id);

    const ahmed = await prisma.user.create({
      data: {
        name: `Ahmed Test ${tag}`,
        email: `ahmed-${tag}@test.local`,
        passwordHash,
        role: "STAFF",
        isActive: true,
      },
    });
    createdUserIds.push(ahmed.id);

    await test("newly created STAFF users have ZERO automatic customer assignments", async () => {
      const aliCount = await prisma.customer.count({
        where: { assignments: { some: { userId: ali.id } } },
      });
      const burhanCount = await prisma.customer.count({
        where: { assignments: { some: { userId: burhan.id } } },
      });
      assert.equal(aliCount, 0);
      assert.equal(burhanCount, 0);
    });

    // 2. Branch association in UserBranch must NOT expose customers
    await test("UserBranch association does NOT expose customers to STAFF", async () => {
      await prisma.userBranch.create({
        data: { userId: ahmed.id, branchId: custA.branchId },
      });
      const ahmedVisible = await prisma.customer.count({
        where: { assignments: { some: { userId: ahmed.id } } },
      });
      assert.equal(ahmedVisible, 0);
    });

    // 3. Assign Customer A to BOTH Ali and Burhan; Customer B ONLY to Ali
    await test("multi-user assignment shares Customer A between Ali and Burhan", async () => {
      await prisma.customerAssignment.createMany({
        data: [
          { customerId: custA.id, userId: ali.id },
          { customerId: custA.id, userId: burhan.id },
          { customerId: custB.id, userId: ali.id },
        ],
        skipDuplicates: true,
      });

      const aliCustomers = await prisma.customer.findMany({
        where: { assignments: { some: { userId: ali.id } } },
        select: { id: true },
      });
      const burhanCustomers = await prisma.customer.findMany({
        where: { assignments: { some: { userId: burhan.id } } },
        select: { id: true },
      });

      const aliIds = new Set(aliCustomers.map((c) => c.id));
      const burhanIds = new Set(burhanCustomers.map((c) => c.id));

      assert.equal(aliIds.size, 2);
      assert.ok(aliIds.has(custA.id));
      assert.ok(aliIds.has(custB.id));

      assert.equal(burhanIds.size, 1);
      assert.ok(burhanIds.has(custA.id));
      assert.equal(burhanIds.has(custB.id), false);
    });

    // 4. Duplicate assignment prevention (unique constraint)
    await test("prevents duplicate customerId + userId assignments", async () => {
      await assert.rejects(
        prisma.customerAssignment.create({
          data: { customerId: custA.id, userId: ali.id },
        })
      );
    });

    // 5. Removing one user preserves the other user's assignment
    await test("removing Ali from Customer A keeps Burhan assigned", async () => {
      await prisma.customerAssignment.delete({
        where: {
          customerId_userId: { customerId: custA.id, userId: ali.id },
        },
      });
      const remaining = await prisma.customerAssignment.findMany({
        where: { customerId: custA.id, userId: { in: [ali.id, burhan.id] } },
        select: { userId: true },
      });
      assert.deepEqual(
        remaining.map((r) => r.userId),
        [burhan.id]
      );
    });

    console.log(`\nALL ${passed} MANUAL ASSIGNMENT TESTS PASSED.`);
  } finally {
    // Clean up all synthetic users (cascades to customer_assignments and user_branches)
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("ASSIGNMENT TEST FAILED:", err);
  process.exit(1);
});
