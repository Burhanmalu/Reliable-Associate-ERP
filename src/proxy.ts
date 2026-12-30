import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const SESSION_COOKIE_NAME = "ra_session";

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error(
      "AUTH_SECRET environment variable must be configured with at least 32 characters."
    );
  }
  return new TextEncoder().encode(secret);
}

async function isValidSession(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return false;
  try {
    await jwtVerify(token, getSecretKey());
    return true;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/login") {
    const valid = await isValidSession(request);
    if (valid) {
      return NextResponse.redirect(new URL("/customers", request.url));
    }
    return NextResponse.next();
  }

  if (pathname === "/") {
    const valid = await isValidSession(request);
    return NextResponse.redirect(
      new URL(valid ? "/customers" : "/login", request.url)
    );
  }

  const protectedPrefixes = ["/customers", "/settings"];
  if (protectedPrefixes.some((prefix) => pathname.startsWith(prefix))) {
    const valid = await isValidSession(request);
    if (!valid) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/customers/:path*", "/settings/:path*"],
};
