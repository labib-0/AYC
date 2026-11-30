"use client";

import React, { useState, useEffect, useCallback } from "react";
import { 
  adminCustomerService, 
  CustomerRecord, 
  CustomerSummaryMetrics 
} from "@/services/admin";
import {
  CustomerListHeader,
  CustomerKpis,
  CustomerToolbar,
  CustomerTable,
  CustomerPagination,
} from "@/components/admin/customers";
import { adminRoute } from "@/config/site-urls";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import { Trash2, AlertTriangle, X, Ban } from "lucide-react";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import { DEFAULT_ADMIN_PAGE_SIZE, AdminPageSize } from "@/types/admin-listing";
import AdminResetPasswordModal from "@/components/admin/administrators/AdminResetPasswordModal";

export default function AdminCustomersPage() {
  // Data State
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [metrics, setMetrics] = useState<CustomerSummaryMetrics | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // UX & Loading State
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Filter & Pagination State
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<AdminPageSize>(DEFAULT_ADMIN_PAGE_SIZE);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Customer Deletion State
  const [customerToDelete, setCustomerToDelete] = useState<CustomerRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Customer Suspension State
  const [customerToSuspend, setCustomerToSuspend] = useState<CustomerRecord | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [isSuspending, setIsSuspending] = useState(false);

  // Password Management State
  const [customerToManagePassword, setCustomerToManagePassword] = useState<CustomerRecord | null>(null);

  const addToast = (type: "success" | "error", message: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const loadData = useCallback(async (isSilentRefresh = false) => {
    if (!isSilentRefresh) setLoading(true);
    setError(null);

    try {
      const [custRes, summaryRes] = await Promise.all([
        statusFilter === "deleted"
          ? adminCustomerService.getDeletedCustomers({
              page,
              per_page: perPage,
              search: search.trim() || undefined,
            })
          : adminCustomerService.getCustomers({
              page,
              per_page: perPage,
              search: search.trim() || undefined,
              status: statusFilter !== "all" ? statusFilter : undefined,
            }),
        adminCustomerService.getCustomerSummary(),
      ]);

      setCustomers(custRes.data);
      setTotal(custRes.total);
      setTotalPages(custRes.last_page);
      setMetrics(summaryRes);
    } catch (err: unknown) {
      console.error("Failed to load customers:", err);
      setError((err as Error)?.message || "Unable to load customer directory.");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [page, perPage, search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadData(true);
    addToast("success", "Customer directory refreshed successfully.");
  };

  const handleSearchChange = (val: string) => {
    setSearch(val);
    setPage(1);
  };

  const handleStatusFilterChange = (status: string) => {
    setStatusFilter(status);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setPage(1);
  };

  const handleSuspendConfirm = async () => {
    if (!customerToSuspend) return;
    setIsSuspending(true);

    try {
      await adminCustomerService.suspendCustomer(customerToSuspend.id, suspendReason.trim() || undefined);
      addToast(
        "success",
        `Customer "${customerToSuspend.name}" has been suspended. All active sessions have been revoked.`
      );
      setCustomerToSuspend(null);
      setSuspendReason("");
      await loadData(true);
    } catch (err: unknown) {
      addToast(
        "error",
        (err as Error)?.message || "Failed to suspend customer account."
      );
    } finally {
      setIsSuspending(false);
    }
  };

  const handleUnsuspendCustomer = async (customer: CustomerRecord) => {
    try {
      await adminCustomerService.unsuspendCustomer(customer.id);
      addToast("success", `Customer "${customer.name}" account has been reactivated.`);
      await loadData(true);
    } catch (err: unknown) {
      addToast("error", (err as Error)?.message || "Failed to reactivate customer account.");
    }
  };

  const handleRestoreCustomer = async (customer: CustomerRecord) => {
    try {
      await adminCustomerService.restoreCustomer(customer.id);
      addToast("success", `Customer "${customer.name}" account has been successfully restored.`);
      await loadData(true);
    } catch (err: unknown) {
      addToast("error", (err as Error)?.message || "Failed to restore customer account.");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!customerToDelete) return;
    setIsDeleting(true);

    try {
      await adminCustomerService.deleteCustomer(customerToDelete.id);
      addToast(
        "success",
        `Customer "${customerToDelete.name}" was successfully deleted while preserving historical orders.`
      );
      setCustomerToDelete(null);
      await loadData(true);
    } catch (err: unknown) {
      addToast(
        "error",
        (err as Error)?.message || "Failed to delete customer account."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSetCustomerPassword = async (
    userId: number | string,
    payload: {
      password: string;
      password_confirmation: string;
      force_password_change?: boolean;
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ) => {
    await adminCustomerService.setPassword(userId, payload);
    addToast("success", "Customer password updated successfully. Active sessions revoked.");
    await loadData(true);
  };

  const handleSendCustomerResetLink = async (
    userId: number | string,
    payload: {
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ) => {
    await adminCustomerService.sendResetLink(userId, payload);
    addToast("success", `Password reset link dispatched to customer email.`);
    await loadData(true);
  };

  const hasFilters = search.trim() !== "";

  return (
    <AdminPageGate permission="customer.view" moduleName="Customers Management">
      <div className="space-y-6 w-full max-w-full">
        {/* 1. Header */}
        <CustomerListHeader onRefresh={handleRefresh} isLoading={isRefreshing} />

      {/* 2. Real Backend Metrics */}
      <CustomerKpis
        metrics={metrics}
        isLoading={loading && !metrics}
      />

      {/* 3. Search & Filter Toolbar */}
      <CustomerToolbar
        search={search}
        onSearchChange={handleSearchChange}
        statusFilter={statusFilter}
        onStatusFilterChange={handleStatusFilterChange}
        onResetFilters={handleResetFilters}
        totalFiltered={total}
      />

      {/* 4. Customer Table */}
      <CustomerTable
        customers={customers}
        isLoading={loading}
        isError={Boolean(error)}
        errorMessage={error || undefined}
        onRetry={() => loadData()}
        hasFilters={hasFilters}
        onResetFilters={handleResetFilters}
        detailBaseUrl={adminRoute("/customers")}
        onDeleteCustomer={(c) => setCustomerToDelete(c)}
        onManagePassword={(c) => setCustomerToManagePassword(c)}
        onSuspendCustomer={(c) => setCustomerToSuspend(c)}
        onUnsuspendCustomer={handleUnsuspendCustomer}
        onRestoreCustomer={handleRestoreCustomer}
      />

      {/* 5. Pagination */}
      {!loading && !error && (
        <CustomerPagination
          currentPage={page}
          totalPages={totalPages}
          totalCustomers={total}
          perPage={perPage}
          onPageChange={(p) => setPage(p)}
          onPerPageChange={(newSize) => {
            setPerPage(newSize);
            setPage(1);
          }}
          isLoading={loading}
        />
      )}

      {/* 6. Delete Confirmation Modal */}
      {customerToDelete && (
        <div
          className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in-0"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-customer-dialog-title"
        >
          <div className="bg-card border border-border rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2 text-destructive">
                <Trash2 size={18} />
                <h3
                  id="delete-customer-dialog-title"
                  className="font-bold text-base uppercase tracking-tight text-foreground"
                >
                  Delete Customer
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCustomerToDelete(null)}
                disabled={isDeleting}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
              <p>
                Are you sure you want to delete customer account{" "}
                <strong className="text-foreground">{customerToDelete.name}</strong> (
                <span className="font-mono">{customerToDelete.email}</span>)?
              </p>

              <div className="p-3 rounded-2xl bg-secondary/40 border border-border/80 flex items-start gap-2 text-[11px] text-foreground">
                <AlertTriangle size={15} className="shrink-0 text-amber-500 mt-0.5" />
                <span>
                  This soft-deletes the customer profile. All historical commercial orders, invoices, line items, and transaction logs are securely preserved for accounting and compliance.
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setCustomerToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-full border border-border text-xs font-bold uppercase tracking-wider hover:bg-secondary transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="px-5 py-2 rounded-full bg-destructive text-destructive-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-40 transition-opacity shadow-sm cursor-pointer flex items-center gap-1.5"
                id="btn-confirm-delete-customer"
              >
                <Trash2 size={13} />
                <span>{isDeleting ? "Deleting..." : "Confirm Delete"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6.1 Suspend Confirmation Modal */}
      {customerToSuspend && (
        <div
          className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in-0"
          role="dialog"
          aria-modal="true"
          aria-labelledby="suspend-customer-dialog-title"
        >
          <div className="bg-card border border-border rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2 text-amber-500">
                <Ban size={18} />
                <h3
                  id="suspend-customer-dialog-title"
                  className="font-bold text-base uppercase tracking-tight text-foreground"
                >
                  Suspend Customer
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCustomerToSuspend(null);
                  setSuspendReason("");
                }}
                disabled={isSuspending}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
              <p>
                Are you sure you want to suspend customer account{" "}
                <strong className="text-foreground">{customerToSuspend.name}</strong> (
                <span className="font-mono">{customerToSuspend.email}</span>)?
              </p>

              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-2 text-[11px] text-foreground">
                <AlertTriangle size={15} className="shrink-0 text-amber-500 mt-0.5" />
                <span>
                  Suspending this account immediately revokes all active sessions and access tokens. The customer will be barred from logging in or placing orders until reactivated.
                </span>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  Reason for Suspension (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Terms violation, payment dispute..."
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-secondary/30 text-foreground outline-none focus:ring-1 focus:ring-primary"
                  id="input-suspend-reason"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => {
                  setCustomerToSuspend(null);
                  setSuspendReason("");
                }}
                disabled={isSuspending}
                className="px-4 py-2 rounded-full border border-border text-xs font-bold uppercase tracking-wider hover:bg-secondary transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSuspendConfirm}
                disabled={isSuspending}
                className="px-5 py-2 rounded-full bg-amber-500 text-slate-950 font-bold text-xs uppercase tracking-wider hover:bg-amber-400 disabled:opacity-40 transition-opacity shadow-sm cursor-pointer flex items-center gap-1.5"
                id="btn-confirm-suspend-customer"
              >
                <Ban size={13} />
                <span>{isSuspending ? "Suspending..." : "Confirm Suspension"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Super Admin / Authorized Customer Password Management Modal */}
      <AdminResetPasswordModal
        isOpen={Boolean(customerToManagePassword)}
        onClose={() => setCustomerToManagePassword(null)}
        accountType="customer"
        user={
          customerToManagePassword
            ? {
                id: customerToManagePassword.id,
                name: customerToManagePassword.name,
                email: customerToManagePassword.email,
                role: "customer",
                is_super_admin: false,
                status: customerToManagePassword.status,
              }
            : null
        }
        onSetPassword={handleSetCustomerPassword}
        onSendResetLink={handleSendCustomerResetLink}
      />

      {/* 8. Toast Notifications */}
      <ProductToast toasts={toasts} onDismiss={removeToast} />
      </div>
    </AdminPageGate>
  );
}
