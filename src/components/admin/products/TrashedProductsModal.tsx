"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Trash2,
  X,
  RotateCcw,
  Search,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Package,
  Layers,
  Tag,
  Calendar,
} from "lucide-react";
import { productService } from "@/services/product.service";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import { formatProductLifecycleTimestamp, isProductTrashExpired } from "@/lib/product-lifecycle";
import type { B2BProductInput } from "@/types/b2b";

interface TrashedProductItem {
  id: string;
  name: string;
  sku: string;
  original_sku: string;
  slug: string;
  original_slug: string;
  product_id?: string;
  original_product_id?: string;
  brand?: { id: string; name: string } | null;
  categories: Array<{ id: string; name: string }>;
  image_url: string;
  status: string;
  deleted_at: string;
  trash_expires_at?: string | null;
  has_conflict: boolean;
  conflict_reason?: string | null;
}

interface TrashedProductsModalProps {
  open: boolean;
  onClose: () => void;
  onProductRestored: (productName: string, status: B2BProductInput["status"]) => void;
  onError: (message: string) => void;
}

export default function TrashedProductsModal({
  open,
  onClose,
  onProductRestored,
  onError,
}: TrashedProductsModalProps) {
  const [products, setProducts] = useState<TrashedProductItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Restore Confirmation State
  const [confirmTarget, setConfirmTarget] = useState<TrashedProductItem | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const { canAny, isSuperAdmin } = useAdminAuth();
  const canRestore = isSuperAdmin || canAny([ADMIN_PERMISSIONS.PRODUCT_RESTORE, ADMIN_PERMISSIONS.PRODUCT_DELETE]);

  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const loadTrashedProducts = useCallback(async (searchTerm = search, pageNum = page) => {
    setLoading(true);
    setRestoreError(null);
    try {
      const res = await productService.getTrashedProducts({
        search: searchTerm || undefined,
        page: pageNum,
        per_page: 15,
      });

      setProducts(res.data || []);
      setPage(res.meta?.current_page || 1);
      setTotalPages(res.meta?.last_page || 1);
      setTotalCount(res.meta?.total || 0);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load deleted products.";
      setRestoreError(msg);
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    if (open) {
      loadTrashedProducts();
    }
  }, [open, loadTrashedProducts]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearch(val);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => {
      setPage(1);
      loadTrashedProducts(val, 1);
    }, 300);
  };

  const handleConfirmRestore = async () => {
    if (!confirmTarget) return;
    if (isProductTrashExpired(confirmTarget.trash_expires_at)) {
      setRestoreError("The 60-day restoration period has ended for this product.");
      return;
    }
    setRestoring(true);
    setRestoreError(null);

    try {
      const restored = await productService.restoreProduct(confirmTarget.id);
      const restoredName = confirmTarget.name;
      setConfirmTarget(null);
      onProductRestored(restoredName, restored.status);
      // Reload trashed list
      loadTrashedProducts();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Failed to restore product.";
      setRestoreError(msg);
      onError(msg);
    } finally {
      setRestoring(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/50 backdrop-blur-xs">
      <div className="relative bg-card border border-border rounded-2xl sm:rounded-3xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-border bg-card">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-9 h-9 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
              <Trash2 size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold uppercase tracking-wider text-foreground font-display">
                  Deleted Products (Trash)
                </h2>
                {!canRestore && (
                  <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-md bg-secondary text-muted-foreground border border-border">
                    Read-only
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Deleted products remain in Trash for 60 days before permanent deletion. All dates use Asia/Dhaka.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-5 sm:px-6 py-3 border-b border-border bg-secondary/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md w-full">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={handleSearchChange}
              placeholder="Search by name, SKU, or slug..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none"
              id="input-search-trashed-products"
            />
          </div>
          <div className="text-xs text-muted-foreground tabular-nums flex items-center gap-1.5">
            <span>Total In Trash:</span>
            <strong className="text-foreground px-2 py-0.5 rounded-md bg-secondary border border-border font-mono">
              {totalCount}
            </strong>
          </div>
        </div>

        {/* Restore Error Banner */}
        {restoreError && (
          <div className="mx-5 sm:mx-6 mt-4 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{restoreError}</span>
            </div>
            <button
              type="button"
              onClick={() => setRestoreError(null)}
              className="text-xs hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <RotateCcw size={24} className="animate-spin text-amber-500" />
              <span className="text-xs font-semibold">Loading deleted products...</span>
            </div>
          ) : products.length === 0 ? (
            <div className="py-16 text-center flex flex-col items-center justify-center text-muted-foreground" data-testid="trashed-products-empty">
              <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center mb-3">
                <Trash2 size={20} className="text-muted-foreground" />
              </div>
              <h3 className="text-sm font-bold text-foreground mb-1 uppercase tracking-wider">
                Trash is Empty
              </h3>
              <p className="text-xs max-w-sm text-muted-foreground">
                {search ? "No deleted products match your search criteria." : "There are currently no deleted products in the system."}
              </p>
            </div>
          ) : (
            <>
              {/* DESKTOP TABLE VIEW (Visible on md and up) */}
              <div className="hidden md:block rounded-xl border border-border overflow-hidden bg-card shadow-2xs">
                <table className="w-full text-left text-xs table-fixed">
                  <colgroup>
                    <col className="w-[32%]" />
                    <col className="w-[15%]" />
                    <col className="w-[15%]" />
                    <col className="w-[12%]" />
                    <col className="w-[14%]" />
                    <col className="w-[12%]" />
                  </colgroup>
                  <thead className="bg-secondary/60 text-muted-foreground uppercase font-bold text-[10px] tracking-wider border-b border-border">
                    <tr>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-3">Original SKU</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Brand</th>
                      <th className="py-3 px-3">Trash dates</th>
                      <th className="py-3 px-4 text-right sticky right-0 bg-secondary/90 backdrop-blur-xs shadow-[-6px_0_8px_-4px_rgba(0,0,0,0.06)]">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {products.map((p) => {
                      const formattedDate = formatProductLifecycleTimestamp(p.deleted_at);
                      const retentionExpired = isProductTrashExpired(p.trash_expires_at);

                      return (
                        <tr key={p.id} className="hover:bg-secondary/20 transition-colors group">
                          {/* 1. Product Info */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-lg bg-card border border-border shrink-0 overflow-hidden flex items-center justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={p.image_url}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <span className="font-bold text-foreground block truncate" title={p.name}>
                                  {p.name}
                                </span>
                                {(p.original_product_id || p.product_id) && (
                                  <span
                                    className="text-[10px] text-foreground/80 font-mono font-semibold truncate block"
                                    title={p.original_product_id || p.product_id}
                                  >
                                    ID: {p.original_product_id || p.product_id}
                                  </span>
                                )}
                                <span className="text-[10px] text-muted-foreground font-mono truncate block" title={p.original_slug}>
                                  slug: {p.original_slug}
                                </span>
                                {p.has_conflict && (
                                  <span
                                    className="inline-flex items-center gap-1 text-[10px] text-amber-500 font-semibold mt-0.5 truncate max-w-full"
                                    title={p.conflict_reason || "Conflict detected with an active catalog product"}
                                  >
                                    <AlertTriangle size={10} className="shrink-0" /> Conflict
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 2. Original SKU */}
                          <td className="py-3 px-3 font-mono font-semibold text-foreground/80 truncate" title={p.original_sku}>
                            {p.original_sku}
                          </td>

                          {/* 3. Category */}
                          <td className="py-3 px-3 text-muted-foreground truncate" title={p.categories.map((c) => c.name).join(", ")}>
                            {p.categories.map((c) => c.name).join(", ") || "—"}
                          </td>

                          {/* 4. Brand */}
                          <td className="py-3 px-3 text-muted-foreground truncate" title={p.brand?.name || ""}>
                            {p.brand?.name || "—"}
                          </td>

                          {/* 5. Deleted Date */}
                          <td className="py-3 px-3 text-muted-foreground text-[11px]" title="Asia/Dhaka">
                            <span className="block">Deleted: {formattedDate}</span>
                            <span className="block mt-1 text-foreground/80">Permanent deletion: {formatProductLifecycleTimestamp(p.trash_expires_at)}</span>
                          </td>

                          {/* 6. Action (Sticky Right: 100% accessible without horizontal scrolling) */}
                          <td className="py-3 px-4 text-right sticky right-0 bg-card group-hover:bg-card/95 backdrop-blur-xs shadow-[-6px_0_8px_-4px_rgba(0,0,0,0.06)]">
                            {canRestore ? (
                              <button
                                type="button"
                                onClick={() => setConfirmTarget(p)}
                                disabled={restoring || retentionExpired}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-50"
                                title={retentionExpired ? "The 60-day restoration period has ended" : `Restore "${p.name}" to catalog`}
                                id={`btn-restore-product-${p.id}`}
                              >
                                <RotateCcw size={12} />
                                <span>Restore</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-muted-foreground italic font-medium px-2 py-1">
                                Read-only
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* MOBILE RESPONSIVE CARD VIEW (Visible below md) */}
              <div className="md:hidden space-y-3" data-testid="trashed-products-mobile-cards">
                {products.map((p) => {
                  const formattedDate = formatProductLifecycleTimestamp(p.deleted_at);
                  const retentionExpired = isProductTrashExpired(p.trash_expires_at);

                  return (
                    <div
                      key={p.id}
                      className="p-4 rounded-2xl border border-border bg-card shadow-2xs space-y-3"
                      data-testid={`trashed-product-card-${p.id}`}
                    >
                      {/* Top: Image + Title + SKU */}
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 rounded-xl bg-secondary border border-border shrink-0 overflow-hidden flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.image_url}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-foreground truncate" title={p.name}>
                            {p.name}
                          </h4>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            {(p.original_product_id || p.product_id) && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                                ID: {p.original_product_id || p.product_id}
                              </span>
                            )}
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-secondary text-foreground">
                              SKU: {p.original_sku}
                            </span>
                            {p.brand?.name && (
                              <span className="text-[10px] text-muted-foreground font-medium">
                                • {p.brand.name}
                              </span>
                            )}
                          </div>
                          {p.categories.length > 0 && (
                            <span className="text-[10px] text-muted-foreground block truncate mt-0.5">
                              {p.categories.map((c) => c.name).join(", ")}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Conflict Alert (if any) */}
                      {p.has_conflict && (
                        <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[11px] font-semibold flex items-start gap-1.5">
                          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                          <span>{p.conflict_reason || "Conflict detected with an active catalog product."}</span>
                        </div>
                      )}

                      {/* Bottom: Date + Direct Restore Action */}
                      <div className="flex items-center justify-between pt-2 border-t border-border/60 gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono">
                          <Calendar size={12} className="shrink-0" />
                          <span>
                            <span className="block">Deleted: {formattedDate}</span>
                            <span className="block mt-1">Permanent deletion: {formatProductLifecycleTimestamp(p.trash_expires_at)}</span>
                          </span>
                        </div>

                        {canRestore ? (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget(p)}
                            disabled={restoring || retentionExpired}
                            title={retentionExpired ? "The 60-day restoration period has ended" : "Restore product"}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-xs disabled:opacity-50"
                            id={`btn-mobile-restore-product-${p.id}`}
                          >
                            <RotateCcw size={12} />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-muted-foreground italic">Read-only</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer / Pagination */}
        {totalPages > 1 && (
          <div className="px-6 py-3 border-t border-border bg-secondary/30 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const prev = Math.max(1, page - 1);
                  setPage(prev);
                  loadTrashedProducts(search, prev);
                }}
                disabled={page <= 1}
                className="px-3 py-1 rounded-lg border border-border bg-card text-foreground disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(totalPages, page + 1);
                  setPage(next);
                  loadTrashedProducts(search, next);
                }}
                disabled={page >= totalPages}
                className="px-3 py-1 rounded-lg border border-border bg-card text-foreground disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}

        {/* Restore Confirmation Dialog Submodal */}
        {confirmTarget && (
          <div className="absolute inset-0 bg-ink/60 backdrop-blur-xs flex items-center justify-center p-4 z-20">
            <div className="bg-card border border-border rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in zoom-in-95 duration-100">
              <div className="flex items-center gap-3 text-amber-500">
                <RotateCcw size={22} />
                <h3 className="text-sm font-bold uppercase tracking-wider text-foreground">
                  Confirm Product Restoration
                </h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Are you sure you want to restore <strong>&ldquo;{confirmTarget.name}&rdquo;</strong> (SKU: <code className="font-mono font-semibold">{confirmTarget.original_sku}</code>)?
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Restoration cancels automatic deletion. Products that cannot be published are restored as drafts for review.
              </p>
              {confirmTarget.has_conflict && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-semibold flex items-start gap-2">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <span>
                    Warning: {confirmTarget.conflict_reason}. A published Product ID conflict restores the product as a draft. Unresolved SKU or slug conflicts prevent restoration.
                  </span>
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmTarget(null)}
                  disabled={restoring}
                  className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRestore}
                  disabled={restoring || isProductTrashExpired(confirmTarget.trash_expires_at)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  {restoring ? <RotateCcw size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                  <span>{restoring ? "Restoring..." : "Confirm Restore"}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

