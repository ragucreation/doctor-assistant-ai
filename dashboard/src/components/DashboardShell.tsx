"use client";

import Image from "next/image";

import { HOSPITAL_TIME_ZONE } from "@/lib/hospital-time";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ClipboardList,
  Database,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Settings,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { useCrm } from "@/lib/crm-store";
import { PatientModal } from "@/components/PatientModal";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const {
    admin,
    isReady,
    dbConnected,
    dbError,
    refreshData,
    signOut,
    doctors,
    patients,
    addPatient,
  } = useCrm();
  const pathname = usePathname();
  const router = useRouter();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickRegisterOpen, setQuickRegisterOpen] = useState(false);

  useEffect(() => {
    if (isReady && !admin) {
      router.replace("/login");
    }
  }, [isReady, admin, router]);

  if (!isReady || !admin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7F9]">
        <div className="flex items-center gap-3 text-slate-600 text-sm font-medium">
          <span className="h-2.5 w-2.5 rounded-full bg-teal-700 animate-pulse" />
          Verifying reception session...
        </div>
      </div>
    );
  }

  const waitingCount = patients.filter((p) => p.status === "Waiting").length;

  const navItems = [
    {
      href: "/dashboard",
      label: "Overview",
      icon: LayoutDashboard,
      exact: true,
    },
    {
      href: "/dashboard/patients",
      label: "Patient CRM",
      icon: Users,
      badge: patients.length,
    },
    {
      href: "/dashboard/doctors",
      label: "Doctors & Treatments",
      icon: Stethoscope,
      badge: doctors.length,
    },
    {
      href: "/dashboard/settings",
      label: "Settings",
      icon: Settings,
    },
  ];

  const handleSignOut = async () => {
    await signOut();
    router.replace("/login");
  };

  const todayFormatted = new Date().toLocaleDateString("en-US", {
    timeZone: HOSPITAL_TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const sidebarContent = (
    <div className="flex flex-col h-full overflow-hidden bg-[#0F172A] text-white w-64 select-none">
      <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="bg-white rounded-xl px-3 py-2 flex items-center justify-center flex-1 min-w-0">
          <Image width={320} height={100} unoptimized
            src="/sunrise-logo.png"
            alt="Sunrise Hospital"
            className="h-9 w-auto object-contain"
          />
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white shrink-0"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-4 shrink-0">
        <button
          type="button"
          onClick={() => {
            setQuickRegisterOpen(true);
            setMobileOpen(false);
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-sm font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Register Patient
        </button>
      </div>

      <nav className="flex-1 px-3 space-y-1 overflow-hidden">
        {navItems.map((item) => {
          const isActive = item.exact
            ? pathname === item.href
            : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${isActive
                  ? "bg-slate-800 text-white"
                  : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
                }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 text-teal-400" />
                {item.label}
              </span>
              {typeof item.badge === "number" && (
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}

        <div className="pt-4 mt-4 border-t border-slate-800/80">
          <Link
            href="/register"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-teal-300 hover:bg-slate-800/60 hover:text-teal-200 transition-colors"
          >
            <span className="flex items-center gap-3">
              <ClipboardList className="w-4 h-4" />
              Registration Form
            </span>
            <ExternalLink className="w-3.5 h-3.5 opacity-75" />
          </Link>
        </div>
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3 shrink-0">
        <div className="px-2 flex items-center gap-2 text-[11px]">
          <Database
            className={`w-3.5 h-3.5 shrink-0 ${dbConnected ? "text-emerald-400" : "text-amber-400"
              }`}
          />
          <span className="text-slate-300 truncate">
            {dbConnected ? "Database Connected" : "Database Offline"}
          </span>
        </div>

        <div className="px-2">
          <p className="text-xs font-medium text-white truncate">{admin.name}</p>
          <p className="text-[11px] text-slate-400 truncate">{admin.email}</p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F7F9]">
      {/* Static non-scrolling desktop sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen overflow-hidden">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main scrolling content area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Hospital Reception Desk
              </p>
              <p className="text-xs text-slate-500">{todayFormatted}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/register"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
            >
              <ClipboardList className="w-3.5 h-3.5 text-teal-700" />
              Patient Registration Site
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </Link>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              {waitingCount} Waiting in Queue
            </div>
            <button
              type="button"
              onClick={() => setQuickRegisterOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Patient
            </button>
          </div>
        </header>

        {!dbConnected && (
          <div className="mx-4 sm:mx-8 mt-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  The database is not reachable (showing cached preview data).
                </p>
                <p className="text-amber-800 mt-0.5">
                  Please retry or contact your administrator.
                  {dbError ? ` — (${dbError})` : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => refreshData()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-medium shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Connection
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      <PatientModal
        open={quickRegisterOpen}
        onClose={() => setQuickRegisterOpen(false)}
        doctors={doctors}
        onSave={async (data) => {
          await addPatient(data);
        }}
      />
    </div>
  );
}
