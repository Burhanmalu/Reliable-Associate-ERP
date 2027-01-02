import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import {
  isTransientDbError,
  runInBatches,
  withTransientRetry,
} from "../src/lib/dbRetry";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

async function main() {
  await test("classifies transient Prisma error codes accurately", () => {
    for (const code of ["P1001", "P1002", "P1008", "P1017", "P2024", "P2028"]) {
      const err = new Prisma.PrismaClientKnownRequestError("temp error", {
        code,
        clientVersion: "6.19.3",
      });
      assert.equal(isTransientDbError(err), true, `Expected ${code} to be transient`);
    }
    for (const code of ["P2002", "P2003", "P2000", "P2020", "P2025"]) {
      const err = new Prisma.PrismaClientKnownRequestError("perm error", {
        code,
        clientVersion: "6.19.3",
      });
      assert.equal(isTransientDbError(err), false, `Expected ${code} to be permanent`);
    }
  });

  await test("retries transient P1001/P2028 errors and succeeds", async () => {
    let calls = 0;
    const { result, attempts } = await withTransientRetry(
      async () => {
        calls++;
        if (calls === 1) {
          throw new Prisma.PrismaClientKnownRequestError("Pooler unreachable", {
            code: "P1001",
            clientVersion: "6.19.3",
          });
        }
        if (calls === 2) {
          throw new Prisma.PrismaClientKnownRequestError("Tx expired", {
            code: "P2028",
            clientVersion: "6.19.3",
          });
        }
        return "committed";
      },
      { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 30 }
    );
    assert.equal(result, "committed");
    assert.equal(attempts, 3);
  });

  await test("never retries permanent P2002 constraint error", async () => {
    let calls = 0;
    await assert.rejects(
      withTransientRetry(
        async () => {
          calls++;
          throw new Prisma.PrismaClientKnownRequestError("Duplicate Loan_no", {
            code: "P2002",
            clientVersion: "6.19.3",
          });
        },
        { maxAttempts: 3, baseDelayMs: 10 }
      )
    );
    assert.equal(calls, 1);
  });

  await test("runInBatches bounds concurrency strictly", async () => {
    let active = 0;
    let maxActive = 0;
    const items = Array.from({ length: 18 }, (_, i) => i);
    await runInBatches(items, 5, async () => {
      active++;
      if (active > maxActive) maxActive = active;
      await new Promise((r) => setTimeout(r, 15));
      active--;
    });
    assert.ok(maxActive <= 5, `Max active ${maxActive} exceeded 5`);
    assert.equal(active, 0);
  });

  console.log(`\nALL ${passed} DB RETRY & BATCHING TESTS PASSED.`);
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
