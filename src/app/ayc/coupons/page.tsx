"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { 
  adminCouponService, 
  CouponRecord 
} from "@/services/admin/coupon.service";
import {
  CouponHeader,
  CouponToolbar,
  CouponTable,
  CouponModal,
  CouponDeleteDialog,
  CouponPagination,
  CouponAdminBindingsSection,
} from "@/components/admin/coupons";
import { Tag, UserCheck, AlertCircle, RefreshCw } from "lucide-react";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import { DEFAULT_ADMIN_PAGE_SIZE, AdminPageSize } from "@/types/admin-listing";

export default function AdminCouponsPage() {
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "percentage" | "flat">("all");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<AdminPageSize>(DEFAULT_ADMIN_PAGE_SIZE);
  const [activeTab, setActiveTab] = useState<"coupons" | "bindings">("coupons");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Coupon Modals State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<CouponRecord | null>(null);
  const [deletingCoupon, setDeletingCoupon] = useState<CouponRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const showToast = useCallback((message: string, type: "success" | "error") => {
    setToasts((prev) => [...prev, { id: Date.now().toString(), message, type }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadCoupons = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await adminCouponService.getCoupons();
      setCoupons(data);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || "Failed to load coupons.";
      setLoadError(msg);
      showToast(msg, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const data = await adminCouponService.getCoupons();
      setCoupons(data);
      setLoadError(null);
      showToast("Coupons refreshed.", "success");
    } catch (err: unknown) {
      const msg = (err as Error)?.message || "Failed to refresh coupons.";
      setLoadError(msg);
      showToast(msg, "error");
    } finally {
      setIsRefreshing(false);
    }
  };

  // Filter & Pagination
  const filteredCoupons = useMemo(() => {
    return coupons.filter((c) => {
      if (statusFilter === "active" && !c.is_active) return false;
      if (statusFilter === "inactive" && c.is_active) return false;
      if (typeFilter !== "all") {
        const isPerc = c.discount_type === "percentage";
        if (typeFilter === "percentage" && !isPerc) return false;
        if (typeFilter === "flat" && isPerc) return false;
      }
      if (search) {
        const q = search.toLowerCase().trim();
        if (!c.code.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [coupons, statusFilter, typeFilter, search]);

  const isAll = perPage === "all";
  const numericPerPage = isAll ? Math.max(1, filteredCoupons.length) : Number(perPage) || 5;

  const paginatedCoupons = useMemo(() => {
    if (isAll) return filteredCoupons;
    const start = (page - 1) * numericPerPage;
    return filteredCoupons.slice(start, start + numericPerPage);
  }, [filteredCoupons, page, numericPerPage, isAll]);

  const totalPages = isAll ? 1 : Math.max(1, Math.ceil(filteredCoupons.length / numericPerPage));

  // Handlers
  const handleOpenAdd = () => {
    setActiveTab("coupons");
    setEditingCoupon(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (coupon: CouponRecord) => {
    setEditingCoupon(coupon);
    setIsModalOpen(true);
  };

  const handleSave = async (data: Partial<CouponRecord>) => {
    const isEdit = Boolean(editingCoupon);
    const couponCode = data.code || editingCoupon?.code || "";

    if (isEdit && editingCoupon) {
      await adminCouponService.updateCoupon(editingCoupon.id, data);
      showToast(`Coupon ${couponCode} updated.`, "success");
    } else {
      await adminCouponService.createCoupon(data);
      showToast(`Coupon ${couponCode} created successfully.`, "success");
      setPage(1);
    }

    try {
      await loadCoupons();
    } catch {
      showToast(
        `Coupon ${couponCode} ${isEdit ? "updated" : "created"}, but the list could not be refreshed. Please refresh the page.`,
        "error"
      );
    }
  };

  const handleToggleActive = async (coupon: CouponRecord) => {
    try {
      await adminCouponService.updateCoupon(coupon.id, { is_active: !coupon.is_active });
      showToast(`Coupon ${coupon.code} marked ${!coupon.is_active ? "active" : "inactive"}.`, "success");
      await loadCoupons();
    } catch (err: unknown) {
      showToast((err as Error)?.message || "Failed to toggle status.", "error");
    }
  };

  const handleOpenDelete = (coupon: CouponRecord) => {
    setDeletingCoupon(coupon);
  };

  const handleConfirmDelete = async () => {
    if (!deletingCoupon) return;
    setIsDeleting(true);
    try {
      await adminCouponService.deleteCoupon(deletingCoupon.id);
      showToast(`Coupon ${deletingCoupon.code} deleted.`, "success");
      setDeletingCoupon(null);
      await loadCoupons();
    } catch (err: unknown) {
      showToast((err as Error)?.message || "Failed to delete coupon.", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleResetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setTypeFilter("all");
    setPage(1);
  };

  const hasActiveFilters = Boolean(search || statusFilter !== "all" || typeFilter !== "all");

  return (
    <AdminPageGate permission="coupon.view" moduleName="Coupons Management">
      <div className="space-y-6 min-w-0 w-full max-w-7xl mx-auto">
        {/* 1. Header */}
        <CouponHeader
          onAddCoupon={handleOpenAdd}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
        />

        {/* 2. Navigation Tabs */}
        <div
          role="group"
          aria-label="Coupon management views"
          className="flex items-center gap-1.5 p-1 bg-secondary/50 border border-border/70 rounded-xl w-full sm:w-fit max-w-full overflow-x-auto subtle-scrollbar"
        >
          <button
            type="button"
            aria-pressed={activeTab === "coupons"}
            onClick={() => setActiveTab("coupons")}
            className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex-1 sm:flex-initial whitespace-nowrap min-h-[38px] sm:min-h-0 ${
              activeTab === "coupons"
                ? "bg-card text-foreground shadow-2xs border border-border/80"
                : "text-foreground/80 border border-transparent hover:bg-card/60"
            }`}
            id="tab-all-coupons"
          >
            <Tag size={13} className="shrink-0" />
            <span>All Coupons ({coupons.length})</span>
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "bindings"}
            onClick={() => setActiveTab("bindings")}
            className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex-1 sm:flex-initial whitespace-nowrap min-h-[38px] sm:min-h-0 ${
              activeTab === "bindings"
                ? "bg-card text-foreground shadow-2xs border border-border/80"
                : "text-foreground/80 border border-transparent hover:bg-card/60"
            }`}
            id="tab-admin-bindings"
          >
            <UserCheck size={13} className="shrink-0" />
            <span>Admin Bindings</span>
          </button>
        </div>

        {/* Error State Banner with Retry */}
        {loadError && activeTab === "coupons" && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium min-w-0">
              <AlertCircle size={16} className="shrink-0" />
              <span className="truncate">{loadError}</span>
            </div>
            <button
              type="button"
              onClick={loadCoupons}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/20 hover:bg-destructive/30 text-destructive text-xs font-semibold cursor-pointer transition-colors shrink-0"
              id="btn-retry-coupons"
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {activeTab === "coupons" ? (
          <>
            {/* 3. Filters & Search */}
            <CouponToolbar
              search={search}
              onSearchChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              statusFilter={statusFilter}
              onStatusFilterChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
              typeFilter={typeFilter}
              onTypeFilterChange={(v) => {
                setTypeFilter(v);
                setPage(1);
              }}
              onResetFilters={handleResetFilters}
              hasActiveFilters={hasActiveFilters}
            />

            {/* 4. Table */}
            <CouponTable
              coupons={paginatedCoupons}
              loading={loading}
              search={search}
              hasActiveFilters={hasActiveFilters}
              onEdit={handleOpenEdit}
              onToggleActive={handleToggleActive}
              onDelete={handleOpenDelete}
              onAddCoupon={handleOpenAdd}
              onResetFilters={handleResetFilters}
            />

            {/* 5. Pagination */}
            <CouponPagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={filteredCoupons.length}
              perPage={perPage}
              onPageChange={setPage}
              onPerPageChange={(newSize) => {
                setPerPage(newSize);
                setPage(1);
              }}
            />
          </>
        ) : (
          /* 6. Coupon Admin Bindings Section */
          <CouponAdminBindingsSection showToast={showToast} />
        )}

        {/* 7. Modals (Mounted unconditionally so tab switching preserves or displays dialogs) */}
        <CouponModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          coupon={editingCoupon}
          onSave={handleSave}
        />

        <CouponDeleteDialog
          isOpen={Boolean(deletingCoupon)}
          coupon={deletingCoupon}
          onClose={() => setDeletingCoupon(null)}
          onConfirmDelete={handleConfirmDelete}
          isDeleting={isDeleting}
        />

        {/* 8. Toasts */}
        <ProductToast toasts={toasts} onDismiss={dismissToast} />
      </div>
    </AdminPageGate>
  );
}
