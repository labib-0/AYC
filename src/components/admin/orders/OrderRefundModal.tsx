import React, { useState } from "react";
import { OrderRecord } from "@/services/order.service";
import { DollarSign, X, AlertTriangle, Upload, FileText, CheckCircle2 } from "lucide-react";

export interface OrderRefundModalProps {
  isOpen: boolean;
  order: OrderRecord;
  onClose: () => void;
  onConfirm: (data: {
    amount: number;
    refund_method: string;
    transaction_id?: string;
    refund_date?: string;
    reason: string;
    status?: string;
    admin_notes?: string;
    customer_notes?: string;
    proof?: File;
  }) => Promise<void>;
  isLoading?: boolean;
}

export default function OrderRefundModal({
  isOpen,
  order,
  onClose,
  onConfirm,
  isLoading = false,
}: OrderRefundModalProps) {
  const totalAmount = Number(order.total_amount || 0);
  const paidAmount = Number(order.paid_amount || (order.payment_status === "paid" ? totalAmount : 0));
  const totalRefunded = Number(order.total_refunded || 0);
  const maxRefundable = order.remaining_refundable !== undefined
    ? Number(order.remaining_refundable)
    : Math.max(0, (paidAmount > 0 ? paidAmount : totalAmount) - totalRefunded);

  const [amount, setAmount] = useState<string>(maxRefundable > 0 ? maxRefundable.toFixed(2) : "0.00");
  const [refundMethod, setRefundMethod] = useState<string>("bank_transfer");
  const [transactionId, setTransactionId] = useState<string>("");
  const [refundDate, setRefundDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState<string>("");
  const [status, setStatus] = useState<string>("completed");
  const [customerNotes, setCustomerNotes] = useState<string>("");
  const [adminNotes, setAdminNotes] = useState<string>("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleQuickAmount = (type: "full" | "half") => {
    if (type === "full") {
      setAmount(maxRefundable.toFixed(2));
    } else {
      setAmount((maxRefundable / 2).toFixed(2));
    }
    setValidationError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setValidationError("Please enter a valid refund amount greater than 0.");
      return;
    }

    if (parsedAmount > maxRefundable + 0.001) {
      setValidationError(`Refund amount ($${parsedAmount.toFixed(2)}) cannot exceed remaining refundable limit ($${maxRefundable.toFixed(2)}).`);
      return;
    }

    if (!reason.trim()) {
      setValidationError("Refund reason is mandatory for financial audit compliance.");
      return;
    }

    await onConfirm({
      amount: parsedAmount,
      refund_method: refundMethod,
      transaction_id: transactionId.trim() || undefined,
      refund_date: refundDate || undefined,
      reason: reason.trim(),
      status,
      customer_notes: customerNotes.trim() || undefined,
      admin_notes: adminNotes.trim() || undefined,
      proof: proofFile || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs">
      <div className="bg-card border border-border rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border/60">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <DollarSign size={18} />
            </div>
            <div>
              <h2 className="font-bold text-sm uppercase text-foreground">
                Issue / Record Refund
              </h2>
              <p className="text-[11px] text-muted-foreground font-mono">
                Order #{order.order_number} · {order.currency || "USD"}
              </p>
            </div>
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Balance Breakdown Cards */}
          <div className="grid grid-cols-3 gap-2.5 p-3 rounded-2xl bg-secondary/30 border border-border/50 text-center">
            <div>
              <span className="text-[10px] uppercase font-bold text-muted-foreground block">Grand Total</span>
              <span className="font-mono font-bold text-foreground text-xs sm:text-sm">
                ${totalAmount.toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-muted-foreground block">Total Refunded</span>
              <span className="font-mono font-bold text-purple-600 dark:text-purple-400 text-xs sm:text-sm">
                ${totalRefunded.toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-muted-foreground block">Remaining Limit</span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm">
                ${maxRefundable.toFixed(2)}
              </span>
            </div>
          </div>

          {maxRefundable <= 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 flex items-center gap-2 text-xs">
              <AlertTriangle size={15} className="shrink-0" />
              <span>This order has reached its maximum refundable limit.</span>
            </div>
          )}

          {/* Amount and Quick Presets */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="input-refund-amount" className="font-bold uppercase tracking-wider text-muted-foreground">
                Refund Amount (USD) <span className="text-destructive">*</span>
              </label>
              {maxRefundable > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickAmount("full")}
                    className="px-2 py-0.5 rounded-md bg-secondary text-[10px] font-bold text-foreground hover:bg-secondary/80 cursor-pointer"
                  >
                    Full Remaining (${maxRefundable.toFixed(2)})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAmount("half")}
                    className="px-2 py-0.5 rounded-md bg-secondary text-[10px] font-bold text-foreground hover:bg-secondary/80 cursor-pointer"
                  >
                    50%
                  </button>
                </div>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-muted-foreground">$</span>
              <input
                id="input-refund-amount"
                type="number"
                step="0.01"
                min="0.01"
                max={maxRefundable}
                required
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setValidationError(null);
                }}
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-border bg-background text-foreground font-mono font-bold text-sm outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>
          </div>

          {/* Method and Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                Refund Method <span className="text-destructive">*</span>
              </label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs outline-none focus:ring-1 focus:ring-purple-500 cursor-pointer"
              >
                <option value="bank_transfer">Direct Bank Wire / TT</option>
                <option value="credit_card">Card Gateway Reverse (Stripe)</option>
                <option value="mobile_banking">Mobile Banking (bKash / Nagad)</option>
                <option value="cash">Cash in Hand</option>
                <option value="store_credit">Store Credit Balance</option>
                <option value="other">Other Settlement</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                Execution Status <span className="text-destructive">*</span>
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs outline-none focus:ring-1 focus:ring-purple-500 cursor-pointer"
              >
                <option value="completed">Completed (Funds Dispatched)</option>
                <option value="manual_recorded">Manual Record (Bank / Wire Executed)</option>
                <option value="pending">Pending Settlement</option>
              </select>
            </div>
          </div>

          {/* Transaction Ref and Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                Transaction / Wire Ref
              </label>
              <input
                type="text"
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
                placeholder="e.g. REF-WIRE-882310"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                Refund Date
              </label>
              <input
                type="date"
                value={refundDate}
                onChange={(e) => setRefundDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>
          </div>

          {/* Reason */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Refund Reason (Mandatory Audit Log) <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setValidationError(null);
              }}
              placeholder="e.g. Consignee returned damaged items / post-delivery return settlement"
              className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs outline-none focus:ring-1 focus:ring-purple-500"
            />
          </div>

          {/* Customer Facing Note */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Customer-Facing Refund Note (Optional)
            </label>
            <textarea
              rows={2}
              value={customerNotes}
              onChange={(e) => setCustomerNotes(e.target.value)}
              placeholder="Message shown to customer in their order portal (e.g. Bank transfer credited within 3-5 business days)..."
              className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs outline-none focus:ring-1 focus:ring-purple-500 resize-none"
            />
          </div>

          {/* Private Admin Notes */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Private Admin Internal Notes — <span className="font-normal text-muted-foreground">(Confidential, never shown to customer)</span>
            </label>
            <textarea
              rows={2}
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="Internal banking reference, accounting codes, or approval details..."
              className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs outline-none focus:ring-1 focus:ring-purple-500 resize-none"
            />
          </div>

          {/* Proof Upload */}
          <div className="space-y-1.5 p-3 rounded-2xl bg-secondary/20 border border-border/60">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Private Refund Proof Document — <span className="font-normal text-muted-foreground">(PDF, JPG, PNG, WebP up to 10MB)</span>
            </label>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                if (file && file.size > 10 * 1024 * 1024) {
                  setValidationError("Refund proof file size exceeds 10MB limit.");
                  return;
                }
                setProofFile(file);
                setValidationError(null);
              }}
              className="w-full text-xs text-muted-foreground file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border file:border-border file:bg-card file:text-[11px] file:font-semibold file:text-foreground hover:file:bg-secondary cursor-pointer"
            />
            {proofFile && (
              <p className="text-[11px] text-purple-600 dark:text-purple-400 font-mono flex items-center gap-1.5 pt-0.5">
                <FileText size={13} />
                <span>Selected: {proofFile.name} ({(proofFile.size / 1024).toFixed(0)} KB)</span>
              </p>
            )}
            <p className="text-[10px] text-muted-foreground opacity-80">
              Files are stored securely on a private disk and delivered only to authorized administrators with anti-caching security headers.
            </p>
          </div>

          {validationError && (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-1.5">
              <AlertTriangle size={14} className="shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/60">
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
              disabled={isLoading || maxRefundable <= 0}
              className="px-5 py-2 rounded-full bg-purple-600 text-white font-bold uppercase text-xs tracking-wider hover:bg-purple-700 disabled:opacity-40 cursor-pointer shadow-xs transition-colors flex items-center gap-1.5"
              id="btn-confirm-record-refund"
            >
              <DollarSign size={14} />
              <span>{isLoading ? "Recording Refund..." : `Record $${Number(amount || 0).toFixed(2)} Refund`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
