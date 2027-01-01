import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function hasExpectedModels(client: PrismaClient | undefined): client is PrismaClient {
  if (!client) return false;
  const c = client as unknown as Record<string, unknown>;
  // Recreate cached dev singleton automatically if new Prisma models were generated
  return (
    typeof c.user === "object" &&
    typeof c.customer === "object" &&
    typeof c.customerAssignment === "object" &&
    typeof c.paymentRecord === "object" &&
    typeof c.monthlyResetLog === "object" &&
    typeof c.statusChangeAudit === "object" &&
    typeof c.staffActivity === "object" &&
    typeof c.loginRateLimit === "object" &&
    typeof c.importJob === "object"
  );
}

const existing = globalForPrisma.prisma;
export const prisma = hasExpectedModels(existing)
  ? existing
  : new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
