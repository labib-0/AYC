import React, { useState } from "react";
import { OrderRecord } from "@/services/order.service";
import { PackageCheck, X, CheckCircle2, Store } from "lucide-react";

export interface OrderPosHandoverModalProps {
  isOpen: boolean;
  order: OrderRecord;
  onClose: () => void;
  onConfirm: (note?: string) => Promise<void>;
  isLoading?: boolean;
}

export default function OrderPosHandoverModal({
  isOpen,
  order,
  onClose,
  onConfirm,
  isLoading = false,
}: OrderPosHandoverModalProps) {
  const [note, setNote] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(note.trim() || undefined);
  };

  const customerName = order.shipping_name || order.user?.name || "Walk-in Customer";
  const itemCount = order.items?.reduce((sum, item) => sum + (item.quantity || 1), 0) ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150"
      id="modal-order-pos-handover"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-pos-handover-title"
    >
      <div className="bg-card border border-emerald-500/30 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-border/60">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider text-sm">
            <PackageCheck size={18} />
            <span id="modal-pos-handover-title">Confirm In-Store POS Handover</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-40"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-foreground space-y-2">
            <div className="flex items-center gap-2 font-bold uppercase text-emerald-600 dark:text-emerald-400">
              <Store size={16} className="shrink-0" />
              <span>In-Store Counter Handover</span>
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Confirm that the goods have been physically transferred to the customer at the store counter.
            </p>
            <div className="pt-2 text-[11px] font-mono text-muted-foreground space-y-1 border-t border-emerald-500/20">
              <div className="flex justify-between">
                <span>Order:</span>
                <span className="font-bold text-foreground">#{order.order_number}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer:</span>
                <span className="font-bold text-foreground">{customerName}</span>
              </div>
              {itemCount > 0 && (
                <div className="flex justify-between">
                  <span>Total Items:</span>
                  <span className="font-bold text-foreground">{itemCount} pcs</span>
                </div>
              )}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-[11px] text-sky-800 dark:text-sky-300 leading-relaxed">
            <div className="flex items-center gap-1.5 font-bold mb-0.5">
              <CheckCircle2 size={13} className="shrink-0" />
              <span>Inventory &amp; Payment Invariant Protected</span>
            </div>
            Warehouse stock was already decremented upon POS checkout and will not be deducted again.
            Payment status remains preserved.
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="input-pos-handover-note"
              className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block"
            >
              Handover Note (Optional)
            </label>
            <textarea
              id="input-pos-handover-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Package inspected and handed to customer at register counter..."
              rows={2}
              maxLength={500}
              className="w-full p-3 rounded-2xl border border-border bg-background text-xs placeholder:text-muted-foreground/60 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/50 resize-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              id="btn-confirm-pos-handover"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50 flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <PackageCheck size={14} />
              <span>{isLoading ? "Recording Handover..." : "Confirm Handover"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
