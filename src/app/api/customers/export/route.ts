import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { formatPtpDate, parseDateOnlyUtc } from "@/lib/customerStatus";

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
    // Strict backend enforcement: STAFF can only export customers explicitly assigned to them
    if (auth.session.role === "STAFF") {
      andConditions.push({ assignments: { some: { userId: auth.session.userId } } });
    } else if (assignedToUserId === "unassigned") {
      andConditions.push({ assignments: { none: {} } });
    } else if (assignedToUserId.length > 0) {
      andConditions.push({ assignments: { some: { userId: assignedToUserId } } });
    }

    const where: Prisma.CustomerWhereInput =
      andConditions.length > 0 ? { AND: andConditions } : {};

    let orderBy: Prisma.CustomerOrderByWithRelationInput = { createdAt: "desc" };
    if (sortBy === "customerName") orderBy = { customerName: sortOrder };
    else if (sortBy === "dpd") orderBy = { dpd: sortOrder };
    else if (sortBy === "lastPaymentDate")
      orderBy = { lastPaymentDate: { sort: sortOrder, nulls: "last" } };

    const [settings, customers] = await Promise.all([
      prisma.companySetting.findUnique({ where: { id: "default" } }),
      prisma.customer.findMany({
        where,
        orderBy,
        include: {
          branch: { select: { branchName: true } },
          assignments: {
            orderBy: { user: { name: "asc" } },
            select: { user: { select: { name: true } } },
          },
          references: { orderBy: { referenceNumber: "asc" } },
          feedbacks: {
            orderBy: [{ feedbackDate: "desc" }, { createdAt: "desc" }],
            take: 1,
          },
        },
      }),
    ]);

    const dateFmt = settings?.excelDateFormat || "DD/MM/YYYY";

    const rows = customers.map((c) => {
      const ref1 = c.references.find((r) => r.referenceNumber === 1);
      const ref2 = c.references.find((r) => r.referenceNumber === 2);
      const latestFeedback = c.feedbacks[0];
      const combinedLppBcc =
        c.lppBccDue !== null
          ? Number(c.lppBccDue)
          : Number(c.lpp) + Number(c.cbc);
      return {
        Loan_no: c.loanNumber,
        CustomerName: c.customerName,
        POS: c.pos !== null ? Number(c.pos) : "",
        TOTAL_AMOUNT_OVERDUE:
          c.totalAmountOverdue !== null ? Number(c.totalAmountOverdue) : "",
        EMI_AMT_OVERDUE:
          c.emiAmountOverdue !== null ? Number(c.emiAmountOverdue) : "",
        INSTALLMENT_AMT: Number(c.emi),
        "LPP+BCC_Due": combinedLppBcc,
        Branch: c.branch.branchName,
        Hub: c.hub || "",
        CURRENT_DPD: c.dpd,
        Total_Bounce: c.totalBounce !== null ? c.totalBounce : "",
        No_Of_EMI_Received:
          c.noOfEmiReceived !== null ? c.noOfEmiReceived : "",
        "LAST PAY DATE": c.lastPaymentDate
          ? formatDate(c.lastPaymentDate, dateFmt)
          : "",
        LastpayAmount:
          c.lastPaymentAmount !== null ? Number(c.lastPaymentAmount) : "",
        "Father's_Name": c.fatherName || "",
        Spouse_Name: c.spouseName || "",
        Mother_Name: c.motherName || "",
        DisbDate: c.disbDate ? formatDate(c.disbDate, dateFmt) : "",
        "Date of Birth": c.dateOfBirth
          ? formatDate(c.dateOfBirth, dateFmt)
          : "",
        "EMI Start Date": c.emiStartDate
          ? formatDate(c.emiStartDate, dateFmt)
          : "",
        "Last EMI Date": c.lastEmiDate
          ? formatDate(c.lastEmiDate, dateFmt)
          : "",
        Tenor: c.tenor !== null ? c.tenor : "",
        TotalFinanceAmt:
          c.totalFinance !== null ? Number(c.totalFinance) : "",
        Company_Name: c.companyName || "",
        "Res Add": c.residenceAddress,
        "Off Add": c.officeAddress || "",
        Mobile: c.phoneNumber,
        REFERENCE1_NAME: ref1?.name || "",
        REF1_PHONE1: ref1?.mobileNumber || "",
        REFERENCE2_NAME: ref2?.name || "",
        REF_PHONE1: ref2?.mobileNumber || "",
        Feedback: latestFeedback?.feedback || "",
        Feedback_Date: latestFeedback
          ? formatDate(latestFeedback.feedbackDate, dateFmt)
          : "",
        Landmark: c.landmark || "",
        "Assigned To": c.assignments.map((a) => a.user.name).join(", "),
        "PTP (Promise to Pay)": c.ptpDate ? formatPtpDate(c.ptpDate) : "",
        "Colour Status": c.colourStatus,
        "Customer Type": c.customerType,
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(
      rows.length > 0
        ? rows
        : [
            {
              Loan_no: "",
              CustomerName: "",
              POS: "",
              TOTAL_AMOUNT_OVERDUE: "",
              EMI_AMT_OVERDUE: "",
              INSTALLMENT_AMT: "",
              "LPP+BCC_Due": "",
              Branch: "",
              Hub: "",
              CURRENT_DPD: "",
              Total_Bounce: "",
              No_Of_EMI_Received: "",
              "LAST PAY DATE": "",
              LastpayAmount: "",
              "Father's_Name": "",
              Spouse_Name: "",
              Mother_Name: "",
              DisbDate: "",
              "Date of Birth": "",
              "EMI Start Date": "",
              "Last EMI Date": "",
              Tenor: "",
              TotalFinanceAmt: "",
              Company_Name: "",
              "Res Add": "",
              "Off Add": "",
              Mobile: "",
              REFERENCE1_NAME: "",
              REF1_PHONE1: "",
              REFERENCE2_NAME: "",
              REF_PHONE1: "",
              Feedback: "",
              Feedback_Date: "",
              Landmark: "",
              "Assigned To": "",
              "Customer Type": "",
            },
          ]
    );

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Customers");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    const filename = `reliable-associate-customers-${new Date()
      .toISOString()
      .slice(0, 10)}.xlsx`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    console.error("Excel export error:", err);
    return NextResponse.json(
      { error: "Failed to export customers to Excel." },
      { status: 500 }
    );
  }
}
