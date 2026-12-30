import { NextRequest, NextResponse } from "next/server";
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
    console.error("Login error:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json(
      { error: "Unable to sign in. Check database connection." },
      { status: 500 }
    );
  }
}
