"use client";

import React from "react";
import { useAuth } from "@/lib/AuthContext";
import DashboardLayoutClient from "@/app/dashboard/DashboardLayoutClient";

export default function RfqLayoutClient({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Loading RFQ Portal...
          </p>
        </div>
      </div>
    );
  }

  // When authenticated as customer, integrate into the customer account layout shell
  if (user && user.role === "customer") {
    return <DashboardLayoutClient>{children}</DashboardLayoutClient>;
  }

  // When unauthenticated, render within the storefront layout gracefully without forced redirects
  return <div className="w-full">{children}</div>;
}
