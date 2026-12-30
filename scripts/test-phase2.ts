import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../src/lib/prisma";
import {
  detectImageSignature,
  resolveSafeUploadPath,
  validateImageBuffer,
} from "../src/lib/storage";
import {
  checkLoginRateLimit,
  recordFailedLoginAttempt,
  resetLoginRateLimit,
} from "../src/lib/rateLimit";
import {
  createImportJob,
  findActiveImportJobForUser,
  flushImportJob,
  getImportJob,
  updateImportJob,
} from "../src/lib/importJobStore";
import { sanitizeDbErrorMessage } from "../src/lib/importErrorClassifier";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

function makeMinimalPng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR length = 13
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function makeMinimalJpeg(width: number, height: number): Buffer {
  return Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xc0, // SOF0
    0x00, 0x0b, // length
    0x08, // precision
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x03, // components
  ]);
}

function makeMinimalWebpVp8x(width: number, height: number): Buffer {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >> 8) & 0xff;
  buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >> 8) & 0xff;
  buf[29] = (h >> 16) & 0xff;
  return buf;
}

async function main() {
  const testRunId = crypto.randomBytes(6).toString("hex");
  const testRateKeys = [`ip:test-${testRunId}`, `email:test-${testRunId}@example.com`];
  const testOwnerId = `test-owner-${testRunId}`;
  let createdJobId: string | null = null;

  try {
    // 1. Image Magic-Byte & Dimension Tests
    await test("detects genuine PNG and dimensions", () => {
      const res = validateImageBuffer(makeMinimalPng(800, 600));
      assert.equal(res.error, undefined);
      assert.equal(res.info?.format, "png");
      assert.equal(res.info?.ext, ".png");
      assert.equal(res.info?.width, 800);
      assert.equal(res.info?.height, 600);
    });

    await test("detects genuine JPEG and dimensions", () => {
      const res = validateImageBuffer(makeMinimalJpeg(640, 480));
      assert.equal(res.error, undefined);
      assert.equal(res.info?.format, "jpeg");
      assert.equal(res.info?.ext, ".jpg");
      assert.equal(res.info?.width, 640);
      assert.equal(res.info?.height, 480);
    });

    await test("detects genuine WebP VP8X and dimensions", () => {
      const res = validateImageBuffer(makeMinimalWebpVp8x(500, 500));
      assert.equal(res.error, undefined);
      assert.equal(res.info?.format, "webp");
      assert.equal(res.info?.ext, ".webp");
      assert.equal(res.info?.width, 500);
      assert.equal(res.info?.height, 500);
    });

    await test("rejects renamed executable (.exe MZ header)", () => {
      const fakeExe = Buffer.from("MZ\x90\x00\x03\x00\x00\x00fake-executable-bytes");
      assert.equal(detectImageSignature(fakeExe), null);
      const res = validateImageBuffer(fakeExe);
      assert.ok(res.error);
    });

    await test("rejects SVG / HTML disguised as image", () => {
      const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
      assert.equal(validateImageBuffer(svg).error !== undefined, true);
    });

    await test("rejects oversized image dimensions (> 4096px)", () => {
      const hugePng = makeMinimalPng(5000, 5000);
      const res = validateImageBuffer(hugePng);
      assert.ok(res.error?.includes("dimensions"));
    });

    // 2. Path Traversal Prevention
    await test("blocks path traversal in upload path resolver", () => {
      assert.equal(resolveSafeUploadPath(["customers", "../../.env"]), null);
      assert.equal(resolveSafeUploadPath(["..", "package.json"]), null);
      assert.equal(resolveSafeUploadPath(["customers", "a/b.jpg"]), null);
      assert.ok(resolveSafeUploadPath(["customers", "123-abc.jpg"]));
    });

    // 3. Error Sanitization
    await test("sanitizes DB URLs, passwords, SQL params, and stack traces", () => {
      const raw =
        'Connection failed postgres://admin:supersecret@host:5432/db password=xyz params: ["p1","p2"]\n    at secret.ts:10:2';
      const cleaned = sanitizeDbErrorMessage(raw);
      assert.equal(cleaned.includes("supersecret"), false);
      assert.equal(cleaned.includes("password=xyz"), false);
      assert.equal(cleaned.includes("p1"), false);
      assert.equal(cleaned.includes("secret.ts"), false);
      assert.ok(cleaned.includes("[REDACTED_DB_URL]"));
    });

    // 4. Persistent Login Rate Limiting (PostgreSQL)
    await test("login rate limiter enforces progressive cooldown and resets on success", async () => {
      const initial = await checkLoginRateLimit(testRateKeys);
      assert.equal(initial.allowed, true);

      // 4 failures -> still allowed
      for (let i = 0; i < 4; i++) {
        const s = await recordFailedLoginAttempt(testRateKeys);
        assert.equal(s.allowed, true);
      }

      // 5th failure -> blocked for ~60s
      const fifth = await recordFailedLoginAttempt(testRateKeys);
      assert.equal(fifth.allowed, false);
      assert.ok(fifth.retryAfterSeconds >= 55 && fifth.retryAfterSeconds <= 65);

      const blockedCheck = await checkLoginRateLimit(testRateKeys);
      assert.equal(blockedCheck.allowed, false);
      assert.ok(blockedCheck.retryAfterSeconds > 0);

      // Reset on success
      await resetLoginRateLimit(testRateKeys);
      const afterReset = await checkLoginRateLimit(testRateKeys);
      assert.equal(afterReset.allowed, true);
    });

    // 5. Persistent Import Job Storage & Concurrent Job Guard (PostgreSQL)
    await test("persists import jobs, detects concurrent runs, and survives buffer clear", async () => {
      const job = await createImportJob({
        ownerUserId: testOwnerId,
        totalRecords: 10,
        initialErrors: [
          {
            row: 2,
            loanNumber: "TEST-001",
            customerName: "Test Row",
            field: "Mobile",
            originalValue: "123",
            reason: "Invalid phone number",
            status: "FAILED",
            stage: "VALIDATION",
          },
        ],
      });
      createdJobId = job.jobId;

      // Concurrent import guard finds running job
      const active = await findActiveImportJobForUser(testOwnerId);
      assert.ok(active);
      assert.equal(active?.jobId, job.jobId);

      // Update progress and force flush to PostgreSQL
      updateImportJob(
        job.jobId,
        (j) => {
          j.processed = 10;
          j.successful = 9;
          j.newCreated = 9;
          j.status = "partial";
          j.finishedAt = new Date().toISOString();
        },
        true
      );
      await flushImportJob(job.jobId);

      // Simulate restart/refresh: buffer is cleared on completion, so getImportJob reads from PostgreSQL
      const reloaded = await getImportJob(job.jobId);
      assert.ok(reloaded);
      assert.equal(reloaded?.status, "partial");
      assert.equal(reloaded?.successful, 9);
      assert.equal(reloaded?.failed, 1);
      assert.equal(reloaded?.errors.length, 1);
      assert.equal(reloaded?.errors[0].loanNumber, "TEST-001");

      // After completion, no active running job remains
      const activeAfter = await findActiveImportJobForUser(testOwnerId);
      assert.equal(activeAfter, null);
    });

    // 6. Lightweight DB Health Query
    await test("database responds to health check SELECT 1", async () => {
      const rows = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
      assert.equal(rows.length, 1);
    });

    console.log(`\nALL ${passed} PHASE 2 AUTOMATED TESTS PASSED.`);
  } finally {
    // Clean up all test rows so DB stays untouched
    await resetLoginRateLimit(testRateKeys).catch(() => {});
    if (createdJobId) {
      await prisma.importJob.deleteMany({ where: { id: createdJobId } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
