"use client";

import React from "react";
import Link from "next/link";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { ShieldAlert, ArrowLeft, Lock } from "lucide-react";
import { ADMIN_BASE_PATH, adminRoute } from "@/config/site-urls";

export interface AdminPageGateProps {
  children: React.ReactNode;
  permission?: string;
  anyOf?: string[];
  moduleName?: string;
}

/**
 * Page-level Direct URL Protection Gate.
 * Prevents unauthorized administrators from viewing or interacting with
 * restricted modules via manually entered browser URLs.
 */
export function AdminPageGate({
  children,
  permission,
  anyOf,
  moduleName,
}: AdminPageGateProps) {
  const { can, canAny, isSuperAdmin, loading, adminUser } = useAdminAuth();

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-gray-500">
        <div className="w-8 h-8 border-2 border-gray-900 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-medium">Verifying RBAC permissions…</p>
      </div>
    );
  }

  // Not logged in or not admin
  if (!adminUser || adminUser.role !== "admin") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] px-4 text-center">
        <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mb-6 border border-red-100">
          <Lock size={32} />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Authentication Required</h1>
        <p className="text-gray-600 max-w-md mb-8">
          You must be logged in as an authorized Ayaan Clothing administrator to view this page.
        </p>
        <Link
          href={ADMIN_BASE_PATH}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-gray-900 text-white rounded-lg font-medium text-sm hover:bg-black transition-colors"
        >
          <ArrowLeft size={16} /> Return to Admin Portal
        </Link>
      </div>
    );
  }

  // Check permission
  let isAuthorized = isSuperAdmin;
  if (!isAuthorized) {
    if (permission && anyOf && anyOf.length > 0) {
      isAuthorized = can(permission) && canAny(anyOf);
    } else if (permission) {
      isAuthorized = can(permission);
    } else if (anyOf && anyOf.length > 0) {
      isAuthorized = canAny(anyOf);
    } else {
      isAuthorized = true;
    }
  }

  if (!isAuthorized) {
    const requiredStr = permission || anyOf?.join(" or ") || "restricted";

    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] px-4 text-center">
        <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mb-6 border border-red-100 shadow-sm">
          <ShieldAlert size={32} />
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-100 text-red-800 text-xs font-semibold uppercase tracking-wider mb-4">
          HTTP 403 — Access Forbidden
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">
          {moduleName ? `Access to ${moduleName} Restricted` : "Access Restricted"}
        </h1>
        <p className="text-gray-600 max-w-md mb-8 text-sm leading-relaxed">
          You do not have permission to access this page.
        </p>

        {/* Protected Permission Provenance Diagnostics (Strictly Super Admin / Security Managers Only) */}
        {isSuperAdmin && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-xs text-amber-800 font-mono mb-8 max-w-md text-left">
            <span className="font-semibold">[Super Admin Diagnostic]</span> Target requires:{" "}
            <span className="text-red-700">{requiredStr}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href={adminRoute("/dashboard")}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-gray-900 text-white rounded-lg font-medium text-sm hover:bg-black transition-colors shadow-sm"
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export default AdminPageGate;
