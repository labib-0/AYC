import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { OrderRecord } from "@/services/order.service";
import OrderStatusBadge from "./OrderStatusBadge";
import PaymentStatusBadge from "./PaymentStatusBadge";
import {
  ArrowLeft,
  RefreshCw,
  FileText,
  Printer,
  ChevronDown,
  CheckCircle2,
  Clock,
  PackageCheck,
  MoreHorizontal,
  DollarSign,
  Ban,
  FileCheck,
  Truck,
  RotateCcw,
} from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import OrderDeliveryConfirmModal from "./OrderDeliveryConfirmModal";
import OrderPosHandoverModal from "./OrderPosHandoverModal";
import { adminRoute } from "@/config/site-urls";

export interface OrderDetailHeaderProps {
  order: OrderRecord;
  backHref?: string;
  onRefresh: () => void;
  isLoading?: boolean;
  onOpenPaymentReview?: () => void;
  onOpenSeaQuoteModal?: () => void;
  onUpdateStatus?: (newStatus: string, note?: string) => Promise<void>;
  onHandoverOrder?: (note?: string) => Promise<void>;
  onOpenCancelModal?: () => void;
  onOpenReturnModal?: () => void;
  onOpenReopenModal?: () => void;
  onOpenRefundModal?: () => void;
}

export default function OrderDetailHeader({
  order,
  backHref = adminRoute("/orders"),
  onRefresh,
  isLoading = false,
  onOpenPaymentReview,
  onOpenSeaQuoteModal,
  onUpdateStatus,
  onHandoverOrder,
  onOpenCancelModal,
  onOpenReturnModal,
  onOpenReopenModal,
  onOpenRefundModal,
}: OrderDetailHeaderProps) {
  const { can, isSuperAdmin } = useAdminAuth();
  const [docDropdownOpen, setDocDropdownOpen] = useState(false);
  const [actionsDropdownOpen, setActionsDropdownOpen] = useState(false);
  const [showDeliveryConfirmModal, setShowDeliveryConfirmModal] = useState(false);
  const [showHandoverModal, setShowHandoverModal] = useState(false);
  const docRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  const canViewDocs = can("document.view");
  const canUpdateStatus = isSuperAdmin || can("order.update_status");
  const canCancel = isSuperAdmin || can("order.cancel");
  const canDeliver = isSuperAdmin || can("order.mark_delivered");
  const canReturn = isSuperAdmin || can("order.return") || can("order.update_status");
  const canReopen = isSuperAdmin || can("order.reopen") || can("order.update_status");
  const canRefund = isSuperAdmin || can("order.refund") || can("order.update_status");

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (docRef.current && !docRef.current.contains(event.target as Node)) {
        setDocDropdownOpen(false);
      }
      if (actionsRef.current && !actionsRef.current.contains(event.target as Node)) {
        setActionsDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const createdDate = order.placed_at || order.created_at;
  const formattedDate = createdDate
    ? new Date(createdDate).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "numeric",
      })
    : "—";

  const customerName = order.shipping_name || order.user?.name || "Customer";
  const customerCompany = order.shipping_company || order.user?.company_name;

  const isPaid = order.payment_status === "paid";
  const isEligibleForReturn = order.status === "delivered";
  const isEligibleForReopen = order.status === "cancelled" && order.payment_status !== "refunded" && Number(order.total_refunded || 0) === 0;
  const isTerminal = ["refunded"].includes(order.status) || (!isEligibleForReopen && order.status === "cancelled") || (!isEligibleForReturn && order.status === "delivered" && !isSuperAdmin);
  const canShowCancelAction = Boolean(onOpenCancelModal && canCancel && !["cancelled", "refunded", "delivered", "returned"].includes(order.status));
  const isSea =
    order.transport_method?.toLowerCase() === "sea" ||
    order.shipping_method?.toLowerCase().includes("sea") ||
    order.shipping_snapshot?.mode === "sea";

  const isOnShipment =
    order.status === "shipped" ||
    ["shipped", "partial", "partially_shipped"].includes(order.fulfillment_status) ||
    order.customer_status === "ON_SHIPMENT";

  const isDelivered =
    order.status === "delivered" ||
    order.fulfillment_status === "delivered" ||
    order.fulfillment_status === "handed_over" ||
    order.customer_status === "DELIVERED";

  const isPos = order.order_source === "pos";
  const isHandedOver = isPos && (order.fulfillment_status === "handed_over" || order.status === "delivered");

  const hasUnshippedItems =
    Boolean(order.items && order.items.length > 0 && order.items.some(
      (it) => it.fulfillment_status !== "shipped" && it.fulfillment_status !== "delivered"
    )) ||
    Boolean(order.delivery_summary?.has_unshipped_items) ||
    Boolean(order.items && order.items.length === 0);

  // Determine Primary Next Action
  let primaryAction: {
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    id: string;
    variant: "primary" | "emerald" | "default";
  } | null = null;

  if (order.status === "cancelled" && isEligibleForReopen && onOpenReopenModal && canReopen) {
    primaryAction = {
      label: "Reopen Cancelled Order",
      icon: <RefreshCw size={14} />,
      onClick: () => onOpenReopenModal(),
      id: "btn-primary-reopen-order",
      variant: "primary",
    };
  } else if (order.status === "delivered" && onOpenReturnModal && canReturn) {
    primaryAction = {
      label: "Mark Order as Returned",
      icon: <RotateCcw size={14} />,
      onClick: () => onOpenReturnModal(),
      id: "btn-primary-return-order",
      variant: "primary",
    };
  } else if (!isTerminal) {
    if (isPos) {
      if (!isHandedOver) {
        if (canUpdateStatus || canDeliver) {
          primaryAction = {
            label: "Mark as Handed Over",
            icon: <PackageCheck size={14} />,
            onClick: () => setShowHandoverModal(true),
            id: "btn-primary-pos-handover",
            variant: "emerald",
          };
        }
      }
    } else if (!isPaid && order.payment_proof_url) {
      primaryAction = {
        label: "Review Payment Proof",
        icon: <FileCheck size={14} />,
        onClick: () => onOpenPaymentReview?.(),
        id: "btn-primary-review-payment",
        variant: "primary",
      };
    } else if (!isPaid) {
      primaryAction = {
        label: "Verify Payment",
        icon: <Clock size={14} />,
        onClick: () => onOpenPaymentReview?.(),
        id: "btn-primary-verify-payment",
        variant: "primary",
      };
    } else if (isSea && onOpenSeaQuoteModal) {
      primaryAction = {
        label: "Update Freight Quote",
        icon: <DollarSign size={14} />,
        onClick: () => onOpenSeaQuoteModal?.(),
        id: "btn-primary-sea-quote",
        variant: "primary",
      };
    } else if (!isOnShipment && !isDelivered) {
      // Stage 04 Order Confirmed -> Advance to Stage 05 On Shipment
      if (canUpdateStatus) {
        primaryAction = {
          label: "Mark as Dispatched (ON SHIPMENT)",
          icon: <Truck size={14} />,
          onClick: () => onUpdateStatus?.("shipped", "Order dispatched with export carrier."),
          id: "btn-primary-dispatch-shipment",
          variant: "primary",
        };
      }
    } else if (isOnShipment && !isDelivered && canDeliver && !hasUnshippedItems) {
      // Stage 05 On Shipment -> Stage 06 Delivered (Requires Explicit Admin Confirmation Dialog!)
      primaryAction = {
        label: "Mark Order as Delivered",
        icon: <PackageCheck size={14} />,
        onClick: () => setShowDeliveryConfirmModal(true),
        id: "btn-primary-confirm-delivery",
        variant: "emerald",
      };
    }
  }

  return (
    <div className="space-y-3 pb-2" id="admin-order-header-workspace">
      {/* Top Breadcrumb & Quick Controls */}
      <div className="flex items-center justify-between gap-4">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          id="link-back-to-orders"
        >
          <ArrowLeft size={14} />
          <span>Back to Orders</span>
        </Link>

        {/* Global Refresh */}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
          title="Refresh Order"
          id="btn-refresh-order-detail"
        >
          <RefreshCw size={13} className={isLoading ? "animate-spin text-primary" : ""} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* Main Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Left: Order Title, Customer Name, Date & Clear Status Badges */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-display font-bold uppercase tracking-tight text-foreground truncate">
              Order #{order.order_number}
            </h1>
            {/* Authoritative Single Status */}
            <OrderStatusBadge status={order.status} size="md" />
          </div>

          {/* Customer & Date line */}
          <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">
              {customerName}
              {customerCompany ? ` (${customerCompany})` : ""}
            </span>
            <span>•</span>
            <span className="font-mono">Placed on {formattedDate}</span>
          </div>

          {/* Clearly Labeled Payment & Order Source Badges */}
          <div className="flex items-center gap-2 flex-wrap pt-0.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-secondary/50 border border-border text-[11px] font-medium">
              <span className="text-muted-foreground font-semibold uppercase">Payment:</span>
              <PaymentStatusBadge status={order.payment_status} size="sm" />
            </div>

            {isPos && (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/20 text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                id="badge-order-source-pos"
              >
                <span>In-Store POS Sale</span>
              </div>
            )}

            {isHandedOver && (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                id="badge-pos-handed-over"
              >
                <PackageCheck size={12} />
                <span>Handed Over</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Actions Cluster (Prominent Next Action + Documents Dropdown + Secondary Actions) */}
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {/* Prominent Next Available Action Button */}
          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              disabled={isLoading}
              className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 shadow-xs cursor-pointer ${
                primaryAction.variant === "emerald"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-primary text-primary-foreground hover:opacity-90"
              }`}
              id={primaryAction.id}
            >
              {primaryAction.icon}
              <span>{primaryAction.label}</span>
            </button>
          )}

          {/* 8. Compact Documents Dropdown */}
          {canViewDocs && (
            <div className="relative" ref={docRef}>
              <button
                type="button"
                onClick={() => setDocDropdownOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold uppercase tracking-wider transition-colors shadow-xs cursor-pointer"
                id="btn-documents-dropdown"
                aria-haspopup="true"
                aria-expanded={docDropdownOpen}
              >
                <FileText size={14} className="text-primary" />
                <span>Documents</span>
                <ChevronDown size={14} className={`text-muted-foreground transition-transform ${docDropdownOpen ? "rotate-180" : ""}`} />
              </button>

              {docDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-card border border-border shadow-xl py-1.5 z-40 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1.5 border-b border-border/50 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Commercial Documents
                  </div>

                  <Link
                    href={adminRoute(`/documents/OFFER_SHEET/order_${order.id}`)}
                    onClick={() => setDocDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-xs hover:bg-secondary transition-colors"
                    id="doc-item-offer-sheet"
                  >
                    <div className="flex items-center gap-2 font-bold text-foreground">
                      <FileText size={14} className="text-primary" />
                      <span>Offer Sheet</span>
                    </div>
                    <span className="text-[10px] font-mono uppercase bg-secondary text-muted-foreground px-1.5 py-0.5 rounded">OFFER</span>
                  </Link>

                  <Link
                    href={adminRoute(`/documents/PROFORMA_INVOICE/order_${order.id}`)}
                    onClick={() => setDocDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-xs hover:bg-secondary transition-colors"
                    id="doc-item-pi"
                  >
                    <div className="flex items-center gap-2 font-bold text-foreground">
                      <FileText size={14} className="text-primary" />
                      <span>Proforma Invoice (PI)</span>
                    </div>
                    <span className="text-[10px] font-mono uppercase bg-secondary text-muted-foreground px-1.5 py-0.5 rounded">PI</span>
                  </Link>

                  <Link
                    href={adminRoute(`/documents/COMMERCIAL_INVOICE/order_${order.id}`)}
                    onClick={() => setDocDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-xs hover:bg-secondary transition-colors"
                    id="doc-item-commercial-invoice"
                  >
                    <div className="flex items-center gap-2 font-bold text-foreground">
                      <Printer size={14} className="text-primary" />
                      <span>Commercial Invoice (CI)</span>
                    </div>
                    <span className="text-[10px] font-mono uppercase bg-primary/10 text-primary px-1.5 py-0.5 rounded">CI</span>
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Secondary Actions Menu */}
          <div className="relative" ref={actionsRef}>
            <button
              type="button"
              onClick={() => setActionsDropdownOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-muted-foreground hover:text-foreground text-xs font-bold uppercase tracking-wider transition-colors shadow-xs cursor-pointer"
              id="btn-order-actions-dropdown"
              aria-haspopup="true"
              aria-expanded={actionsDropdownOpen}
            >
              <MoreHorizontal size={15} />
              <span className="hidden sm:inline">Actions</span>
              <ChevronDown size={14} className={`transition-transform ${actionsDropdownOpen ? "rotate-180" : ""}`} />
            </button>

            {actionsDropdownOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-card border border-border shadow-xl py-1.5 z-40 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3 py-1.5 border-b border-border/50 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Order Management
                </div>

                {/* Freight Quote Update */}
                {isSea && onOpenSeaQuoteModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsDropdownOpen(false);
                      onOpenSeaQuoteModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-secondary transition-colors flex items-center gap-2 font-bold text-foreground cursor-pointer"
                  >
                    <DollarSign size={14} className="text-primary" />
                    <span>Update Freight Quote</span>
                  </button>
                )}

                {/* Mark Order as Delivered */}
                {canDeliver && isOnShipment && !isDelivered && (
                  hasUnshippedItems ? (
                    <div
                      className="w-full text-left px-3 py-2 text-xs opacity-50 flex items-center gap-2 font-medium text-muted-foreground cursor-not-allowed"
                      title="Some products have not yet been shipped. Confirm delivery for shipped items in the table below."
                      id="btn-actions-mark-delivered-disabled"
                    >
                      <PackageCheck size={14} />
                      <span>Mark Order as Delivered (Partial Shipment)</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsDropdownOpen(false);
                        setShowDeliveryConfirmModal(true);
                      }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-secondary transition-colors flex items-center gap-2 font-bold text-emerald-600 dark:text-emerald-400 cursor-pointer"
                      id="btn-actions-mark-delivered"
                    >
                      <PackageCheck size={14} />
                      <span>Mark Order as Delivered</span>
                    </button>
                  )
                )}

                {/* Reopen Cancelled Order */}
                {isEligibleForReopen && onOpenReopenModal && canReopen && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsDropdownOpen(false);
                      onOpenReopenModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-sky-500/10 text-sky-600 dark:text-sky-400 transition-colors flex items-center gap-2 font-bold cursor-pointer"
                    id="btn-actions-reopen-order"
                  >
                    <RefreshCw size={14} />
                    <span>Reopen Cancelled Order...</span>
                  </button>
                )}

                {/* Mark as Returned */}
                {isEligibleForReturn && onOpenReturnModal && canReturn && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsDropdownOpen(false);
                      onOpenReturnModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-purple-500/10 text-purple-600 dark:text-purple-400 transition-colors flex items-center gap-2 font-bold cursor-pointer"
                    id="btn-actions-mark-returned"
                  >
                    <RotateCcw size={14} />
                    <span>Mark as Returned (Warehouse Restock)...</span>
                  </button>
                )}

                {/* Issue / Record Refund */}
                {onOpenRefundModal && canRefund && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsDropdownOpen(false);
                      onOpenRefundModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-secondary text-foreground transition-colors flex items-center gap-2 font-bold cursor-pointer"
                    id="btn-actions-record-refund"
                  >
                    <DollarSign size={14} className="text-purple-600 dark:text-purple-400" />
                    <span>Record / Issue Refund...</span>
                  </button>
                )}

                {/* Destructive Action: Cancel Order */}
                {canShowCancelAction && onOpenCancelModal && (
                  <>
                    <div className="my-1 border-t border-border/50" />
                    <button
                      type="button"
                      onClick={() => {
                        setActionsDropdownOpen(false);
                        onOpenCancelModal();
                      }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-destructive/10 text-destructive transition-colors flex items-center gap-2 font-bold uppercase tracking-wider cursor-pointer"
                      id="btn-actions-cancel-order"
                    >
                      <Ban size={14} />
                      <span>Cancel Order...</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stage 06 Delivery Confirmation Dialog */}
      <OrderDeliveryConfirmModal
        isOpen={showDeliveryConfirmModal}
        order={order}
        onClose={() => setShowDeliveryConfirmModal(false)}
        onConfirm={async () => {
          setShowDeliveryConfirmModal(false);
          await onUpdateStatus?.("delivered", "Delivery confirmed by administrator.");
        }}
        isLoading={isLoading}
      />

      {/* POS In-Store Handover Confirmation Dialog */}
      <OrderPosHandoverModal
        isOpen={showHandoverModal}
        order={order}
        onClose={() => setShowHandoverModal(false)}
        onConfirm={async (note) => {
          setShowHandoverModal(false);
          if (onHandoverOrder) {
            await onHandoverOrder(note);
          } else {
            await onUpdateStatus?.("delivered", note || "In-store handover completed.");
          }
        }}
        isLoading={isLoading}
      />
    </div>
  );
}
