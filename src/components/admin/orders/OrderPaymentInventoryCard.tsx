import React, { useRef, useState } from "react";
import { OrderRecord, PaymentRecord } from "@/services/order.service";
import PaymentStatusBadge from "./PaymentStatusBadge";
import {
  Building2,
  CheckCircle2,
  AlertTriangle,
  FileCheck,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  X,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Check,
  Calendar,
  Upload,
  Loader2,
} from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { adminOrderService } from "@/services/admin";

export interface PaymentProofStateResolution {
  state: "awaiting_review" | "approved" | "rejected" | "no_pending_proof";
  latestPayment: PaymentRecord | null;
  latestSubmittedPayment: PaymentRecord | null;
  latestVerifiedPayment: PaymentRecord | null;
  verifiedPaymentsTotal: number;
  remainingCollectibleBalance: number;
}

export function getPaymentSortKey(p: PaymentRecord): number {
  const dateStr = p.submitted_at || p.created_at || p.confirmed_at || "";
  const time = dateStr ? new Date(dateStr).getTime() : 0;
  const numId = Number(p.id) || 0;
  return time > 0 ? time * 1000000 + numId : numId;
}

export function resolveOrderPaymentState(order: OrderRecord): PaymentProofStateResolution {
  const paymentsList = Array.isArray(order.payments) ? [...order.payments] : [];
  paymentsList.sort((a, b) => getPaymentSortKey(b) - getPaymentSortKey(a));

  const latestPayment = paymentsList[0] || null;

  const verifiedStatuses = ["confirmed", "succeeded", "paid", "settled"];
  const verifiedPayments = paymentsList.filter((p) =>
    verifiedStatuses.includes(String(p.status).toLowerCase())
  );

  const seenTxn = new Set<string>();
  let verifiedSum = 0;
  for (const vp of verifiedPayments) {
    const key = vp.transaction_id ? String(vp.transaction_id).trim() : `id_${vp.id}`;
    if (!seenTxn.has(key)) {
      seenTxn.add(key);
      verifiedSum += Number(vp.amount || 0);
    }
  }

  const collectibleTotal = Number(
    order.payment_details?.customer_collectible_total ??
    (order.total_amount || 0)
  );

  const rawPaid = order.paid_amount !== undefined && order.paid_amount !== null ? Number(order.paid_amount) : NaN;
  const isPaid = String(order.payment_status).toLowerCase() === "paid";

  const authoritativePaid = paymentsList.length > 0
    ? verifiedSum
    : !isNaN(rawPaid) && rawPaid > 0
    ? rawPaid
    : isPaid
    ? collectibleTotal
    : 0;

  const remainingBalance = isPaid && authoritativePaid >= collectibleTotal
    ? 0
    : Math.max(0, Math.round((collectibleTotal - authoritativePaid) * 100) / 100);

  const latestSubmitted = paymentsList.find((p) => String(p.status).toLowerCase() === "submitted") || null;
  const latestVerified = verifiedPayments[0] || null;

  // State resolution
  let state: "awaiting_review" | "approved" | "rejected" | "no_pending_proof";

  // Strict Rule: If the latest actual payment in the ledger is 'submitted', it takes precedence!
  if (latestPayment && String(latestPayment.status).toLowerCase() === "submitted") {
    state = "awaiting_review";
  } else if (latestPayment && verifiedStatuses.includes(String(latestPayment.status).toLowerCase())) {
    state = "approved";
  } else if (latestPayment && ["failed", "rejected"].includes(String(latestPayment.status).toLowerCase())) {
    state = "rejected";
  } else {
    // Check order-level snapshot fallback (when no payments in ledger or pending)
    const hasProofSnapshot = Boolean(
      order.payment_proof_url ||
      order.payment_details?.receipt_url ||
      order.payment_details?.payment_details
    );

    if (order.payment_details?.proof_status === "approved" || (isPaid && hasProofSnapshot)) {
      state = "approved";
    } else if (order.payment_details?.proof_status === "rejected") {
      state = "rejected";
    } else if (hasProofSnapshot || order.payment_status === "payment_submitted") {
      state = "awaiting_review";
    } else {
      state = "no_pending_proof";
    }
  }

  return {
    state,
    latestPayment,
    latestSubmittedPayment: latestSubmitted,
    latestVerifiedPayment: latestVerified,
    verifiedPaymentsTotal: authoritativePaid,
    remainingCollectibleBalance: remainingBalance,
  };
}

export interface PaymentVerificationDetails {
  payment_method?: string;
  transaction_id?: string;
  payer_name?: string;
  bank_name?: string;
  account_number?: string;
  payment_amount?: number;
  shipping_fee?: number;
  payment_date?: string;
  note?: string;
  receipt?: File;
}

export interface OrderPaymentInventoryCardProps {
  order: OrderRecord;
  onApprove: (details: PaymentVerificationDetails) => Promise<void>;
  onReject: (note: string) => Promise<void>;
  onReceiptUpdated?: (updatedOrder: OrderRecord) => void;
  isLoading?: boolean;
}

export default function OrderPaymentInventoryCard({
  order,
  onApprove,
  onReject,
  onReceiptUpdated,
  isLoading = false,
}: OrderPaymentInventoryCardProps) {
  const { can, isSuperAdmin } = useAdminAuth();
  const canVerifyPayment = isSuperAdmin || can("payment.receipt.verify");
  const canRejectPayment = isSuperAdmin || can("payment.receipt.reject");

  // Approval Form State
  const [showApprovalForm, setShowApprovalForm] = useState(false);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  // Admin receipt file upload (for WhatsApp / manual direct-payment approval)
  const [adminReceiptFile, setAdminReceiptFile] = useState<File | null>(null);
  const adminReceiptInputRef = useRef<HTMLInputElement>(null);

  // Lightbox Modal State
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);

  const handleZoomIn = () => setZoomLevel((prev) => Math.min(prev + 0.25, 3));
  const handleZoomOut = () => setZoomLevel((prev) => Math.max(prev - 0.25, 0.5));
  const handleZoomReset = () => setZoomLevel(1);

  // Receipt Replacement / Update Modal State
  const [showReplaceReceiptModal, setShowReplaceReceiptModal] = useState(false);
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [replacementTxnId, setReplacementTxnId] = useState("");
  const [replacementBank, setReplacementBank] = useState("");
  const [replacementNotes, setReplacementNotes] = useState("");
  const [isUploadingReplacement, setIsUploadingReplacement] = useState(false);
  const [replacementError, setReplacementError] = useState<string | null>(null);
  const [replacementSuccess, setReplacementSuccess] = useState<string | null>(null);
  const replacementInputRef = useRef<HTMLInputElement>(null);

  const handleReplacementFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setReplacementFile(null);
      return;
    }
    const MAX_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setReplacementError("File exceeds 10MB limit. Please upload a smaller image or PDF.");
      e.target.value = "";
      setReplacementFile(null);
      return;
    }
    const validMimes = ["image/jpeg", "image/png", "image/webp", "image/jpg", "application/pdf"];
    const extMatch = file.name.match(/\.(jpg|jpeg|png|webp|pdf)$/i);
    if (!validMimes.includes(file.type.toLowerCase()) && !extMatch) {
      setReplacementError("Invalid file type. Allowed formats: JPG, PNG, WebP, PDF.");
      e.target.value = "";
      setReplacementFile(null);
      return;
    }
    setReplacementError(null);
    setReplacementFile(file);
  };

  const handleReplaceReceiptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasExisting = Boolean(order.payment_proof_url || order.payment_details?.payment_details);
    if (!replacementFile && !replacementTxnId.trim() && !replacementNotes.trim() && !hasExisting) {
      setReplacementError("Please select a receipt file or provide transaction details.");
      return;
    }

    setIsUploadingReplacement(true);
    setReplacementError(null);
    setReplacementSuccess(null);

    try {
      const updated = await adminOrderService.updatePaymentReceipt(order.id, replacementFile, {
        payment_method: paymentMethod,
        transaction_id: replacementTxnId.trim() || undefined,
        bank_name: replacementBank.trim() || undefined,
        note: replacementNotes.trim() || undefined,
      });

      setReplacementSuccess("Payment receipt updated successfully!");
      setReplacementFile(null);
      setTimeout(() => {
        setShowReplaceReceiptModal(false);
        setReplacementSuccess(null);
      }, 1200);

      if (onReceiptUpdated) {
        onReceiptUpdated(updated);
      }
    } catch (err: any) {
      console.error("Receipt replacement error:", err);
      setReplacementError(err.message || "Failed to update payment receipt.");
    } finally {
      setIsUploadingReplacement(false);
    }
  };

  const resolvedPayment = resolveOrderPaymentState(order);

  const isTerminal = ["cancelled", "refunded"].includes(order.status);
  const isUnderReview = resolvedPayment.state === "awaiting_review" && !isTerminal;
  const isProofApproved = resolvedPayment.state === "approved";
  const isProofRejected = resolvedPayment.state === "rejected";

  const totalAmount = Number(
    order.payment_details?.customer_collectible_total ??
    (order.total_amount || 0)
  );

  const isPaid = order.payment_status === "paid" && resolvedPayment.state !== "awaiting_review";
  const paidAmount = resolvedPayment.verifiedPaymentsTotal;
  const balanceDue = resolvedPayment.remainingCollectibleBalance;

  const latestPayment = resolvedPayment.latestPayment;
  const receiptUrl =
    (resolvedPayment.state === "awaiting_review" ? resolvedPayment.latestSubmittedPayment?.receipt_url : null) ||
    latestPayment?.receipt_url ||
    order.payment_proof_url ||
    order.payment_details?.receipt_url;

  // Form Fields Prefill
  const [paymentMethod, setPaymentMethod] = useState(
    (isUnderReview ? latestPayment?.payment_method : null) ||
    order.payment_method ||
    "bank_transfer"
  );
  const [transactionId, setTransactionId] = useState(
    (isUnderReview ? latestPayment?.transaction_id : null) ||
    order.payment_details?.transaction_id ||
    ""
  );
  const [payerName, setPayerName] = useState(
    (isUnderReview ? latestPayment?.payer_name : null) ||
    order.payment_details?.payer_name ||
    order.shipping_name ||
    order.user?.name ||
    ""
  );
  const [bankName, setBankName] = useState(
    (isUnderReview ? latestPayment?.bank_name : null) ||
    order.payment_details?.bank_name ||
    "Pubali Bank Limited"
  );
  const [accountNumber, setAccountNumber] = useState(
    (isUnderReview ? latestPayment?.account_number : null) ||
    order.payment_details?.account_number ||
    "0123456789"
  );
  const [paymentAmount, setPaymentAmount] = useState<number | string>(
    (isUnderReview && latestPayment?.amount !== undefined ? latestPayment.amount : null) ??
    (balanceDue > 0 ? balanceDue : totalAmount)
  );
  const [paymentDate, setPaymentDate] = useState(
    (isUnderReview && latestPayment?.payment_date ? latestPayment.payment_date : null) ||
    order.payment_details?.payment_date ||
    new Date().toISOString().split("T")[0]
  );
  const [note, setNote] = useState(
    order.payment_details?.notes || "Payment verified and order confirmed by accounts team."
  );
  const [shippingFee, setShippingFee] = useState<number | string>(
    order.shipping_cost !== undefined && order.shipping_cost !== null
      ? Number(order.shipping_cost)
      : 0
  );
  const [shippingFeeError, setShippingFeeError] = useState<string | null>(null);

  // Authoritative Inventory Inspection
  const isDecremented =
    Boolean(order.payment_details?.inventory_decremented) ||
    (isPaid && ["processing", "confirmed", "shipped", "delivered"].includes(order.status));

  const stockItems = (order.items || []).map((item) => {
    const ordered = Number(item.quantity || 0);
    const available = item.current_stock !== undefined ? Number(item.current_stock) : null;
    const isConflict = available !== null && available < ordered;
    const shortfall = isConflict ? ordered - (available || 0) : 0;
    return {
      ...item,
      ordered,
      available,
      isConflict,
      shortfall,
    };
  });

  const hasStockConflict = !isDecremented && stockItems.some((i) => i.isConflict);

  const handleApproveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const feeStr = String(shippingFee).trim();
    if (feeStr !== "" && !/^\d+(\.\d{1,2})?$/.test(feeStr)) {
      setShippingFeeError("Shipping fee must be a valid, non-negative number with at most 2 decimal places.");
      return;
    }
    const feeNum = feeStr === "" ? 0 : Number(feeStr);
    if (isNaN(feeNum) || feeNum < 0 || !isFinite(feeNum)) {
      setShippingFeeError("Shipping fee must be a valid, non-negative number.");
      return;
    }
    setShippingFeeError(null);

    await onApprove({
      payment_method: paymentMethod,
      transaction_id: transactionId.trim(),
      payer_name: payerName.trim(),
      bank_name: bankName.trim(),
      account_number: accountNumber.trim(),
      payment_amount: Number(paymentAmount),
      shipping_fee: Number(feeNum.toFixed(2)),
      payment_date: paymentDate,
      note: note.trim(),
      receipt: adminReceiptFile ?? undefined,
    });
    setShowApprovalForm(false);
    setAdminReceiptFile(null);
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectReason.trim()) return;
    await onReject(rejectReason.trim());
    setShowRejectBox(false);
  };

  const methodFormatted =
    order.payment_method === "pos_cash"
      ? "Cash in Hand (POS)"
      : order.payment_method === "mobile_banking"
      ? "Mobile Banking (bKash / Nagad)"
      : order.payment_method === "bank_transfer"
      ? "Direct Bank Wire (TT)"
      : order.payment_method === "net_30"
      ? "Net 30 Commercial Credit"
      : order.payment_method === "stripe" || order.payment_method === "card"
      ? "Credit / Debit Card (Online)"
      : order.payment_method
      ? order.payment_method.replace(/_/g, " ").toUpperCase()
      : "Not Specified";

  return (
    <div
      className="bg-card border border-border/70 rounded-3xl p-6 shadow-xs space-y-6"
      id="admin-payment-inventory-section"
    >
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
              Payment Details &amp; Inventory Gate
            </h2>
            <p className="text-xs text-muted-foreground">
              Verification audit trail, receipt proof inspection, and warehouse stock allocation.
            </p>
          </div>
        </div>
        <PaymentStatusBadge status={order.payment_status} size="md" />
      </div>

      {/* 2. Compact Financial & Transaction Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-secondary/30 border border-border/60 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
            Payment Method
          </span>
          <span className="font-bold text-foreground text-xs block truncate">
            {methodFormatted}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-secondary/30 border border-border/60 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
            Reference / Trx ID
          </span>
          <span className="font-mono font-bold text-foreground text-xs block truncate">
            {order.payment_details?.transaction_id ||
              (order.payment_details as Record<string, unknown> | null | undefined)?.reference as string ||
              (isPaid ? "TRX-VERIFIED" : "Pending")}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-secondary/30 border border-border/60 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
            Paid Amount
          </span>
          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs block">
            ${paidAmount.toFixed(2)}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-secondary/30 border border-border/60 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
            Balance Due
          </span>
          <span
            className={`font-mono font-bold text-xs block ${
              balanceDue > 0 ? "text-amber-600 dark:text-amber-400" : "text-foreground"
            }`}
          >
            ${balanceDue.toFixed(2)}
          </span>
        </div>
      </div>

      {/* 3. Submitted Proof & Verification Result */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
            <FileCheck size={15} className="text-primary" />
            <span>Customer Proof &amp; Verification Status</span>
          </span>
          {isUnderReview ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 dark:text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-full border border-sky-500/20">
              <Clock size={12} />
              <span>Action Required</span>
            </span>
          ) : isPaid ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
              <Check size={12} />
              <span>Verified &amp; Paid</span>
            </span>
          ) : isProofApproved ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
              <Check size={12} />
              <span>Proof Approved</span>
            </span>
          ) : isProofRejected ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-destructive bg-destructive/10 px-2 py-0.5 rounded-full border border-destructive/20">
              <AlertTriangle size={12} />
              <span>Proof Rejected</span>
            </span>
          ) : null}
        </div>

        {/* State B: Proof Uploaded, Awaiting Admin Approval (Rendered FIRST so subsequent payments are immediately visible) */}
        {isUnderReview ? (
          <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-xs space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-bold uppercase text-sky-600 dark:text-sky-400">
                  <Clock size={16} />
                  <span>Customer Uploaded Payment Receipt — Action Required</span>
                </div>
                <p className="text-muted-foreground leading-relaxed text-[11px]">
                  {paidAmount > 0 ? (
                    <>
                      Customer submitted receipt proof for a subsequent payment. Previously verified paid:{" "}
                      <strong className="text-foreground">${paidAmount.toFixed(2)}</strong>.
                      Remaining collectible balance:{" "}
                      <strong className="text-foreground">${balanceDue.toFixed(2)}</strong>.
                      Review the attached receipt against bank transactions.
                    </>
                  ) : (
                    "The customer submitted proof of bank transfer. Review the attached document against bank accounts and confirm order to decrement warehouse stock."
                  )}
                </p>
              </div>

              {receiptUrl && (
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-card border border-border text-foreground hover:bg-secondary font-bold text-xs flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer shadow-xs"
                  id="btn-view-proof-lightbox"
                >
                  <ZoomIn size={13} className="text-primary" />
                  <span>Inspect Receipt</span>
                </button>
              )}
            </div>

            {/* Quick Action Buttons for Payment Proof */}
            {canVerifyPayment && !showApprovalForm && !showRejectBox && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-sky-500/20">
                <button
                  type="button"
                  onClick={() => setShowApprovalForm(true)}
                  disabled={isLoading || hasStockConflict}
                  className="w-full sm:w-auto h-9 px-4 rounded-xl bg-primary text-primary-foreground font-bold uppercase tracking-wider text-xs hover:opacity-90 disabled:opacity-50 transition-opacity inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                  id="btn-open-payment-approval-form"
                >
                  <CheckCircle2 size={14} />
                  <span>Approve &amp; Confirm Order</span>
                </button>

                {canRejectPayment && (
                  <button
                    type="button"
                    onClick={() => setShowRejectBox(true)}
                    disabled={isLoading}
                    className="w-full sm:w-auto h-9 px-4 rounded-xl border border-destructive/30 text-destructive hover:bg-destructive/10 font-bold uppercase tracking-wider text-xs transition-colors inline-flex items-center justify-center cursor-pointer"
                    id="btn-open-reject-proof"
                  >
                    Reject Receipt
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => { setShowReplaceReceiptModal(true); setReplacementError(null); }}
                  disabled={isLoading}
                  className="w-full sm:w-auto h-9 px-4 rounded-xl border border-border text-foreground hover:bg-secondary font-bold uppercase tracking-wider text-xs transition-colors inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                  id="btn-admin-replace-receipt"
                >
                  <Upload size={13} className="text-primary" />
                  <span>Replace / Update Receipt</span>
                </button>
              </div>
            )}

            {/* Inline Approval Form */}
            {showApprovalForm && (
              <form
                onSubmit={handleApproveSubmit}
                className="p-4 rounded-2xl bg-card border border-border/80 space-y-3 pt-3 mt-2"
                id="form-approve-payment"
              >
                <div className="flex items-center justify-between pb-2 border-b border-border/60">
                  <span className="font-bold uppercase text-foreground text-xs">
                    Confirm Payment Verification &amp; Stock Decrement
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowApprovalForm(false)}
                    className="text-muted-foreground hover:text-foreground text-xs"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Payment Method
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                    >
                      <option value="bank_transfer">Direct Bank Wire (TT)</option>
                      <option value="mobile_banking">Mobile Banking (bKash / Nagad)</option>
                      <option value="pos_cash">Cash in Hand (POS)</option>
                      <option value="stripe">Credit / Debit Card</option>
                      <option value="net_30">Net 30 Commercial Credit</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Transaction / TT Ref <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder="e.g. TT-984719-2026"
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Payer Account / Name
                    </label>
                    <input
                      type="text"
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder="e.g. Export Consignee Co."
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. Pubali Bank Ltd"
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Bank Account Number
                    </label>
                    <input
                      type="text"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="e.g. 0123456789"
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Payment Date
                    </label>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Verified Amount (USD) <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Shipping Fee (USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={shippingFee}
                      onChange={(e) => {
                        setShippingFee(e.target.value);
                        setShippingFeeError(null);
                      }}
                      placeholder="0.00"
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                      id="input-admin-shipping-fee"
                    />
                    {shippingFeeError && (
                      <p className="text-[10px] text-destructive mt-0.5">{shippingFeeError}</p>
                    )}
                  </div>
                </div>

                {/* Admin Receipt Attachment (Optional) */}
                <div>
                  <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                    Admin Receipt Attachment — <span className="font-normal text-muted-foreground">(Optional, max 10MB: JPG, PNG, WebP, PDF)</span>
                  </label>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      if (file && file.size > 10 * 1024 * 1024) {
                        alert("File size exceeds 10MB limit.");
                        return;
                      }
                      setAdminReceiptFile(file);
                    }}
                    className="w-full text-xs text-muted-foreground file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border file:border-border file:bg-secondary/40 file:text-[11px] file:font-semibold file:text-foreground hover:file:bg-secondary cursor-pointer"
                    id="input-admin-approval-receipt"
                  />
                  {adminReceiptFile && (
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1 font-mono">
                      <span>Attached: {adminReceiptFile.name} ({(adminReceiptFile.size / 1024).toFixed(0)} KB)</span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                    Audit Verification Note
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Audit note for system event log..."
                    className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-border/50">
                  <button
                    type="button"
                    onClick={() => setShowApprovalForm(false)}
                    className="px-3 py-1.5 rounded-xl border border-border text-xs uppercase font-bold text-muted-foreground hover:text-foreground"
                  >
                    Dismiss
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading || !transactionId.trim()}
                    className="px-4 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-40 shadow-xs cursor-pointer"
                    id="btn-submit-approve-payment"
                  >
                    {isLoading ? "Verifying..." : "Confirm & Decrement Stock"}
                  </button>
                </div>
              </form>
            )}

            {/* Inline Rejection Box */}
            {showRejectBox && (
              <form
                onSubmit={handleRejectSubmit}
                className="p-4 rounded-2xl bg-destructive/10 border border-destructive/20 space-y-3 pt-3 mt-2"
                id="form-reject-payment"
              >
                <div className="flex items-center justify-between pb-2 border-b border-destructive/20">
                  <span className="font-bold uppercase text-destructive text-xs">
                    Reject Submitted Payment Proof
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRejectBox(false)}
                    className="text-muted-foreground hover:text-foreground text-xs"
                  >
                    Cancel
                  </button>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                    Rejection Reason <span className="text-destructive">*</span>
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Specify why receipt was rejected (e.g., blurred slip, incorrect amount, missing stamp)..."
                    className="w-full px-3 py-2 rounded-xl border border-destructive/30 bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-destructive resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowRejectBox(false)}
                    className="px-3 py-1.5 rounded-xl border border-border text-xs uppercase font-bold text-muted-foreground"
                  >
                    Dismiss
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading || !rejectReason.trim()}
                    className="px-4 py-1.5 rounded-xl bg-destructive text-destructive-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-40 cursor-pointer shadow-xs"
                    id="btn-submit-reject-payment"
                  >
                    {isLoading ? "Rejecting..." : "Confirm Rejection"}
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (isPaid || isProofApproved) ? (
          /* State A: Payment or Proof Already Verified */
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-foreground space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                <CheckCircle2 size={16} />
                <span>
                  {isPaid
                    ? "Payment Verified and Approved"
                    : "PAYMENT PROOF VERIFIED & APPROVED"}
                </span>
              </div>
              {order.payment_details?.confirmed_at && (
                <span className="text-[11px] font-mono text-muted-foreground flex items-center gap-1">
                  <Calendar size={12} />
                  {new Date(order.payment_details.confirmed_at).toLocaleString()}
                </span>
              )}
            </div>

            <p className="text-muted-foreground leading-relaxed text-[11px]">
              {isPaid ? (
                <>
                  This order has been verified. Grand total of{" "}
                  <strong className="text-foreground">
                    ${totalAmount.toFixed(2)} {order.currency || "USD"}
                  </strong>{" "}
                  was marked as settled
                  {order.payment_details?.confirmed_by_name
                    ? ` by ${order.payment_details.confirmed_by_name}`
                    : ""}
                  .
                </>
              ) : (
                <>
                  Payment proof approved — partial payment recorded.
                  {balanceDue > 0 && (
                    <span>
                      {" "}Remaining balance due:{" "}
                      <strong className="text-foreground">
                        ${balanceDue.toFixed(2)} {order.currency || "USD"}
                      </strong>
                      .
                    </span>
                  )}
                  {order.payment_details?.confirmed_by_name
                    ? ` Confirmed by ${order.payment_details.confirmed_by_name}.`
                    : ""}
                </>
              )}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-2">
              {receiptUrl && (
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-card hover:bg-secondary text-xs font-bold text-emerald-600 dark:text-emerald-400 transition-colors cursor-pointer"
                  id="btn-view-verified-receipt"
                >
                  <FileCheck size={13} />
                  <span>Inspect Verified Receipt Proof</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => { setShowReplaceReceiptModal(true); setReplacementError(null); }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-bold text-foreground transition-colors cursor-pointer"
                id="btn-admin-replace-paid-receipt"
              >
                <Upload size={12} className="text-primary" />
                <span>Update Receipt</span>
              </button>

              {/* For partially paid orders, allow recording subsequent direct payment */}
              {!isPaid && balanceDue > 0 && canVerifyPayment && !showApprovalForm && (
                <button
                  type="button"
                  onClick={() => setShowApprovalForm(true)}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-opacity shadow-xs cursor-pointer"
                  id="btn-record-subsequent-payment"
                >
                  <CheckCircle2 size={13} />
                  <span>Record Subsequent Direct Payment</span>
                </button>
              )}
            </div>
          </div>
        ) : isProofRejected ? (
          /* State C: Payment Proof Rejected */
          <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/20 text-xs space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-bold uppercase text-destructive">
                  <AlertTriangle size={16} />
                  <span>Payment Proof Rejected</span>
                </div>
                <p className="text-muted-foreground leading-relaxed text-[11px]">
                  {order.payment_details?.rejection_reason ||
                    resolvedPayment.latestPayment?.admin_notes ||
                    "Submitted payment receipt was inspected and rejected by accounts administration."}
                </p>
                {paidAmount > 0 && (
                  <p className="text-xs text-foreground font-semibold pt-1">
                    Prior verified payment: ${paidAmount.toFixed(2)}. Remaining balance due: ${balanceDue.toFixed(2)}.
                  </p>
                )}
              </div>
            </div>

            {canVerifyPayment && !showApprovalForm && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-destructive/20">
                <button
                  type="button"
                  onClick={() => setShowApprovalForm(true)}
                  disabled={isLoading || hasStockConflict}
                  className="w-full sm:w-auto h-9 px-4 rounded-xl bg-primary text-primary-foreground font-bold uppercase tracking-wider text-xs hover:opacity-90 disabled:opacity-50 transition-opacity inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                  id="btn-admin-record-payment-after-rejection"
                >
                  <CheckCircle2 size={14} />
                  <span>Record Direct Payment &amp; Settle</span>
                </button>

                <button
                  type="button"
                  onClick={() => { setShowReplaceReceiptModal(true); setReplacementError(null); }}
                  disabled={isLoading}
                  className="w-full sm:w-auto h-9 px-4 rounded-xl border border-border text-foreground hover:bg-secondary font-bold uppercase tracking-wider text-xs transition-colors inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                  id="btn-admin-replace-rejected-receipt"
                >
                  <Upload size={13} className="text-primary" />
                  <span>Attach Replacement Receipt</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          /* State C: Unpaid and No Customer Proof — Admin Manual Direct-Payment Approval */
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-secondary/30 border border-border/60 text-xs space-y-2">
              <div className="flex items-center gap-2 font-bold uppercase text-muted-foreground">
                <Clock size={15} />
                <span>Awaiting Customer Payment Proof</span>
              </div>
              <p className="text-muted-foreground leading-relaxed text-[11px]">
                Customer has not submitted online proof. If payment was arranged directly (e.g. via WhatsApp),
                use the form below to record the payment and approve the order.
              </p>
            </div>

            {/* Admin Manual Direct-Payment Approval */}
            {canVerifyPayment && !showApprovalForm && !showRejectBox && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowApprovalForm(true)}
                  disabled={isLoading || hasStockConflict}
                  className="w-full sm:w-auto h-9 px-4 rounded-xl bg-primary/90 text-primary-foreground font-bold uppercase tracking-wider text-xs hover:opacity-90 disabled:opacity-50 transition-opacity inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                  id="btn-admin-manual-payment-approval"
                >
                  <CheckCircle2 size={14} />
                  <span>Record Direct Payment &amp; Approve</span>
                </button>

                <button
                  type="button"
                  onClick={() => { setShowReplaceReceiptModal(true); setReplacementError(null); }}
                  disabled={isLoading}
                  className="w-full sm:w-auto h-9 px-4 rounded-xl border border-border text-foreground hover:bg-secondary font-bold uppercase tracking-wider text-xs transition-colors inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                  id="btn-admin-attach-receipt"
                >
                  <Upload size={13} className="text-primary" />
                  <span>Attach / Update Receipt Proof</span>
                </button>
              </div>
            )}

            {/* Inline Approval Form for Direct/WhatsApp Payments */}
            {showApprovalForm && (
              <form
                onSubmit={handleApproveSubmit}
                className="p-4 rounded-2xl bg-card border border-border/80 space-y-3 pt-3 mt-2"
                id="form-direct-payment-approve"
              >
                <div className="flex items-center justify-between pb-2 border-b border-border/60">
                  <span className="font-bold uppercase text-foreground text-xs">
                    Direct / WhatsApp Payment Verification
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowApprovalForm(false)}
                    className="text-muted-foreground hover:text-foreground text-xs"
                  >
                    Cancel
                  </button>
                </div>

                <p className="text-[11px] text-muted-foreground">
                  Enter the payment details received via WhatsApp or direct arrangement. Receipt upload is optional.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Payment Method
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                    >
                      <option value="bank_transfer">Direct Bank Wire (TT)</option>
                      <option value="mobile_banking">Mobile Banking (bKash / Nagad)</option>
                      <option value="pos_cash">Cash in Hand (POS)</option>
                      <option value="stripe">Credit / Debit Card</option>
                      <option value="net_30">Net 30 Commercial Credit</option>
                      <option value="whatsapp_direct">WhatsApp Direct Arrangement</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Transaction / TT Ref <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder="e.g. WHATSAPP-AGREED-2026"
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Payer Account / Name
                    </label>
                    <input
                      type="text"
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder="e.g. Export Consignee Co."
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. Pubali Bank Ltd"
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Payment Date
                    </label>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Verified Amount (USD) <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Shipping Fee (USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={shippingFee}
                      onChange={(e) => {
                        setShippingFee(e.target.value);
                        setShippingFeeError(null);
                      }}
                      placeholder="0.00"
                      className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                      id="input-admin-direct-shipping-fee"
                    />
                    {shippingFeeError && (
                      <p className="text-[10px] text-destructive mt-0.5">{shippingFeeError}</p>
                    )}
                  </div>
                </div>

                {/* Optional receipt upload */}
                <div>
                  <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                    Receipt / Proof — <span className="font-normal text-muted-foreground">(Optional)</span>
                  </label>
                  <input
                    type="file"
                    ref={adminReceiptInputRef}
                    accept="image/*,application/pdf"
                    onChange={(e) => setAdminReceiptFile(e.target.files?.[0] ?? null)}
                    className="w-full text-xs text-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-primary file:text-primary-foreground hover:file:opacity-90 cursor-pointer"
                    id="admin-direct-payment-receipt"
                  />
                  {adminReceiptFile && (
                    <p className="text-[10px] text-muted-foreground mt-1">Selected: {adminReceiptFile.name}</p>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                    Audit Verification Note
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Payment confirmed via WhatsApp on 2026-09-25..."
                    className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-border/50">
                  <button
                    type="button"
                    onClick={() => setShowApprovalForm(false)}
                    className="px-3 py-1.5 rounded-xl border border-border text-xs uppercase font-bold text-muted-foreground hover:text-foreground"
                  >
                    Dismiss
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading || !transactionId.trim()}
                    className="px-4 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-40 shadow-xs cursor-pointer"
                    id="btn-submit-direct-payment-approve"
                  >
                    {isLoading ? "Processing..." : "Confirm & Approve Order"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* 4. State-Aware Inventory Allocation & Decrement Gate */}
      <div
        className="p-4 rounded-2xl bg-secondary/20 border border-border/70 space-y-3 text-xs"
        id="admin-inventory-gate-section"
      >
        <div className="flex items-center justify-between pb-2 border-b border-border/50">
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-foreground">
            <Building2 size={16} className="text-primary" />
            <span>
              {isDecremented
                ? "Warehouse Inventory Allocation (Allocated & Confirmed)"
                : "Pre-Approval Warehouse Stock Gate"}
            </span>
          </div>
          <span className="text-[11px] font-mono text-muted-foreground">
            Facility: WH-UTTARA-01 (Export Center)
          </span>
        </div>

        {/* State 1: Decremented / Allocated (Fixes the critical 600 vs 300 inconsistency!) */}
        {isDecremented ? (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-400 space-y-1">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>✓ Inventory Allocated &amp; Decremented</span>
            </div>
            <p className="text-[11px] opacity-90 leading-relaxed text-foreground/80">
              Ordered line items were atomically decremented from warehouse inventory upon payment verification. Current warehouse numbers below represent post-deduction available stock balance.
            </p>
          </div>
        ) : isPaid && !isDecremented ? (
          /* State 1B: State Inconsistency / Integrity Warning */
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 space-y-1">
            <div className="flex items-center gap-2 font-bold uppercase">
              <ShieldAlert size={15} className="shrink-0" />
              <span>Data Integrity Notice: Decrement Record Pending</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              Order status is marked paid, but inventory decrement flag is not recorded. Please cross-reference warehouse ledger.
            </p>
          </div>
        ) : hasStockConflict ? (
          /* State 2: Unpaid with True Stock Conflict */
          <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-xs text-destructive space-y-1">
            <div className="flex items-center gap-2 font-bold uppercase tracking-wider">
              <AlertTriangle size={15} className="shrink-0" />
              <span>Stock Conflict Detected — Confirmation Blocked</span>
            </div>
            <p className="text-[11px] leading-relaxed opacity-95">
              Required inventory is not currently available in warehouse WH-UTTARA-01. Payment approval will not decrement negative stock. Replenish inventory before confirming.
            </p>
          </div>
        ) : (
          /* State 3: Unpaid with Verified Stock Ready */
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 size={15} className="shrink-0" />
            <span className="font-bold">
              ✓ All required line items verified available in warehouse inventory.
            </span>
          </div>
        )}

        {/* Stock Breakdown Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border/50 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="py-2 px-2 whitespace-nowrap">Line Item</th>
                <th className="py-2 px-2 text-right whitespace-nowrap">
                  {isDecremented ? "Allocated Qty" : "Required Qty"}
                </th>
                <th className="py-2 px-2 text-right whitespace-nowrap">
                  {isDecremented ? "Remaining WH Balance" : "Current WH Stock"}
                </th>
                <th className="py-2 px-2 text-right whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {stockItems.map((item, idx) => {
                const isShort = !isDecremented && item.isConflict;
                return (
                  <tr key={item.id || idx} className="hover:bg-secondary/40 transition-colors">
                    <td className="py-2 px-2">
                      <span className="font-bold text-foreground block truncate max-w-xs">
                        {item.product_name}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {item.variant_title || item.color || item.size || item.sku || "Standard Variant"}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-bold text-foreground">
                      {item.ordered} pcs
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      {item.available !== null ? (
                        <span
                          className={
                            isShort
                              ? "text-destructive font-bold"
                              : "text-foreground font-medium"
                          }
                        >
                          {item.available} pcs
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-[11px]">
                      {isDecremented ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                          <Check size={12} />
                          <span>Allocated</span>
                        </span>
                      ) : isShort ? (
                        <span className="text-destructive font-bold uppercase">
                          Short ({item.shortfall} pcs)
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          Ready
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Lightbox Modal for Receipt Image */}
      {isLightboxOpen && receiptUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/90 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-card border border-border rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-border/60">
              <div className="flex items-center gap-2">
                <FileCheck size={16} className="text-primary" />
                <span className="font-bold text-sm uppercase text-foreground">
                  Payment Proof Inspection
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleZoomIn}
                  className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn size={14} />
                </button>
                <button
                  type="button"
                  onClick={handleZoomOut}
                  className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut size={14} />
                </button>
                <button
                  type="button"
                  onClick={handleZoomReset}
                  className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Reset Zoom"
                >
                  <RotateCcw size={14} />
                </button>
                <a
                  href={receiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg border border-border text-primary hover:text-primary/80 cursor-pointer"
                  title="Open in new tab"
                >
                  <ExternalLink size={14} />
                </a>
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(false)}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer ml-2"
                  title="Close"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-secondary/30 min-h-[350px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={receiptUrl}
                alt="Payment Receipt"
                style={{ transform: `scale(${zoomLevel})`, transition: "transform 0.15s ease-out" }}
                className="max-h-[70vh] object-contain rounded-xl shadow-md cursor-grab"
              />
            </div>

            <div className="p-3 border-t border-border/50 bg-secondary/10 flex items-center justify-between text-xs text-muted-foreground">
              <span>Zoom: {Math.round(zoomLevel * 100)}%</span>
              <span className="font-mono truncate max-w-xs">{receiptUrl}</span>
            </div>
          </div>
        </div>
      )}

      {/* 6. Modal for Updating / Replacing Payment Receipt */}
      {showReplaceReceiptModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Upload size={16} />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground">
                    {order.payment_proof_url ? "Update Payment Receipt Proof" : "Attach Payment Receipt Proof"}
                  </h3>
                  <p className="text-[11px] text-muted-foreground">Order #{order.order_number}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowReplaceReceiptModal(false);
                  setReplacementFile(null);
                  setReplacementError(null);
                }}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleReplaceReceiptSubmit} className="p-5 space-y-4 text-xs">
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                Upload an updated receipt image or document (JPG, PNG, WebP, PDF up to 10MB).
                This persists the receipt reference safely without automatically marking the order as paid or decrementing inventory.
              </p>

              {/* File Input */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Select Receipt File <span className="text-destructive">*</span>
                </label>
                <input
                  type="file"
                  ref={replacementInputRef}
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleReplacementFileChange}
                  className="w-full text-xs text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-primary file:text-primary-foreground hover:file:opacity-90 cursor-pointer"
                  id="admin-replacement-file-input"
                />
                {replacementFile && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    Selected: {replacementFile.name} ({(replacementFile.size / 1024).toFixed(0)} KB)
                  </p>
                )}
              </div>

              {/* Optional Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                    Transaction / Wire Ref
                  </label>
                  <input
                    type="text"
                    value={replacementTxnId}
                    onChange={(e) => setReplacementTxnId(e.target.value)}
                    placeholder={order.payment_details?.transaction_id || "e.g. TXN-123456"}
                    className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono outline-hidden focus:ring-1 focus:ring-primary"
                    id="admin-replacement-txnid-input"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                    Bank / Channel
                  </label>
                  <input
                    type="text"
                    value={replacementBank}
                    onChange={(e) => setReplacementBank(e.target.value)}
                    placeholder={order.payment_details?.bank_name || "e.g. Pubali Bank Limited"}
                    className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                    id="admin-replacement-bank-input"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  Audit / Admin Notes
                </label>
                <input
                  type="text"
                  value={replacementNotes}
                  onChange={(e) => setReplacementNotes(e.target.value)}
                  placeholder="e.g. Customer resent clear slip via WhatsApp support"
                  className="w-full px-3 py-1.5 rounded-xl border border-border bg-background text-foreground text-xs outline-hidden focus:ring-1 focus:ring-primary"
                  id="admin-replacement-notes-input"
                />
              </div>

              {replacementError && (
                <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-1.5">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{replacementError}</span>
                </div>
              )}

              {replacementSuccess && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-1.5 font-medium">
                  <Check size={14} className="shrink-0" />
                  <span>{replacementSuccess}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                <button
                  type="button"
                  disabled={isUploadingReplacement}
                  onClick={() => {
                    setShowReplaceReceiptModal(false);
                    setReplacementFile(null);
                    setReplacementError(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-border hover:bg-secondary text-xs font-bold text-muted-foreground cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingReplacement || (!replacementFile && !replacementTxnId.trim() && !replacementNotes.trim())}
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold uppercase tracking-wider text-xs hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center gap-1.5 shadow-xs cursor-pointer"
                  id="btn-admin-submit-replace-receipt"
                >
                  {isUploadingReplacement ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={13} />
                      <span>Save Receipt Proof</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
