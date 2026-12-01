"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { UserCheck, LogOut } from "lucide-react";
import { adminRoute } from "@/config/site-urls";

export default function AdminImpersonationBanner() {
  const router = useRouter();
  const { adminUser, isImpersonating, exitImpersonation } = useAdminAuth();
  const [exiting, setExiting] = useState(false);

  if (!isImpersonating || !adminUser) {
    return null;
  }

  const handleExit = async () => {
    setExiting(true);
    try {
      await exitImpersonation();
      router.push(adminRoute("/administrators"));
    } catch (err) {
      console.warn("Failed to exit impersonation:", err);
    } finally {
      setExiting(false);
    }
  };

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Admin Impersonation Banner"
      data-testid="admin-impersonation-banner"
      className="sticky top-0 z-50 w-full bg-amber-500 text-neutral-950 px-4 py-2 shadow-md border-b border-amber-600/40 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-medium"
    >
      <div className="flex items-center gap-2 text-center sm:text-left flex-wrap justify-center sm:justify-start">
        <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider bg-black/10 px-2 py-0.5 rounded-md">
          <UserCheck size={14} className="shrink-0" />
          <span>Viewing as:</span>
        </span>
        <span className="font-extrabold text-black">
          {adminUser.name} <span className="font-mono text-[11px] font-semibold opacity-90">({adminUser.email})</span>
        </span>
        <span className="hidden md:inline text-black/60">|</span>
        <span className="text-[11px] text-neutral-900 font-normal">
          You are currently viewing the application with this administrator&apos;s permissions.
        </span>
      </div>

      <button
        type="button"
        data-testid="btn-exit-impersonation"
        onClick={handleExit}
        disabled={exiting}
        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-black text-amber-400 hover:bg-neutral-900 active:scale-95 transition-all font-bold text-[11px] uppercase tracking-wider shadow-sm cursor-pointer disabled:opacity-50"
      >
        <LogOut size={13} className="shrink-0" />
        <span>{exiting ? "Exiting..." : "Exit Impersonation"}</span>
      </button>
    </aside>
  );
}
