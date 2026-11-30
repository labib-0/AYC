"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ShieldCheck, ExternalLink, X, ArrowRight } from "lucide-react";
import { adminAuthService } from "@/services/admin/admin-auth.service";
import { adminRoute } from "@/config/site-urls";

interface AdminPreviewBannerProps {
  adminName?: string;
}

export default function AdminPreviewBanner({ adminName }: AdminPreviewBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  if (dismissed) {
    return null;
  }

  const handleExitPreview = async () => {
    try {
      setIsExiting(true);
      await fetch("/api/v1/admin/preview-grant", {
        method: "DELETE",
        credentials: "include",
      }).catch(() => null);
      await adminAuthService.revokePreviewGrant().catch(() => null);
      // Reload current page to re-evaluate storefront gate
      window.location.reload();
    } catch {
      window.location.reload();
    }
  };

  return (
    <aside
      aria-label="Admin Storefront Preview Active"
      className="sticky top-0 z-[100] w-full bg-slate-950 text-slate-100 border-b border-amber-500/40 shadow-md transition-all select-none"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* Left: Badge & Notice */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
            <ShieldCheck size={12} className="text-amber-400 shrink-0" />
            Admin Preview Mode
          </span>
          <p className="text-slate-300 truncate text-[11px] sm:text-xs">
            <span className="hidden md:inline">
              You are viewing the public storefront using authenticated administrator access.
            </span>
            <span className="md:hidden">
              Viewing storefront as admin.
            </span>{" "}
            <span className="text-amber-200/90 hidden sm:inline">
              Bangladesh regional blocking remains enabled for public visitors.
            </span>
          </p>
        </div>

        {/* Right: Admin identity, Portal Link & Exit Button */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
          {adminName && (
            <span className="hidden lg:inline text-[11px] text-slate-400 font-medium">
              Signed in as <strong className="text-slate-200">{adminName}</strong>
            </span>
          )}

          <Link
            href={adminRoute("/dashboard")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 text-[11px] font-semibold transition-colors"
          >
            <span>Admin Portal</span>
            <ArrowRight size={11} className="text-amber-400" />
          </Link>

          <button
            type="button"
            id="btn-admin-preview-exit"
            onClick={handleExitPreview}
            disabled={isExiting}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            title="Revoke preview grant and exit preview mode"
          >
            {isExiting ? "Exiting..." : "Exit Preview"}
          </button>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer"
            aria-label="Hide banner"
            title="Hide banner"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
