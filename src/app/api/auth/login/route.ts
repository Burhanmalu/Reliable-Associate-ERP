import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, signSessionToken } from "@/lib/auth";
import { loginSchema } from "@/lib/validation";
import {
  checkLoginRateLimit,
  getClientIp,
  recordFailedLoginAttempt,
  resetLoginRateLimit,
} from "@/lib/rateLimit";

function classifyLoginError(err: unknown): {
  status: number;
  message: string;
  code: string;
} {
  const ref = crypto.randomUUID().slice(0, 8);
  const rawMsg = err instanceof Error ? err.message : String(err ?? "");
  const lowerMsg = rawMsg.toLowerCase();

  let prismaCode: string | undefined;
  let status = 500;
  let message = `Unable to sign in due to a server error (Ref: ${ref}).`;

  if (lowerMsg.includes("auth_secret")) {
    status = 500;
    message = `Server authentication configuration is missing or invalid (Ref: ${ref}).`;
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    prismaCode = err.code;
    if (err.code === "P2021" || err.code === "P2022") {
      status = 500;
      message = `Database schema is out of sync (missing table or column) [${err.code}] (Ref: ${ref}).`;
    } else if (err.code === "P2024" || err.code === "P1008") {
      status = 503;
      message = `Database connection timed out [${err.code}] (Ref: ${ref}).`;
    } else if (err.code === "P1001" || err.code === "P1002") {
      status = 503;
      message = `Database server is unreachable [${err.code}] (Ref: ${ref}).`;
    } else if (err.code === "P1000") {
      status = 500;
      message = `Database authentication failed [${err.code}] (Ref: ${ref}).`;
    } else if (err.code === "P1011") {
      status = 500;
      message = `Database TLS/SSL configuration error [${err.code}] (Ref: ${ref}).`;
    } else {
      status = 500;
      message = `Database request failed [${err.code}] (Ref: ${ref}).`;
    }
  } else if (err instanceof Prisma.PrismaClientInitializationError) {
    prismaCode = err.errorCode;
    if (lowerMsg.includes("ssl") || lowerMsg.includes("tls") || lowerMsg.includes("certificate")) {
      status = 500;
      message = `Database TLS/SSL configuration error (Ref: ${ref}).`;
    } else if (lowerMsg.includes("authentication failed") || prismaCode === "P1000") {
      status = 500;
      message = `Database credentials are invalid (Ref: ${ref}).`;
    } else if (lowerMsg.includes("timed out") || prismaCode === "P1008") {
      status = 503;
      message = `Database connection timed out (Ref: ${ref}).`;
    } else if (lowerMsg.includes("can't reach") || prismaCode === "P1001") {
      status = 503;
      message = `Database server is unreachable (Ref: ${ref}).`;
    } else {
      status = 503;
      message = `Unable to initialize database connection (Ref: ${ref}).`;
    }
  } else if (err instanceof TypeError && lowerMsg.includes("undefined")) {
    status = 500;
    message = `Server database client is out of sync. Please restart the application (Ref: ${ref}).`;
  }

  // Safe server-side log (never logs password, DATABASE_URL, AUTH_SECRET, tokens, or SQL params)
  const safeName = err instanceof Error ? err.name : typeof err;
  console.error(
    `[LoginError] ref=${ref} name=${safeName} code=${prismaCode ?? "none"} status=${status}`
  );

  return { status, message, code: prismaCode ?? safeName };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid login input." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const ip = getClientIp(req.headers);
    const rateKeys = [`ip:${ip}`, `email:${email}`];

    const rateStatus = await checkLoginRateLimit(rateKeys);
    if (!rateStatus.allowed) {
      return NextResponse.json(
        {
          error:
            "Too many failed login attempts. Please wait before trying again.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateStatus.retryAfterSeconds) },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true,
      },
    });

    if (!user) {
      await recordFailedLoginAttempt(rateKeys);
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      await recordFailedLoginAttempt(rateKeys);
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "Your account has been deactivated. Contact an administrator." },
        { status: 403 }
      );
    }

    // Successful authentication clears failed attempts for this IP and email
    await resetLoginRateLimit(rateKeys);

    const token = await signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
    attachSessionCookie(response, token);
    return response;
  } catch (err) {
    const classified = classifyLoginError(err);
    return NextResponse.json(
      { error: classified.message },
      { status: classified.status }
    );
  }
}
