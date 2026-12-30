import { z } from "zod";

const mobileRegex = /^(\+?\d{1,3}[\s-]?)?[6-9]\d{9}$/;

export function isValidMobile(value: string): boolean {
  const cleaned = value.replace(/[\s-]/g, "");
  return mobileRegex.test(cleaned) || /^\d{10,12}$/.test(cleaned);
}

const requiredMobile = z
  .string()
  .trim()
  .min(10, "Mobile number must be at least 10 digits.")
  .max(15, "Mobile number is too long.")
  .refine(isValidMobile, "Enter a valid mobile number (10 digits).");

const optionalMobile = z
  .string()
  .trim()
  .optional()
  .or(z.literal(""))
  .refine(
    (val) => !val || isValidMobile(val),
    "Enter a valid mobile number (10 digits)."
  );

const optionalMoney = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : NaN;
  })
  .refine(
    (val) => val === null || (Number.isFinite(val) && val >= 0),
    "Amount must be a valid non-negative number."
  );

const nonNegativeMoney = z
  .union([z.number(), z.string()])
  .transform((val) => (val === "" ? 0 : Number(val)))
  .refine(
    (val) => Number.isFinite(val) && val >= 0,
    "Amount must be a valid non-negative number."
  );

const nonNegativeInt = z
  .union([z.number(), z.string()])
  .transform((val) => (val === "" ? 0 : Number(val)))
  .refine(
    (val) => Number.isInteger(val) && val >= 0,
    "Must be a non-negative whole number."
  );

const optionalNonNegativeInt = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : NaN;
  })
  .refine(
    (val) => val === null || (Number.isInteger(val) && val >= 0),
    "Must be a valid non-negative whole number."
  );

const optionalDateString = z
  .string()
  .trim()
  .optional()
  .or(z.literal(""))
  .refine((val) => !val || !Number.isNaN(Date.parse(val)), "Invalid date.");

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export const branchSchema = z.object({
  branchName: z
    .string()
    .trim()
    .min(2, "Branch name must be at least 2 characters.")
    .max(100, "Branch name is too long."),
});

export const createUserSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
    email: z.string().trim().email("Enter a valid email address."),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(100),
    role: z.enum(["ADMIN", "STAFF"]),
    branchIds: z.array(z.string().trim().min(1)).optional().default([]),
  })
  .superRefine((data, ctx) => {
    if (data.role === "STAFF" && (!data.branchIds || data.branchIds.length === 0)) {
      ctx.addIssue({
        code: "custom",
        message: "Select at least one assigned branch for STAFF users.",
        path: ["branchIds"],
      });
    }
  });

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
    email: z.string().trim().email("Enter a valid email address."),
    role: z.enum(["ADMIN", "STAFF"]),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(100)
      .optional()
      .or(z.literal("")),
    isActive: z.boolean().optional(),
    branchIds: z.array(z.string().trim().min(1)).optional(),
    reassignCustomers: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (
      data.role === "STAFF" &&
      data.isActive !== false &&
      data.branchIds !== undefined &&
      data.branchIds.length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Select at least one assigned branch for STAFF users.",
        path: ["branchIds"],
      });
    }
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(100),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
  email: z.string().trim().email("Enter a valid email address."),
});

export const companySettingsSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters.")
    .max(120),
  logoUrl: z.string().trim().nullable().optional(),
  excelDuplicatePolicy: z.enum(["SKIP", "UPDATE"]),
  excelDateFormat: z.enum(["DD/MM/YYYY", "YYYY-MM-DD", "MM/DD/YYYY"]),
});

export const feedbackSchema = z.object({
  feedback: z
    .string()
    .trim()
    .min(2, "Feedback description is required.")
    .max(2000, "Feedback is too long."),
  feedbackDate: z
    .string()
    .trim()
    .min(1, "Feedback date is required.")
    .refine((val) => !Number.isNaN(Date.parse(val)), "Invalid feedback date."),
});

export const customerSchema = z.object({
  photoUrl: z.string().trim().nullable().optional(),
  customerName: z
    .string()
    .trim()
    .min(2, "Customer name is required.")
    .max(150),
  loanNumber: z
    .string()
    .trim()
    .min(2, "Loan number is required.")
    .max(80),
  branchId: z.string().trim().min(1, "Branch is required."),
  assignedToUserId: z
    .string()
    .trim()
    .nullable()
    .optional()
    .or(z.literal("")),
  phoneNumber: requiredMobile,
  fatherName: z.string().trim().max(150).optional().or(z.literal("")),
  spouseName: z.string().trim().max(150).optional().or(z.literal("")),
  motherName: z.string().trim().max(150).optional().or(z.literal("")),
  dateOfBirth: optionalDateString,
  companyName: z.string().trim().max(150).optional().or(z.literal("")),
  hub: z.string().trim().max(120).optional().or(z.literal("")),
  residenceAddress: z
    .string()
    .trim()
    .min(3, "Residence Address is required.")
    .max(300),
  officeAddress: z.string().trim().max(300).optional().or(z.literal("")),
  landmark: z.string().trim().max(200).optional().or(z.literal("")),
  dpd: nonNegativeInt,
  totalBounce: optionalNonNegativeInt,
  noOfEmiReceived: optionalNonNegativeInt,
  disbDate: optionalDateString,
  emiStartDate: optionalDateString,
  lastEmiDate: optionalDateString,
  tenor: optionalNonNegativeInt,
  pos: optionalMoney,
  emi: nonNegativeMoney,
  totalAmountOverdue: optionalMoney,
  emiAmountOverdue: optionalMoney,
  lpp: nonNegativeMoney,
  cbc: nonNegativeMoney,
  lppBccDue: optionalMoney,
  totalFinance: optionalMoney,
  foreclosure: nonNegativeMoney,
  lastPaymentAmount: optionalMoney,
  lastPaymentDate: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine(
      (val) => !val || !Number.isNaN(Date.parse(val)),
      "Invalid last payment date."
    ),
  reference1Name: z.string().trim().max(120).optional().or(z.literal("")),
  reference1Mobile: optionalMobile,
  reference2Name: z.string().trim().max(120).optional().or(z.literal("")),
  reference2Mobile: optionalMobile,
  initialFeedback: z.string().trim().max(2000).optional().or(z.literal("")),
  initialFeedbackDate: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine(
      (val) => !val || !Number.isNaN(Date.parse(val)),
      "Invalid feedback date."
    ),
});
