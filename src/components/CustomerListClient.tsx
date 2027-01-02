"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
  UserPlus,
} from "lucide-react";
import { formatCurrency, getInitials } from "@/lib/format";
import { ConfirmModal } from "@/components/ConfirmModal";
import { SmartImportModal } from "@/components/SmartImportModal";
import { Toast, ToastMessage } from "@/components/Toast";
import { MultiSelectDropdown } from "@/components/MultiSelectDropdown";

interface BranchOption {
  id: string;
  branchName: string;
}

interface UserOption {
  id: string;
  name: string;
  email: string;
  role?: "ADMIN" | "STAFF";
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
  assignedUsers: UserOption[];
  assignedToUserId: string | null;
  assignedToName: string | null;
  ptpDate: string | null;
  colourStatus: "WHITE" | "GREEN" | "RED";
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
  hubs: string[];
  hubBranchMap: Record<string, string[]>;
  users: UserOption[];
  userRole: "ADMIN" | "STAFF";
  defaultDuplicatePolicy: "SKIP" | "UPDATE";
  dateFormat: string;
}

export function CustomerListClient({
  branches,
  hubs,
  hubBranchMap,
  users,
  userRole,
}: CustomerListClientProps) {
  const router = useRouter();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const allBranchIds = useMemo(() => branches.map((b) => b.id), [branches]);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selectedHubs, setSelectedHubs] = useState<string[]>(hubs);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>(() =>
    branches.map((b) => b.id)
  );
  const [assignedToUserId, setAssignedToUserId] = useState("");
  const [customerTypeFilter, setCustomerTypeFilter] = useState("");
  const [colourStatusFilter, setColourStatusFilter] = useState("");
  const [ptpDateFilter, setPtpDateFilter] = useState("");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalAllCustomers, setTotalAllCustomers] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Available branches derived strictly from currently selected hubs
  const availableBranchIdsSet = useMemo(() => {
    const set = new Set<string>();
    for (const h of selectedHubs) {
      const ids = hubBranchMap[h];
      if (ids) {
        for (const id of ids) set.add(id);
      }
    }
    return set;
  }, [selectedHubs, hubBranchMap]);

  const availableBranches = useMemo(() => {
    if (selectedHubs.length === 0) return [];
    if (selectedHubs.length === hubs.length) return branches;
    return branches.filter((b) => availableBranchIdsSet.has(b.id));
  }, [selectedHubs, hubs.length, branches, availableBranchIdsSet]);

  const hubOptions = useMemo(
    () => hubs.map((h) => ({ value: h, label: h })),
    [hubs]
  );

  const branchOptions = useMemo(
    () => availableBranches.map((b) => ({ value: b.id, label: b.branchName })),
    [availableBranches]
  );

  // Dependent Hub change handler:
  // - Removes selected branches that no longer belong to any selected hub.
  // - Automatically selects all branches belonging to newly added hubs.
  // - Preserves manually deselected branches that remain valid under existing hubs.
  const handleHubsChange = (nextHubs: string[]) => {
    const prevHubSet = new Set(selectedHubs);
    const addedHubs = nextHubs.filter((h) => !prevHubSet.has(h));

    const validBranchIds = new Set<string>();
    for (const h of nextHubs) {
      const ids = hubBranchMap[h];
      if (ids) {
        for (const id of ids) validBranchIds.add(id);
      }
    }

    const retainedBranchIds = selectedBranchIds.filter((id) =>
      validBranchIds.has(id)
    );
    const nextBranchSet = new Set(retainedBranchIds);

    for (const h of addedHubs) {
      const ids = hubBranchMap[h];
      if (ids) {
        for (const id of ids) nextBranchSet.add(id);
      }
    }

    setSelectedHubs(nextHubs);
    setSelectedBranchIds(Array.from(nextBranchSet));
    setPage(1);
  };

  const handleBranchesChange = (nextBranchIds: string[]) => {
    setSelectedBranchIds(nextBranchIds);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setSearch("");
    setSelectedHubs(hubs);
    setSelectedBranchIds(allBranchIds);
    setAssignedToUserId("");
    setCustomerTypeFilter("");
    setColourStatusFilter("");
    setPtpDateFilter("");
    setSortBy("createdAt");
    setSortOrder("desc");
    setPage(1);
  };

  const isHubFiltered = hubs.length > 0 && selectedHubs.length !== hubs.length;
  const isBranchFiltered =
    allBranchIds.length > 0 && selectedBranchIds.length !== allBranchIds.length;
  const hasActiveFilters = Boolean(
    search ||
      isHubFiltered ||
      isBranchFiltered ||
      assignedToUserId ||
      customerTypeFilter ||
      colourStatusFilter ||
      ptpDateFilter
  );

  const [deleteTarget, setDeleteTarget] = useState<CustomerRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [importOpen, setImportOpen] = useState(false);

  // Manual customer-wise multi-user assignment state (ADMIN only)
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<string[]>([]);
  const [assignModalTarget, setAssignModalTarget] = useState<{
    mode: "single" | "bulk";
    customer?: CustomerRow;
  } | null>(null);
  const [assignSelectedUserIds, setAssignSelectedUserIds] = useState<string[]>([]);
  const [assignSearch, setAssignSearch] = useState("");
  const [bulkMode, setBulkMode] = useState<"add" | "replace" | "remove">("add");
  const [savingAssignment, setSavingAssignment] = useState(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const assignableStaff = users.filter((u) => !u.role || u.role === "STAFF");
  const filteredAssignableUsers = assignSearch.trim()
    ? assignableStaff.filter(
        (u) =>
          u.name.toLowerCase().includes(assignSearch.trim().toLowerCase()) ||
          u.email.toLowerCase().includes(assignSearch.trim().toLowerCase())
      )
    : assignableStaff;

  const openSingleAssign = (customer: CustomerRow) => {
    setAssignModalTarget({ mode: "single", customer });
    setAssignSelectedUserIds(customer.assignedUsers.map((u) => u.id));
    setAssignSearch("");
  };

  const openBulkAssign = () => {
    setAssignModalTarget({ mode: "bulk" });
    setAssignSelectedUserIds([]);
    setBulkMode("add");
    setAssignSearch("");
  };

  const toggleCustomerSelected = (customerId: string) => {
    setSelectedCustomerIds((prev) =>
      prev.includes(customerId)
        ? prev.filter((id) => id !== customerId)
        : [...prev, customerId]
    );
  };

  const allVisibleSelected =
    customers.length > 0 &&
    customers.every((c) => selectedCustomerIds.includes(c.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedCustomerIds((prev) =>
        prev.filter((id) => !customers.some((c) => c.id === id))
      );
    } else {
      setSelectedCustomerIds((prev) =>
        Array.from(new Set([...prev, ...customers.map((c) => c.id)]))
      );
    }
  };

  const handleSaveAssignment = async () => {
    if (!assignModalTarget) return;
    setSavingAssignment(true);
    try {
      if (assignModalTarget.mode === "single" && assignModalTarget.customer) {
        const res = await fetch(
          `/api/customers/${assignModalTarget.customer.id}/assignments`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userIds: assignSelectedUserIds }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          setToast({
            type: "error",
            text: data.error || "Failed to update assignments.",
          });
          return;
        }
        const updatedUsers: UserOption[] = data.assignments || [];
        setCustomers((prev) =>
          prev.map((c) =>
            c.id === assignModalTarget.customer?.id
              ? {
                  ...c,
                  assignedUsers: updatedUsers,
                  assignedToUserId: updatedUsers[0]?.id ?? null,
                  assignedToName:
                    updatedUsers.length > 0
                      ? updatedUsers.map((u) => u.name).join(", ")
                      : null,
                }
              : c
          )
        );
        setToast({
          type: "success",
          text: `Assignments updated for ${assignModalTarget.customer.customerName}.`,
        });
      } else {
        const res = await fetch("/api/customers/assignments/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customerIds: selectedCustomerIds,
            userIds: assignSelectedUserIds,
            mode: bulkMode,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setToast({
            type: "error",
            text: data.error || "Failed to apply bulk assignment.",
          });
          return;
        }
        setToast({
          type: "success",
          text: `Updated assignments for ${selectedCustomerIds.length} customer(s).`,
        });
        setSelectedCustomerIds([]);
        void fetchCustomers();
      }
      setAssignModalTarget(null);
    } catch {
      setToast({
        type: "error",
        text: "Network error while saving assignments.",
      });
    } finally {
      setSavingAssignment(false);
    }
  };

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
      if (hubs.length > 0) {
        if (selectedHubs.length === 0) {
          params.append("hubs", "__NONE__");
        } else if (selectedHubs.length < hubs.length) {
          for (const h of selectedHubs) params.append("hubs", h);
        }
      }
      if (allBranchIds.length > 0) {
        if (selectedBranchIds.length === 0) {
          params.append("branchIds", "__NONE__");
        } else if (selectedBranchIds.length < allBranchIds.length) {
          for (const id of selectedBranchIds) params.append("branchIds", id);
        }
      }
      if (assignedToUserId) params.set("assignedToUserId", assignedToUserId);
      if (customerTypeFilter) params.set("customerType", customerTypeFilter);
      if (colourStatusFilter) params.set("colourStatus", colourStatusFilter);
      if (ptpDateFilter) params.set("ptpDate", ptpDateFilter);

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
    hubs.length,
    selectedHubs,
    allBranchIds.length,
    selectedBranchIds,
    assignedToUserId,
    customerTypeFilter,
    colourStatusFilter,
    ptpDateFilter,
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
    if (hubs.length > 0) {
      if (selectedHubs.length === 0) {
        params.append("hubs", "__NONE__");
      } else if (selectedHubs.length < hubs.length) {
        for (const h of selectedHubs) params.append("hubs", h);
      }
    }
    if (allBranchIds.length > 0) {
      if (selectedBranchIds.length === 0) {
        params.append("branchIds", "__NONE__");
      } else if (selectedBranchIds.length < allBranchIds.length) {
        for (const id of selectedBranchIds) params.append("branchIds", id);
      }
    }
    if (assignedToUserId) params.set("assignedToUserId", assignedToUserId);
    if (customerTypeFilter) params.set("customerType", customerTypeFilter);
    if (colourStatusFilter) params.set("colourStatus", colourStatusFilter);
    if (ptpDateFilter) params.set("ptpDate", ptpDateFilter);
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

  const statusBadgeMeta = (status: "WHITE" | "GREEN" | "RED") => {
    if (status === "GREEN") {
      return {
        label: "GREEN",
        cls: "border-emerald-300 bg-emerald-50 text-emerald-800",
        dot: "bg-emerald-500",
      };
    }
    if (status === "RED") {
      return {
        label: "RED",
        cls: "border-red-300 bg-red-50 text-red-800",
        dot: "bg-red-500",
      };
    }
    return {
      label: "WHITE",
      cls: "border-slate-300 bg-white text-[#22354A]",
      dot: "bg-white border border-slate-400",
    };
  };

  const formatPtpShort = (value: string | null) => {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const yyyy = d.getUTCFullYear();
    return `${dd}/${mm}/${yyyy}`;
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
            {hasActiveFilters && (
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
          <div
            className={`relative sm:col-span-2 ${
              userRole === "ADMIN" ? "lg:col-span-3" : "lg:col-span-5"
            }`}
          >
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
            <MultiSelectDropdown
              options={branchOptions}
              selectedValues={selectedBranchIds}
              onChange={handleBranchesChange}
              allLabel="All Branches"
              noneLabel={
                selectedHubs.length === 0 ? "Select a Hub first" : "No Branches"
              }
              singularLabel="Branch"
              pluralLabel="Branches"
              searchPlaceholder="Search branches..."
              emptyMessage={
                selectedHubs.length === 0
                  ? "Select at least one Hub"
                  : "No matching branches"
              }
              ariaLabel="Filter by branch"
              disabled={selectedHubs.length === 0 && hubs.length > 0}
            />
          </div>

          <div className="lg:col-span-2">
            <MultiSelectDropdown
              options={hubOptions}
              selectedValues={selectedHubs}
              onChange={handleHubsChange}
              allLabel="All Hubs"
              noneLabel="No Hubs"
              singularLabel="Hub"
              pluralLabel="Hubs"
              searchPlaceholder="Search hubs..."
              emptyMessage="No matching hubs"
              ariaLabel="Filter by hub"
            />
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

          <div className="lg:col-span-1">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Records per page"
              className="h-10 w-full rounded-lg border border-border-warm bg-white px-2 text-sm text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
            >
              <option value={10}>10 / pg</option>
              <option value={25}>25 / pg</option>
              <option value={50}>50 / pg</option>
              <option value={100}>100 / pg</option>
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5 border-t border-border-warm pt-3">
          <select
            value={customerTypeFilter}
            onChange={(e) => {
              setCustomerTypeFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by customer type"
            className={`h-9 rounded-lg border px-3 text-xs font-medium transition focus:border-[#0082C8] focus:outline-none focus:ring-2 focus:ring-[#0082C8]/20 ${
              customerTypeFilter
                ? "border-[#0082C8]/50 bg-[#F0F8FC] text-[#22354A]"
                : "border-border-warm bg-white text-[#22354A]"
            }`}
          >
            <option value="">All Customers</option>
            <option value="OLD">OLD Customers</option>
            <option value="NEW">NEW Customers</option>
          </select>

          <select
            value={colourStatusFilter}
            onChange={(e) => {
              setColourStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by colour status"
            className="h-9 rounded-lg border border-border-warm bg-white px-3 text-xs font-medium text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
          >
            <option value="">All Colour Statuses</option>
            <option value="WHITE">WHITE — Normal</option>
            <option value="GREEN">GREEN — Payment Accepted</option>
            <option value="RED">RED — PTP Given</option>
          </select>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="ptp-filter"
              className="text-xs font-medium text-brown-muted"
            >
              PTP Date:
            </label>
            <input
              id="ptp-filter"
              type="date"
              value={ptpDateFilter}
              onChange={(e) => {
                setPtpDateFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-border-warm bg-white px-2.5 text-xs text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
            />
            {ptpDateFilter && (
              <button
                type="button"
                onClick={() => {
                  setPtpDateFilter("");
                  setPage(1);
                }}
                className="text-xs font-medium text-[#0082C8] hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-warm bg-white px-3 text-xs font-medium text-[#22354A] transition hover:bg-cream-soft"
            >
              <X className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Bulk Assign Toolbar (ADMIN only when customers selected) */}
      {userRole === "ADMIN" && selectedCustomerIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-olive-border bg-olive-soft px-4 py-2.5">
          <span className="text-sm font-medium text-[#22354A]">
            <strong>{selectedCustomerIds.length}</strong> customer(s) selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openBulkAssign}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0082C8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#006EA9]"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Assign Users
            </button>
            <button
              type="button"
              onClick={() => setSelectedCustomerIds([])}
              className="rounded-lg border border-border-warm bg-white px-3 py-1.5 text-xs font-medium text-brown hover:bg-cream-soft"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Data Table */}
      <div className="overflow-hidden rounded-xl border border-border-warm bg-surface shadow-xs">
        {error && (
          <div className="flex items-center gap-2 border-b border-[#E9C2C2] bg-[#FDF2F2] px-4 py-3 text-sm text-[#7D2121]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="max-h-[calc(100vh-250px)] overflow-auto">
          <table className="w-full min-w-[980px] border-collapse text-left text-xs xl:text-sm">
            <thead className="sticky top-0 z-20 bg-[#EDF2F8]">
              <tr className="border-b border-border-warm text-[11px] font-semibold uppercase tracking-wide text-brown-muted">
                <th className="whitespace-nowrap border-r border-border-warm/80 bg-[#EDF2F8] px-3 py-3 sm:sticky sm:left-0 sm:z-30 sm:shadow-[4px_0_8px_-4px_rgba(34,53,74,0.10)]">
                  <div className="flex items-center gap-2">
                    {userRole === "ADMIN" && (
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all customers on this page"
                        className="h-3.5 w-3.5 rounded border-border-warm accent-[#0082C8]"
                      />
                    )}
                    <span>Loan_no</span>
                  </div>
                </th>
                <th className="min-w-[175px] whitespace-nowrap px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("customerName")}
                    className="inline-flex items-center gap-1 uppercase hover:text-brown"
                  >
                    CustomerName
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                </th>
                <th className="whitespace-nowrap px-2.5 py-3">
                  Mobile
                </th>
                <th className="whitespace-nowrap px-2.5 py-3">
                  Branch
                </th>
                <th className="whitespace-nowrap px-2.5 py-3">
                  Hub
                </th>
                <th
                  className="whitespace-nowrap px-2 py-3 text-center"
                  title="CURRENT_DPD"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("dpd")}
                    className="inline-flex items-center gap-1 uppercase hover:text-brown"
                  >
                    DPD
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                </th>
                <th className="whitespace-nowrap px-2.5 py-3 text-right">
                  POS
                </th>
                <th
                  className="whitespace-nowrap px-2.5 py-3 text-right"
                  title="TOTAL_AMOUNT_OVERDUE"
                >
                  Overdue
                </th>
                <th className="whitespace-nowrap px-2.5 py-3 text-center">
                  Status
                </th>
                <th
                  className="whitespace-nowrap px-2.5 py-3"
                  title="PTP (Promise to Pay)"
                >
                  PTP
                </th>
                <th className="whitespace-nowrap px-2.5 py-3">
                  Assigned To
                </th>
                <th className="whitespace-nowrap border-l border-border-warm/80 bg-[#EDF2F8] px-2.5 py-3 text-right sm:sticky sm:right-0 sm:z-30 sm:shadow-[-4px_0_8px_-4px_rgba(34,53,74,0.10)]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-warm">
              {loading ? (
                <tr>
                  <td
                    colSpan={12}
                    className="px-4 py-12 text-center text-sm text-brown-muted"
                  >
                    Loading customer records...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-cream-soft text-brown-muted">
                        <Users className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-semibold text-brown">
                        {hasActiveFilters
                          ? "No matching customers found"
                          : "No customer records yet"}
                      </p>
                      <p className="mt-1 text-xs text-brown-muted">
                        {hasActiveFilters
                          ? "Try adjusting your search query or filters."
                          : "Add your first customer or import records from an Excel sheet."}
                      </p>
                      {!hasActiveFilters && (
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
                    <td className="whitespace-nowrap border-r border-border-warm/80 bg-white px-3 py-2.5 align-middle font-medium text-brown tabular-nums transition group-hover:bg-[#F3F8FC] sm:sticky sm:left-0 sm:z-10 sm:shadow-[4px_0_8px_-4px_rgba(34,53,74,0.10)]">
                      <div className="inline-flex items-center gap-1.5">
                        {userRole === "ADMIN" && (
                          <input
                            type="checkbox"
                            checked={selectedCustomerIds.includes(c.id)}
                            onChange={(e) => {
                              e.stopPropagation();
                              toggleCustomerSelected(c.id);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Select ${c.customerName}`}
                            className="h-3.5 w-3.5 rounded border-border-warm accent-[#0082C8]"
                          />
                        )}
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
                    <td className="max-w-[190px] px-3 py-2.5 align-middle">
                      <div className="flex items-center gap-2">
                        {c.photoUrl ? (
                          <img
                            src={c.photoUrl}
                            alt={c.customerName}
                            className="h-7 w-7 shrink-0 rounded-full border border-border-warm object-cover"
                          />
                        ) : (
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border-warm bg-cream-soft text-[10px] font-semibold text-brown">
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
                            <div className="whitespace-nowrap text-[10px] text-brown-muted">
                              {c.feedbackCount} feedback{" "}
                              {c.feedbackCount === 1 ? "entry" : "entries"}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 align-middle text-brown tabular-nums">
                      {c.phoneNumber}
                    </td>
                    <td
                      className="max-w-[125px] truncate whitespace-nowrap px-2.5 py-2.5 align-middle text-brown-muted"
                      title={c.branchName}
                    >
                      {c.branchName}
                    </td>
                    <td
                      className="max-w-[120px] truncate whitespace-nowrap px-2.5 py-2.5 align-middle text-brown-muted"
                      title={c.hub || undefined}
                    >
                      {c.hub || "—"}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-center align-middle">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${dpdBadgeClass(
                          c.dpd
                        )}`}
                      >
                        {c.dpd}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-middle font-medium text-brown tabular-nums">
                      {formatCurrency(c.pos)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-middle text-brown tabular-nums">
                      {formatCurrency(c.totalAmountOverdue)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-center align-middle">
                      {(() => {
                        const meta = statusBadgeMeta(c.colourStatus || "WHITE");
                        return (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.cls}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${meta.dot}`}
                            />
                            {meta.label}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 align-middle text-xs tabular-nums text-brown">
                      {c.ptpDate ? (
                        <span className="font-medium text-red-700">
                          {formatPtpShort(c.ptpDate)}
                        </span>
                      ) : (
                        <span className="text-brown-muted">—</span>
                      )}
                    </td>
                    <td
                      className="max-w-[160px] px-2.5 py-2.5 align-middle"
                      onClick={(e) => {
                        if (userRole === "ADMIN") {
                          e.stopPropagation();
                          openSingleAssign(c);
                        }
                      }}
                    >
                      {userRole === "ADMIN" ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openSingleAssign(c);
                          }}
                          title={
                            c.assignedUsers.length > 0
                              ? `Assigned to: ${c.assignedUsers.map((u) => u.name).join(", ")} (click to edit)`
                              : "Click to assign staff users"
                          }
                          className="flex max-w-full flex-wrap items-center gap-1 rounded-md px-1 py-0.5 text-left transition hover:bg-olive-soft"
                        >
                          {c.assignedUsers.length === 0 ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brown-muted hover:text-[#0082C8]">
                              <UserPlus className="h-3 w-3" />
                              Assign
                            </span>
                          ) : (
                            <>
                              {c.assignedUsers.slice(0, 2).map((u) => (
                                <span
                                  key={u.id}
                                  className="inline-flex max-w-[110px] truncate rounded-full border border-olive-border bg-olive-soft px-2 py-0.5 text-[11px] font-medium text-brown"
                                >
                                  {u.name}
                                </span>
                              ))}
                              {c.assignedUsers.length > 2 && (
                                <span className="inline-flex rounded-full bg-[#22354A] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                  +{c.assignedUsers.length - 2}
                                </span>
                              )}
                            </>
                          )}
                        </button>
                      ) : c.assignedUsers.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {c.assignedUsers.slice(0, 2).map((u) => (
                            <span
                              key={u.id}
                              className="inline-flex max-w-[110px] truncate rounded-full border border-olive-border bg-olive-soft px-2 py-0.5 text-[11px] font-medium text-brown"
                              title={u.name}
                            >
                              {u.name}
                            </span>
                          ))}
                          {c.assignedUsers.length > 2 && (
                            <span
                              className="inline-flex rounded-full bg-[#22354A] px-1.5 py-0.5 text-[10px] font-semibold text-white"
                              title={c.assignedUsers.map((u) => u.name).join(", ")}
                            >
                              +{c.assignedUsers.length - 2}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-brown-muted">
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td
                      className="whitespace-nowrap border-l border-border-warm/80 bg-white px-2 py-2.5 text-right align-middle transition group-hover:bg-[#F3F8FC] sm:sticky sm:right-0 sm:z-10 sm:shadow-[-4px_0_8px_-4px_rgba(34,53,74,0.10)]"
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

      {/* Manual Customer-Wise Multi-User Assignment Modal (ADMIN only) */}
      {userRole === "ADMIN" && assignModalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#22354A]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-border-warm bg-white shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-border-warm px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[#22354A]">
                  {assignModalTarget.mode === "single"
                    ? "Assign Staff Users"
                    : `Bulk Assign (${selectedCustomerIds.length} Customers)`}
                </h3>
                <p className="mt-0.5 text-xs text-brown-muted">
                  {assignModalTarget.mode === "single" &&
                  assignModalTarget.customer
                    ? `${assignModalTarget.customer.loanNumber} — ${assignModalTarget.customer.customerName}`
                    : "Select staff users and action to apply."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalTarget(null)}
                className="rounded-lg p-1 text-brown-muted hover:bg-cream-soft"
                aria-label="Close assignment dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5">
              {assignModalTarget.mode === "bulk" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#22354A]">
                    Action
                  </label>
                  <select
                    value={bulkMode}
                    onChange={(e) =>
                      setBulkMode(e.target.value as "add" | "replace" | "remove")
                    }
                    className="h-9 w-full rounded-lg border border-border-warm bg-white px-3 text-xs text-[#22354A] focus:border-[#0082C8] focus:outline-none"
                  >
                    <option value="add">Add selected users (keep existing)</option>
                    <option value="replace">Replace existing assignments</option>
                    <option value="remove">Remove selected users</option>
                  </select>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brown-muted" />
                <input
                  type="text"
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder="Search active STAFF users..."
                  className="h-9 w-full rounded-lg border border-border-warm bg-cream/40 pl-8 pr-3 text-xs text-[#22354A] placeholder:text-[#94A3B8] focus:border-[#0082C8] focus:outline-none"
                />
              </div>

              {assignSelectedUserIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {assignSelectedUserIds.map((uid) => {
                    const u = assignableStaff.find((item) => item.id === uid);
                    if (!u) return null;
                    return (
                      <span
                        key={uid}
                        className="inline-flex items-center gap-1 rounded-full border border-olive-border bg-olive-soft px-2.5 py-0.5 text-[11px] font-medium text-[#22354A]"
                      >
                        {u.name}
                        <button
                          type="button"
                          onClick={() =>
                            setAssignSelectedUserIds((prev) =>
                              prev.filter((id) => id !== uid)
                            )
                          }
                          className="rounded-full p-0.5 text-[#0082C8] hover:bg-white/70"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="max-h-56 overflow-y-auto rounded-lg border border-border-warm p-1">
                {filteredAssignableUsers.length === 0 ? (
                  <p className="px-3 py-5 text-center text-xs text-brown-muted">
                    {assignableStaff.length === 0
                      ? "No active STAFF users yet. Create STAFF users in Settings → User Management."
                      : "No matching STAFF users found."}
                  </p>
                ) : (
                  filteredAssignableUsers.map((u) => {
                    const checked = assignSelectedUserIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs hover:bg-olive-soft/60"
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setAssignSelectedUserIds((prev) =>
                                prev.includes(u.id)
                                  ? prev.filter((id) => id !== u.id)
                                  : [...prev, u.id]
                              )
                            }
                            className="h-4 w-4 rounded border-border-warm accent-[#0082C8]"
                          />
                          <div>
                            <div className="font-semibold text-[#22354A]">
                              {u.name}
                            </div>
                            <div className="text-[11px] text-brown-muted">
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border-warm bg-cream/40 px-5 py-3">
              <button
                type="button"
                onClick={() => setAssignModalTarget(null)}
                className="rounded-lg border border-border-warm bg-white px-3.5 py-1.5 text-xs font-medium text-brown hover:bg-cream-soft"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingAssignment}
                onClick={() => void handleSaveAssignment()}
                className="rounded-lg bg-[#0082C8] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#006EA9] disabled:opacity-60"
              >
                {savingAssignment ? "Saving..." : "Save Assignments"}
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
