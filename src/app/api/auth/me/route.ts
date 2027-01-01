import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, requireAuth, signSessionToken } from "@/lib/auth";
import { parseDateOnlyUtc } from "@/lib/customerStatus";
import { deleteUploadedFileByUrl } from "@/lib/storage";

const profilePatchSchema = z.object({
  name: z.string().trim().min(2, "Full Name must be at least 2 characters.").max(100),
  email: z.string().trim().email("Enter a valid email address.").optional(),
  photoUrl: z.string().trim().nullable().optional(),
  mobileNumber: z.string().trim().max(20).optional().or(z.literal("")),
  alternateMobileNumber: z.string().trim().max(20).optional().or(z.literal("")),
  address: z.string().trim().max(500).optional().or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  state: z.string().trim().max(100).optional().or(z.literal("")),
  pinCode: z.string().trim().max(12).optional().or(z.literal("")),
  dateOfBirth: z.string().trim().optional().or(z.literal("")),
  gender: z.string().trim().max(30).optional().or(z.literal("")),
  emergencyContactName: z.string().trim().max(100).optional().or(z.literal("")),
  emergencyContactNumber: z.string().trim().max(20).optional().or(z.literal("")),
});

const PROFILE_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  photoUrl: true,
  mobileNumber: true,
  alternateMobileNumber: true,
  address: true,
  city: true,
  state: true,
  pinCode: true,
  dateOfBirth: true,
  gender: true,
  emergencyContactName: true,
  emergencyContactNumber: true,
  createdAt: true,
};

function serializeProfile(u: {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "STAFF";
  isActive: boolean;
  photoUrl: string | null;
  mobileNumber: string | null;
  alternateMobileNumber: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pinCode: string | null;
  dateOfBirth: Date | null;
  gender: string | null;
  emergencyContactName: string | null;
  emergencyContactNumber: string | null;
  createdAt: Date;
}) {
  return {
    ...u,
    dateOfBirth: u.dateOfBirth ? u.dateOfBirth.toISOString().slice(0, 10) : "",
    createdAt: u.createdAt.toISOString(),
  };
}

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const user = await prisma.user.findUnique({
    where: { id: auth.session.userId },
    select: PROFILE_SELECT,
  });

  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  return NextResponse.json({ user: serializeProfile(user) });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = profilePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid profile data." },
        { status: 400 }
      );
    }

    const current = await prisma.user.findUnique({
      where: { id: auth.session.userId },
      select: { id: true, email: true, photoUrl: true },
    });
    if (!current) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    // Only ADMIN can change login email; STAFF email stays strictly unchanged
    let nextEmail = current.email;
    if (
      auth.session.role === "ADMIN" &&
      parsed.data.email &&
      parsed.data.email.toLowerCase() !== current.email
    ) {
      const candidate = parsed.data.email.toLowerCase();
      const duplicate = await prisma.user.findFirst({
        where: { email: candidate, NOT: { id: auth.session.userId } },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: "That email address is already in use." },
          { status: 409 }
        );
      }
      nextEmail = candidate;
    }

    const dobRaw = parsed.data.dateOfBirth?.trim() || "";
    const parsedDob = dobRaw ? parseDateOnlyUtc(dobRaw) : null;
    if (dobRaw && !parsedDob) {
      return NextResponse.json(
        { error: "Enter a valid Date of Birth." },
        { status: 400 }
      );
    }

    const nextPhotoUrl =
      parsed.data.photoUrl === undefined
        ? current.photoUrl
        : parsed.data.photoUrl || null;

    const updated = await prisma.user.update({
      where: { id: auth.session.userId },
      data: {
        name: parsed.data.name,
        email: nextEmail,
        photoUrl: nextPhotoUrl,
        mobileNumber: parsed.data.mobileNumber || null,
        alternateMobileNumber: parsed.data.alternateMobileNumber || null,
        address: parsed.data.address || null,
        city: parsed.data.city || null,
        state: parsed.data.state || null,
        pinCode: parsed.data.pinCode || null,
        dateOfBirth: parsedDob,
        gender: parsed.data.gender || null,
        emergencyContactName: parsed.data.emergencyContactName || null,
        emergencyContactNumber: parsed.data.emergencyContactNumber || null,
      },
      select: PROFILE_SELECT,
    });

    if (current.photoUrl && current.photoUrl !== nextPhotoUrl) {
      await deleteUploadedFileByUrl(current.photoUrl);
    }

    const token = await signSessionToken({
      userId: updated.id,
      email: updated.email,
      name: updated.name,
      role: updated.role,
    });
    const res = NextResponse.json({ user: serializeProfile(updated) });
    attachSessionCookie(res, token);
    return res;
  } catch (err) {
    console.error("Profile update error:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json(
      { error: "Failed to update profile." },
      { status: 500 }
    );
  }
}
