"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Users,
  Edit3,
  MessageSquarePlus,
  Calendar,
  CheckCircle2,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
  CheckCheck,
  ExternalLink,
} from "lucide-react";
import { ACTIVITY_TYPE_LABELS } from "@/lib/staffActivity";
import { Toast, ToastMessage } from "@/components/Toast";

interface UserOption {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "STAFF";
}

interface ActivitySummary {
  totalActivities: number;
  activeStaff: number;
  customersUpdated: number;
  feedbackAdded: number;
  ptpUpdates: number;
  paymentsRecorded: number;
}

interface DailyReportEntry {
  staffUserId: string | null;
  staffName: string;
  total: number;
  customersUpdated: number;
  customersCreated: number;
  feedbackAdded: number;
  ptpUpdates: number;
  paymentsRecorded: number;
}

interface ActivityRow {
  id: string;
  staffUserId: string | null;
  staffName: string;
  customerId: string | null;
  loanNumber: string | null;
  customerName: string | null;
  activityType: string;
  description: string;
  previousValue: string | null;
  newValue: string | null;
  source: string;
  isRead: boolean;
  createdAt: string;
}

interface StaffActivityClientProps {
  users: UserOption[];
  initialDate: string;
}

function formatIstTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

function formatIstDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

export function StaffActivityClient({
  users,
  initialDate,
}: StaffActivityClientProps) {
  const router = useRouter();
  const [date, setDate] = useState(initialDate);
  const [staffUserId, setStaffUserId] = useState("");
  const [activityType, setActivityType] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<ActivitySummary>({
    totalActivities: 0,
    activeStaff: 0,
    customersUpdated: 0,
    feedbackAdded: 0,
    ptpUpdates: 0,
    paymentsRecorded: 0,
  });
  const [dailyReport, setDailyReport] = useState<DailyReportEntry[]>([]);
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [markingRead, setMarkingRead] = useState(false);

  const [selectedActivity, setSelectedActivity] = useState<ActivityRow | null>(
    null
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchActivity = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        date,
        sortOrder,
        page: String(page),
        pageSize: "25",
      });
      if (staffUserId) params.set("staffUserId", staffUserId);
      if (activityType) params.set("activityType", activityType);
      if (search) params.set("search", search);

      const res = await fetch(`/api/staff-activity?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to load staff activity.",
        });
        return;
      }
      setSummary(data.summary);
      setDailyReport(data.dailyReport || []);
      setActivities(data.activities || []);
      setTotal(data.pagination?.total || 0);
      setTotalPages(data.pagination?.totalPages || 1);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      setToast({
        type: "error",
        text: "Network error while loading staff activity.",
      });
    } finally {
      setLoading(false);
    }
  }, [date, staffUserId, activityType, search, sortOrder, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchActivity();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchActivity]);

  const handleMarkAllRead = async () => {
    setMarkingRead(true);
    try {
      const res = await fetch("/api/staff-activity/mark-read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to mark activities as read.",
        });
        return;
      }
      setUnreadCount(data.unreadCount || 0);
      setActivities((prev) => prev.map((a) => ({ ...a, isRead: true })));
      setToast({ type: "success", text: "All activities marked as read." });
      router.refresh();
    } catch {
      setToast({ type: "error", text: "Network error while marking read." });
    } finally {
      setMarkingRead(false);
    }
  };

  const clearFilters = () => {
    setDate(initialDate);
    setStaffUserId("");
    setActivityType("");
    setSearchInput("");
    setSearch("");
    setSortOrder("desc");
    setPage(1);
  };

  const cards = [
    {
      label: "Total Activities",
      val: summary.totalActivities,
      icon: Activity,
      cls: "text-[#0082C8]",
    },
    {
      label: "Active Staff",
      val: summary.activeStaff,
      icon: Users,
      cls: "text-[#22354A]",
    },
    {
      label: "Customers Updated",
      val: summary.customersUpdated,
      icon: Edit3,
      cls: "text-[#0082C8]",
    },
    {
      label: "Feedback Added",
      val: summary.feedbackAdded,
      icon: MessageSquarePlus,
      cls: "text-[#22354A]",
    },
    {
      label: "PTP Updates",
      val: summary.ptpUpdates,
      icon: Calendar,
      cls: "text-red-600",
    },
    {
      label: "Payments Recorded",
      val: summary.paymentsRecorded,
      icon: CheckCircle2,
      cls: "text-emerald-700",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#22354A]">
            Staff Activity
          </h1>
          <p className="mt-1 text-sm text-brown-muted">
            Daily work monitoring across all staff and admin operations
            (Asia/Kolkata timezone).
          </p>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={markingRead}
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0082C8] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#006EA9] disabled:opacity-60"
            >
              <CheckCheck className="h-4 w-4" />
              {markingRead
                ? "Marking..."
                : `Mark All Read (${unreadCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="rounded-xl border border-border-warm bg-surface p-3.5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium text-brown-muted">
                  {c.label}
                </span>
                <Icon className={`h-4 w-4 shrink-0 ${c.cls}`} />
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold tabular-nums ${c.cls}`}
              >
                {c.val.toLocaleString("en-IN")}
              </div>
            </div>
          );
        })}
      </div>

      {/* Daily Staff Report */}
      {dailyReport.length > 0 && (
        <div className="rounded-xl border border-border-warm bg-surface p-4 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#22354A]">
              Daily Staff Report — {date}
            </h2>
            <span className="text-xs text-brown-muted">
              Click a staff member to filter their activities
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {dailyReport.map((entry) => {
              const isSelected =
                Boolean(entry.staffUserId) && staffUserId === entry.staffUserId;
              return (
                <button
                  key={`${entry.staffUserId || entry.staffName}`}
                  type="button"
                  onClick={() => {
                    if (!entry.staffUserId) return;
                    setStaffUserId((prev) =>
                      prev === entry.staffUserId ? "" : entry.staffUserId || ""
                    );
                    setPage(1);
                  }}
                  className={`rounded-lg border p-3 text-left transition ${
                    isSelected
                      ? "border-[#0082C8] bg-olive-soft"
                      : "border-border-warm bg-cream/40 hover:border-[#0082C8]/60 hover:bg-cream"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[#22354A]">
                      {entry.staffName}
                    </span>
                    <span className="rounded-full bg-[#22354A] px-2 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                      {entry.total} total
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-brown-muted tabular-nums">
                    <span>{entry.customersUpdated} updated</span>
                    <span>{entry.feedbackAdded} feedback</span>
                    <span>{entry.ptpUpdates} PTP</span>
                    <span>{entry.paymentsRecorded} paid</span>
                    {entry.customersCreated > 0 && (
                      <span>{entry.customersCreated} created</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="rounded-xl border border-border-warm bg-surface p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-2">
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by date"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none"
            />
          </div>
          <div className="lg:col-span-2">
            <select
              value={staffUserId}
              onChange={(e) => {
                setStaffUserId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by staff member"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none"
            >
              <option value="">All Staff Members</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <select
              value={activityType}
              onChange={(e) => {
                setActivityType(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by activity type"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none"
            >
              <option value="">All Activities</option>
              {Object.entries(ACTIVITY_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="relative lg:col-span-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brown-muted" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Loan_no, Customer, Staff..."
              className="h-10 w-full rounded-lg border border-border-warm bg-white pl-9 pr-3 text-sm text-[#22354A] placeholder:text-[#94A3B8] focus:border-[#0082C8] focus:outline-none"
            />
          </div>
          <div className="lg:col-span-2">
            <select
              value={sortOrder}
              onChange={(e) =>
                setSortOrder(e.target.value === "asc" ? "asc" : "desc")
              }
              aria-label="Sort order"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-[#22354A] focus:border-[#0082C8] focus:outline-none"
            >
              <option value="desc">Newest First</option>
              <option value="asc">Oldest First</option>
            </select>
          </div>
          <div className="flex items-center lg:col-span-1">
            <button
              type="button"
              onClick={clearFilters}
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-2.5 text-xs font-medium text-brown-muted hover:bg-cream-soft hover:text-[#22354A]"
            >
              Clear
            </button>
          </div>
        </div>
      </div>

      {/* Activity Table */}
      <div className="overflow-hidden rounded-xl border border-border-warm bg-surface shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs xl:text-sm">
            <thead className="bg-[#EDF2F8] text-[11px] font-semibold uppercase tracking-wide text-brown-muted">
              <tr className="border-b border-border-warm">
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3 text-right">Time (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-warm">
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-12 text-center text-sm text-brown-muted"
                  >
                    Loading staff activities...
                  </td>
                </tr>
              ) : activities.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-12 text-center text-sm text-brown-muted"
                  >
                    No activities recorded for {date}.
                  </td>
                </tr>
              ) : (
                activities.map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => setSelectedActivity(a)}
                    className={`cursor-pointer transition hover:bg-olive-soft/50 ${
                      !a.isRead ? "bg-[#F4F9FD]" : "bg-white"
                    }`}
                  >
                    <td className="px-4 py-3 font-semibold text-[#22354A]">
                      <div className="flex items-center gap-1.5">
                        {!a.isRead && (
                          <span
                            className="h-2 w-2 rounded-full bg-[#0082C8]"
                            title="Unread"
                          />
                        )}
                        <span>{a.staffName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#22354A]">
                      {a.loanNumber ? (
                        <div>
                          <div className="font-semibold">{a.loanNumber}</div>
                          <div className="max-w-[180px] truncate text-[11px] text-brown-muted">
                            {a.customerName || "—"}
                          </div>
                        </div>
                      ) : (
                        <span className="text-brown-muted">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full border border-olive-border bg-olive-soft px-2 py-0.5 text-[11px] font-semibold text-[#0082C8]">
                        {ACTIVITY_TYPE_LABELS[a.activityType] || a.activityType}
                      </span>
                    </td>
                    <td className="max-w-[300px] truncate px-4 py-3 text-brown-muted">
                      {a.previousValue && a.newValue
                        ? `${a.previousValue} → ${a.newValue}`
                        : a.newValue || a.description}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-brown-muted">
                      {formatIstTime(a.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-warm bg-cream/40 px-4 py-3 text-xs text-brown-muted">
          <span>
            Showing <strong>{activities.length}</strong> of{" "}
            <strong>{total}</strong> record(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-border-warm bg-white px-2.5 py-1.5 font-medium text-[#22354A] hover:bg-cream-soft disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span className="tabular-nums">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-border-warm bg-white px-2.5 py-1.5 font-medium text-[#22354A] hover:bg-cream-soft disabled:opacity-50"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Activity Details Modal */}
      {selectedActivity && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#22354A]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-border-warm bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-border-warm pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#22354A]">
                  {ACTIVITY_TYPE_LABELS[selectedActivity.activityType] ||
                    selectedActivity.activityType}
                </h3>
                <p className="mt-0.5 text-xs text-brown-muted">
                  {formatIstDateTime(selectedActivity.createdAt)} IST ·{" "}
                  {selectedActivity.source}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedActivity(null)}
                className="rounded-lg p-1 text-brown-muted hover:bg-cream-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="font-semibold uppercase tracking-wide text-brown-muted">
                    Staff Member
                  </div>
                  <div className="mt-0.5 font-semibold text-[#22354A]">
                    {selectedActivity.staffName}
                  </div>
                </div>
                <div>
                  <div className="font-semibold uppercase tracking-wide text-brown-muted">
                    Customer
                  </div>
                  <div className="mt-0.5 font-semibold text-[#22354A]">
                    {selectedActivity.loanNumber
                      ? `${selectedActivity.loanNumber} — ${selectedActivity.customerName || "—"}`
                      : "—"}
                  </div>
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-brown-muted">
                  Description
                </div>
                <div className="mt-0.5 text-xs text-[#22354A]">
                  {selectedActivity.description}
                </div>
              </div>
              {(selectedActivity.previousValue ||
                selectedActivity.newValue) && (
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-border-warm bg-cream/50 p-3 text-xs sm:grid-cols-2">
                  <div>
                    <div className="font-semibold text-brown-muted">
                      Previous Value
                    </div>
                    <div className="mt-0.5 break-words text-[#22354A]">
                      {selectedActivity.previousValue || "—"}
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-brown-muted">
                      New Value
                    </div>
                    <div className="mt-0.5 break-words font-semibold text-[#0082C8]">
                      {selectedActivity.newValue || "—"}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="mt-5 flex items-center justify-end gap-2 border-t border-border-warm pt-4">
              {selectedActivity.customerId && (
                <Link
                  href={`/customers/${selectedActivity.customerId}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0082C8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#006EA9]"
                >
                  Open Customer Profile
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setSelectedActivity(null)}
                className="rounded-lg border border-border-warm bg-white px-4 py-2 text-xs font-medium text-brown hover:bg-cream-soft"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
