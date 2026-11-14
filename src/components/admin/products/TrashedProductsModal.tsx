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
  has_conflict: boolean;
  conflict_reason?: string | null;
}

interface TrashedProductsModalProps {
  open: boolean;
  onClose: () => void;
  onProductRestored: (productName: string) => void;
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
    setRestoring(true);
    setRestoreError(null);

    try {
      await productService.restoreProduct(confirmTarget.id);
      const restoredName = confirmTarget.name;
      setConfirmTarget(null);
      onProductRestored(restoredName);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-xs">
      <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-card">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center">
              <Trash2 size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground font-display">
                  Deleted Products (Trash)
                </h2>
                {!canRestore && (
                  <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-md bg-secondary text-muted-foreground border border-border">
                    Read-only
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                View soft-deleted products and safely restore them to the active catalog without data loss.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-6 py-3 border-b border-border bg-secondary/30 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={handleSearchChange}
              placeholder="Search by name, SKU, or slug..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
          <div className="text-xs text-muted-foreground tabular-nums">
            Total Deleted: <strong className="text-foreground">{totalCount}</strong>
          </div>
        </div>

        {/* Restore Error Banner */}
        {restoreError && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold flex items-center justify-between gap-2">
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

        {/* Table Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <RotateCcw size={24} className="animate-spin text-amber-500" />
              <span className="text-xs font-semibold">Loading deleted products...</span>
            </div>
          ) : products.length === 0 ? (
            <div className="py-16 text-center flex flex-col items-center justify-center text-muted-foreground">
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
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-secondary/60 text-muted-foreground uppercase font-bold text-[10px] tracking-wider border-b border-border">
                  <tr>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-3">Original SKU</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Brand</th>
                    <th className="py-3 px-3">Deleted Date</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {products.map((p) => {
                    const formattedDate = p.deleted_at
                      ? new Date(p.deleted_at).toLocaleString(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })
                      : "—";

                    return (
                      <tr key={p.id} className="hover:bg-secondary/20 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-card border border-border shrink-0 overflow-hidden flex items-center justify-center">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={p.image_url}
                                alt={p.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0">
                              <span className="font-bold text-foreground block truncate max-w-[200px]" title={p.name}>
                                {p.name}
                              </span>
                              <span className="text-[10px] text-muted-foreground font-mono truncate block max-w-[200px]" title={p.original_slug}>
                                slug: {p.original_slug}
                              </span>
                              {p.has_conflict && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-amber-500 font-semibold mt-0.5" title={p.conflict_reason || ""}>
                                  <AlertTriangle size={10} /> Conflict Detected
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-foreground/80 whitespace-nowrap">
                          {p.original_sku}
                        </td>
                        <td className="py-3 px-3 text-muted-foreground">
                          {p.categories.map((c) => c.name).join(", ") || "—"}
                        </td>
                        <td className="py-3 px-3 text-muted-foreground">
                          {p.brand?.name || "—"}
                        </td>
                        <td className="py-3 px-3 text-muted-foreground text-[11px] whitespace-nowrap">
                          {formattedDate}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canRestore ? (
                            <button
                              type="button"
                              onClick={() => setConfirmTarget(p)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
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
              {confirmTarget.has_conflict && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-semibold flex items-start gap-2">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <span>
                    Warning: {confirmTarget.conflict_reason}. If the conflict cannot be resolved automatically, the restoration will be rejected safely.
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
                  disabled={restoring}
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
