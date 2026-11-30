import React from "react";
import Link from "next/link";
import { CustomerDetail } from "@/services/admin";
import { ArrowLeft, RefreshCw, Trash2, User, KeyRound } from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { adminRoute } from "@/config/site-urls";

export interface CustomerDetailHeaderProps {
  customer: CustomerDetail;
  backHref?: string;
  onRefresh: () => void;
  onDeleteCustomer?: () => void;
  onManagePassword?: () => void;
  isLoading?: boolean;
}

export default function CustomerDetailHeader({
  customer,
  backHref = adminRoute("/customers"),
  onRefresh,
  onDeleteCustomer,
  onManagePassword,
  isLoading = false,
}: CustomerDetailHeaderProps) {
  const { can, isSuperAdmin } = useAdminAuth();
  const createdDate = customer.created_at
    ? new Date(customer.created_at).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";

  const initials = customer.name
    ? customer.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "CU";

  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2">
      {/* Back Link & Title */}
      <div className="space-y-1.5">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          id="link-back-to-customers"
        >
          <ArrowLeft size={14} />
          <span>Back to Customers</span>
        </Link>

        <div className="flex items-center gap-3 flex-wrap">
          {customer.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={customer.avatar_url}
              alt={customer.name}
              className="w-12 h-12 rounded-full object-cover bg-secondary border border-border shrink-0 shadow-xs"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
              {initials}
            </div>
          )}

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-display font-bold uppercase tracking-tight text-foreground">
                {customer.name}
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-secondary border border-border text-foreground">
                <User size={12} />
                <span>Customer</span>
              </span>
            </div>

            <p className="text-xs text-muted-foreground font-mono mt-0.5">
              {customer.email} • Joined on {createdDate}
            </p>
          </div>
        </div>
      </div>

      {/* Action Controls */}
      <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
        {onManagePassword && (isSuperAdmin || can("customer.edit")) && (
          <button
            type="button"
            onClick={onManagePassword}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold uppercase tracking-wider transition-colors shadow-xs cursor-pointer"
            id="btn-manage-customer-password"
            title="Manage Customer Password"
          >
            <KeyRound size={13} />
            <span>Manage Password</span>
          </button>
        )}

        {onDeleteCustomer && can("customer.delete") && (
          <button
            type="button"
            onClick={onDeleteCustomer}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider transition-colors shadow-xs cursor-pointer"
            id="btn-delete-customer"
          >
            <Trash2 size={13} />
            <span>Delete Customer</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="p-2.5 rounded-full border border-border bg-card hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
          title="Refresh Customer Record"
          aria-label="Refresh Customer Record"
          id="btn-refresh-customer-detail"
        >
          <RefreshCw size={14} className={isLoading ? "animate-spin text-primary" : ""} />
        </button>
      </div>
    </div>
  );
}
