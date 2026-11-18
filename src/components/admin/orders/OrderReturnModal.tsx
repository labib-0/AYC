import React, { useState } from "react";
import { OrderRecord } from "@/services/order.service";
import { RotateCcw, X, AlertTriangle, CheckSquare } from "lucide-react";

export interface OrderReturnModalProps {
  isOpen: boolean;
  order: OrderRecord;
  onClose: () => void;
  onConfirm: (
    reason: string,
    confirmPhysicalReceipt: boolean,
    disposition?: "restock_sellable" | "quarantine_damaged" | "inspection_pending"
  ) => Promise<void>;
  isLoading?: boolean;
}

export default function OrderReturnModal({
  isOpen,
  order,
  onClose,
  onConfirm,
  isLoading = false,
}: OrderReturnModalProps) {
  const [reason, setReason] = useState("");
  const [confirmPhysicalReceipt, setConfirmPhysicalReceipt] = useState(false);
  const [disposition, setDisposition] = useState<"restock_sellable" | "quarantine_damaged" | "inspection_pending">("restock_sellable");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    if (!confirmPhysicalReceipt) return;

    await onConfirm(reason.trim(), confirmPhysicalReceipt, disposition);
    setReason("");
    setConfirmPhysicalReceipt(false);
    setDisposition("restock_sellable");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
      <div className="bg-card border border-purple-500/30 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-border/60">
          <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 font-bold uppercase tracking-wider text-sm">
            <RotateCcw size={18} />
            <span>Mark Order #{order.order_number} as Returned</span>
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

        <div className="p-3.5 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-xs text-purple-900 dark:text-purple-200 space-y-1.5">
          <div className="flex items-center gap-2 font-bold uppercase text-purple-700 dark:text-purple-300">
            <AlertTriangle size={15} className="shrink-0" />
            <span>Post-Delivery Warehouse Return</span>
          </div>
          <p className="leading-relaxed text-[11px] opacity-90">
            This order is currently <strong>DELIVERED</strong>. Marking it as returned will update its lifecycle status to <strong>RETURNED</strong> (preserving its full delivery and fulfillment history), log an authoritative return event, and restore product quantities back into warehouse inventory.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="return-reason-input"
              className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
            >
              Return Reason &amp; Inspection Findings <span className="text-destructive">*</span>
            </label>
            <textarea
              id="return-reason-input"
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Detail the consignee return claim, shipment condition, and reason for return..."
              className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-1 focus:ring-purple-500 outline-hidden resize-none"
            />
          </div>

          {/* Inventory Disposition Selection */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono">
              Inventory Disposition
            </label>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-secondary/30 border border-border/60 cursor-pointer hover:bg-secondary/50 text-xs">
                <input
                  type="radio"
                  name="inventory_disposition"
                  value="restock_sellable"
                  checked={disposition === "restock_sellable"}
                  onChange={() => setDisposition("restock_sellable")}
                  className="text-purple-600 focus:ring-purple-500 cursor-pointer"
                />
                <div>
                  <span className="font-bold text-foreground">Restock to Sellable Inventory</span>
                  <p className="text-[10px] text-muted-foreground">Goods inspected, intact &amp; approved for resale.</p>
                </div>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-secondary/30 border border-border/60 cursor-pointer hover:bg-secondary/50 text-xs">
                <input
                  type="radio"
                  name="inventory_disposition"
                  value="quarantine_damaged"
                  checked={disposition === "quarantine_damaged"}
                  onChange={() => setDisposition("quarantine_damaged")}
                  className="text-purple-600 focus:ring-purple-500 cursor-pointer"
                />
                <div>
                  <span className="font-bold text-destructive">Damaged / Defective (Quarantine)</span>
                  <p className="text-[10px] text-muted-foreground">Goods defective or damaged. Do NOT add to sellable stock.</p>
                </div>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-secondary/30 border border-border/60 cursor-pointer hover:bg-secondary/50 text-xs">
                <input
                  type="radio"
                  name="inventory_disposition"
                  value="inspection_pending"
                  checked={disposition === "inspection_pending"}
                  onChange={() => setDisposition("inspection_pending")}
                  className="text-purple-600 focus:ring-purple-500 cursor-pointer"
                />
                <div>
                  <span className="font-bold text-amber-500">Hold in Quarantine (Inspection Pending)</span>
                  <p className="text-[10px] text-muted-foreground">Physical items quarantined pending QC. Do NOT add to sellable stock.</p>
                </div>
              </label>
            </div>
          </div>

          {/* Physical Receipt Confirmation Checkbox */}
          <div className="p-3.5 rounded-xl border border-purple-500/30 bg-purple-500/5 text-xs text-foreground space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer font-medium select-none">
              <input
                type="checkbox"
                id="chk-confirm-return-receipt"
                checked={confirmPhysicalReceipt}
                onChange={(e) => setConfirmPhysicalReceipt(e.target.checked)}
                className="mt-0.5 rounded border-purple-500 text-purple-600 focus:ring-purple-500 cursor-pointer"
                required
              />
              <span className="text-[11px] leading-snug">
                <strong className="block text-purple-700 dark:text-purple-300 uppercase tracking-tight pb-0.5 font-bold">
                  Physical Warehouse Receipt Certification
                </strong>
                I certify that the returned export merchandise has arrived at our warehouse, passed physical inspection, and is confirmed for stock restocking.
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border/60">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 rounded-full border border-border text-muted-foreground hover:text-foreground text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="submit"
              disabled={isLoading || !reason.trim() || !confirmPhysicalReceipt}
              className="px-5 py-2 rounded-full bg-purple-600 text-white font-bold uppercase text-xs tracking-wider hover:bg-purple-700 disabled:opacity-40 cursor-pointer shadow-xs transition-colors flex items-center gap-1.5"
              id="btn-confirm-order-return"
            >
              <RotateCcw size={14} className={isLoading ? "animate-spin" : ""} />
              <span>{isLoading ? "Processing Return..." : "Confirm Return & Restock"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
