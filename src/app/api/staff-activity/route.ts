import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import {
  getKolkataDayBoundsUtc,
  getKolkataTodayIso,
} from "@/lib/staffActivity";

export const dynamic = "force-dynamic";

const ALLOWED_PAGE_SIZES = new Set([10, 25, 50, 100]);

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = req.nextUrl;
    const dateParam = (searchParams.get("date") || getKolkataTodayIso()).trim();
    const staffUserId = (searchParams.get("staffUserId") || "").trim();
    const activityType = (searchParams.get("activityType") || "").trim();
    const search = (searchParams.get("search") || "").trim();
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

    const pageRaw = Number(searchParams.get("page") || "1");
    const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const pageSizeRaw = Number(searchParams.get("pageSize") || "25");
    const pageSize = ALLOWED_PAGE_SIZES.has(pageSizeRaw) ? pageSizeRaw : 25;

    const { start, end } = getKolkataDayBoundsUtc(dateParam);

    // Day-scoped base where (for dashboard summary cards + daily report grouped by staff)
    const dayWhere: Prisma.StaffActivityWhereInput = {
      createdAt: { gte: start, lte: end },
    };

    const filterWhere: Prisma.StaffActivityWhereInput = {
      ...dayWhere,
    };
    if (staffUserId) filterWhere.staffUserId = staffUserId;
    if (activityType) filterWhere.activityType = activityType;
    if (search) {
      filterWhere.OR = [
        { loanNumber: { contains: search, mode: "insensitive" } },
        { customerName: { contains: search, mode: "insensitive" } },
        { staffName: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }

    const [dayActivities, totalFiltered, activities, unreadCount] =
      await Promise.all([
        prisma.staffActivity.findMany({
          where: dayWhere,
          select: {
            staffUserId: true,
            staffName: true,
            customerId: true,
            activityType: true,
          },
        }),
        prisma.staffActivity.count({ where: filterWhere }),
        prisma.staffActivity.findMany({
          where: filterWhere,
          orderBy: { createdAt: sortOrder },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        prisma.staffActivity.count({ where: { isRead: false } }),
      ]);

    // Compute exact daily summary cards from real database records
    const activeStaffKeys = new Set<string>();
    const updatedCustomerIds = new Set<string>();
    let feedbackAdded = 0;
    let ptpUpdates = 0;
    let paymentsRecorded = 0;

    const reportMap = new Map<
      string,
      {
        staffUserId: string | null;
        staffName: string;
        total: number;
        customersUpdated: number;
        customersCreated: number;
        feedbackAdded: number;
        ptpUpdates: number;
        paymentsRecorded: number;
      }
    >();

    for (const a of dayActivities) {
      const staffKey = a.staffUserId || `name:${a.staffName}`;
      activeStaffKeys.add(staffKey);

      let entry = reportMap.get(staffKey);
      if (!entry) {
        entry = {
          staffUserId: a.staffUserId,
          staffName: a.staffName,
          total: 0,
          customersUpdated: 0,
          customersCreated: 0,
          feedbackAdded: 0,
          ptpUpdates: 0,
          paymentsRecorded: 0,
        };
        reportMap.set(staffKey, entry);
      }
      entry.total++;

      if (
        a.activityType === "CUSTOMER_UPDATED" ||
        a.activityType === "MOBILE_UPDATED" ||
        a.activityType === "ADDRESS_UPDATED" ||
        a.activityType === "BRANCH_HUB_UPDATED" ||
        a.activityType === "LOAN_UPDATED"
      ) {
        entry.customersUpdated++;
        if (a.customerId) updatedCustomerIds.add(a.customerId);
      } else if (a.activityType === "CUSTOMER_CREATED") {
        entry.customersCreated++;
      } else if (a.activityType === "FEEDBACK_ADDED") {
        entry.feedbackAdded++;
        feedbackAdded++;
      } else if (a.activityType === "PTP_UPDATED") {
        entry.ptpUpdates++;
        ptpUpdates++;
      } else if (a.activityType === "PAYMENT_RECORDED") {
        entry.paymentsRecorded++;
        paymentsRecorded++;
      }
    }

    const dailyReport = Array.from(reportMap.values()).sort(
      (a, b) => b.total - a.total
    );

    return NextResponse.json({
      date: dateParam,
      summary: {
        totalActivities: dayActivities.length,
        activeStaff: activeStaffKeys.size,
        customersUpdated: updatedCustomerIds.size,
        feedbackAdded,
        ptpUpdates,
        paymentsRecorded,
      },
      dailyReport,
      activities: activities.map((a) => ({
        ...a,
        createdAt: a.createdAt.toISOString(),
      })),
      pagination: {
        page,
        pageSize,
        total: totalFiltered,
        totalPages: Math.max(1, Math.ceil(totalFiltered / pageSize)),
      },
      unreadCount,
    });
  } catch (err) {
    console.error(
      "List staff activity error:",
      err instanceof Error ? err.name : "Unknown"
    );
    return NextResponse.json(
      { error: "Failed to load staff activity." },
      { status: 500 }
    );
  }
}
