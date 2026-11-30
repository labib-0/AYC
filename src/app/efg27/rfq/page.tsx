"use client";

import React, { useState, useEffect, useCallback } from "react";
import { 
  adminRfqService, 
  RfqSummaryMetrics 
} from "@/services/admin/rfq.service";
import { RfqRecord } from "@/types/b2b";
import {
  RfqListHeader,
  RfqKpis,
  RfqToolbar,
  RfqTable,
  RfqPagination,
} from "@/components/admin/rfq";
import { adminRoute } from "@/config/site-urls";
import { DateFilterPreset } from "@/components/admin/orders/OrderDateFilter";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import { DEFAULT_ADMIN_PAGE_SIZE, AdminPageSize } from "@/types/admin-listing";
import { Trash2, AlertTriangle, X, FileText } from "lucide-react";

export default function AdminRfqPage() {
  // Data State
  const [rfqs, setRfqs] = useState<RfqRecord[]>([]);
  const [metrics, setMetrics] = useState<RfqSummaryMetrics | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Tab & View Mode: Active vs Trash
  const [viewMode, setViewMode] = useState<"active" | "trash">("active");

  // UX & Loading State
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Filter & Pagination State
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<AdminPageSize>(DEFAULT_ADMIN_PAGE_SIZE);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [datePreset, setDatePreset] = useState<DateFilterPreset>("all");
  const [dateFrom, setDateFrom] = useState<string | undefined>(undefined);
  const [dateTo, setDateTo] = useState<string | undefined>(undefined);
  const [sortBy, setSortBy] = useState("created_at");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // RFQ Deletion State
  const [rfqToDelete, setRfqToDelete] = useState<RfqRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Sync initial filters from URL params if present
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const initialPreset = params.get("date_preset");
    const initialFrom = params.get("date_from") || params.get("from_date");
    const initialTo = params.get("date_to") || params.get("to_date");
    const initialSearch = params.get("search");
    const initialStatus = params.get("status");
    const initialSortBy = params.get("sort_by");
    const initialSortOrder = params.get("sort_order");
    const initialPage = params.get("page");
    const initialTab = params.get("tab");

    if (initialTab === "trash" || initialStatus === "DELETED") {
      setViewMode("trash");
      setStatus("DELETED");
      setSortBy("deleted_at");
    } else {
      if (initialStatus) setStatus(initialStatus);
      if (initialSortBy) setSortBy(initialSortBy);
    }

    if (
      initialPreset &&
      ["all", "today", "yesterday", "last_7_days", "last_30_days", "this_month", "last_month", "custom"].includes(
        initialPreset
      )
    ) {
      setDatePreset(initialPreset as DateFilterPreset);
    }
    if (initialFrom) setDateFrom(initialFrom);
    if (initialTo) setDateTo(initialTo);
    if (initialSearch) setSearch(initialSearch);
    if (initialSortOrder === "asc" || initialSortOrder === "desc") setSortOrder(initialSortOrder);
    if (initialPage && !isNaN(Number(initialPage))) setPage(Number(initialPage));
  }, []);

  // Update URL without full page reload when filters change
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (viewMode === "trash") {
      params.set("tab", "trash");
    }
    if (search.trim()) params.set("search", search.trim());
    if (status !== "all" && viewMode !== "trash") params.set("status", status);
    if (datePreset !== "all") params.set("date_preset", datePreset);
    if (datePreset === "custom") {
      if (dateFrom) params.set("date_from", dateFrom);
      if (dateTo) params.set("date_to", dateTo);
    }
    if (sortBy !== "created_at" && !(viewMode === "trash" && sortBy === "deleted_at")) {
      params.set("sort_by", sortBy);
    }
    if (sortOrder !== "desc") params.set("sort_order", sortOrder);
    if (page > 1) params.set("page", String(page));

    const newUrl = params.toString() ? `${window.location.pathname}?${params.toString()}` : window.location.pathname;
    window.history.replaceState(null, "", newUrl);
  }, [viewMode, search, status, datePreset, dateFrom, dateTo, sortBy, sortOrder, page]);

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

    const isTrash = viewMode === "trash" || status === "DELETED";

    try {
      const [rfqRes, summaryRes] = await Promise.all([
        adminRfqService.getRfqs({
          page,
          per_page: perPage,
          search: search.trim() || undefined,
          status: isTrash ? "DELETED" : (status !== "all" ? status : undefined),
          date_preset: datePreset !== "all" ? datePreset : undefined,
          date_from: datePreset === "custom" ? dateFrom : undefined,
          date_to: datePreset === "custom" ? dateTo : undefined,
          sort_by: sortBy,
          sort_order: sortOrder,
        }),
        adminRfqService.getRfqSummary(),
      ]);

      setRfqs(rfqRes.data);
      setTotal(rfqRes.total);
      setTotalPages(rfqRes.last_page);
      setMetrics(summaryRes);
    } catch (err: unknown) {
      console.error("Failed to load RFQs:", err);
      setError((err as Error)?.message || "Unable to load RFQs. Please try again.");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [page, perPage, search, status, datePreset, dateFrom, dateTo, sortBy, sortOrder, viewMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadData(true);
    addToast("success", "RFQs refreshed successfully.");
  };

  const handleViewModeChange = (newMode: "active" | "trash") => {
    if (newMode === viewMode) return;
    setViewMode(newMode);
    setPage(1);
    if (newMode === "trash") {
      setStatus("DELETED");
      setSortBy("deleted_at");
      setSortOrder("desc");
    } else {
      setStatus("all");
      setSortBy("created_at");
      setSortOrder("desc");
    }
  };

  const handleSearchChange = (val: string) => {
    setSearch(val);
    setPage(1);
  };

  const handleStatusChange = (val: string) => {
    setStatus(val);
    setPage(1);
  };

  const handleDateChange = (preset: DateFilterPreset, from?: string, to?: string) => {
    setDatePreset(preset);
    setDateFrom(from);
    setDateTo(to);
    setPage(1);
  };

  const handleSortChange = (newSortBy: string, newSortOrder: "asc" | "desc") => {
    setSortBy(newSortBy);
    setSortOrder(newSortOrder);
    setPage(1);
  };

  const handleDeleteConfirm = async () => {
    if (!rfqToDelete) return;
    setIsDeleting(true);

    try {
      await adminRfqService.deleteRfq(rfqToDelete.id);
      addToast(
        "success",
        `RFQ "${rfqToDelete.rfqNumber}" was moved to trash. Items, quotations, and messages remain securely preserved.`
      );
      setRfqToDelete(null);
      await loadData(true);
    } catch (err: unknown) {
      addToast(
        "error",
        (err as Error)?.message || "Failed to delete RFQ."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestoreRfq = async (rfq: RfqRecord) => {
    try {
      await adminRfqService.restoreRfq(rfq.id);
      addToast("success", `RFQ "${rfq.rfqNumber}" has been restored successfully.`);
      await loadData(true);
    } catch (err: unknown) {
      addToast("error", (err as Error)?.message || "Failed to restore RFQ.");
    }
  };

  const handleResetFilters = () => {
    setSearch("");
    if (viewMode === "trash") {
      setStatus("DELETED");
      setSortBy("deleted_at");
    } else {
      setStatus("all");
      setSortBy("created_at");
    }
    setDatePreset("all");
    setDateFrom(undefined);
    setDateTo(undefined);
    setSortOrder("desc");
    setPage(1);
  };

  const hasFilters =
    search.trim() !== "" ||
    (viewMode === "active" && status !== "all") ||
    datePreset !== "all" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    (viewMode === "active" ? sortBy !== "created_at" : sortBy !== "deleted_at") ||
    sortOrder !== "desc";

  return (
    <AdminPageGate permission="rfq.view" moduleName="RFQ Management">
      <div className="space-y-6 w-full max-w-full">
        {/* 1. Header */}
        <RfqListHeader onRefresh={handleRefresh} isLoading={isRefreshing} />

        {/* 2. View Mode Segmented Tab Control */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
          <div className="inline-flex items-center gap-1.5 p-1 bg-secondary/50 rounded-2xl border border-border/60">
            <button
              type="button"
              id="tab-active-rfqs"
              onClick={() => handleViewModeChange("active")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold tracking-tight transition-all cursor-pointer ${
                viewMode === "active"
                  ? "bg-background text-foreground shadow-xs border border-border/80"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/40"
              }`}
            >
              <FileText size={14} className={viewMode === "active" ? "text-primary" : "text-muted-foreground"} />
              <span>Active RFQs</span>
              <span
                id="badge-active-rfqs-count"
                className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                  viewMode === "active" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                }`}
              >
                {metrics?.totalRfqs ?? 0}
              </span>
            </button>

            <button
              type="button"
              id="tab-trash-rfqs"
              onClick={() => handleViewModeChange("trash")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold tracking-tight transition-all cursor-pointer ${
                viewMode === "trash"
                  ? "bg-destructive/10 text-destructive border border-destructive/30 shadow-xs"
                  : "text-muted-foreground hover:text-destructive hover:bg-background/40"
              }`}
            >
              <Trash2 size={14} className={viewMode === "trash" ? "text-destructive" : "text-muted-foreground"} />
              <span>Trash</span>
              <span
                id="badge-trash-rfqs-count"
                className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                  viewMode === "trash" ? "bg-destructive text-destructive-foreground" : "bg-muted text-muted-foreground"
                }`}
              >
                {metrics?.deleted ?? 0}
              </span>
            </button>
          </div>

          {viewMode === "trash" && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-block w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span>Viewing soft-deleted RFQs. Active counters remain unaffected.</span>
            </div>
          )}
        </div>

        {/* 3. KPI Metrics (Active mode) or Trash Info Banner (Trash mode) */}
        {viewMode === "active" ? (
          <RfqKpis
            metrics={metrics}
            activeStatusFilter={status}
            onSelectStatusFilter={handleStatusChange}
            isLoading={loading && !metrics}
          />
        ) : (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-foreground">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={18} className="shrink-0 text-amber-500" />
              <div>
                <p className="font-semibold text-foreground">Viewing Soft-Deleted RFQs (Trash)</p>
                <p className="text-muted-foreground text-[11px] mt-0.5">
                  These RFQs have been moved to Trash. All line items, reference images, customer attachments, and message history remain intact. Click Restore to return any RFQ to the active catalog.
                </p>
              </div>
            </div>
            <button
              type="button"
              id="btn-back-to-active-rfqs"
              onClick={() => handleViewModeChange("active")}
              className="px-3.5 py-1.5 rounded-xl border border-border text-[11px] font-semibold hover:bg-secondary transition-colors shrink-0 text-foreground cursor-pointer"
            >
              Back to Active RFQs
            </button>
          </div>
        )}

        {/* 4. Search & Filters Toolbar */}
        <RfqToolbar
          search={search}
          onSearchChange={handleSearchChange}
          datePreset={datePreset}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateChange={handleDateChange}
          status={status}
          onStatusChange={handleStatusChange}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSortChange}
          onResetFilters={handleResetFilters}
          totalFiltered={total}
          isTrashView={viewMode === "trash"}
        />

        {/* 5. RFQ Table */}
        <RfqTable
          rfqs={rfqs}
          isLoading={loading}
          isError={Boolean(error)}
          errorMessage={error || undefined}
          onRetry={() => loadData()}
          hasFilters={hasFilters}
          onResetFilters={handleResetFilters}
          detailBaseUrl={adminRoute("/rfq")}
          onDeleteRfq={(r) => setRfqToDelete(r)}
          onRestoreRfq={handleRestoreRfq}
          isTrashView={viewMode === "trash"}
        />

        {/* 5. Pagination */}
        {!loading && !error && (
          <RfqPagination
            currentPage={page}
            totalPages={totalPages}
            totalRfqs={total}
            perPage={perPage}
            onPageChange={(p) => setPage(p)}
            onPerPageChange={(newSize) => {
              setPerPage(newSize);
              setPage(1);
            }}
            isLoading={loading}
          />
        )}

        {/* 5.1 Delete RFQ Modal */}
        {rfqToDelete && (
          <div
            className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in-0"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-rfq-dialog-title"
          >
            <div className="bg-card border border-border rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 animate-in zoom-in-95">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div className="flex items-center gap-2 text-destructive">
                  <Trash2 size={18} />
                  <h3
                    id="delete-rfq-dialog-title"
                    className="font-bold text-base uppercase tracking-tight text-foreground"
                  >
                    Delete RFQ
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRfqToDelete(null)}
                  disabled={isDeleting}
                  className="p-1 rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  title="Close"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
                <p>
                  Are you sure you want to move RFQ{" "}
                  <strong className="text-foreground">{rfqToDelete.rfqNumber}</strong> from{" "}
                  <strong className="text-foreground">{rfqToDelete.buyerName}</strong> to the Trash?
                </p>

                <div className="p-3 rounded-2xl bg-secondary/40 border border-border/80 flex items-start gap-2 text-[11px] text-foreground">
                  <AlertTriangle size={15} className="shrink-0 text-amber-500 mt-0.5" />
                  <span>
                    This soft-deletes the RFQ record. All line items, reference images, customer attachments, commercial quotations, and chat messages are securely preserved and can be restored at any time.
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setRfqToDelete(null)}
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
                  id="btn-confirm-delete-rfq"
                >
                  <Trash2 size={13} />
                  <span>{isDeleting ? "Moving to Trash..." : "Move to Trash"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 6. Toast Alerts */}
        <ProductToast toasts={toasts} onDismiss={removeToast} />
      </div>
    </AdminPageGate>
  );
}
