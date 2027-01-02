"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Phone,
  MapPin,
  Building2,
  CreditCard,
  Wallet,
  Users,
  MessageSquarePlus,
  Calendar,
  Hash,
  UserCheck,
  X,
  CheckCircle2,
  RotateCcw,
  History,
} from "lucide-react";
import { formatCurrency, formatDate, getInitials } from "@/lib/format";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Toast, ToastMessage } from "@/components/Toast";

type ColourStatusType = "WHITE" | "GREEN" | "RED";
type PaymentTypeOption = "EMI" | "FORECLOSURE" | "SETTLEMENT";
type LoanStatusType = "ACTIVE" | "CLOSED" | "SETTLED";

const PAYMENT_TYPE_BADGE: Record<
  PaymentTypeOption,
  { label: string; cls: string }
> = {
  EMI: {
    label: "EMI",
    cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  FORECLOSURE: {
    label: "Foreclosure",
    cls: "border-[#0082C8]/40 bg-[#F0F8FC] text-[#0082C8]",
  },
  SETTLEMENT: {
    label: "Settlement",
    cls: "border-amber-300 bg-amber-50 text-amber-800",
  },
};

function formatPtpDDMMYYYY(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function toPtpInputValue(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

const COLOUR_STATUS_META: Record<
  ColourStatusType,
  { label: string; badgeCls: string; dotCls: string }
> = {
  WHITE: {
    label: "WHITE — Normal",
    badgeCls: "border-slate-300 bg-white text-[#22354A]",
    dotCls: "bg-white border border-slate-400",
  },
  GREEN: {
    label: "GREEN — Payment Accepted",
    badgeCls: "border-emerald-300 bg-emerald-50 text-emerald-800",
    dotCls: "bg-emerald-500",
  },
  RED: {
    label: "RED — PTP Given",
    badgeCls: "border-red-300 bg-red-50 text-red-800",
    dotCls: "bg-red-500",
  },
};

interface PaymentRecordItem {
  id: string;
  paymentType: PaymentTypeOption;
  amount: number;
  paymentDate: string;
  notes: string | null;
  recordedByName?: string | null;
  createdAt: string;
}

interface StatusAuditItem {
  id: string;
  actionType: string;
  previousPtpDate: string | null;
  newPtpDate: string | null;
  previousStatus: ColourStatusType;
  newStatus: ColourStatusType;
  changedByName: string | null;
  reason: string | null;
  source: string;
  batchId: string | null;
  undoneAt: string | null;
  undoneByName: string | null;
  revertedLogId: string | null;
  createdAt: string;
}

interface ReferenceItem {
  id: string;
  referenceNumber: number;
  name: string;
  mobileNumber: string;
}

interface FeedbackItem {
  id: string;
  feedback: string;
  feedbackDate: string;
  createdAt: string;
}

interface CustomerProfileData {
  id: string;
  photoUrl: string | null;
  customerName: string;
  loanNumber: string;
  customerType: "OLD" | "NEW";
  branchName: string;
  assignedToName: string | null;
  assignedToEmail: string | null;
  phoneNumber: string;
  fatherName: string | null;
  spouseName: string | null;
  motherName: string | null;
  dateOfBirth: string | null;
  companyName: string | null;
  hub: string | null;
  residenceAddress: string;
  officeAddress: string | null;
  landmark: string | null;
  dpd: number;
  totalBounce: number | null;
  noOfEmiReceived: number | null;
  disbDate: string | null;
  emiStartDate: string | null;
  lastEmiDate: string | null;
  tenor: number | null;
  pos: number | null;
  emi: number;
  totalAmountOverdue: number | null;
  emiAmountOverdue: number | null;
  lpp: number;
  cbc: number;
  lppBccDue: number | null;
  totalFinance: number | null;
  foreclosure: number;
  lastPaymentAmount: number | null;
  lastPaymentDate: string | null;
  ptpDate: string | null;
  colourStatus: ColourStatusType;
  loanStatus?: LoanStatusType;
  closedAt?: string | null;
  references: ReferenceItem[];
  feedbacks: FeedbackItem[];
  payments: PaymentRecordItem[];
  statusAudits: StatusAuditItem[];
}

interface CustomerProfileClientProps {
  customer: CustomerProfileData;
  userRole: "ADMIN" | "STAFF";
  dateFormat: string;
}

type ProfileSectionId =
  | "contact"
  | "loan"
  | "payment"
  | "references"
  | "feedback"
  | "history";

const PROFILE_SECTIONS: Array<{
  id: ProfileSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "contact", label: "Contact & Address", icon: MapPin },
  { id: "loan", label: "Loan Information", icon: Wallet },
  { id: "payment", label: "Payment Information", icon: CreditCard },
  { id: "references", label: "References", icon: Users },
  { id: "feedback", label: "Feedback History", icon: MessageSquarePlus },
  { id: "history", label: "Status History", icon: History },
];

export function CustomerProfileClient({
  customer,
  userRole,
  dateFormat,
}: CustomerProfileClientProps) {
  const router = useRouter();
  const [activeSection, setActiveSection] =
    useState<ProfileSectionId>("contact");

  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>(customer.feedbacks);
  const [payments, setPayments] = useState<PaymentRecordItem[]>(customer.payments || []);
  const [statusAudits, setStatusAudits] = useState<StatusAuditItem[]>(
    customer.statusAudits || []
  );
  const [undoTarget, setUndoTarget] = useState<StatusAuditItem | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [colourStatus, setColourStatus] = useState<ColourStatusType>(
    customer.colourStatus || "WHITE"
  );
  const [loanStatus, setLoanStatus] = useState<LoanStatusType>(
    customer.loanStatus || "ACTIVE"
  );
  const [ptpDate, setPtpDate] = useState<string | null>(customer.ptpDate);
  const [ptpInput, setPtpInput] = useState<string>(toPtpInputValue(customer.ptpDate));
  const [savingPtp, setSavingPtp] = useState(false);

  const [lastPayAmt, setLastPayAmt] = useState<number | null>(customer.lastPaymentAmount);
  const [lastPayDate, setLastPayDate] = useState<string | null>(customer.lastPaymentDate);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentTypeInput, setPaymentTypeInput] = useState<PaymentTypeOption>("EMI");
  const [confirmClosure, setConfirmClosure] = useState(false);
  const [payAmountInput, setPayAmountInput] = useState("");
  const [payDateInput, setPayDateInput] = useState(new Date().toISOString().slice(0, 10));
  const [payNotesInput, setPayNotesInput] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);

  const [showAddFeedback, setShowAddFeedback] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackDate, setFeedbackDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [savingFeedback, setSavingFeedback] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const ref1 = customer.references.find((r) => r.referenceNumber === 1);
  const ref2 = customer.references.find((r) => r.referenceNumber === 2);

  const dpdBadgeClass =
    customer.dpd >= 90
      ? "bg-[#FDF2F2] text-[#9B2C2C] border-[#E9C2C2]"
      : customer.dpd >= 30
      ? "bg-[#FEF6E7] text-[#8C5A14] border-[#EAD5AE]"
      : "bg-olive-soft text-olive border-olive-border";

  const handleSavePtp = async (nextDate: string | null) => {
    setSavingPtp(true);
    try {
      const res = await fetch(`/api/customers/${customer.id}/ptp`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ptpDate: nextDate }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to update PTP date.",
        });
        return;
      }
      setPtpDate(data.customer.ptpDate);
      setPtpInput(toPtpInputValue(data.customer.ptpDate));
      setColourStatus(data.customer.colourStatus);
      if (data.audit) {
        setStatusAudits((prev) => [data.audit, ...prev]);
      }
      setToast({
        type: "success",
        text: data.customer.ptpDate
          ? `PTP set to ${formatPtpDDMMYYYY(data.customer.ptpDate)}. Status changed to RED.`
          : "PTP date cleared.",
      });
    } catch {
      setToast({ type: "error", text: "Network error while updating PTP." });
    } finally {
      setSavingPtp(false);
    }
  };

  const handleAcceptPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPayment(true);
    try {
      const res = await fetch(`/api/customers/${customer.id}/payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentType: paymentTypeInput,
          amount: Number(payAmountInput),
          paymentDate: payDateInput,
          notes: payNotesInput.trim(),
          confirmClosure:
            paymentTypeInput === "EMI" ? undefined : confirmClosure,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to record payment.",
        });
        return;
      }
      setPayments((prev) => [data.payment, ...prev]);
      setColourStatus(data.customer.colourStatus);
      if (data.customer.loanStatus) {
        setLoanStatus(data.customer.loanStatus);
      }
      if (data.audit) {
        setStatusAudits((prev) => [data.audit, ...prev]);
      }
      setPtpDate(null);
      setPtpInput("");
      setLastPayAmt(data.customer.lastPaymentAmount);
      setLastPayDate(data.customer.lastPaymentDate);
      setPaymentTypeInput("EMI");
      setConfirmClosure(false);
      setPayAmountInput("");
      setPayNotesInput("");
      setShowPaymentModal(false);
      setActiveSection("payment");
      setToast({
        type: "success",
        text:
          paymentTypeInput === "FORECLOSURE"
            ? "Foreclosure payment accepted! Loan marked CLOSED, PTP cleared, and status set to GREEN."
            : paymentTypeInput === "SETTLEMENT"
            ? "Settlement payment accepted! Loan marked SETTLED, PTP cleared, and status set to GREEN."
            : "EMI payment accepted! PTP cleared, status changed to GREEN, and loan remains active.",
      });
    } catch {
      setToast({ type: "error", text: "Network error while recording payment." });
    } finally {
      setSavingPayment(false);
    }
  };

  const handleConfirmUndo = async () => {
    if (!undoTarget) return;
    setUndoing(true);
    try {
      const res = await fetch(
        `/api/customers/${customer.id}/status-audit/${undoTarget.id}/undo`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Unable to undo this change.",
        });
        setUndoTarget(null);
        return;
      }
      setPtpDate(data.customer.ptpDate);
      setPtpInput(toPtpInputValue(data.customer.ptpDate));
      setColourStatus(data.customer.colourStatus);
      setStatusAudits((prev) => [
        data.undoAudit,
        ...prev.map((item) =>
          item.id === undoTarget.id
            ? { ...item, undoneAt: new Date().toISOString() }
            : item
        ),
      ]);
      setUndoTarget(null);
      setToast({
        type: "success",
        text: "Change reverted successfully and recorded in audit history.",
      });
    } catch {
      setToast({ type: "error", text: "Network error while undoing change." });
    } finally {
      setUndoing(false);
    }
  };

  const handleAddFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackText.trim()) return;
    setSavingFeedback(true);
    try {
      const res = await fetch(`/api/customers/${customer.id}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedback: feedbackText.trim(),
          feedbackDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to save feedback.",
        });
        return;
      }

      setFeedbacks((prev) =>
        [data.feedback, ...prev].sort(
          (a, b) =>
            new Date(b.feedbackDate).getTime() -
              new Date(a.feedbackDate).getTime() ||
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
      );
      setFeedbackText("");
      setFeedbackDate(new Date().toISOString().slice(0, 10));
      setShowAddFeedback(false);
      setActiveSection("feedback");
      setToast({ type: "success", text: "Feedback entry added." });
    } catch {
      setToast({ type: "error", text: "Network error while saving feedback." });
    } finally {
      setSavingFeedback(false);
    }
  };

  const handleDeleteCustomer = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/customers/${customer.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to delete customer.",
        });
        return;
      }
      router.push("/customers");
      router.refresh();
    } catch {
      setToast({ type: "error", text: "Network error while deleting customer." });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top breadcrumb & actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brown-muted hover:text-brown"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Customers
        </Link>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => setShowPaymentModal(true)}
            className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 sm:col-span-1 sm:min-h-[40px]"
          >
            <CheckCircle2 className="h-4 w-4" />
            Accept Payment
          </button>
          <button
            type="button"
            onClick={() => setShowAddFeedback(true)}
            className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#0082C8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#006EA9] sm:col-span-1 sm:min-h-[40px]"
          >
            <MessageSquarePlus className="h-4 w-4" />
            Add Feedback
          </button>
          <Link
            href={`/customers/${customer.id}/edit`}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-border-warm bg-white px-4 py-2 text-sm font-medium text-[#22354A] transition hover:bg-cream-soft sm:min-h-[40px]"
          >
            <Pencil className="h-4 w-4 text-brown-muted" />
            Edit
          </Link>
          {userRole === "ADMIN" && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#E9C2C2] bg-[#FDF2F2] px-4 py-2 text-sm font-medium text-[#9B2C2C] transition hover:bg-[#F9E1E1] sm:min-h-[40px]"
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Permanent Customer Header */}
      <div className="rounded-xl border border-border-warm bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {customer.photoUrl ? (
            <img
              src={customer.photoUrl}
              alt={customer.customerName}
              className="h-20 w-20 shrink-0 rounded-xl border border-border-warm object-cover"
            />
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-border-warm bg-cream-soft text-xl font-bold text-[#22354A]">
              {getInitials(customer.customerName)}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[#22354A] sm:text-2xl">
                {customer.customerName}
              </h1>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${dpdBadgeClass}`}
              >
                CURRENT_DPD: {customer.dpd}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${COLOUR_STATUS_META[colourStatus].badgeCls}`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${COLOUR_STATUS_META[colourStatus].dotCls}`}
                />
                {COLOUR_STATUS_META[colourStatus].label}
              </span>
              {ptpDate && (
                <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 tabular-nums">
                  <Calendar className="h-3 w-3" />
                  PTP: {formatPtpDDMMYYYY(ptpDate)}
                </span>
              )}
              {customer.customerType && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                    customer.customerType === "OLD"
                      ? "border-[#22354A] bg-[#22354A] text-white"
                      : "border-olive-border bg-olive-soft text-[#0082C8]"
                  }`}
                >
                  {customer.customerType}
                </span>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-brown-muted">
              <span className="inline-flex items-center gap-1.5">
                <Hash className="h-4 w-4 text-[#0082C8]" />
                Loan_no:{" "}
                <strong className="font-semibold text-[#22354A] tabular-nums">
                  {customer.loanNumber}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-[#0082C8]" />
                Branch:{" "}
                <strong className="font-semibold text-[#22354A]">
                  {customer.branchName}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="h-4 w-4 text-[#0082C8]" />
                Assigned To:{" "}
                <strong className="font-semibold text-[#22354A]">
                  {customer.assignedToName || "Unassigned"}
                </strong>
              </span>
              <a
                href={`tel:${customer.phoneNumber.replace(/\s+/g, "")}`}
                className="inline-flex items-center gap-1.5 font-semibold text-[#0082C8] hover:underline tabular-nums"
              >
                <Phone className="h-4 w-4" />
                {customer.phoneNumber}
              </a>
            </div>

            {/* Inline PTP (Promise to Pay) Control */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5 rounded-lg border border-border-warm bg-cream/60 px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#22354A]">
                <Calendar className="h-3.5 w-3.5 text-[#0082C8]" />
                <span>PTP (Promise to Pay):</span>
              </div>
              <input
                type="date"
                value={ptpInput}
                onChange={(e) => setPtpInput(e.target.value)}
                aria-label="PTP (Promise to Pay)"
                className="h-9 rounded-md border border-border-warm bg-white px-2.5 text-xs text-[#22354A] focus:border-[#0082C8] focus:outline-none"
              />
              <button
                type="button"
                disabled={savingPtp || !ptpInput}
                onClick={() => void handleSavePtp(ptpInput)}
                className="h-9 rounded-md bg-[#22354A] px-3 text-xs font-semibold text-white transition hover:bg-[#1B2B3C] disabled:opacity-50"
              >
                {savingPtp ? "Saving..." : "Save PTP"}
              </button>
              {ptpDate && (
                <button
                  type="button"
                  disabled={savingPtp}
                  onClick={() => void handleSavePtp(null)}
                  className="h-9 rounded-md border border-border-warm bg-white px-3 text-xs font-medium text-brown-muted hover:bg-cream-soft hover:text-[#22354A] disabled:opacity-50"
                >
                  Clear PTP
                </button>
              )}
              <span className="text-xs text-brown-muted tabular-nums">
                Current: <strong className="text-[#22354A]">{formatPtpDDMMYYYY(ptpDate)}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 5-Section Clickable Tab Navigation */}
      <div className="-mx-3.5 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:px-0">
        <nav
          className="flex min-w-max items-center gap-2"
          role="tablist"
          aria-label="Customer profile sections"
        >
          {PROFILE_SECTIONS.map((section) => {
            const Icon = section.icon;
            const active = activeSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveSection(section.id)}
                className={`inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg border px-4 py-2 text-sm font-medium transition-all duration-150 ${
                  active
                    ? "border-[#0082C8] bg-[#0082C8] text-white shadow-xs"
                    : "border-border-warm bg-white text-[#22354A] hover:bg-cream-soft"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    active ? "text-white" : "text-[#0082C8]"
                  }`}
                />
                <span>{section.label}</span>
                {section.id === "feedback" && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-olive-soft text-[#0082C8]"
                    }`}
                  >
                    {feedbacks.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active Section Panel */}
      <div className="transition-opacity duration-150">
        {/* SECTION 1 – Contact & Address */}
        {activeSection === "contact" && (
          <section className="rounded-xl border border-border-warm bg-white p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-border-warm pb-3">
              <MapPin className="h-4 w-4 text-[#0082C8]" />
              <h2 className="text-base font-semibold text-[#22354A]">
                Contact &amp; Address
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { label: "CustomerName", value: customer.customerName },
                { label: "Father's_Name", value: customer.fatherName || "—" },
                { label: "Spouse_Name", value: customer.spouseName || "—" },
                { label: "Mother_Name", value: customer.motherName || "—" },
                {
                  label: "Date of Birth",
                  value: formatDate(customer.dateOfBirth, dateFormat),
                },
                { label: "Company_Name", value: customer.companyName || "—" },
                { label: "Branch", value: customer.branchName },
                { label: "Hub", value: customer.hub || "—" },
                { label: "Landmark", value: customer.landmark || "—" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-border-warm bg-cream/60 p-3.5"
                >
                  <div className="text-xs font-medium text-brown-muted">
                    {item.label}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#22354A]">
                    {item.value}
                  </div>
                </div>
              ))}

              <div className="rounded-lg border border-border-warm bg-cream/60 p-3.5">
                <div className="text-xs font-medium text-brown-muted">
                  Mobile
                </div>
                <a
                  href={`tel:${customer.phoneNumber.replace(/\s+/g, "")}`}
                  className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0082C8] hover:underline tabular-nums"
                >
                  <Phone className="h-3.5 w-3.5" />
                  {customer.phoneNumber}
                </a>
              </div>

              <div className="rounded-lg border border-border-warm bg-cream/60 p-3.5 sm:col-span-2 lg:col-span-2">
                <div className="text-xs font-medium text-brown-muted">
                  Res Add
                </div>
                <p className="mt-1 text-sm leading-relaxed text-[#22354A]">
                  {customer.residenceAddress}
                </p>
              </div>

              <div className="rounded-lg border border-border-warm bg-cream/60 p-3.5 sm:col-span-2 lg:col-span-3">
                <div className="text-xs font-medium text-brown-muted">
                  Off Add
                </div>
                <p className="mt-1 text-sm leading-relaxed text-[#22354A]">
                  {customer.officeAddress || "—"}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* SECTION 2 – Loan Information */}
        {activeSection === "loan" && (
          <section className="rounded-xl border border-border-warm bg-white p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-border-warm pb-3">
              <Wallet className="h-4 w-4 text-[#0082C8]" />
              <h2 className="text-base font-semibold text-[#22354A]">
                Loan Information
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3.5 min-[420px]:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Loan_no", value: customer.loanNumber },
                { label: "POS", value: formatCurrency(customer.pos) },
                {
                  label: "TOTAL_AMOUNT_OVERDUE",
                  value: formatCurrency(customer.totalAmountOverdue),
                },
                {
                  label: "EMI_AMT_OVERDUE",
                  value: formatCurrency(customer.emiAmountOverdue),
                },
                {
                  label: "INSTALLMENT_AMT",
                  value: formatCurrency(customer.emi),
                },
                {
                  label: "LPP+BCC_Due",
                  value: formatCurrency(
                    customer.lppBccDue !== null
                      ? customer.lppBccDue
                      : customer.lpp + customer.cbc
                  ),
                },
                {
                  label: "TotalFinanceAmt",
                  value: formatCurrency(customer.totalFinance),
                },
                { label: "CURRENT_DPD", value: String(customer.dpd) },
                {
                  label: "Total_Bounce",
                  value:
                    customer.totalBounce !== null
                      ? String(customer.totalBounce)
                      : "—",
                },
                {
                  label: "No_Of_EMI_Received",
                  value:
                    customer.noOfEmiReceived !== null
                      ? String(customer.noOfEmiReceived)
                      : "—",
                },
                {
                  label: "DisbDate",
                  value: formatDate(customer.disbDate, dateFormat),
                },
                {
                  label: "EMI Start Date",
                  value: formatDate(customer.emiStartDate, dateFormat),
                },
                {
                  label: "Last EMI Date",
                  value: formatDate(customer.lastEmiDate, dateFormat),
                },
                {
                  label: "Tenor",
                  value: customer.tenor !== null ? String(customer.tenor) : "—",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-border-warm bg-cream/60 p-3.5"
                >
                  <div className="text-xs font-medium text-brown-muted">
                    {item.label}
                  </div>
                  <div className="mt-1 text-base font-bold text-[#22354A] tabular-nums">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* SECTION 3 – Payment Information */}
        {activeSection === "payment" && (
          <section className="rounded-xl border border-border-warm bg-white p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-warm pb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#0082C8]" />
                <h2 className="text-base font-semibold text-[#22354A]">
                  Payment Information
                </h2>
                {loanStatus !== "ACTIVE" && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      loanStatus === "CLOSED"
                        ? "border-[#0082C8]/40 bg-[#F0F8FC] text-[#0082C8]"
                        : "border-amber-300 bg-amber-50 text-amber-800"
                    }`}
                  >
                    {loanStatus === "CLOSED" ? "Loan Closed" : "Loan Settled"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Accept Payment
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-border-warm bg-cream/60 p-5">
                <div className="text-xs font-medium text-brown-muted">
                  LAST PAY DATE
                </div>
                <div className="mt-1.5 text-2xl font-bold text-[#22354A] tabular-nums">
                  {formatDate(lastPayDate, dateFormat)}
                </div>
              </div>
              <div className="rounded-lg border border-border-warm bg-cream/60 p-5">
                <div className="text-xs font-medium text-brown-muted">
                  LastpayAmount
                </div>
                <div className="mt-1.5 text-2xl font-bold text-[#22354A] tabular-nums">
                  {formatCurrency(lastPayAmt)}
                </div>
              </div>
            </div>

            <div className="mt-6">
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-brown-muted">
                Payment History ({payments.length})
              </h3>
              {payments.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border-warm bg-cream/40 px-4 py-6 text-center text-xs text-brown-muted">
                  No accepted payment records yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border-warm">
                  <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                    <thead className="bg-cream-soft text-brown-muted">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Payment Date</th>
                        <th className="px-3 py-2 font-semibold">Payment Type</th>
                        <th className="px-3 py-2 text-right font-semibold">Payment Amount</th>
                        <th className="px-3 py-2 font-semibold">Notes</th>
                        <th className="px-3 py-2 font-semibold">Recorded By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-warm">
                      {payments.map((p) => {
                        const badge =
                          PAYMENT_TYPE_BADGE[p.paymentType] || PAYMENT_TYPE_BADGE.EMI;
                        return (
                          <tr key={p.id}>
                            <td className="px-3 py-2 tabular-nums text-[#22354A]">
                              {formatPtpDDMMYYYY(p.paymentDate)}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-700">
                              {formatCurrency(p.amount)}
                            </td>
                            <td className="px-3 py-2 text-brown-muted">
                              {p.notes || "—"}
                            </td>
                            <td className="px-3 py-2 text-[#22354A]">
                              {p.recordedByName || "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {/* SECTION 4 – References */}
        {activeSection === "references" && (
          <section className="rounded-xl border border-border-warm bg-white p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-border-warm pb-3">
              <Users className="h-4 w-4 text-[#0082C8]" />
              <h2 className="text-base font-semibold text-[#22354A]">
                References
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-border-warm bg-cream/60 p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#22354A]">
                  Reference 1
                </h3>
                <div>
                  <div className="text-xs text-brown-muted">REFERENCE1_NAME</div>
                  <div className="mt-0.5 text-sm font-semibold text-[#22354A]">
                    {ref1?.name || "—"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-brown-muted">REF1_PHONE1</div>
                  {ref1?.mobileNumber ? (
                    <a
                      href={`tel:${ref1.mobileNumber.replace(/\s+/g, "")}`}
                      className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0082C8] hover:underline tabular-nums"
                    >
                      <Phone className="h-4 w-4" />
                      {ref1.mobileNumber}
                    </a>
                  ) : (
                    <div className="mt-0.5 text-sm text-brown-muted">—</div>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-border-warm bg-cream/60 p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#22354A]">
                  Reference 2
                </h3>
                <div>
                  <div className="text-xs text-brown-muted">REFERENCE2_NAME</div>
                  <div className="mt-0.5 text-sm font-semibold text-[#22354A]">
                    {ref2?.name || "—"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-brown-muted">REF_PHONE1</div>
                  {ref2?.mobileNumber ? (
                    <a
                      href={`tel:${ref2.mobileNumber.replace(/\s+/g, "")}`}
                      className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0082C8] hover:underline tabular-nums"
                    >
                      <Phone className="h-4 w-4" />
                      {ref2.mobileNumber}
                    </a>
                  ) : (
                    <div className="mt-0.5 text-sm text-brown-muted">—</div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* SECTION 5 – Feedback History */}
        {activeSection === "feedback" && (
          <section className="rounded-xl border border-border-warm bg-white p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-warm pb-3">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="h-4 w-4 text-[#0082C8]" />
                <h2 className="text-base font-semibold text-[#22354A]">
                  Feedback History
                </h2>
                <span className="rounded-full border border-olive-border bg-olive-soft px-2.5 py-0.5 text-xs font-semibold text-[#0082C8]">
                  {feedbacks.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddFeedback(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0082C8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#006EA9]"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Add Feedback
              </button>
            </div>

            {feedbacks.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-warm bg-cream/40 px-4 py-12 text-center text-sm text-brown-muted">
                No feedback entries recorded yet. Click{" "}
                <button
                  type="button"
                  onClick={() => setShowAddFeedback(true)}
                  className="font-semibold text-[#0082C8] hover:underline"
                >
                  Add Feedback
                </button>{" "}
                to log the first follow-up.
              </div>
            ) : (
              <div className="space-y-3">
                {feedbacks.map((item, idx) => (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-4 ${
                      idx === 0
                        ? "border-olive-border bg-olive-soft/45"
                        : "border-border-warm bg-cream/50"
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22354A]">
                        <Calendar className="h-3.5 w-3.5 text-[#0082C8]" />
                        Feedback_Date:{" "}
                        {formatDate(item.feedbackDate, dateFormat)}
                      </span>
                      {idx === 0 && (
                        <span className="rounded-full bg-[#0082C8] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                          Latest
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium text-brown-muted">
                      Feedback
                    </div>
                    <p className="mt-0.5 break-words whitespace-pre-wrap text-sm leading-relaxed text-[#22354A]">
                      {item.feedback}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Add Feedback Modal */}
      {showAddFeedback && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#22354A]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-border-warm bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between border-b border-border-warm pb-3">
              <h3 className="text-base font-semibold text-[#22354A]">
                Add Feedback Entry
              </h3>
              <button
                type="button"
                onClick={() => setShowAddFeedback(false)}
                className="rounded-lg p-1 text-brown-muted hover:bg-cream-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddFeedback} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#22354A]">
                  Feedback_Date <span className="text-[#9B2C2C]">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={feedbackDate}
                  onChange={(e) => setFeedbackDate(e.target.value)}
                  className="w-full rounded-lg border border-border-warm bg-white px-3 py-2 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none focus:ring-2 focus:ring-[#0082C8]/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#22354A]">
                  Feedback <span className="text-[#9B2C2C]">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="Enter follow-up details..."
                  className="w-full rounded-lg border border-border-warm bg-white px-3 py-2 text-sm text-[#22354A] placeholder:text-[#94A3B8] focus:border-[#0082C8] focus:outline-none focus:ring-2 focus:ring-[#0082C8]/20"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddFeedback(false)}
                  className="rounded-lg border border-border-warm bg-white px-4 py-2 text-sm font-medium text-[#22354A] hover:bg-cream-soft"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingFeedback || !feedbackText.trim()}
                  className="rounded-lg bg-[#0082C8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#006EA9] disabled:opacity-60"
                >
                  {savingFeedback ? "Saving..." : "Save Feedback"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Customer Confirmation */}
      <ConfirmModal
        open={confirmDelete}
        title="Delete Customer Record"
        description={`Are you sure you want to permanently delete "${customer.customerName}" (Loan_no: ${customer.loanNumber})? This will also delete all references and feedback history.`}
        confirmLabel="Delete Customer"
        destructive
        loading={deleting}
        onConfirm={handleDeleteCustomer}
        onCancel={() => setConfirmDelete(false)}
      />

      {/* Accept Payment Modal */}
      {showPaymentModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#22354A]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-border-warm bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border-warm pb-3">
              <h3 className="text-base font-semibold text-[#22354A]">
                Accept Payment
              </h3>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="rounded-lg p-1 text-brown-muted hover:bg-cream-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p
              className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                paymentTypeInput === "FORECLOSURE"
                  ? "border-[#0082C8]/30 bg-[#F0F8FC] text-[#22354A]"
                  : paymentTypeInput === "SETTLEMENT"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {paymentTypeInput === "EMI" && (
                <>
                  Regular <strong>EMI</strong> payment: changes status to{" "}
                  <strong>GREEN</strong>, clears active PTP, and keeps the loan{" "}
                  <strong>ACTIVE</strong>.
                </>
              )}
              {paymentTypeInput === "FORECLOSURE" && (
                <>
                  <strong>Foreclosure</strong> closes the loan only after the full
                  closure amount is verified and confirmed.
                  {customer.foreclosure > 0 && (
                    <>
                      {" "}
                      Recorded foreclosure amount:{" "}
                      <strong>{formatCurrency(customer.foreclosure)}</strong>.
                    </>
                  )}
                </>
              )}
              {paymentTypeInput === "SETTLEMENT" && (
                <>
                  <strong>Settlement</strong> allows an agreed amount that may
                  differ from total overdue and marks the loan{" "}
                  <strong>SETTLED</strong> only after confirmation.
                </>
              )}
            </p>
            <form onSubmit={handleAcceptPayment} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#22354A]">
                  Payment Type <span className="text-red-600">*</span>
                </label>
                <select
                  required
                  value={paymentTypeInput}
                  onChange={(e) => {
                    const nextType = e.target.value as PaymentTypeOption;
                    setPaymentTypeInput(nextType);
                    setConfirmClosure(false);
                  }}
                  aria-label="Payment Type"
                  className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm font-medium text-[#22354A] focus:border-[#0082C8] focus:outline-none"
                >
                  <option value="EMI">EMI</option>
                  <option value="FORECLOSURE">Foreclosure</option>
                  <option value="SETTLEMENT">Settlement</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#22354A]">
                  Payment Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border-warm px-3 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none"
                />
              </div>
              {(paymentTypeInput === "FORECLOSURE" ||
                paymentTypeInput === "SETTLEMENT") && (
                <label className="flex items-start gap-2 rounded-lg border border-border-warm bg-cream/60 px-3 py-2 text-xs text-[#22354A]">
                  <input
                    type="checkbox"
                    checked={confirmClosure}
                    onChange={(e) => setConfirmClosure(e.target.checked)}
                    required
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0082C8]"
                  />
                  <span>
                    {paymentTypeInput === "FORECLOSURE"
                      ? "I confirm the full foreclosure amount is verified and this loan should be marked CLOSED."
                      : "I confirm the agreed settlement amount is accepted and this loan should be marked SETTLED."}
                  </span>
                </label>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#22354A]">
                  Payment Date
                </label>
                <input
                  type="date"
                  required
                  value={payDateInput}
                  onChange={(e) => setPayDateInput(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border-warm px-3 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#22354A]">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={payNotesInput}
                  onChange={(e) => setPayNotesInput(e.target.value)}
                  className="w-full rounded-lg border border-border-warm px-3 py-2 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="rounded-lg border border-border-warm bg-white px-4 py-2 text-xs font-medium text-brown hover:bg-cream-soft"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPayment}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {savingPayment ? "Saving..." : "Confirm Payment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SECTION 6 – Status & PTP Audit History */}
      {activeSection === "history" && (
        <section className="rounded-xl border border-border-warm bg-white p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-border-warm pb-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#0082C8]" />
              <h2 className="text-base font-semibold text-[#22354A]">
                PTP &amp; Colour Status History ({statusAudits.length})
              </h2>
            </div>
          </div>

          {statusAudits.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border-warm bg-cream/40 px-4 py-8 text-center text-xs text-brown-muted">
              No PTP or colour status changes recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {statusAudits.map((a) => {
                const canUndo =
                  userRole === "ADMIN" &&
                  !a.undoneAt &&
                  a.actionType !== "UNDO";
                return (
                  <div
                    key={a.id}
                    className={`rounded-lg border p-3.5 text-xs ${
                      a.undoneAt
                        ? "border-border-warm bg-cream-soft/50 opacity-75"
                        : "border-border-warm bg-cream/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-[#22354A] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            {a.actionType}
                          </span>
                          <span className="rounded border border-border-warm bg-white px-1.5 py-0.5 text-[10px] font-medium text-brown-muted">
                            {a.source}
                          </span>
                          {a.undoneAt && (
                            <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              UNDONE
                            </span>
                          )}
                        </div>
                        <div className="text-[#22354A]">
                          <strong>Status:</strong> {a.previousStatus} →{" "}
                          <strong>{a.newStatus}</strong>
                          <span className="mx-2 text-brown-muted">|</span>
                          <strong>PTP:</strong>{" "}
                          {formatPtpDDMMYYYY(a.previousPtpDate)} →{" "}
                          <strong>{formatPtpDDMMYYYY(a.newPtpDate)}</strong>
                        </div>
                        {a.reason && (
                          <div className="text-brown-muted">
                            Reason: {a.reason}
                          </div>
                        )}
                        <div className="text-[11px] text-brown-muted">
                          By <strong>{a.changedByName || "System"}</strong> on{" "}
                          {new Date(a.createdAt).toLocaleString("en-IN")}
                        </div>
                      </div>

                      {canUndo && (
                        <button
                          type="button"
                          onClick={() => setUndoTarget(a)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E9C2C2] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#9B2C2C] transition hover:bg-[#FDF2F2]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Undo
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Undo Status / PTP Confirmation Modal (ADMIN only) */}
      <ConfirmModal
        open={Boolean(undoTarget)}
        title="Confirm Undo Status / PTP Change"
        description={
          undoTarget
            ? `Revert ${undoTarget.actionType}?\n\nStatus will change from ${undoTarget.newStatus} back to ${undoTarget.previousStatus}.\nPTP Date will change from ${formatPtpDDMMYYYY(undoTarget.newPtpDate)} back to ${formatPtpDDMMYYYY(undoTarget.previousPtpDate)}.\n\nPayment history and audit logs will NOT be deleted.`
            : ""
        }
        confirmLabel="Confirm Undo"
        loading={undoing}
        onConfirm={() => void handleConfirmUndo()}
        onCancel={() => setUndoTarget(null)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
