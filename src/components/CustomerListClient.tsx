"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  Download,
  Upload,
  Eye,
  Pencil,
  Trash2,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  X,
  Users,
  AlertCircle,
} from "lucide-react";
import { formatCurrency, getInitials } from "@/lib/format";
import { ConfirmModal } from "@/components/ConfirmModal";
import { SmartImportModal } from "@/components/SmartImportModal";
import { Toast, ToastMessage } from "@/components/Toast";

interface BranchOption {
  id: string;
  branchName: string;
}

interface UserOption {
  id: string;
  name: string;
  email: string;
}

interface CustomerRow {
  id: string;
  photoUrl: string | null;
  customerName: string;
  loanNumber: string;
  customerType: "OLD" | "NEW";
  branchId: string;
  branchName: string;
  hub: string | null;
  assignedToUserId: string | null;
  assignedToName: string | null;
  phoneNumber: string;
  dpd: number;
  pos: number | null;
  totalAmountOverdue: number | null;
  emi: number;
  lastPaymentAmount: number | null;
  lastPaymentDate: string | null;
  feedbackCount: number;
}

interface CustomerListClientProps {
  branches: BranchOption[];
  users: UserOption[];
  hubs: string[];
  companies: string[];
  userRole: "ADMIN" | "STAFF";
  defaultDuplicatePolicy: "SKIP" | "UPDATE";
  dateFormat: string;
}

export function CustomerListClient({
  branches,
  users,
  hubs,
  companies,
  userRole,
}: CustomerListClientProps) {
  const router = useRouter();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState("");
  const [hub, setHub] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [assignedToUserId, setAssignedToUserId] = useState("");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalAllCustomers, setTotalAllCustomers] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [deleteTarget, setDeleteTarget] = useState<CustomerRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [importOpen, setImportOpen] = useState(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortOrder,
      });
      if (search) params.set("search", search);
      if (branchId) params.set("branchId", branchId);
      if (hub) params.set("hub", hub);
      if (companyName) params.set("companyName", companyName);
      if (assignedToUserId) params.set("assignedToUserId", assignedToUserId);

      const res = await fetch(`/api/customers?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load customers.");
        return;
      }
      setCustomers(data.customers || []);
      setTotal(data.pagination?.total ?? 0);
      setTotalPages(data.pagination?.totalPages ?? 1);
      setTotalAllCustomers(data.totalAllCustomers ?? 0);
    } catch {
      setError("Network error while loading customers.");
    } finally {
      setLoading(false);
    }
  }, [
    page,
    pageSize,
    search,
    branchId,
    hub,
    companyName,
    assignedToUserId,
    sortBy,
    sortOrder,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCustomers();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchCustomers]);

  const toggleSort = (column: string) => {
    if (sortBy === column) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortOrder(column === "customerName" ? "asc" : "desc");
    }
    setPage(1);
  };

  const handleExport = () => {
    const params = new URLSearchParams({ sortBy, sortOrder });
    if (search) params.set("search", search);
    if (branchId) params.set("branchId", branchId);
    if (hub) params.set("hub", hub);
    if (companyName) params.set("companyName", companyName);
    if (assignedToUserId) params.set("assignedToUserId", assignedToUserId);
    window.location.href = `/api/customers/export?${params.toString()}`;
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/customers/${deleteTarget.id}`, {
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
      setToast({
        type: "success",
        text: `Deleted customer "${deleteTarget.customerName}".`,
      });
      setDeleteTarget(null);
      fetchCustomers();
    } catch {
      setToast({ type: "error", text: "Network error while deleting customer." });
    } finally {
      setDeleting(false);
    }
  };

  const dpdBadgeClass = (dpd: number) => {
    if (dpd >= 90) return "bg-[#FDF2F2] text-[#9B2C2C] border-[#E9C2C2]";
    if (dpd >= 30) return "bg-[#FEF6E7] text-[#8C5A14] border-[#EAD5AE]";
    return "bg-olive-soft text-olive border-olive-border";
  };

  const startIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, total);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-brown">
            Customers
          </h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-brown-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-olive-border bg-olive-soft px-2.5 py-0.5 text-xs font-semibold text-olive">
              <Users className="h-3.5 w-3.5" />
              {totalAllCustomers.toLocaleString("en-IN")} Total Customers
            </span>
            {(search || branchId || hub || companyName || assignedToUserId) && (
              <span className="text-xs">
                Showing {total.toLocaleString("en-IN")} matching record(s)
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {userRole === "ADMIN" && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-border-warm bg-surface px-3.5 py-2 text-sm font-medium text-brown transition hover:bg-cream-soft sm:min-h-[40px]"
            >
              <Upload className="h-4 w-4 text-brown-muted" />
              <span>Import Excel</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-border-warm bg-surface px-3.5 py-2 text-sm font-medium text-brown transition hover:bg-cream-soft sm:min-h-[40px]"
          >
            <Download className="h-4 w-4 text-brown-muted" />
            <span>Export Excel</span>
          </button>
          <Link
            href="/customers/new"
            className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-olive px-4 py-2 text-sm font-semibold text-white transition hover:bg-olive-hover sm:col-span-1 sm:min-h-[40px]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Customer</span>
          </Link>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="rounded-xl border border-border-warm bg-surface p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative sm:col-span-2 lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brown-muted" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by Loan_no, CustomerName, or Mobile..."
              className="h-10 w-full rounded-lg border border-border-warm bg-white pl-9 pr-8 text-sm text-brown placeholder:text-[#94A3B8] focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-brown-muted hover:text-brown"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="lg:col-span-2">
            <select
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by branch"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
            >
              <option value="">All Branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.branchName}
                </option>
              ))}
            </select>
          </div>

          {userRole === "ADMIN" && (
            <div className="lg:col-span-2">
              <select
                value={assignedToUserId}
                onChange={(e) => {
                  setAssignedToUserId(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by assigned user"
                className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
              >
                <option value="">All Assigned Users</option>
                <option value="unassigned">Unassigned</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="lg:col-span-2">
            <select
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [col, ord] = e.target.value.split(":");
                setSortBy(col);
                setSortOrder(ord === "asc" ? "asc" : "desc");
                setPage(1);
              }}
              aria-label="Sort customers"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
            >
              <option value="createdAt:desc">Newest Added</option>
              <option value="customerName:asc">Name (A–Z)</option>
              <option value="customerName:desc">Name (Z–A)</option>
              <option value="dpd:desc">DPD (High–Low)</option>
              <option value="dpd:asc">DPD (Low–High)</option>
              <option value="lastPaymentDate:desc">Last Payment (Newest)</option>
              <option value="lastPaymentDate:asc">Last Payment (Oldest)</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Records per page"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
            >
              <option value={10}>10 per page</option>
              <option value={25}>25 per page</option>
              <option value={50}>50 per page</option>
              <option value={100}>100 per page</option>
            </select>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-border-warm pt-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <select
              value={hub}
              onChange={(e) => {
                setHub(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by hub"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
            >
              <option value="">All Hubs</option>
              {hubs.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              value={companyName}
              onChange={(e) => {
                setCompanyName(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by company name"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-3 text-sm text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
            >
              <option value="">All Company_Name (Employer)</option>
              {companies.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-hidden rounded-xl border border-border-warm bg-surface shadow-xs">
        {error && (
          <div className="flex items-center gap-2 border-b border-[#E9C2C2] bg-[#FDF2F2] px-4 py-3 text-sm text-[#7D2121]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="max-h-[calc(100vh-300px)] overflow-auto">
          <table className="w-full min-w-[1390px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-20 bg-[#EDF2F8]">
              <tr className="border-b border-border-warm text-xs font-semibold tracking-wide text-brown-muted">
                <th className="min-w-[140px] whitespace-nowrap border-r border-border-warm/80 bg-[#EDF2F8] px-3.5 py-3.5 sm:sticky sm:left-0 sm:z-30">
                  Loan_no
                </th>
                <th className="min-w-[210px] whitespace-nowrap px-3.5 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("customerName")}
                    className="inline-flex items-center gap-1 hover:text-brown"
                  >
                    CustomerName
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                </th>
                <th className="min-w-[125px] whitespace-nowrap px-3.5 py-3.5">
                  Mobile
                </th>
                <th className="min-w-[135px] whitespace-nowrap px-3.5 py-3.5">
                  Branch
                </th>
                <th className="min-w-[145px] whitespace-nowrap px-3.5 py-3.5">
                  Hub
                </th>
                <th className="min-w-[115px] whitespace-nowrap px-3.5 py-3.5 text-center">
                  <button
                    type="button"
                    onClick={() => toggleSort("dpd")}
                    className="inline-flex items-center gap-1 hover:text-brown"
                  >
                    CURRENT_DPD
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                </th>
                <th className="min-w-[130px] whitespace-nowrap px-3.5 py-3.5 text-right">
                  POS
                </th>
                <th className="min-w-[180px] whitespace-nowrap px-3.5 py-3.5 text-right">
                  TOTAL_AMOUNT_OVERDUE
                </th>
                <th className="min-w-[165px] whitespace-nowrap px-3.5 py-3.5">
                  Assigned To
                </th>
                <th className="min-w-[110px] whitespace-nowrap border-l border-border-warm/80 bg-[#EDF2F8] px-3.5 py-3.5 text-right sm:sticky sm:right-0 sm:z-30">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-warm">
              {loading ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-12 text-center text-sm text-brown-muted"
                  >
                    Loading customer records...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-cream-soft text-brown-muted">
                        <Users className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-semibold text-brown">
                        {search || branchId || assignedToUserId
                          ? "No matching customers found"
                          : "No customer records yet"}
                      </p>
                      <p className="mt-1 text-xs text-brown-muted">
                        {search || branchId || assignedToUserId
                          ? "Try adjusting your search query or filters."
                          : "Add your first customer or import records from an Excel sheet."}
                      </p>
                      {!search && !branchId && !assignedToUserId && (
                        <Link
                          href="/customers/new"
                          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-olive px-3.5 py-2 text-xs font-semibold text-white hover:bg-olive-hover"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Customer
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => router.push(`/customers/${c.id}`)}
                    className="group cursor-pointer bg-white transition hover:bg-olive-soft/45"
                  >
                    <td className="whitespace-nowrap border-r border-border-warm/80 bg-white px-3.5 py-3 align-middle font-medium text-brown tabular-nums transition group-hover:bg-[#F3F8FC] sm:sticky sm:left-0 sm:z-10">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="whitespace-nowrap">{c.loanNumber}</span>
                        {c.customerType && (
                          <span
                            className={`inline-flex shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              c.customerType === "OLD"
                                ? "bg-[#22354A] text-white"
                                : "border border-olive-border bg-olive-soft text-olive"
                            }`}
                          >
                            {c.customerType}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="max-w-[230px] px-3.5 py-3 align-middle">
                      <div className="flex items-center gap-2.5">
                        {c.photoUrl ? (
                          <img
                            src={c.photoUrl}
                            alt={c.customerName}
                            className="h-8 w-8 shrink-0 rounded-full border border-border-warm object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-warm bg-cream-soft text-[11px] font-semibold text-brown">
                            {getInitials(c.customerName)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div
                            className="truncate font-semibold text-brown"
                            title={c.customerName}
                          >
                            {c.customerName}
                          </div>
                          {c.feedbackCount > 0 && (
                            <div className="whitespace-nowrap text-[11px] text-brown-muted">
                              {c.feedbackCount} feedback{" "}
                              {c.feedbackCount === 1 ? "entry" : "entries"}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3 align-middle text-brown tabular-nums">
                      {c.phoneNumber}
                    </td>
                    <td
                      className="max-w-[180px] truncate whitespace-nowrap px-3.5 py-3 align-middle text-brown-muted"
                      title={c.branchName}
                    >
                      {c.branchName}
                    </td>
                    <td
                      className="max-w-[200px] truncate whitespace-nowrap px-3.5 py-3 align-middle text-brown-muted"
                      title={c.hub || undefined}
                    >
                      {c.hub || "—"}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3 text-center align-middle">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${dpdBadgeClass(
                          c.dpd
                        )}`}
                      >
                        {c.dpd}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3 text-right align-middle font-medium text-brown tabular-nums">
                      {formatCurrency(c.pos)}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3 text-right align-middle text-brown tabular-nums">
                      {formatCurrency(c.totalAmountOverdue)}
                    </td>
                    <td className="max-w-[190px] whitespace-nowrap px-3.5 py-3 align-middle">
                      {c.assignedToName ? (
                        <span
                          className="inline-flex max-w-[165px] truncate rounded-full border border-olive-border bg-olive-soft px-2.5 py-0.5 text-xs font-medium text-brown"
                          title={c.assignedToName}
                        >
                          {c.assignedToName}
                        </span>
                      ) : (
                        <span className="text-xs text-brown-muted">
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td
                      className="whitespace-nowrap border-l border-border-warm/80 bg-white px-3.5 py-3 text-right align-middle transition group-hover:bg-[#F3F8FC] sm:sticky sm:right-0 sm:z-10"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <Link
                          href={`/customers/${c.id}`}
                          className="rounded-lg p-1.5 text-brown-muted transition hover:bg-cream-soft hover:text-brown"
                          title="View Customer"
                          aria-label={`View ${c.customerName}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        <Link
                          href={`/customers/${c.id}/edit`}
                          className="rounded-lg p-1.5 text-brown-muted transition hover:bg-cream-soft hover:text-brown"
                          title="Edit Customer"
                          aria-label={`Edit ${c.customerName}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Link>
                        {userRole === "ADMIN" && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            className="rounded-lg p-1.5 text-brown-muted transition hover:bg-[#FDF2F2] hover:text-[#9B2C2C]"
                            title="Delete Customer"
                            aria-label={`Delete ${c.customerName}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-border-warm bg-cream-soft/40 px-4 py-3 sm:flex-row">
          <div className="text-xs text-brown-muted">
            Showing{" "}
            <span className="font-semibold text-brown">{startIndex}</span> to{" "}
            <span className="font-semibold text-brown">{endIndex}</span> of{" "}
            <span className="font-semibold text-brown">{total}</span> records
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-white px-3 py-1.5 text-xs font-medium text-brown transition hover:bg-cream-soft disabled:opacity-45"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span className="px-2.5 text-xs font-medium text-brown-muted tabular-nums">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-white px-3 py-1.5 text-xs font-medium text-brown transition hover:bg-cream-soft disabled:opacity-45"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Delete confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Customer Record"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.customerName}" (Loan #${deleteTarget.loanNumber})? This will also remove their references and all feedback history.`
            : ""
        }
        confirmLabel="Delete Customer"
        destructive
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Smart Excel Import Modal (ADMIN only) */}
      {userRole === "ADMIN" && (
        <SmartImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onSuccess={(msg) => {
            setToast({ type: "success", text: msg });
            fetchCustomers();
          }}
        />
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
