import { prisma } from "@/lib/prisma";

const WINDOW_MS = 15 * 60 * 1000; // 15-minute rolling failure window

export interface RateLimitStatus {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Progressive cooldown schedule:
 * - 5+ failures in window  → 1 minute block
 * - 8+ failures in window  → 5 minutes block
 * - 12+ failures in window → 15 minutes block
 */
function computeCooldownMs(attempts: number): number {
  if (attempts >= 12) return 15 * 60 * 1000;
  if (attempts >= 8) return 5 * 60 * 1000;
  if (attempts >= 5) return 60 * 1000;
  return 0;
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}

export async function checkLoginRateLimit(
  keys: string[]
): Promise<RateLimitStatus> {
  const now = new Date();
  const rows = await prisma.loginRateLimit.findMany({
    where: { key: { in: keys } },
  });

  let maxRetryMs = 0;
  for (const row of rows) {
    if (row.blockedUntil && row.blockedUntil.getTime() > now.getTime()) {
      const remaining = row.blockedUntil.getTime() - now.getTime();
      if (remaining > maxRetryMs) maxRetryMs = remaining;
    }
  }

  if (maxRetryMs > 0) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(maxRetryMs / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export async function recordFailedLoginAttempt(
  keys: string[]
): Promise<RateLimitStatus> {
  const now = new Date();
  let maxCooldownMs = 0;

  for (const key of keys) {
    const existing = await prisma.loginRateLimit.findUnique({ where: { key } });
    const windowExpired =
      !existing ||
      now.getTime() - existing.firstAttemptAt.getTime() > WINDOW_MS;

    const nextAttempts = windowExpired ? 1 : existing.attempts + 1;
    const cooldownMs = computeCooldownMs(nextAttempts);
    const blockedUntil =
      cooldownMs > 0 ? new Date(now.getTime() + cooldownMs) : null;

    if (cooldownMs > maxCooldownMs) maxCooldownMs = cooldownMs;

    await prisma.loginRateLimit.upsert({
      where: { key },
      update: {
        attempts: nextAttempts,
        firstAttemptAt: windowExpired ? now : existing.firstAttemptAt,
        lastAttemptAt: now,
        blockedUntil,
      },
      create: {
        key,
        attempts: 1,
        firstAttemptAt: now,
        lastAttemptAt: now,
        blockedUntil: null,
      },
    });
  }

  if (maxCooldownMs > 0) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(maxCooldownMs / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export async function resetLoginRateLimit(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await prisma.loginRateLimit.deleteMany({
    where: { key: { in: keys } },
  });
}
