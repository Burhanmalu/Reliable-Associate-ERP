"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Users, Settings, LogOut, Menu, X, Activity, UserCircle, Lock } from "lucide-react";
import { DEFAULT_LOGO_URL, resolveLogoUrl } from "@/lib/branding";
import { getInitials } from "@/lib/format";

interface AppShellProps {
  children: React.ReactNode;
  user: {
    name: string;
    email: string;
    role: "ADMIN" | "STAFF";
    photoUrl?: string | null;
  };
  company: {
    companyName: string;
    logoUrl: string | null;
  };
  unreadActivityCount?: number;
}

const NAV_ITEMS = [
  { href: "/customers", label: "Customers", icon: Users, adminOnly: false },
  { href: "/staff-activity", label: "Staff Activity", icon: Activity, adminOnly: true },
  { href: "/settings", label: "Settings", icon: Settings, adminOnly: false },
] as const;

export function AppShell({
  children,
  user,
  company,
  unreadActivityCount = 0,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Prevent background scroll and allow Escape to close mobile drawer
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const resolvedLogoSrc = resolveLogoUrl(company.logoUrl);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#22354A] text-white border-r border-[#1B2B3C]">
      {/* Brand Header */}
      <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <img
          src={resolvedLogoSrc}
          alt={company.companyName}
          onError={(e) => {
            if (!e.currentTarget.src.endsWith(DEFAULT_LOGO_URL)) {
              e.currentTarget.src = DEFAULT_LOGO_URL;
            }
          }}
          className="h-9 w-9 shrink-0 rounded-lg object-contain border border-white/20 bg-white p-0.5"
        />
        <div className="min-w-0">
          <div className="truncate text-sm font-bold tracking-wide text-white uppercase">
            {company.companyName}
          </div>
          <div className="text-[11px] font-medium text-[#CBD5E1]">
            Recovery ERP
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label="Main navigation">
        {NAV_ITEMS.filter((item) => !item.adminOnly || user.role === "ADMIN").map(
          (item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            const showBadge =
              item.href === "/staff-activity" && unreadActivityCount > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-[#0082C8] text-white shadow-xs"
                    : "text-[#DCE6F1] hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-[18px] w-[18px] ${
                      active ? "text-white" : "text-[#94A9C0]"
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {showBadge && (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                    {unreadActivityCount > 99 ? "99+" : unreadActivityCount}
                  </span>
                )}
              </Link>
            );
          }
        )}
      </nav>

      {/* Signed-in user & account actions */}
      <div className="border-t border-white/10 p-3.5 space-y-2">
        <div className="rounded-lg bg-white/10 px-3 py-2.5 border border-white/10">
          <div className="flex items-center gap-2.5">
            {user.photoUrl ? (
              <img
                src={user.photoUrl}
                alt={user.name}
                className="h-9 w-9 shrink-0 rounded-full border border-white/25 object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0082C8] text-xs font-bold text-white">
                {getInitials(user.name)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-white">
                {user.name}
              </div>
              <div className="truncate text-[11px] text-[#CBD5E1]">{user.email}</div>
            </div>
          </div>
          <div className="mt-2 inline-flex items-center rounded-full bg-[#0082C8] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
            {user.role}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <Link
            href="/settings?tab=profile"
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-medium text-[#DCE6F1] transition hover:bg-white/15 hover:text-white"
          >
            <UserCircle className="h-3.5 w-3.5" />
            <span>My Profile</span>
          </Link>
          <Link
            href="/settings?tab=password"
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-medium text-[#DCE6F1] transition hover:bg-white/15 hover:text-white"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Password</span>
          </Link>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={signingOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm font-medium text-white transition hover:bg-white/15 disabled:opacity-60"
        >
          <LogOut className="h-4 w-4 text-[#CBD5E1]" />
          <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cream">
      {/* Desktop sidebar — permanently fixed on left */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:h-[100dvh] lg:w-64 lg:overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#22354A]/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 flex h-[100dvh] w-64 max-w-[80vw] flex-col overflow-y-auto">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area — starts beside the fixed sidebar on desktop */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col overflow-x-hidden lg:pl-64">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border-warm bg-[#22354A] px-4 text-white lg:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-white hover:bg-white/10"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img
              src={resolvedLogoSrc}
              alt={company.companyName}
              onError={(e) => {
                if (!e.currentTarget.src.endsWith(DEFAULT_LOGO_URL)) {
                  e.currentTarget.src = DEFAULT_LOGO_URL;
                }
              }}
              className="h-7 w-7 shrink-0 rounded-md border border-white/20 bg-white object-contain p-0.5"
            />
            <span className="truncate text-sm font-bold tracking-wide text-white uppercase">
              {company.companyName}
            </span>
          </div>
          <span className="rounded-full bg-[#0082C8] px-2.5 py-0.5 text-[11px] font-semibold text-white">
            {user.role}
          </span>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-3.5 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
