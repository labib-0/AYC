import React from "react";
import Link from "next/link";
import { CustomerRecord } from "@/services/admin";
import { Eye, Trash2, KeyRound, Ban, CheckCircle2, RotateCcw } from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import CustomerStatusBadge from "./CustomerStatusBadge";
import { adminRoute } from "@/config/site-urls";

export interface CustomerTableRowProps {
  customer: CustomerRecord;
  detailBaseUrl?: string;
  onDeleteCustomer?: (customer: CustomerRecord) => void;
  onManagePassword?: (customer: CustomerRecord) => void;
  onSuspendCustomer?: (customer: CustomerRecord) => void;
  onUnsuspendCustomer?: (customer: CustomerRecord) => void;
  onRestoreCustomer?: (customer: CustomerRecord) => void;
}

export default function CustomerTableRow({
  customer,
  detailBaseUrl = adminRoute("/customers"),
  onDeleteCustomer,
  onManagePassword,
  onSuspendCustomer,
  onUnsuspendCustomer,
  onRestoreCustomer,
}: CustomerTableRowProps) {
  const { can, isSuperAdmin } = useAdminAuth();
  const detailHref = `${detailBaseUrl}/${customer.id}`;
  const isDeleted = Boolean(customer.deleted_at);
  const isSuspended = customer.status === "suspended";

  const createdDate = customer.created_at
    ? new Date(customer.created_at).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";

  // Initials fallback
  const initials = customer.name
    ? customer.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "CU";

  return (
    <tr className={`border-b border-border/50 hover:bg-secondary/20 transition-colors text-xs ${isDeleted ? "bg-secondary/10 opacity-75" : ""}`}>
      {/* 1. Customer Account */}
      <td className="py-3 px-4">
        <div className="flex items-center gap-3">
          {customer.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={customer.avatar_url}
              alt={customer.name}
              className="w-9 h-9 rounded-full object-cover bg-secondary border border-border shrink-0"
              loading="lazy"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-xs shrink-0">
              {initials}
            </div>
          )}

          <div className="min-w-0">
            {can("customer.view") && !isDeleted ? (
              <Link
                href={detailHref}
                className="font-bold text-foreground hover:text-primary transition-colors block truncate"
              >
                {customer.name}
              </Link>
            ) : (
              <span className="font-bold text-foreground block truncate">
                {customer.name}
              </span>
            )}
            <span className="text-[10px] text-muted-foreground block truncate font-mono">
              ID: {customer.id}
            </span>
          </div>
        </div>
      </td>

      {/* 2. Email */}
      <td className="py-3 px-3">
        <a
          href={`mailto:${customer.email}`}
          className="text-foreground hover:text-primary transition-colors block truncate max-w-[190px] font-mono text-[11px]"
        >
          {customer.email}
        </a>
      </td>

      {/* 3. Status */}
      <td className="py-3 px-3 whitespace-nowrap">
        <CustomerStatusBadge
          type="account_status"
          status={isDeleted ? "deleted" : (customer.status || "active")}
          size="sm"
        />
      </td>

      {/* 4. Company */}
      <td className="py-3 px-3">
        {customer.company_name ? (
          <span className="text-foreground font-medium block truncate max-w-[160px]">
            {customer.company_name}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>

      {/* 5. Orders */}
      <td className="py-3 px-3 text-right font-mono font-bold text-foreground">
        {customer.orders_count || 0}
      </td>

      {/* 6. Total Spent */}
      <td className="py-3 px-3 text-right whitespace-nowrap">
        <span className="font-mono font-bold text-foreground text-sm block">
          ${Number(customer.total_spent || 0).toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
        <span className="text-[10px] text-muted-foreground uppercase font-mono block">
          USD
        </span>
      </td>

      {/* 7. Joined */}
      <td className="py-3 px-3 whitespace-nowrap text-muted-foreground font-mono text-[11px]">
        {createdDate}
      </td>

      {/* 8. Actions */}
      <td className="py-3 px-4 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-1.5 justify-end">
          {/* If Soft-Deleted, show Restore action */}
          {isDeleted ? (
            can("customer.delete") && onRestoreCustomer && (
              <button
                type="button"
                onClick={() => onRestoreCustomer(customer)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                title="Restore Customer Account"
                id={`btn-restore-customer-${customer.id}`}
              >
                <RotateCcw size={12} />
                <span>Restore</span>
              </button>
            )
          ) : (
            <>
              {can("customer.view") && (
                <Link
                  href={detailHref}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  title="View Customer Profile"
                  id={`btn-view-customer-${customer.id}`}
                >
                  <Eye size={12} className="text-muted-foreground" />
                  <span>View</span>
                </Link>
              )}

              {(isSuperAdmin || can("customer.edit")) && onManagePassword && (
                <button
                  type="button"
                  onClick={() => onManagePassword(customer)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  title="Manage Customer Password"
                  id={`btn-manage-password-customer-${customer.id}`}
                >
                  <KeyRound size={12} />
                  <span className="sr-only sm:not-sr-only">Password</span>
                </button>
              )}

              {(isSuperAdmin || can("customer.edit")) && (
                isSuspended ? (
                  onUnsuspendCustomer && (
                    <button
                      type="button"
                      onClick={() => onUnsuspendCustomer(customer)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                      title="Reactivate Customer Account"
                      id={`btn-unsuspend-customer-${customer.id}`}
                    >
                      <CheckCircle2 size={12} />
                      <span className="sr-only sm:not-sr-only">Activate</span>
                    </button>
                  )
                ) : (
                  onSuspendCustomer && (
                    <button
                      type="button"
                      onClick={() => onSuspendCustomer(customer)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                      title="Suspend Customer Account"
                      id={`btn-suspend-customer-${customer.id}`}
                    >
                      <Ban size={12} />
                      <span className="sr-only sm:not-sr-only">Suspend</span>
                    </button>
                  )
                )
              )}

              {can("customer.delete") && onDeleteCustomer && (
                <button
                  type="button"
                  onClick={() => onDeleteCustomer(customer)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  title="Delete Customer Account"
                  id={`btn-delete-customer-${customer.id}`}
                >
                  <Trash2 size={12} />
                  <span className="sr-only sm:not-sr-only">Delete</span>
                </button>
              )}
            </>
          )}
        </div>
      </td>
    </tr>
  );
}
