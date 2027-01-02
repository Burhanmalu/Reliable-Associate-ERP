import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { customerSchema } from "@/lib/validation";
import { parseDateOnlyUtc } from "@/lib/customerStatus";
import { recordStaffActivity } from "@/lib/staffActivity";

const ALLOWED_PAGE_SIZES = new Set([10, 25, 50, 100]);

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = req.nextUrl;
    const search = (searchParams.get("search") || "").trim();
    const branchId = (searchParams.get("branchId") || "").trim();
    const branchIds = searchParams
      .getAll("branchIds")
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
    const hub = (searchParams.get("hub") || "").trim();
    const hubs = searchParams
      .getAll("hubs")
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
    const assignedToUserId = (searchParams.get("assignedToUserId") || "").trim();
    const colourStatus = (searchParams.get("colourStatus") || "").trim().toUpperCase();
    const customerType = (searchParams.get("customerType") || "").trim().toUpperCase();
    const ptpDateFilter = (searchParams.get("ptpDate") || "").trim();
    const sortBy = searchParams.get("sortBy") || "createdAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

    const pageRaw = Number(searchParams.get("page") || "1");
    const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;

    const pageSizeRaw = Number(searchParams.get("pageSize") || "10");
    const pageSize = ALLOWED_PAGE_SIZES.has(pageSizeRaw) ? pageSizeRaw : 10;

    const isStaff = auth.session.role === "STAFF";
    const andConditions: Prisma.CustomerWhereInput[] = [];

    if (search.length > 0) {
      andConditions.push({
        OR: [
          { customerName: { contains: search, mode: "insensitive" } },
          { loanNumber: { contains: search, mode: "insensitive" } },
          { phoneNumber: { contains: search, mode: "insensitive" } },
        ],
      });
    }

    if (branchIds.length > 0) {
      if (branchIds.includes("__NONE__")) {
        andConditions.push({ branchId: "__NO_MATCHING_BRANCH__" });
      } else {
        andConditions.push({ branchId: { in: branchIds } });
      }
    } else if (branchId.length > 0) {
      andConditions.push({ branchId });
    }

    if (hubs.length > 0) {
      if (hubs.includes("__NONE__")) {
        andConditions.push({ hub: "__NO_MATCHING_HUB__" });
      } else {
        andConditions.push({
          OR: hubs.map((h) => ({
            hub: { equals: h, mode: "insensitive" as const },
          })),
        });
      }
    } else if (hub.length > 0) {
      andConditions.push({ hub: { equals: hub, mode: "insensitive" } });
    }

    if (
      colourStatus === "WHITE" ||
      colourStatus === "GREEN" ||
      colourStatus === "RED"
    ) {
      andConditions.push({ colourStatus });
    }

    if (customerType === "OLD" || customerType === "NEW") {
      andConditions.push({ customerType });
    }

    if (ptpDateFilter.length > 0) {
      const parsedPtp = parseDateOnlyUtc(ptpDateFilter);
      if (parsedPtp) {
        andConditions.push({ ptpDate: parsedPtp });
      }
    }

    // Strict backend enforcement: STAFF can ONLY see customers explicitly assigned to them
    if (isStaff) {
      andConditions.push({ assignments: { some: { userId: auth.session.userId } } });
    } else if (assignedToUserId === "unassigned") {
      andConditions.push({ assignments: { none: {} } });
    } else if (assignedToUserId.length > 0) {
      andConditions.push({ assignments: { some: { userId: assignedToUserId } } });
    }

    const where: Prisma.CustomerWhereInput =
      andConditions.length > 0 ? { AND: andConditions } : {};

    let orderBy: Prisma.CustomerOrderByWithRelationInput = {
      createdAt: "desc",
    };
    if (sortBy === "customerName") {
      orderBy = { customerName: sortOrder };
    } else if (sortBy === "dpd") {
      orderBy = { dpd: sortOrder };
    } else if (sortBy === "lastPaymentDate") {
      orderBy = { lastPaymentDate: { sort: sortOrder, nulls: "last" } };
    }

    const totalScopeWhere: Prisma.CustomerWhereInput = isStaff
      ? { assignments: { some: { userId: auth.session.userId } } }
      : {};

    const [total, totalAllCustomers, customers] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.count({ where: totalScopeWhere }),
      prisma.customer.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          branch: {
            select: { id: true, branchName: true },
          },
          assignments: {
            orderBy: { user: { name: "asc" } },
            select: {
              user: { select: { id: true, name: true, email: true } },
            },
          },
          _count: {
            select: { feedbacks: true },
          },
        },
      }),
    ]);

    return NextResponse.json({
      customers: customers.map((c) => {
        const assignedUsers = c.assignments.map((a) => a.user);
        return {
          id: c.id,
          photoUrl: c.photoUrl,
          customerName: c.customerName,
          loanNumber: c.loanNumber,
          customerType: c.customerType,
          branchId: c.branchId,
          branchName: c.branch.branchName,
          assignedUsers,
          assignedToUserId: assignedUsers[0]?.id ?? null,
          assignedToName:
            assignedUsers.length > 0
              ? assignedUsers.map((u) => u.name).join(", ")
              : null,
        phoneNumber: c.phoneNumber,
        fatherName: c.fatherName,
        spouseName: c.spouseName,
        motherName: c.motherName,
        dateOfBirth: c.dateOfBirth,
        companyName: c.companyName,
        hub: c.hub,
        dpd: c.dpd,
        totalBounce: c.totalBounce,
        noOfEmiReceived: c.noOfEmiReceived,
        disbDate: c.disbDate,
        emiStartDate: c.emiStartDate,
        lastEmiDate: c.lastEmiDate,
        tenor: c.tenor,
        pos: c.pos !== null ? Number(c.pos) : null,
        emi: Number(c.emi),
        totalAmountOverdue:
          c.totalAmountOverdue !== null ? Number(c.totalAmountOverdue) : null,
        emiAmountOverdue:
          c.emiAmountOverdue !== null ? Number(c.emiAmountOverdue) : null,
        lpp: Number(c.lpp),
        cbc: Number(c.cbc),
        lppBccDue: c.lppBccDue !== null ? Number(c.lppBccDue) : null,
        totalFinance: c.totalFinance !== null ? Number(c.totalFinance) : null,
        foreclosure: Number(c.foreclosure),
        lastPaymentAmount:
          c.lastPaymentAmount !== null ? Number(c.lastPaymentAmount) : null,
        lastPaymentDate: c.lastPaymentDate,
        ptpDate: c.ptpDate,
        colourStatus: c.colourStatus,
        feedbackCount: c._count.feedbacks,
        updatedAt: c.updatedAt,
        };
      }),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      totalAllCustomers,
    });
  } catch (err) {
    console.error("List customers error:", err);
    return NextResponse.json(
      { error: "Failed to load customers." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = customerSchema.safeParse(body);
    if (!parsed.success) {
    return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || "Invalid customer details.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const loanNumber = data.loanNumber.trim();

    const existingLoan = await prisma.customer.findUnique({
      where: { loanNumber },
      select: { id: true },
    });
    if (existingLoan) {
    return NextResponse.json(
        { error: `Loan number "${loanNumber}" already exists.` },
        { status: 409 }
      );
    }

    const branch = await prisma.branch.findUnique({
      where: { id: data.branchId },
      select: { id: true },
    });
    if (!branch) {
    return NextResponse.json(
        { error: "Selected branch does not exist." },
        { status: 400 }
      );
    }

    // STAFF users can only create customers assigned to themselves (cannot assign to others)
    const assignedToUserId =
      auth.session.role === "STAFF"
        ? auth.session.userId
        : data.assignedToUserId && data.assignedToUserId.trim().length > 0
        ? data.assignedToUserId.trim()
        : null;
    if (assignedToUserId && auth.session.role === "ADMIN") {
      const assignedUser = await prisma.user.findUnique({
        where: { id: assignedToUserId },
        select: { id: true },
      });
      if (!assignedUser) {
    return NextResponse.json(
          { error: "Selected assigned user does not exist." },
          { status: 400 }
        );
      }
    }

    const referencesToCreate: Array<{
      referenceNumber: number;
      name: string;
      mobileNumber: string;
    }> = [];

    if (data.reference1Name || data.reference1Mobile) {
      if (!data.reference1Name || !data.reference1Mobile) {
    return NextResponse.json(
          { error: "Provide both Reference 1 Name and Mobile Number." },
          { status: 400 }
        );
      }
      referencesToCreate.push({
        referenceNumber: 1,
        name: data.reference1Name,
        mobileNumber: data.reference1Mobile,
      });
    }

    if (data.reference2Name || data.reference2Mobile) {
      if (!data.reference2Name || !data.reference2Mobile) {
    return NextResponse.json(
          { error: "Provide both Reference 2 Name and Mobile Number." },
          { status: 400 }
        );
      }
      referencesToCreate.push({
        referenceNumber: 2,
        name: data.reference2Name,
        mobileNumber: data.reference2Mobile,
      });
    }

    const customer = await prisma.customer.create({
      data: {
        photoUrl: data.photoUrl || null,
        customerName: data.customerName,
        loanNumber,
        branchId: data.branchId,
        assignedToUserId,
        phoneNumber: data.phoneNumber,
        fatherName: data.fatherName || null,
        spouseName: data.spouseName || null,
        motherName: data.motherName || null,
        dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
        companyName: data.companyName || null,
        hub: data.hub || null,
        residenceAddress: data.residenceAddress,
        officeAddress: data.officeAddress || null,
        landmark: data.landmark || null,
        dpd: data.dpd,
        totalBounce: data.totalBounce,
        noOfEmiReceived: data.noOfEmiReceived,
        disbDate: data.disbDate ? new Date(data.disbDate) : null,
        emiStartDate: data.emiStartDate ? new Date(data.emiStartDate) : null,
        lastEmiDate: data.lastEmiDate ? new Date(data.lastEmiDate) : null,
        tenor: data.tenor,
        pos: data.pos !== null ? new Prisma.Decimal(data.pos) : null,
        emi: new Prisma.Decimal(data.emi),
        totalAmountOverdue:
          data.totalAmountOverdue !== null
            ? new Prisma.Decimal(data.totalAmountOverdue)
            : null,
        emiAmountOverdue:
          data.emiAmountOverdue !== null
            ? new Prisma.Decimal(data.emiAmountOverdue)
            : null,
        lpp: new Prisma.Decimal(data.lpp),
        cbc: new Prisma.Decimal(data.cbc),
        lppBccDue:
          data.lppBccDue !== null ? new Prisma.Decimal(data.lppBccDue) : null,
        totalFinance:
          data.totalFinance !== null
            ? new Prisma.Decimal(data.totalFinance)
            : null,
        foreclosure: new Prisma.Decimal(data.foreclosure),
        lastPaymentAmount:
          data.lastPaymentAmount !== null
            ? new Prisma.Decimal(data.lastPaymentAmount)
            : null,
        lastPaymentDate: data.lastPaymentDate
          ? new Date(data.lastPaymentDate)
          : null,
        assignments: assignedToUserId
          ? {
              create: {
                userId: assignedToUserId,
                assignedBy: auth.session.userId,
              },
            }
          : undefined,
        references:
          referencesToCreate.length > 0
            ? { create: referencesToCreate }
            : undefined,
        feedbacks: data.initialFeedback
          ? {
              create: {
                feedback: data.initialFeedback,
                feedbackDate: data.initialFeedbackDate
                  ? new Date(data.initialFeedbackDate)
                  : new Date(),
              },
            }
          : undefined,
      },
      include: {
        branch: { select: { id: true, branchName: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
        references: { orderBy: { referenceNumber: "asc" } },
        feedbacks: { orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }] },
      },
    });

        await recordStaffActivity({
      staffUserId: auth.session.userId,
      staffName: auth.session.name,
      customerId: customer.id,
      loanNumber: customer.loanNumber,
      customerName: customer.customerName,
      activityType: "CUSTOMER_CREATED",
      description: `Created customer ${customer.customerName} (${customer.loanNumber})`,
      newValue: `${customer.customerName} · ${customer.phoneNumber}`,
      source: "MANUAL",
    });

    return NextResponse.json(
      {
        customer: {
          ...customer,
          pos: customer.pos !== null ? Number(customer.pos) : null,
          emi: Number(customer.emi),
          totalAmountOverdue:
            customer.totalAmountOverdue !== null
              ? Number(customer.totalAmountOverdue)
              : null,
          emiAmountOverdue:
            customer.emiAmountOverdue !== null
              ? Number(customer.emiAmountOverdue)
              : null,
          lpp: Number(customer.lpp),
          cbc: Number(customer.cbc),
          lppBccDue:
            customer.lppBccDue !== null ? Number(customer.lppBccDue) : null,
          totalFinance:
            customer.totalFinance !== null
              ? Number(customer.totalFinance)
              : null,
          foreclosure: Number(customer.foreclosure),
          lastPaymentAmount:
            customer.lastPaymentAmount !== null
              ? Number(customer.lastPaymentAmount)
              : null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create customer error:", err);
    return NextResponse.json(
      { error: "Failed to create customer record." },
      { status: 500 }
    );
  }
}
