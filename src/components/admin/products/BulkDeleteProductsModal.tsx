"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";

export interface BulkDeleteProductPreviewItem {
  id: string;
  name: string;
  productId?: string | null;
  sku?: string | null;
}

interface BulkDeleteProductsModalProps {
  open: boolean;
  selectedProducts: BulkDeleteProductPreviewItem[];
  selectedCount?: number;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
  errorMessage?: string | null;
}

export default function BulkDeleteProductsModal({
  open,
  selectedProducts,
  selectedCount,
  onConfirm,
  onCancel,
  loading = false,
  errorMessage = null,
}: BulkDeleteProductsModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      cancelRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onCancel();
    };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const totalCount = selectedCount ?? selectedProducts.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-delete-products-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-ink/45 backdrop-blur-[2px] animate-[fadeIn_150ms_ease]"
        onClick={() => {
          if (!loading) onCancel();
        }}
      />

      {/* Modal */}
      <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-lg p-5 sm:p-6 animate-[scaleIn_200ms_ease]">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="absolute top-4 right-4 p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-50 cursor-pointer"
          aria-label="Close"
        >
          <X size={16} />
        </button>

        <div className="flex items-start gap-3.5 sm:gap-4">
          <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/60 flex items-center justify-center shrink-0">
            <AlertTriangle size={18} className="text-red-600 dark:text-red-400" />
          </div>

          <div className="flex-1 min-w-0 pr-5">
            <h3
              id="bulk-delete-products-title"
              className="text-sm font-bold text-foreground mb-1.5"
            >
              Move selected products to Trash?
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              You are about to move{" "}
              <span className="font-bold text-foreground tabular-nums">{totalCount}</span>{" "}
              selected product{totalCount === 1 ? "" : "s"} to Trash. These products will no longer appear in the storefront or active catalog. You can restore them for 60 days before permanent deletion.
            </p>
          </div>
        </div>

        {selectedProducts.length > 0 && (
          <div className="mt-4 rounded-xl border border-border/80 bg-secondary/35 max-h-48 overflow-y-auto divide-y divide-border/60">
            {selectedProducts.map((item) => (
              <div
                key={item.id}
                className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <span className="font-semibold text-foreground truncate min-w-0">
                  {item.name}
                </span>
                <span className="font-mono text-[11px] font-semibold text-muted-foreground shrink-0">
                  {item.productId
                    ? `ID: ${item.productId}`
                    : item.sku
                    ? `SKU: ${item.sku}`
                    : `#${item.id}`}
                </span>
              </div>
            ))}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-400 flex items-start gap-2"
          >
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 mt-5 pt-4 border-t border-border/60">
          <button
            ref={cancelRef}
            type="button"
            id="btn-bulk-delete-cancel"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground hover:bg-secondary border border-border transition-colors disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            id="btn-bulk-delete-confirm"
            data-testid="btn-bulk-delete-confirm"
            onClick={onConfirm}
            disabled={loading || totalCount === 0}
            className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center gap-2 cursor-pointer shadow-xs"
          >
            {loading ? (
              <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Trash2 size={13} />
            )}
            Move to Trash
          </button>
        </div>
      </div>

      <style jsx>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes scaleIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </div>
  );
}

