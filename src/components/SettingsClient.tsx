"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  GitBranch,
  Users,
  Lock,
  FileSpreadsheet,
  UserCircle,
  Plus,
  Pencil,
  Trash2,
  Save,
  Upload,
  X,
  Check,
  Download,
  Power,
  RotateCcw,
  Eye,
  EyeOff,
  Camera,
} from "lucide-react";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Toast, ToastMessage } from "@/components/Toast";
import { resolveLogoUrl } from "@/lib/branding";
import { getInitials } from "@/lib/format";

type SettingsTab =
  | "company"
  | "branches"
  | "users"
  | "password"
  | "excel"
  | "profile";

interface BranchItem {
  id: string;
  branchName: string;
  customerCount: number;
}

interface UserItem {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "STAFF";
  isActive: boolean;
  photoUrl?: string | null;
  mobileNumber?: string | null;
  createdAt: string;
  assignedCustomerCount: number;
}

interface StaffProfileDetail {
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
  dateOfBirth: string | null;
  gender: string | null;
  emergencyContactName: string | null;
  emergencyContactNumber: string | null;
  createdAt: string;
  assignedCustomerCount: number;
  assignedCustomers: Array<{
    id: string;
    loanNumber: string;
    customerName: string;
    branchName: string;
    colourStatus: string;
  }>;
}

interface CompanySettingData {
  companyName: string;
  logoUrl: string | null;
  excelDuplicatePolicy: "SKIP" | "UPDATE";
  excelDateFormat: "DD/MM/YYYY" | "YYYY-MM-DD" | "MM/DD/YYYY";
}

interface MonthlyResetItem {
  id: string;
  cycleKey: string;
  executedAt: string;
  customersReset: number;
  triggerSource: string;
  undoneAt: string | null;
}

interface SettingsClientProps {
  currentUser: {
    id: string;
    name: string;
    email: string;
    role: "ADMIN" | "STAFF";
    photoUrl?: string | null;
    mobileNumber?: string;
    alternateMobileNumber?: string;
    address?: string;
    city?: string;
    state?: string;
    pinCode?: string;
    dateOfBirth?: string;
    gender?: string;
    emergencyContactName?: string;
    emergencyContactNumber?: string;
  };
  initialCompany: CompanySettingData;
  initialBranches: BranchItem[];
  initialUsers: UserItem[];
  initialMonthlyResets?: MonthlyResetItem[];
}

const inputCls =
  "min-h-[44px] sm:min-h-[40px] w-full rounded-lg border border-border-warm bg-white px-3 py-2 text-base sm:text-sm text-brown placeholder:text-[#94A3B8] focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20";
const labelCls = "mb-1.5 block text-xs font-semibold text-brown";

export function SettingsClient({
  currentUser,
  initialCompany,
  initialBranches,
  initialUsers,
  initialMonthlyResets = [],
}: SettingsClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAdmin = currentUser.role === "ADMIN";
  const requestedTab = searchParams.get("tab") as SettingsTab | null;
  const allowedTabs: SettingsTab[] = isAdmin
    ? ["company", "branches", "users", "excel", "password", "profile"]
    : ["password", "profile"];
  const initialTab: SettingsTab =
    requestedTab && allowedTabs.includes(requestedTab)
      ? requestedTab
      : isAdmin
      ? "company"
      : "profile";
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Company & Excel state
  const [companyName, setCompanyName] = useState(initialCompany.companyName);
  const [logoUrl, setLogoUrl] = useState<string | null>(
    resolveLogoUrl(initialCompany.logoUrl)
  );
  const [excelDuplicatePolicy, setExcelDuplicatePolicy] = useState<
    "SKIP" | "UPDATE"
  >(initialCompany.excelDuplicatePolicy);
  const [excelDateFormat, setExcelDateFormat] = useState<
    "DD/MM/YYYY" | "YYYY-MM-DD" | "MM/DD/YYYY"
  >(initialCompany.excelDateFormat);
  const [savingCompany, setSavingCompany] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Branch state
  const [branches, setBranches] = useState<BranchItem[]>(initialBranches);
  const [newBranchName, setNewBranchName] = useState("");
  const [addingBranch, setAddingBranch] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editingBranchName, setEditingBranchName] = useState("");
  const [deleteBranchTarget, setDeleteBranchTarget] =
    useState<BranchItem | null>(null);
  const [deletingBranch, setDeletingBranch] = useState(false);

  // Users state (Admin only)
  const [users, setUsers] = useState<UserItem[]>(initialUsers);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [userForm, setUserForm] = useState({
    name: "",
    email: "",
    role: "STAFF" as "ADMIN" | "STAFF",
    password: "",
    isActive: true,
  });
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserItem | null>(
    null
  );
  const [deletingUser, setDeletingUser] = useState(false);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  // Monthly Reset Undo state (Admin only)
  const [monthlyResets, setMonthlyResets] =
    useState<MonthlyResetItem[]>(initialMonthlyResets);
  const [undoResetTarget, setUndoResetTarget] =
    useState<MonthlyResetItem | null>(null);
  const [undoingReset, setUndoingReset] = useState(false);

  const handleUndoMonthlyReset = async () => {
    if (!undoResetTarget) return;
    setUndoingReset(true);
    try {
      const res = await fetch(
        `/api/settings/monthly-resets/${undoResetTarget.id}/undo`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to undo monthly reset.",
        });
        return;
      }
      setMonthlyResets((prev) =>
        prev.map((r) =>
          r.id === undoResetTarget.id
            ? { ...r, undoneAt: new Date().toISOString() }
            : r
        )
      );
      const skippedNote =
        data.skipped && data.skipped.length > 0
          ? ` ${data.skipped.length} customer(s) skipped due to newer changes.`
          : "";
      setToast({
        type: "success",
        text: `Monthly reset ${undoResetTarget.cycleKey} undone. Restored ${data.restoredCount} customer(s).${skippedNote}`,
      });
      setUndoResetTarget(null);
    } catch {
      setToast({
        type: "error",
        text: "Network error while undoing monthly reset.",
      });
    } finally {
      setUndoingReset(false);
    }
  };

  // Profile state
  const [profileName, setProfileName] = useState(currentUser.name);
  const [profileEmail, setProfileEmail] = useState(currentUser.email);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(
    currentUser.photoUrl ?? null
  );
  const [profileMobile, setProfileMobile] = useState(
    currentUser.mobileNumber ?? ""
  );
  const [profileAltMobile, setProfileAltMobile] = useState(
    currentUser.alternateMobileNumber ?? ""
  );
  const [profileAddress, setProfileAddress] = useState(
    currentUser.address ?? ""
  );
  const [profileCity, setProfileCity] = useState(currentUser.city ?? "");
  const [profileState, setProfileState] = useState(currentUser.state ?? "");
  const [profilePinCode, setProfilePinCode] = useState(
    currentUser.pinCode ?? ""
  );
  const [profileDob, setProfileDob] = useState(currentUser.dateOfBirth ?? "");
  const [profileGender, setProfileGender] = useState(currentUser.gender ?? "");
  const [profileEmergencyName, setProfileEmergencyName] = useState(
    currentUser.emergencyContactName ?? ""
  );
  const [profileEmergencyNumber, setProfileEmergencyNumber] = useState(
    currentUser.emergencyContactNumber ?? ""
  );
  const [uploadingProfilePhoto, setUploadingProfilePhoto] = useState(false);
  const profilePhotoInputRef = useRef<HTMLInputElement>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // ADMIN View Staff Profile modal state
  const [viewProfileTarget, setViewProfileTarget] =
    useState<StaffProfileDetail | null>(null);
  const [loadingViewProfile, setLoadingViewProfile] = useState(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { id: "company", label: "Company & Logo", icon: Building2 },
    { id: "branches", label: "Branch Management", icon: GitBranch },
    { id: "users", label: "User Management", icon: Users, adminOnly: true },
    { id: "excel", label: "Excel Settings", icon: FileSpreadsheet },
    { id: "password", label: "Change Password", icon: Lock },
    { id: "profile", label: "Account / Profile", icon: UserCircle },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || isAdmin);

  const saveCompanySettings = async (override?: Partial<CompanySettingData>) => {
    setSavingCompany(true);
    try {
      const payload = {
        companyName: override?.companyName ?? companyName,
        logoUrl: override?.logoUrl !== undefined ? override.logoUrl : logoUrl,
        excelDuplicatePolicy:
          override?.excelDuplicatePolicy ?? excelDuplicatePolicy,
        excelDateFormat: override?.excelDateFormat ?? excelDateFormat,
      };
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to save settings.",
        });
        return;
      }
      setCompanyName(data.settings.companyName);
      setLogoUrl(data.settings.logoUrl);
      setExcelDuplicatePolicy(data.settings.excelDuplicatePolicy);
      setExcelDateFormat(data.settings.excelDateFormat);
      setToast({ type: "success", text: "Settings saved successfully." });
      router.refresh();
    } catch {
      setToast({ type: "error", text: "Network error while saving settings." });
    } finally {
      setSavingCompany(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "branding");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: data.error || "Failed to upload logo." });
        return;
      }
      setLogoUrl(data.url);
      setToast({
        type: "success",
        text: "Logo uploaded. Click Save Changes to apply.",
      });
    } catch {
      setToast({ type: "error", text: "Network error while uploading logo." });
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;
    setAddingBranch(true);
    try {
      const res = await fetch("/api/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchName: newBranchName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: data.error || "Failed to add branch." });
        return;
      }
      setBranches((prev) =>
        [...prev, data.branch].sort((a, b) =>
          a.branchName.localeCompare(b.branchName)
        )
      );
      setNewBranchName("");
      setToast({
        type: "success",
        text: `Branch "${data.branch.branchName}" added.`,
      });
    } catch {
      setToast({ type: "error", text: "Network error while adding branch." });
    } finally {
      setAddingBranch(false);
    }
  };

  const handleSaveBranchEdit = async (id: string) => {
    if (!editingBranchName.trim()) return;
    try {
      const res = await fetch(`/api/branches/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchName: editingBranchName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to update branch.",
        });
        return;
      }
      setBranches((prev) =>
        prev
          .map((b) => (b.id === id ? data.branch : b))
          .sort((a, b) => a.branchName.localeCompare(b.branchName))
      );
      setEditingBranchId(null);
      setToast({ type: "success", text: "Branch updated." });
    } catch {
      setToast({ type: "error", text: "Network error while updating branch." });
    }
  };

  const handleDeleteBranch = async () => {
    if (!deleteBranchTarget) return;
    setDeletingBranch(true);
    try {
      const res = await fetch(`/api/branches/${deleteBranchTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to delete branch.",
        });
        return;
      }
      setBranches((prev) => prev.filter((b) => b.id !== deleteBranchTarget.id));
      setDeleteBranchTarget(null);
      setToast({ type: "success", text: "Branch deleted." });
    } catch {
      setToast({ type: "error", text: "Network error while deleting branch." });
    } finally {
      setDeletingBranch(false);
    }
  };

  const openCreateUser = () => {
    setEditingUser(null);
    setUserForm({
      name: "",
      email: "",
      role: "STAFF",
      password: "",
      isActive: true,
    });
    setUserFormError(null);
    setUserModalOpen(true);
  };

  const openEditUser = (u: UserItem) => {
    setEditingUser(u);
    setUserForm({
      name: u.name,
      email: u.email,
      role: u.role,
      password: "",
      isActive: u.isActive,
    });
    setUserFormError(null);
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setUserFormError(null);
    try {
      const endpoint = editingUser
        ? `/api/users/${editingUser.id}`
        : "/api/users";
      const method = editingUser ? "PATCH" : "POST";
      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setUserFormError(data.error || "Failed to save user.");
        setToast({ type: "error", text: data.error || "Failed to save user." });
        return;
      }
      if (editingUser) {
        setUsers((prev) =>
          prev.map((u) => (u.id === editingUser.id ? data.user : u))
        );
        setToast({ type: "success", text: "User updated." });
      } else {
        setUsers((prev) => [data.user, ...prev]);
        setToast({
          type: "success",
          text: "User created. Assign customers manually from the Customers page.",
        });
      }
      setUserModalOpen(false);
    } catch {
      setToast({ type: "error", text: "Network error while saving user." });
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserActive = async (u: UserItem) => {
    if (u.id === currentUser.id) return;
    setTogglingUserId(u.id);
    try {
      const res = await fetch(`/api/users/${u.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: u.name,
          email: u.email,
          role: u.role,
          isActive: !u.isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to update account status.",
        });
        return;
      }
      setUsers((prev) => prev.map((item) => (item.id === u.id ? data.user : item)));
      setToast({
        type: "success",
        text: data.user.isActive
          ? `${u.name} has been activated.`
          : `${u.name} has been deactivated.`,
      });
    } catch {
      setToast({
        type: "error",
        text: "Network error while updating account status.",
      });
    } finally {
      setTogglingUserId(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setDeletingUser(true);
    try {
      const res = await fetch(`/api/users/${deleteUserTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: data.error || "Failed to delete user." });
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== deleteUserTarget.id));
      setDeleteUserTarget(null);
      setToast({ type: "success", text: "User deleted." });
    } catch {
      setToast({ type: "error", text: "Network error while deleting user." });
    } finally {
      setDeletingUser(false);
    }
  };

  const handleViewStaffProfile = async (userId: string) => {
    setLoadingViewProfile(true);
    try {
      const res = await fetch(`/api/users/${userId}`);
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to load staff profile.",
        });
        return;
      }
      setViewProfileTarget(data.profile);
    } catch {
      setToast({
        type: "error",
        text: "Network error while loading staff profile.",
      });
    } finally {
      setLoadingViewProfile(false);
    }
  };

  const handleProfilePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProfilePhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "profiles");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to upload profile photo.",
        });
        return;
      }
      setProfilePhotoUrl(data.url);
      setToast({
        type: "success",
        text: "Photo uploaded. Click Save Profile to apply.",
      });
    } catch {
      setToast({ type: "error", text: "Network error while uploading photo." });
    } finally {
      setUploadingProfilePhoto(false);
      if (profilePhotoInputRef.current) profilePhotoInputRef.current.value = "";
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: profileName,
          email: isAdmin ? profileEmail : undefined,
          photoUrl: profilePhotoUrl,
          mobileNumber: profileMobile,
          alternateMobileNumber: profileAltMobile,
          address: profileAddress,
          city: profileCity,
          state: profileState,
          pinCode: profilePinCode,
          dateOfBirth: profileDob,
          gender: profileGender,
          emergencyContactName: profileEmergencyName,
          emergencyContactNumber: profileEmergencyNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to update profile.",
        });
        return;
      }
      setToast({ type: "success", text: "Profile updated successfully." });
      router.refresh();
    } catch {
      setToast({ type: "error", text: "Network error while updating profile." });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setToast({ type: "error", text: "New passwords do not match." });
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Failed to change password.",
        });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setToast({
        type: "success",
        text: data.message || "Password updated. Redirecting to login...",
      });
      if (data.requireRelogin) {
        setTimeout(() => {
          router.push("/login");
          router.refresh();
        }, 1200);
      }
    } catch {
      setToast({
        type: "error",
        text: "Network error while changing password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-brown">
          Settings
        </h1>
        <p className="mt-1 text-sm text-brown-muted">
          Manage company branding, branches, users, Excel preferences, and your
          account.
        </p>
      </div>

      {/* Tabs */}
      <div className="-mx-3.5 overflow-x-auto border-b border-border-warm px-3.5 pb-3 sm:mx-0 sm:px-0">
        <div className="flex min-w-max gap-2 sm:min-w-0 sm:flex-wrap">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-olive text-white"
                    : "border border-border-warm bg-surface text-brown hover:bg-cream-soft"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Company & Logo */}
      {activeTab === "company" && (
        <div className="max-w-2xl rounded-xl border border-border-warm bg-surface p-6 space-y-5">
          <h2 className="text-base font-semibold text-brown">
            Company Name and Logo
          </h2>
          {!isAdmin && (
            <p className="rounded-lg border border-border-warm bg-cream px-3 py-2 text-xs text-brown-muted">
              Only administrators can modify company branding settings.
            </p>
          )}
          <div>
            <label htmlFor="companyName" className={labelCls}>
              Company Name
            </label>
            <input
              id="companyName"
              type="text"
              disabled={!isAdmin}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className={`${inputCls} disabled:bg-cream-soft`}
            />
          </div>

          <div>
            <label className={labelCls}>Company Logo</label>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-border-warm bg-white p-1">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Company logo"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <Building2 className="h-8 w-8 text-brown-muted/60" />
                )}
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border-warm bg-white px-3.5 py-2 text-xs font-medium text-brown hover:bg-cream-soft disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingLogo ? "Uploading..." : "Upload Logo"}
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl(null)}
                      className="rounded-lg border border-[#E9C2C2] bg-[#FDF2F2] px-3 py-2 text-xs font-medium text-[#9B2C2C] hover:bg-[#F9E1E1]"
                    >
                      Remove Logo
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {isAdmin && (
            <div className="pt-2">
              <button
                type="button"
                disabled={savingCompany}
                onClick={() => saveCompanySettings()}
                className="inline-flex items-center gap-2 rounded-lg bg-olive px-5 py-2 text-sm font-semibold text-white hover:bg-olive-hover disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingCompany ? "Saving..." : "Save Changes"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Branch Management */}
      {activeTab === "branches" && (
        <div className="max-w-3xl rounded-xl border border-border-warm bg-surface p-6 space-y-5">
          <h2 className="text-base font-semibold text-brown">
            Branch Management
          </h2>

          {isAdmin && (
            <form
              onSubmit={handleAddBranch}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder="Enter new branch name..."
                className={inputCls}
                required
              />
              <button
                type="submit"
                disabled={addingBranch || !newBranchName.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-olive px-4 py-2 text-sm font-semibold text-white hover:bg-olive-hover disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {addingBranch ? "Adding..." : "Add Branch"}
              </button>
            </form>
          )}

          <div className="overflow-hidden rounded-lg border border-border-warm">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-warm bg-cream-soft/70 text-xs font-semibold uppercase tracking-wide text-brown-muted">
                  <th className="px-4 py-2.5">Branch Name</th>
                  <th className="px-4 py-2.5 text-right">Customers</th>
                  {isAdmin && <th className="px-4 py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-warm">
                {branches.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 3 : 2}
                      className="px-4 py-8 text-center text-sm text-brown-muted"
                    >
                      No branches added yet.
                    </td>
                  </tr>
                ) : (
                  branches.map((branch) => (
                    <tr key={branch.id} className="hover:bg-cream/50">
                      <td className="px-4 py-3 font-medium text-brown">
                        {editingBranchId === branch.id ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editingBranchName}
                              onChange={(e) =>
                                setEditingBranchName(e.target.value)
                              }
                              className="w-full rounded-lg border border-olive bg-white px-2.5 py-1 text-sm text-brown focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveBranchEdit(branch.id)}
                              className="rounded-lg bg-olive p-1.5 text-white hover:bg-olive-hover"
                              title="Save"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBranchId(null)}
                              className="rounded-lg border border-border-warm p-1.5 text-brown-muted hover:bg-cream-soft"
                              title="Cancel"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          branch.branchName
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-brown-muted tabular-nums">
                        {branch.customerCount}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBranchId(branch.id);
                                setEditingBranchName(branch.branchName);
                              }}
                              className="rounded-lg p-1.5 text-brown-muted hover:bg-cream-soft hover:text-brown"
                              title="Edit Branch"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteBranchTarget(branch)}
                              className="rounded-lg p-1.5 text-brown-muted hover:bg-[#FDF2F2] hover:text-[#9B2C2C]"
                              title="Delete Branch"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* User Management */}
      {activeTab === "users" && isAdmin && (
        <div className="rounded-xl border border-border-warm bg-surface p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-brown">
                User Management
              </h2>
              <p className="mt-0.5 text-xs text-brown-muted">
                Create STAFF accounts here. No customers are assigned
                automatically — assign individual customers from the Customers
                page.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex items-center gap-1.5 rounded-lg bg-olive px-4 py-2 text-sm font-semibold text-white hover:bg-olive-hover"
            >
              <Plus className="h-4 w-4" />
              Add User
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border-warm">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-warm bg-cream-soft/70 text-xs font-semibold uppercase tracking-wide text-brown-muted">
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5 text-right">Assigned Customers</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-warm">
                {users.map((u) => (
                  <tr
                    key={u.id}
                    className={`hover:bg-cream/50 ${
                      !u.isActive ? "bg-cream-soft/40 opacity-75" : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-medium text-brown">
                      <div className="flex items-center gap-2.5">
                        {u.photoUrl ? (
                          <img
                            src={u.photoUrl}
                            alt={u.name}
                            className="h-8 w-8 shrink-0 rounded-full border border-border-warm object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#22354A] text-[10px] font-bold text-white">
                            {getInitials(u.name)}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{u.name}</span>
                          {u.id === currentUser.id && (
                            <span className="text-xs text-brown-muted">
                              (You)
                            </span>
                          )}
                          {!u.isActive && (
                            <span className="rounded-full border border-[#E9C2C2] bg-[#FDF2F2] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#9B2C2C]">
                              Inactive
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-brown-muted">{u.email}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                          u.role === "ADMIN"
                            ? "border-olive-border bg-olive-soft text-olive"
                            : "border-border-warm bg-cream-soft text-brown"
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#22354A] tabular-nums">
                      {u.assignedCustomerCount.toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={loadingViewProfile}
                          onClick={() => void handleViewStaffProfile(u.id)}
                          className="rounded-lg p-1.5 text-[#0082C8] hover:bg-olive-soft"
                          title="View Staff Profile"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            disabled={togglingUserId === u.id}
                            onClick={() => void handleToggleUserActive(u)}
                            className={`rounded-lg p-1.5 transition disabled:opacity-50 ${
                              u.isActive
                                ? "text-[#0F766E] hover:bg-[#EDF7F6]"
                                : "text-[#9B2C2C] hover:bg-[#FDF2F2]"
                            }`}
                            title={
                              u.isActive
                                ? "Deactivate User"
                                : "Activate User"
                            }
                          >
                            <Power className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="rounded-lg p-1.5 text-brown-muted hover:bg-cream-soft hover:text-brown"
                          title="Edit User & Branches"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => setDeleteUserTarget(u)}
                            className="rounded-lg p-1.5 text-brown-muted hover:bg-[#FDF2F2] hover:text-[#9B2C2C]"
                            title="Delete User"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Excel Import / Export Settings */}
      {activeTab === "excel" && (
        <div className="max-w-2xl rounded-xl border border-border-warm bg-surface p-6 space-y-5">
          <h2 className="text-base font-semibold text-brown">
            Excel Import / Export Settings
          </h2>

          <div className="rounded-lg border border-olive-border bg-olive-soft px-4 py-3 text-xs text-brown">
            <strong>Automatic Loan_no Matching Enabled:</strong> Excel imports
            automatically classify rows as <strong>OLD</strong> (matching
            Loan_no — updates changed non-blank fields &amp; appends new
            feedback) or <strong>NEW</strong> (no matching Loan_no — creates a
            new customer).
          </div>

          <div>
            <label htmlFor="excelDateFormat" className={labelCls}>
              Date Format
            </label>
            <select
              id="excelDateFormat"
              disabled={!isAdmin}
              value={excelDateFormat}
              onChange={(e) =>
                setExcelDateFormat(
                  e.target.value as "DD/MM/YYYY" | "YYYY-MM-DD" | "MM/DD/YYYY"
                )
              }
              className={`${inputCls} disabled:bg-cream-soft`}
            >
              <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 29/12/2026)</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2026-12-29)</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY (e.g. 12/29/2026)</option>
            </select>
          </div>

          <div className="rounded-lg border border-border-warm bg-cream/60 p-4">
            <p className="text-xs text-brown-muted">
              Download the current Excel template (with standard column headers
              matching the importer) to prepare bulk uploads safely.
            </p>
            <button
              type="button"
              onClick={() => {
                window.location.assign("/api/customers/export");
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-border-warm bg-white px-3.5 py-2 text-xs font-semibold text-brown hover:bg-cream-soft"
            >
              <Download className="h-3.5 w-3.5 text-olive" />
              Download Excel Export / Template
            </button>
          </div>

          {isAdmin && (
            <button
              type="button"
              disabled={savingCompany}
              onClick={() => saveCompanySettings()}
              className="inline-flex items-center gap-2 rounded-lg bg-olive px-5 py-2 text-sm font-semibold text-white hover:bg-olive-hover disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingCompany ? "Saving..." : "Save Excel Settings"}
            </button>
          )}

          {isAdmin && (
            <div className="border-t border-border-warm pt-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#22354A]">
                Monthly Colour Status Resets (GREEN → WHITE)
              </h3>
              {monthlyResets.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border-warm bg-cream/40 px-4 py-4 text-xs text-brown-muted">
                  No automatic monthly resets have run yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {monthlyResets.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-warm bg-cream/40 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#22354A]">
                          Cycle {r.cycleKey}{" "}
                          <span className="ml-1 rounded border border-border-warm bg-white px-1.5 py-0.5 text-[10px] font-medium uppercase text-brown-muted">
                            {r.triggerSource}
                          </span>
                          {r.undoneAt && (
                            <span className="ml-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              UNDONE
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-brown-muted">
                          {r.customersReset} customer(s) reset on{" "}
                          {new Date(r.executedAt).toLocaleString("en-IN")}
                        </div>
                      </div>
                      {!r.undoneAt && (
                        <button
                          type="button"
                          onClick={() => setUndoResetTarget(r)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E9C2C2] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#9B2C2C] hover:bg-[#FDF2F2]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Undo Monthly Reset
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Change Password */}
      {activeTab === "password" && (
        <form
          onSubmit={handlePasswordChange}
          className="max-w-lg rounded-xl border border-border-warm bg-surface p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-brown">Change Password</h2>
          <p className="text-xs text-brown-muted">
            After changing your password, existing sessions will be signed out
            and you will be asked to sign in again.
          </p>
          <div>
            <label htmlFor="currentPassword" className={labelCls}>
              Current Password
            </label>
            <div className="relative">
              <input
                id="currentPassword"
                type={showCurrentPwd ? "text" : "password"}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowCurrentPwd((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-brown-muted hover:text-brown"
                aria-label="Toggle current password visibility"
              >
                {showCurrentPwd ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="newPassword" className={labelCls}>
              New Password (minimum 8 characters)
            </label>
            <div className="relative">
              <input
                id="newPassword"
                type={showNewPwd ? "text" : "password"}
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowNewPwd((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-brown-muted hover:text-brown"
                aria-label="Toggle new password visibility"
              >
                {showNewPwd ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {newPassword && (
              <div className="mt-1.5 text-[11px] font-medium">
                Strength:{" "}
                <span
                  className={
                    newPassword.length >= 12 &&
                    /[A-Z]/.test(newPassword) &&
                    /\d/.test(newPassword)
                      ? "text-emerald-700"
                      : newPassword.length >= 8
                      ? "text-amber-700"
                      : "text-red-700"
                  }
                >
                  {newPassword.length >= 12 &&
                  /[A-Z]/.test(newPassword) &&
                  /\d/.test(newPassword)
                    ? "Strong"
                    : newPassword.length >= 8
                    ? "Good (add uppercase, numbers & 12+ chars for Strong)"
                    : "Too short (min 8 characters)"}
                </span>
              </div>
            )}
          </div>
          <div>
            <label htmlFor="confirmPassword" className={labelCls}>
              Confirm New Password
            </label>
            <div className="relative">
              <input
                id="confirmPassword"
                type={showConfirmPwd ? "text" : "password"}
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPwd((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-brown-muted hover:text-brown"
                aria-label="Toggle confirm password visibility"
              >
                {showConfirmPwd ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingPassword}
            className="inline-flex items-center gap-2 rounded-lg bg-olive px-5 py-2 text-sm font-semibold text-white hover:bg-olive-hover disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {savingPassword ? "Updating..." : "Update Password"}
          </button>
        </form>
      )}

      {/* My Profile */}
      {activeTab === "profile" && (
        <form
          onSubmit={handleProfileSave}
          className="max-w-3xl rounded-xl border border-border-warm bg-surface p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-warm pb-3">
            <h2 className="text-base font-semibold text-brown">My Profile</h2>
            <span className="inline-flex rounded-full border border-olive-border bg-olive-soft px-3 py-0.5 text-xs font-semibold uppercase text-olive">
              {currentUser.role}
            </span>
          </div>

          {/* Profile Photo */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-border-warm bg-[#22354A] text-xl font-bold text-white">
              {profilePhotoUrl ? (
                <img
                  src={profilePhotoUrl}
                  alt={profileName}
                  className="h-full w-full object-cover"
                />
              ) : (
                getInitials(profileName)
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={profilePhotoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleProfilePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingProfilePhoto}
                onClick={() => profilePhotoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-warm bg-white px-3.5 py-2 text-xs font-medium text-brown hover:bg-cream-soft disabled:opacity-60"
              >
                <Camera className="h-3.5 w-3.5 text-[#0082C8]" />
                {uploadingProfilePhoto ? "Uploading..." : "Upload Photo"}
              </button>
              {profilePhotoUrl && (
                <button
                  type="button"
                  onClick={() => setProfilePhotoUrl(null)}
                  className="rounded-lg border border-[#E9C2C2] bg-[#FDF2F2] px-3 py-2 text-xs font-medium text-[#9B2C2C] hover:bg-[#F9E1E1]"
                >
                  Remove Photo
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profileName" className={labelCls}>
                Full Name <span className="text-[#9B2C2C]">*</span>
              </label>
              <input
                id="profileName"
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="profileEmail" className={labelCls}>
                Email Address {isAdmin ? "" : "(Read-only)"}
              </label>
              <input
                id="profileEmail"
                type="email"
                disabled={!isAdmin}
                required={isAdmin}
                value={profileEmail}
                onChange={(e) => setProfileEmail(e.target.value)}
                className={`${inputCls} disabled:bg-cream-soft disabled:text-brown-muted`}
              />
            </div>
            <div>
              <label htmlFor="profileMobile" className={labelCls}>
                Mobile Number
              </label>
              <input
                id="profileMobile"
                type="tel"
                value={profileMobile}
                onChange={(e) => setProfileMobile(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="profileAltMobile" className={labelCls}>
                Alternate Mobile Number
              </label>
              <input
                id="profileAltMobile"
                type="tel"
                value={profileAltMobile}
                onChange={(e) => setProfileAltMobile(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="profileAddress" className={labelCls}>
                Address
              </label>
              <textarea
                id="profileAddress"
                rows={2}
                value={profileAddress}
                onChange={(e) => setProfileAddress(e.target.value)}
                className="w-full rounded-lg border border-border-warm bg-white px-3 py-2 text-sm text-brown focus:border-olive focus:outline-none focus:ring-2 focus:ring-olive/20"
              />
            </div>
            <div>
              <label htmlFor="profileCity" className={labelCls}>
                City
              </label>
              <input
                id="profileCity"
                type="text"
                value={profileCity}
                onChange={(e) => setProfileCity(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="profileState" className={labelCls}>
                State
              </label>
              <input
                id="profileState"
                type="text"
                value={profileState}
                onChange={(e) => setProfileState(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="profilePinCode" className={labelCls}>
                PIN Code
              </label>
              <input
                id="profilePinCode"
                type="text"
                value={profilePinCode}
                onChange={(e) => setProfilePinCode(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="profileDob" className={labelCls}>
                Date of Birth (Optional)
              </label>
              <input
                id="profileDob"
                type="date"
                value={profileDob}
                onChange={(e) => setProfileDob(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="profileGender" className={labelCls}>
                Gender (Optional)
              </label>
              <select
                id="profileGender"
                value={profileGender}
                onChange={(e) => setProfileGender(e.target.value)}
                className={inputCls}
              >
                <option value="">— Select —</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div />
            <div>
              <label htmlFor="profileEmergencyName" className={labelCls}>
                Emergency Contact Name (Optional)
              </label>
              <input
                id="profileEmergencyName"
                type="text"
                value={profileEmergencyName}
                onChange={(e) => setProfileEmergencyName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="profileEmergencyNumber" className={labelCls}>
                Emergency Contact Number (Optional)
              </label>
              <input
                id="profileEmergencyNumber"
                type="tel"
                value={profileEmergencyNumber}
                onChange={(e) => setProfileEmergencyNumber(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-lg bg-olive px-5 py-2 text-sm font-semibold text-white hover:bg-olive-hover disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingProfile ? "Saving..." : "Save Profile"}
          </button>
        </form>
      )}

      {/* User Add / Edit Modal */}
      {userModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#22354A]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-border-warm bg-surface shadow-lg">
            <div className="flex items-center justify-between border-b border-border-warm px-6 py-4">
              <h3 className="text-base font-semibold text-brown">
                {editingUser ? "Edit User" : "Add New User"}
              </h3>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="rounded-lg p-1 text-brown-muted hover:bg-cream-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={handleSaveUser}
              className="flex-1 space-y-4 overflow-y-auto px-6 py-4"
            >
              {userFormError && (
                <div className="rounded-lg border border-[#E9C2C2] bg-[#FDF2F2] px-3 py-2 text-xs font-medium text-[#7D2121]">
                  {userFormError}
                </div>
              )}

              <div>
                <label className={labelCls}>Full Name</label>
                <input
                  type="text"
                  required
                  value={userForm.name}
                  onChange={(e) =>
                    setUserForm((p) => ({ ...p, name: e.target.value }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Email Address</label>
                <input
                  type="email"
                  required
                  value={userForm.email}
                  onChange={(e) =>
                    setUserForm((p) => ({ ...p, email: e.target.value }))
                  }
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Role</label>
                  <select
                    value={userForm.role}
                    onChange={(e) =>
                      setUserForm((p) => ({
                        ...p,
                        role: e.target.value as "ADMIN" | "STAFF",
                      }))
                    }
                    className={inputCls}
                  >
                    <option value="STAFF">
                      STAFF (Assigned Customers Only)
                    </option>
                    <option value="ADMIN">
                      ADMIN (Full Access)
                    </option>
                  </select>
                </div>
                {editingUser && editingUser.id !== currentUser.id && (
                  <div>
                    <label className={labelCls}>Account Status</label>
                    <select
                      value={userForm.isActive ? "active" : "inactive"}
                      onChange={(e) =>
                        setUserForm((p) => ({
                          ...p,
                          isActive: e.target.value === "active",
                        }))
                      }
                      className={inputCls}
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                )}
              </div>

              {userForm.role === "STAFF" && !editingUser && (
                <p className="rounded-lg border border-olive-border bg-olive-soft/60 px-3 py-2 text-xs text-[#22354A]">
                  No customers will be assigned automatically. After creating
                  this account, assign specific customers from the{" "}
                  <strong>Customers</strong> page.
                </p>
              )}

              <div>
                <label className={labelCls}>
                  {editingUser
                    ? "New Password (leave blank to keep current)"
                    : "Password (min 8 characters)"}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={editingUser ? 0 : 8}
                  value={userForm.password}
                  onChange={(e) =>
                    setUserForm((p) => ({ ...p, password: e.target.value }))
                  }
                  className={inputCls}
                />
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-border-warm pt-4">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="rounded-lg border border-border-warm bg-white px-4 py-2 text-sm font-medium text-brown hover:bg-cream-soft"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="rounded-lg bg-olive px-4 py-2 text-sm font-semibold text-white hover:bg-olive-hover disabled:opacity-60"
                >
                  {savingUser
                    ? "Saving..."
                    : editingUser
                    ? "Update User"
                    : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteBranchTarget)}
        title="Delete Branch"
        description={
          deleteBranchTarget
            ? `Delete branch "${deleteBranchTarget.branchName}"? Branches with assigned customers cannot be deleted.`
            : ""
        }
        confirmLabel="Delete Branch"
        destructive
        loading={deletingBranch}
        onConfirm={handleDeleteBranch}
        onCancel={() => setDeleteBranchTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteUserTarget)}
        title="Delete User"
        description={
          deleteUserTarget
            ? `Are you sure you want to delete "${deleteUserTarget.name}" (${deleteUserTarget.email})?`
            : ""
        }
        confirmLabel="Delete User"
        destructive
        loading={deletingUser}
        onConfirm={handleDeleteUser}
        onCancel={() => setDeleteUserTarget(null)}
      />

      <ConfirmModal
        open={Boolean(undoResetTarget)}
        title="Undo Monthly Reset"
        description={
          undoResetTarget
            ? `Undo monthly reset cycle ${undoResetTarget.cycleKey}? Only customers that have NOT been changed since the reset will be restored from WHITE back to GREEN. Payment history and audit logs are preserved.`
            : ""
        }
        confirmLabel="Undo Monthly Reset"
        destructive
        loading={undoingReset}
        onConfirm={() => void handleUndoMonthlyReset()}
        onCancel={() => setUndoResetTarget(null)}
      />

      {/* ADMIN View Staff Profile Modal */}
      {isAdmin && viewProfileTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#22354A]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border-warm bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-border-warm px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-border-warm bg-[#22354A] text-sm font-bold text-white">
                  {viewProfileTarget.photoUrl ? (
                    <img
                      src={viewProfileTarget.photoUrl}
                      alt={viewProfileTarget.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    getInitials(viewProfileTarget.name)
                  )}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#22354A]">
                    {viewProfileTarget.name}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-brown-muted">
                    <span>{viewProfileTarget.email}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        viewProfileTarget.isActive
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-red-50 text-red-700 border border-red-200"
                      }`}
                    >
                      {viewProfileTarget.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewProfileTarget(null)}
                className="rounded-lg p-1 text-brown-muted hover:bg-cream-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { label: "Mobile Number", val: viewProfileTarget.mobileNumber },
                  {
                    label: "Alternate Mobile",
                    val: viewProfileTarget.alternateMobileNumber,
                  },
                  { label: "City", val: viewProfileTarget.city },
                  { label: "State", val: viewProfileTarget.state },
                  { label: "PIN Code", val: viewProfileTarget.pinCode },
                  { label: "Date of Birth", val: viewProfileTarget.dateOfBirth },
                  { label: "Gender", val: viewProfileTarget.gender },
                  {
                    label: "Emergency Contact",
                    val: viewProfileTarget.emergencyContactName
                      ? `${viewProfileTarget.emergencyContactName}${
                          viewProfileTarget.emergencyContactNumber
                            ? ` (${viewProfileTarget.emergencyContactNumber})`
                            : ""
                        }`
                      : null,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-lg border border-border-warm bg-cream/40 px-3 py-2"
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                      {item.label}
                    </div>
                    <div className="mt-0.5 font-medium text-[#22354A]">
                      {item.val || "—"}
                    </div>
                  </div>
                ))}
                <div className="rounded-lg border border-border-warm bg-cream/40 px-3 py-2 sm:col-span-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-brown-muted">
                    Address
                  </div>
                  <div className="mt-0.5 font-medium text-[#22354A]">
                    {viewProfileTarget.address || "—"}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#22354A]">
                  Assigned Customers ({viewProfileTarget.assignedCustomerCount})
                </h4>
                {viewProfileTarget.assignedCustomers.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border-warm bg-cream/30 px-3 py-4 text-center text-brown-muted">
                    No customers currently assigned.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-auto rounded-lg border border-border-warm">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-cream-soft text-brown-muted">
                        <tr>
                          <th className="px-3 py-2">Loan_no</th>
                          <th className="px-3 py-2">Customer Name</th>
                          <th className="px-3 py-2">Branch</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-warm">
                        {viewProfileTarget.assignedCustomers.map((c) => (
                          <tr key={c.id} className="hover:bg-olive-soft/40">
                            <td className="px-3 py-2 font-semibold text-[#0082C8] tabular-nums">
                              <Link
                                href={`/customers/${c.id}`}
                                onClick={() => setViewProfileTarget(null)}
                                className="hover:underline"
                              >
                                {c.loanNumber}
                              </Link>
                            </td>
                            <td className="px-3 py-2 text-[#22354A]">
                              {c.customerName}
                            </td>
                            <td className="px-3 py-2 text-brown-muted">
                              {c.branchName}
                            </td>
                            <td className="px-3 py-2 font-semibold text-[#22354A]">
                              {c.colourStatus}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-border-warm bg-cream/40 px-6 py-3">
              <button
                type="button"
                onClick={() => setViewProfileTarget(null)}
                className="rounded-lg border border-border-warm bg-white px-4 py-1.5 text-xs font-medium text-brown hover:bg-cream-soft"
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
