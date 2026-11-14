import React from "react";
import { OrderRecord } from "@/services/order.service";
import { PackageCheck, X, CheckCircle2, AlertCircle } from "lucide-react";

export interface OrderDeliveryConfirmModalProps {
  isOpen: boolean;
  order: OrderRecord;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  isLoading?: boolean;
}

export default function OrderDeliveryConfirmModal({
  isOpen,
  order,
  onClose,
  onConfirm,
  isLoading = false,
}: OrderDeliveryConfirmModalProps) {
  if (!isOpen) return null;

  const hasUnshippedItems =
    Boolean(order.items && order.items.length > 0 && order.items.some(
      (it) => it.fulfillment_status !== "shipped" && it.fulfillment_status !== "delivered"
    )) ||
    Boolean(order.delivery_summary?.has_unshipped_items) ||
    Boolean(order.items && order.items.length === 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasUnshippedItems) return;
    await onConfirm();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150"
      id="modal-order-delivery-confirm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-delivery-title"
    >
      <div className="bg-card border border-emerald-500/30 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-border/60">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider text-sm">
            <PackageCheck size={18} />
            <span id="modal-delivery-title">Confirm Order Delivery</span>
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

        {hasUnshippedItems ? (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-400 space-y-2" id="delivery-modal-unshipped-alert">
            <div className="flex items-center gap-2 font-bold uppercase">
              <AlertCircle size={16} className="shrink-0 text-amber-500" />
              <span>Cannot Confirm Whole-Order Delivery</span>
            </div>
            <p className="leading-relaxed">
              Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually in the order items table.
            </p>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-foreground space-y-2">
            <div className="flex items-center gap-2 font-bold uppercase text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={16} className="shrink-0" />
              <span>Stage 06 Milestone Confirmation</span>
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Are you sure this order has actually been delivered to the consignee? Confirming this action will complete the order delivery stage.
            </p>
            <div className="pt-1 text-[11px] font-mono text-muted-foreground flex items-center justify-between border-t border-emerald-500/20">
              <span>Order #{order.order_number}</span>
              {order.tracking_number && <span>AWB: {order.tracking_number}</span>}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 rounded-full border border-border text-muted-foreground hover:text-foreground text-xs uppercase font-bold tracking-wider transition-colors cursor-pointer disabled:opacity-40"
            id="btn-cancel-delivery"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isLoading || hasUnshippedItems}
            className="px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs uppercase font-bold tracking-wider transition-colors flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-40"
            id="btn-confirm-delivery"
          >
            <PackageCheck size={14} />
            <span>{isLoading ? "Confirming..." : "Confirm Delivery"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
