"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  Trash2,
  Save,
  AlertCircle,
  User,
  Wallet,
  FileText,
  CreditCard,
  MapPin,
  PhoneCall,
  MessageSquarePlus,
} from "lucide-react";
import { isValidMobile } from "@/lib/validation";

export interface BranchOption {
  id: string;
  branchName: string;
}

export interface UserOption {
  id: string;
  name: string;
  email: string;
}

export interface CustomerFormData {
  id?: string;
  photoUrl: string | null;
  loanNumber: string;
  customerName: string;
  fatherName: string;
  spouseName: string;
  motherName: string;
  dateOfBirth: string;
  phoneNumber: string;
  companyName: string;
  pos: string;
  totalAmountOverdue: string;
  emiAmountOverdue: string;
  emi: string;
  lppBccDue: string;
  totalFinance: string;
  branchId: string;
  hub: string;
  dpd: string;
  totalBounce: string;
  noOfEmiReceived: string;
  disbDate: string;
  emiStartDate: string;
  lastEmiDate: string;
  tenor: string;
  lastPaymentDate: string;
  lastPaymentAmount: string;
  residenceAddress: string;
  officeAddress: string;
  landmark: string;
  reference1Name: string;
  reference1Mobile: string;
  reference2Name: string;
  reference2Mobile: string;
  assignedToUserId: string;
  initialFeedback: string;
  initialFeedbackDate: string;
  // Preserved legacy fields
  lpp?: string;
  cbc?: string;
  foreclosure?: string;
}

interface CustomerFormProps {
  mode: "create" | "edit";
  branches: BranchOption[];
  users: UserOption[];
  initialData?: Partial<CustomerFormData>;
  existingFeedbackCount?: number;
  userRole?: "ADMIN" | "STAFF";
  assignedToLabel?: string;
}

const inputCls =
  "min-h-[44px] sm:min-h-[40px] w-full rounded-lg border border-border-warm bg-white px-3 py-2 text-base sm:text-sm text-brown placeholder:text-[#94A3B8] focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20";
const labelCls = "mb-1.5 block text-xs font-semibold text-brown";

export function CustomerForm({
  mode,
  branches,
  users,
  initialData,
  existingFeedbackCount = 0,
  userRole = "ADMIN",
  assignedToLabel,
}: CustomerFormProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const today = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState<CustomerFormData>({
    id: initialData?.id,
    photoUrl: initialData?.photoUrl ?? null,
    loanNumber: initialData?.loanNumber ?? "",
    customerName: initialData?.customerName ?? "",
    fatherName: initialData?.fatherName ?? "",
    spouseName: initialData?.spouseName ?? "",
    motherName: initialData?.motherName ?? "",
    dateOfBirth: initialData?.dateOfBirth ?? "",
    phoneNumber: initialData?.phoneNumber ?? "",
    companyName: initialData?.companyName ?? "",
    pos: initialData?.pos ?? "",
    totalAmountOverdue: initialData?.totalAmountOverdue ?? "",
    emiAmountOverdue: initialData?.emiAmountOverdue ?? "",
    emi: initialData?.emi ?? "0",
    lppBccDue: initialData?.lppBccDue ?? "",
    totalFinance: initialData?.totalFinance ?? "",
    branchId: initialData?.branchId ?? branches[0]?.id ?? "",
    hub: initialData?.hub ?? "",
    dpd: initialData?.dpd ?? "0",
    totalBounce: initialData?.totalBounce ?? "",
    noOfEmiReceived: initialData?.noOfEmiReceived ?? "",
    disbDate: initialData?.disbDate ?? "",
    emiStartDate: initialData?.emiStartDate ?? "",
    lastEmiDate: initialData?.lastEmiDate ?? "",
    tenor: initialData?.tenor ?? "",
    lastPaymentDate: initialData?.lastPaymentDate ?? "",
    lastPaymentAmount: initialData?.lastPaymentAmount ?? "",
    residenceAddress: initialData?.residenceAddress ?? "",
    officeAddress: initialData?.officeAddress ?? "",
    landmark: initialData?.landmark ?? "",
    reference1Name: initialData?.reference1Name ?? "",
    reference1Mobile: initialData?.reference1Mobile ?? "",
    reference2Name: initialData?.reference2Name ?? "",
    reference2Mobile: initialData?.reference2Mobile ?? "",
    assignedToUserId: initialData?.assignedToUserId ?? "",
    initialFeedback: "",
    initialFeedbackDate: today,
    lpp: initialData?.lpp ?? "0",
    cbc: initialData?.cbc ?? "0",
    foreclosure: initialData?.foreclosure ?? "0",
  });

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const setField = (key: keyof CustomerFormData, value: string | null) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "customers");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to upload photo.");
        return;
      }
      setField("photoUrl", data.url);
    } catch {
      setError("Network error while uploading customer photo.");
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const validateClient = (): boolean => {
    const errs: Record<string, string> = {};
    if (form.loanNumber.trim().length < 2)
      errs.loanNumber = "Loan_no is required.";
    if (form.customerName.trim().length < 2)
      errs.customerName = "CustomerName is required.";
    if (!form.branchId) errs.branchId = "Branch is required.";
    if (!isValidMobile(form.phoneNumber.trim()))
      errs.phoneNumber = "Enter a valid 10-digit Mobile number.";
    if (form.residenceAddress.trim().length < 3)
      errs.residenceAddress = "Res Add is required.";

    if (form.reference1Name.trim() || form.reference1Mobile.trim()) {
      if (!form.reference1Name.trim())
        errs.reference1Name = "REFERENCE1_NAME is required.";
      if (!isValidMobile(form.reference1Mobile.trim()))
        errs.reference1Mobile = "Enter a valid 10-digit REF1_PHONE1.";
    }
    if (form.reference2Name.trim() || form.reference2Mobile.trim()) {
      if (!form.reference2Name.trim())
        errs.reference2Name = "REFERENCE2_NAME is required.";
      if (!isValidMobile(form.reference2Mobile.trim()))
        errs.reference2Mobile = "Enter a valid 10-digit REF_PHONE1.";
    }

    setFieldErrors(errs);
    const firstKey = Object.keys(errs)[0];
    if (firstKey) {
      const targetEl = document.getElementById(firstKey);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        targetEl.focus({ preventScroll: true });
      }
      return false;
    }
    return true;
  };

  const toOptionalNum = (val: string) =>
    val.trim() === "" ? null : Number(val);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!validateClient()) {
      setError("Please review the highlighted fields before saving.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === "edit" && form.id
          ? `/api/customers/${form.id}`
          : "/api/customers";
      const method = mode === "edit" ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          pos: toOptionalNum(form.pos),
          totalAmountOverdue: toOptionalNum(form.totalAmountOverdue),
          emiAmountOverdue: toOptionalNum(form.emiAmountOverdue),
          lppBccDue: toOptionalNum(form.lppBccDue),
          totalFinance: toOptionalNum(form.totalFinance),
          totalBounce: toOptionalNum(form.totalBounce),
          noOfEmiReceived: toOptionalNum(form.noOfEmiReceived),
          tenor: toOptionalNum(form.tenor),
          lastPaymentAmount: toOptionalNum(form.lastPaymentAmount),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save customer record.");
        return;
      }

      const targetId = data.customer?.id || form.id;
      router.push(targetId ? `/customers/${targetId}` : "/customers");
      router.refresh();
    } catch {
      setError("Network error while saving customer record.");
    } finally {
      setSubmitting(false);
    }
  };

  const cancelHref =
    mode === "edit" && form.id ? `/customers/${form.id}` : "/customers";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href={cancelHref}
            className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-brown-muted hover:text-brown"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {mode === "edit" ? "Back to Customer Profile" : "Back to Customers"}
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-brown">
            {mode === "edit" ? "Edit Customer" : "Add New Customer"}
          </h1>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
          <Link
            href={cancelHref}
            className="flex min-h-[44px] items-center justify-center rounded-lg border border-border-warm bg-white px-4 py-2 text-sm font-medium text-brown transition hover:bg-cream-soft sm:min-h-[40px]"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting || uploadingPhoto}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-olive px-5 py-2 text-sm font-semibold text-white transition hover:bg-olive-hover disabled:opacity-60 sm:min-h-[40px]"
          >
            <Save className="h-4 w-4" />
            {submitting ? "Saving..." : "Save Customer"}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-[#E9C2C2] bg-[#FDF2F2] px-4 py-3 text-sm text-[#7D2121]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {branches.length === 0 && (
        <div className="rounded-xl border border-[#EAD5AE] bg-[#FEF6E7] px-4 py-3 text-sm text-[#7A4E10]">
          No branches have been created yet. Please add at least one branch in{" "}
          <Link href="/settings" className="font-semibold underline">
            Settings → Branch Management
          </Link>{" "}
          before adding a customer.
        </div>
      )}

      {/* Loan & Customer Information */}
      <section className="rounded-xl border border-border-warm bg-surface p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-2 border-b border-border-warm pb-3">
          <User className="h-4 w-4 text-olive" />
          <h2 className="text-base font-semibold text-brown">
            Loan &amp; Customer Information
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="flex flex-col items-center justify-start gap-3 lg:col-span-3">
            <div className="relative h-32 w-32 overflow-hidden rounded-xl border border-border-warm bg-cream-soft">
              {form.photoUrl ? (
                <img
                  src={form.photoUrl}
                  alt="Customer preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center text-brown-muted">
                  <Camera className="h-8 w-8 opacity-60" />
                  <span className="mt-1 text-[11px]">No photo</span>
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoUpload}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingPhoto}
                className="rounded-lg border border-border-warm bg-white px-3 py-1.5 text-xs font-medium text-brown hover:bg-cream-soft disabled:opacity-60"
              >
                {uploadingPhoto
                  ? "Uploading..."
                  : form.photoUrl
                  ? "Change Photo"
                  : "Upload Photo"}
              </button>
              {form.photoUrl && (
                <button
                  type="button"
                  onClick={() => setField("photoUrl", null)}
                  className="rounded-lg border border-[#E9C2C2] bg-[#FDF2F2] p-1.5 text-[#9B2C2C] hover:bg-[#F9E1E1]"
                  title="Remove photo"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <p className="text-center text-[11px] text-brown-muted">
              JPG, PNG, or WebP (max 5 MB)
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-9">
            <div>
              <label htmlFor="loanNumber" className={labelCls}>
                Loan_no <span className="text-[#9B2C2C]">*</span>
              </label>
              <input
                id="loanNumber"
                type="text"
                required
                value={form.loanNumber}
                onChange={(e) => setField("loanNumber", e.target.value)}
                className={inputCls}
              />
              {fieldErrors.loanNumber && (
                <p className="mt-1 text-xs text-[#9B2C2C]">
                  {fieldErrors.loanNumber}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="customerName" className={labelCls}>
                CustomerName <span className="text-[#9B2C2C]">*</span>
              </label>
              <input
                id="customerName"
                type="text"
                required
                value={form.customerName}
                onChange={(e) => setField("customerName", e.target.value)}
                className={inputCls}
              />
              {fieldErrors.customerName && (
                <p className="mt-1 text-xs text-[#9B2C2C]">
                  {fieldErrors.customerName}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="fatherName" className={labelCls}>
                Father&apos;s_Name
              </label>
              <input
                id="fatherName"
                type="text"
                value={form.fatherName}
                onChange={(e) => setField("fatherName", e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="spouseName" className={labelCls}>
                Spouse_Name
              </label>
              <input
                id="spouseName"
                type="text"
                value={form.spouseName}
                onChange={(e) => setField("spouseName", e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="motherName" className={labelCls}>
                Mother_Name
              </label>
              <input
                id="motherName"
                type="text"
                value={form.motherName}
                onChange={(e) => setField("motherName", e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="dateOfBirth" className={labelCls}>
                Date of Birth
              </label>
              <input
                id="dateOfBirth"
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setField("dateOfBirth", e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="phoneNumber" className={labelCls}>
                Mobile <span className="text-[#9B2C2C]">*</span>
              </label>
              <input
                id="phoneNumber"
                type="tel"
                required
                value={form.phoneNumber}
                onChange={(e) => setField("phoneNumber", e.target.value)}
                className={inputCls}
              />
              {fieldErrors.phoneNumber && (
                <p className="mt-1 text-xs text-[#9B2C2C]">
                  {fieldErrors.phoneNumber}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="companyName" className={labelCls}>
                Company_Name
              </label>
              <input
                id="companyName"
                type="text"
                value={form.companyName}
                onChange={(e) => setField("companyName", e.target.value)}
                placeholder="e.g. TCS, Infosys, Reliance, Self Employed"
                className={inputCls}
              />
              <p className="mt-1 text-[11px] text-brown-muted">
                Customer&apos;s current employer / organization (not the loan bank/NBFC)
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Financial Information */}
      <section className="rounded-xl border border-border-warm bg-surface p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-2 border-b border-border-warm pb-3">
          <Wallet className="h-4 w-4 text-olive" />
          <h2 className="text-base font-semibold text-brown">
            Financial Information
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="pos" className={labelCls}>POS</label>
            <input
              id="pos"
              type="number"
              min="0"
              step="0.01"
              value={form.pos}
              onChange={(e) => setField("pos", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="totalAmountOverdue" className={labelCls}>
              TOTAL_AMOUNT_OVERDUE
            </label>
            <input
              id="totalAmountOverdue"
              type="number"
              min="0"
              step="0.01"
              value={form.totalAmountOverdue}
              onChange={(e) => setField("totalAmountOverdue", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="emiAmountOverdue" className={labelCls}>
              EMI_AMT_OVERDUE
            </label>
            <input
              id="emiAmountOverdue"
              type="number"
              min="0"
              step="0.01"
              value={form.emiAmountOverdue}
              onChange={(e) => setField("emiAmountOverdue", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="emi" className={labelCls}>INSTALLMENT_AMT</label>
            <input
              id="emi"
              type="number"
              min="0"
              step="0.01"
              value={form.emi}
              onChange={(e) => setField("emi", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="lppBccDue" className={labelCls}>LPP+BCC_Due</label>
            <input
              id="lppBccDue"
              type="number"
              min="0"
              step="0.01"
              value={form.lppBccDue}
              onChange={(e) => setField("lppBccDue", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="totalFinance" className={labelCls}>
              TotalFinanceAmt
            </label>
            <input
              id="totalFinance"
              type="number"
              min="0"
              step="0.01"
              value={form.totalFinance}
              onChange={(e) => setField("totalFinance", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
        </div>
      </section>

      {/* Loan Details */}
      <section className="rounded-xl border border-border-warm bg-surface p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-2 border-b border-border-warm pb-3">
          <FileText className="h-4 w-4 text-olive" />
          <h2 className="text-base font-semibold text-brown">Loan Details</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="branchId" className={labelCls}>
              Branch <span className="text-[#9B2C2C]">*</span>
            </label>
            <select
              id="branchId"
              required
              value={form.branchId}
              onChange={(e) => setField("branchId", e.target.value)}
              className={inputCls}
            >
              <option value="">Select branch</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branchName}
                </option>
              ))}
            </select>
            {fieldErrors.branchId && (
              <p className="mt-1 text-xs text-[#9B2C2C]">
                {fieldErrors.branchId}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="hub" className={labelCls}>Hub</label>
            <input
              id="hub"
              type="text"
              value={form.hub}
              onChange={(e) => setField("hub", e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="dpd" className={labelCls}>CURRENT_DPD</label>
            <input
              id="dpd"
              type="number"
              min="0"
              step="1"
              value={form.dpd}
              onChange={(e) => setField("dpd", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="totalBounce" className={labelCls}>Total_Bounce</label>
            <input
              id="totalBounce"
              type="number"
              min="0"
              step="1"
              value={form.totalBounce}
              onChange={(e) => setField("totalBounce", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="noOfEmiReceived" className={labelCls}>
              No_Of_EMI_Received
            </label>
            <input
              id="noOfEmiReceived"
              type="number"
              min="0"
              step="1"
              value={form.noOfEmiReceived}
              onChange={(e) => setField("noOfEmiReceived", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="tenor" className={labelCls}>Tenor</label>
            <input
              id="tenor"
              type="number"
              min="0"
              step="1"
              value={form.tenor}
              onChange={(e) => setField("tenor", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="disbDate" className={labelCls}>DisbDate</label>
            <input
              id="disbDate"
              type="date"
              value={form.disbDate}
              onChange={(e) => setField("disbDate", e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="emiStartDate" className={labelCls}>
              EMI Start Date
            </label>
            <input
              id="emiStartDate"
              type="date"
              value={form.emiStartDate}
              onChange={(e) => setField("emiStartDate", e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="lastEmiDate" className={labelCls}>
              Last EMI Date
            </label>
            <input
              id="lastEmiDate"
              type="date"
              value={form.lastEmiDate}
              onChange={(e) => setField("lastEmiDate", e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* Payment Information */}
      <section className="rounded-xl border border-border-warm bg-surface p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-2 border-b border-border-warm pb-3">
          <CreditCard className="h-4 w-4 text-olive" />
          <h2 className="text-base font-semibold text-brown">
            Payment Information
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lastPaymentDate" className={labelCls}>
              LAST PAY DATE
            </label>
            <input
              id="lastPaymentDate"
              type="date"
              value={form.lastPaymentDate}
              onChange={(e) => setField("lastPaymentDate", e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="lastPaymentAmount" className={labelCls}>
              LastpayAmount
            </label>
            <input
              id="lastPaymentAmount"
              type="number"
              min="0"
              step="0.01"
              value={form.lastPaymentAmount}
              onChange={(e) => setField("lastPaymentAmount", e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
        </div>
      </section>

      {/* Address Information */}
      <section className="rounded-xl border border-border-warm bg-surface p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-2 border-b border-border-warm pb-3">
          <MapPin className="h-4 w-4 text-olive" />
          <h2 className="text-base font-semibold text-brown">
            Address Information
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="residenceAddress" className={labelCls}>
              Res Add <span className="text-[#9B2C2C]">*</span>
            </label>
            <input
              id="residenceAddress"
              type="text"
              required
              value={form.residenceAddress}
              onChange={(e) => setField("residenceAddress", e.target.value)}
              className={inputCls}
            />
            {fieldErrors.residenceAddress && (
              <p className="mt-1 text-xs text-[#9B2C2C]">
                {fieldErrors.residenceAddress}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="officeAddress" className={labelCls}>Off Add</label>
            <input
              id="officeAddress"
              type="text"
              value={form.officeAddress}
              onChange={(e) => setField("officeAddress", e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="landmark" className={labelCls}>Landmark</label>
            <input
              id="landmark"
              type="text"
              value={form.landmark}
              onChange={(e) => setField("landmark", e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* Reference Information */}
      <section className="rounded-xl border border-border-warm bg-surface p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-2 border-b border-border-warm pb-3">
          <PhoneCall className="h-4 w-4 text-olive" />
          <h2 className="text-base font-semibold text-brown">
            Reference Information
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-border-warm bg-cream/60 p-4">
            <div>
              <label htmlFor="reference1Name" className={labelCls}>
                REFERENCE1_NAME
              </label>
              <input
                id="reference1Name"
                type="text"
                value={form.reference1Name}
                onChange={(e) => setField("reference1Name", e.target.value)}
                className={inputCls}
              />
              {fieldErrors.reference1Name && (
                <p className="mt-1 text-xs text-[#9B2C2C]">
                  {fieldErrors.reference1Name}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="reference1Mobile" className={labelCls}>
                REF1_PHONE1
              </label>
              <input
                id="reference1Mobile"
                type="tel"
                value={form.reference1Mobile}
                onChange={(e) => setField("reference1Mobile", e.target.value)}
                className={inputCls}
              />
              {fieldErrors.reference1Mobile && (
                <p className="mt-1 text-xs text-[#9B2C2C]">
                  {fieldErrors.reference1Mobile}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-border-warm bg-cream/60 p-4">
            <div>
              <label htmlFor="reference2Name" className={labelCls}>
                REFERENCE2_NAME
              </label>
              <input
                id="reference2Name"
                type="text"
                value={form.reference2Name}
                onChange={(e) => setField("reference2Name", e.target.value)}
                className={inputCls}
              />
              {fieldErrors.reference2Name && (
                <p className="mt-1 text-xs text-[#9B2C2C]">
                  {fieldErrors.reference2Name}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="reference2Mobile" className={labelCls}>
                REF_PHONE1
              </label>
              <input
                id="reference2Mobile"
                type="tel"
                value={form.reference2Mobile}
                onChange={(e) => setField("reference2Mobile", e.target.value)}
                className={inputCls}
              />
              {fieldErrors.reference2Mobile && (
                <p className="mt-1 text-xs text-[#9B2C2C]">
                  {fieldErrors.reference2Mobile}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Collection Information */}
      <section className="rounded-xl border border-border-warm bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-warm pb-3">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-olive" />
            <h2 className="text-base font-semibold text-brown">
              Collection Information
            </h2>
          </div>
          {mode === "edit" && (
            <span className="rounded-full border border-olive-border bg-olive-soft px-2.5 py-0.5 text-xs font-medium text-olive">
              {existingFeedbackCount} existing{" "}
              {existingFeedbackCount === 1 ? "entry" : "entries"} preserved
            </span>
          )}
        </div>

        <div className="mb-4 max-w-md">
          <label htmlFor="assignedToUserId" className={labelCls}>
            Assigned To
          </label>
          {userRole === "ADMIN" ? (
            <select
              id="assignedToUserId"
              value={form.assignedToUserId}
              onChange={(e) => setField("assignedToUserId", e.target.value)}
              className={inputCls}
            >
              <option value="">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
          ) : (
            <div className="flex min-h-[44px] sm:min-h-[40px] w-full items-center rounded-lg border border-border-warm bg-cream-soft px-3 py-2 text-sm text-brown">
              {assignedToLabel || "Assigned to you"}
              <span className="ml-auto text-[11px] font-medium text-brown-muted">
                Read-only
              </span>
            </div>
          )}
        </div>

        {mode === "edit" && (
          <p className="mb-4 text-xs text-brown-muted">
            Leave Feedback blank if only updating details. Entering text below
            appends a new entry without overwriting previous history.
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="md:col-span-3">
            <label htmlFor="initialFeedback" className={labelCls}>
              Feedback
            </label>
            <textarea
              id="initialFeedback"
              rows={3}
              value={form.initialFeedback}
              onChange={(e) => setField("initialFeedback", e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="initialFeedbackDate" className={labelCls}>
              Feedback_Date
            </label>
            <input
              id="initialFeedbackDate"
              type="date"
              value={form.initialFeedbackDate}
              onChange={(e) => setField("initialFeedbackDate", e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* Bottom Actions */}
      <div className="grid grid-cols-2 gap-2.5 pb-6 sm:flex sm:items-center sm:justify-end">
        <Link
          href={cancelHref}
          className="flex min-h-[44px] items-center justify-center rounded-lg border border-border-warm bg-white px-5 py-2.5 text-sm font-medium text-brown transition hover:bg-cream-soft"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={submitting || uploadingPhoto}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-olive px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-olive-hover disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {submitting ? "Saving..." : "Save Customer"}
        </button>
      </div>
    </form>
  );
}
