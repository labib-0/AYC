import React, { useState } from "react";
import { OrderRecord } from "@/services/order.service";
import { RefreshCw, X, AlertCircle, CheckCircle2 } from "lucide-react";

export interface OrderReopenModalProps {
  isOpen: boolean;
  order: OrderRecord;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
  isLoading?: boolean;
}

export default function OrderReopenModal({
  isOpen,
  order,
  onClose,
  onConfirm,
  isLoading = false,
}: OrderReopenModalProps) {
  const [reason, setReason] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(reason.trim() || "Reopened by administrator");
    setReason("");
  };

  const isEligible =
    order.status === "cancelled" &&
    order.payment_status !== "refunded" &&
    Number(order.total_refunded || 0) === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
      <div className="bg-card border border-sky-500/30 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-border/60">
          <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider text-sm">
            <RefreshCw size={18} />
            <span>Reopen Cancelled Order #{order.order_number}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {!isEligible ? (
          <div className="p-3.5 rounded-2xl bg-destructive/10 border border-destructive/20 text-xs text-destructive space-y-1">
            <div className="flex items-center gap-2 font-bold uppercase">
              <AlertCircle size={15} />
              <span>Ineligible for Reopening</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              This order cannot be reopened because it has either been refunded or is not in a valid cancelled state.
            </p>
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-xs text-sky-900 dark:text-sky-200 space-y-1.5">
            <div className="flex items-center gap-2 font-bold uppercase text-sky-700 dark:text-sky-300">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>Reopen to Pending &amp; Re-reserve Stock</span>
            </div>
            <p className="leading-relaxed text-[11px] opacity-90">
              Reopening will transition this cancelled order back to <strong>Pending</strong>. The system will verify current warehouse variant inventory availability and atomically re-reserve the ordered stock allocations.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="reopen-reason-input"
              className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
            >
              Reopening Justification (Audit Log)
            </label>
            <textarea
              id="reopen-reason-input"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Consignee resolved financing terms / cancellation requested in error..."
              className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-1 focus:ring-sky-500 outline-hidden resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border/60">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 rounded-full border border-border text-muted-foreground hover:text-foreground text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading || !isEligible}
              className="px-5 py-2 rounded-full bg-sky-600 text-white font-bold uppercase text-xs tracking-wider hover:bg-sky-700 disabled:opacity-40 cursor-pointer shadow-xs transition-colors flex items-center gap-1.5"
              id="btn-confirm-order-reopen"
            >
              <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
              <span>{isLoading ? "Reopening Order..." : "Confirm Reopening"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
