"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { adminRoute } from "@/config/site-urls";
import { 
  X, 
  ExternalLink, 
  Tag, 
  User, 
  Calendar, 
  CreditCard, 
  Package, 
  AlertCircle,
  Loader2,
  DollarSign,
  Award,
  Lock,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Calculator
} from "lucide-react";
import { adminCouponService, CouponSalesOrderRecord } from "@/services/admin/coupon.service";
import { formatCommissionRate } from "@/lib/coupon";
import { useAdminAuth } from "@/lib/AdminAuthContext";

export interface CouponSalesOrderDetailDrawerProps {
  order: CouponSalesOrderRecord | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function CouponSalesOrderDetailDrawer({
  order,
  isOpen,
  onClose,
}: CouponSalesOrderDetailDrawerProps) {
  const { can, isSuperAdmin } = useAdminAuth();
  const canViewFullOrder = isSuperAdmin || can("order.view");
  const [fullOrder, setFullOrder] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !order) {
      setFullOrder(null);
      setError(null);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    adminCouponService
      .getCouponSalesOrder(order.id)
      .then((data) => {
        if (isMounted) setFullOrder(data);
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setError((err as Error)?.message || "Failed to load order details.");
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, order]);

  if (!isOpen || !order) return null;

  const displayOrder = fullOrder || order;

  // Subtotal & Financial Breakdown
  const subtotal = Number(displayOrder.subtotal || 0);
  const hasKnownCouponDiscount = displayOrder.coupon_discount_amount !== null && displayOrder.coupon_discount_amount !== undefined;
  const couponDiscountAmount = hasKnownCouponDiscount ? Number(displayOrder.coupon_discount_amount) : 0;
  const manualDiscountAmount = Number(displayOrder.manual_discount_amount || 0);
  const shippingCost = Number(displayOrder.shipping_cost || 0);
  const taxAmount = Number(displayOrder.tax_amount || 0);
  const totalAmount = Number(displayOrder.total_amount || 0);

  const netMerchandise = Math.max(0, subtotal - (couponDiscountAmount + manualDiscountAmount));

  // Commission Scope & Masking
  const canViewCommission = displayOrder.can_view_commission !== false;
  const commissionAmount = displayOrder.coupon_manager_commission_amount !== null && displayOrder.coupon_manager_commission_amount !== undefined
    ? Number(displayOrder.coupon_manager_commission_amount)
    : null;
  const commissionType = displayOrder.coupon_manager_commission_type;
  const commissionValue = displayOrder.coupon_manager_commission_value !== null && displayOrder.coupon_manager_commission_value !== undefined
    ? Number(displayOrder.coupon_manager_commission_value)
    : null;
  const pieceQuantity = displayOrder.coupon_manager_commission_piece_quantity !== null && displayOrder.coupon_manager_commission_piece_quantity !== undefined
    ? Number(displayOrder.coupon_manager_commission_piece_quantity)
    : (displayOrder.package_quantity ? Number(displayOrder.package_quantity) : null);
  const commissionableAmount = displayOrder.coupon_commissionable_amount !== null && displayOrder.coupon_commissionable_amount !== undefined
    ? Number(displayOrder.coupon_commissionable_amount)
    : netMerchandise;

  const ownerName = displayOrder.coupon_manager_name || displayOrder.couponManager?.name || displayOrder.coupon_manager?.name;
  const ownerEmail = displayOrder.coupon_manager_email || displayOrder.couponManager?.email || displayOrder.coupon_manager?.email;

  // Qualifying Status
  const statusLower = String(displayOrder.status || "").toLowerCase();
  const paymentStatusLower = String(displayOrder.payment_status || "").toLowerCase();
  const isCancelledOrRefunded = statusLower === "cancelled" || paymentStatusLower === "refunded";
  const isQualifying = !isCancelledOrRefunded && (
    ["confirmed", "processing", "shipped", "delivered"].includes(statusLower) ||
    paymentStatusLower === "paid"
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-2xl bg-card border border-border rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-secondary/30">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Package size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-display font-bold uppercase tracking-tight text-foreground font-mono">
                  {displayOrder.order_number}
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase bg-secondary text-secondary-foreground border border-border">
                  {displayOrder.status}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Attributed coupon sale details and commission breakdown
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {canViewFullOrder && (
              <Link
                href={adminRoute(`/orders/${order.id}`)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-secondary hover:bg-primary hover:text-primary-foreground text-foreground border border-border/60 transition-colors"
                title="Open full order management view"
              >
                <span>Full Order Page</span>
                <ExternalLink size={12} />
              </Link>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <Loader2 size={20} className="animate-spin text-primary" />
              <span className="text-xs">Loading order details...</span>
            </div>
          ) : (
            <>
              {/* ════════════════════════════════════════════════════════════ */}
              {/* SECTION 1: CUSTOMER SAVINGS BREAKDOWN                       */}
              {/* ════════════════════════════════════════════════════════════ */}
              <div className="p-4 rounded-xl border border-border/80 bg-card space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-border/60">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                    <DollarSign size={13} className="text-primary" />
                    <span>Customer Savings Breakdown</span>
                  </span>
                  <span className="font-mono text-xs font-bold text-foreground bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-lg">
                    {displayOrder.coupon_code || displayOrder.coupon?.code || "COUPON"}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/60">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground block">Merchandise Subtotal</span>
                    <span className="font-mono font-semibold text-foreground text-xs mt-0.5 block">
                      ${subtotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/60">
                    <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 block">
                      Coupon Savings
                    </span>
                    {hasKnownCouponDiscount ? (
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-xs mt-0.5 block">
                        -${couponDiscountAmount.toFixed(2)}
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium text-muted-foreground block mt-0.5 italic">
                        Historical — not recorded
                      </span>
                    )}
                  </div>

                  <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/60">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground block">Manual Discount</span>
                    <span className="font-mono font-semibold text-foreground text-xs mt-0.5 block">
                      {manualDiscountAmount > 0 ? `-$${manualDiscountAmount.toFixed(2)}` : "$0.00"}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/60">
                    <span className="text-[10px] font-bold uppercase text-foreground block">Net Merchandise</span>
                    <span className="font-mono font-bold text-foreground text-xs mt-0.5 block">
                      ${netMerchandise.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                  <span>Shipping: ${shippingCost.toFixed(2)} • Tax: ${taxAmount.toFixed(2)}</span>
                  <span className="font-bold text-foreground font-mono">Final Order Total: ${totalAmount.toFixed(2)}</span>
                </div>
              </div>

              {/* ════════════════════════════════════════════════════════════ */}
              {/* SECTION 2: COUPON MANAGER EARNING BREAKDOWN                 */}
              {/* ════════════════════════════════════════════════════════════ */}
              <div className="p-4 rounded-xl border border-border/80 bg-card space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-border/60">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                    <Award size={13} className="text-emerald-600 dark:text-emerald-400" />
                    <span>Coupon Manager Earning Breakdown</span>
                  </span>
                  <div>
                    {isQualifying ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        <CheckCircle2 size={11} />
                        <span>Qualifying Sale</span>
                      </span>
                    ) : isCancelledOrRefunded ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
                        <AlertCircle size={11} />
                        <span>Disqualified Sale</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                        <Clock size={11} />
                        <span>Payment Unconfirmed</span>
                      </span>
                    )}
                  </div>
                </div>

                {!canViewCommission ? (
                  <div className="p-4 rounded-xl bg-secondary/30 border border-border/60 flex items-center gap-2.5 text-xs text-muted-foreground">
                    <Lock size={15} className="text-muted-foreground shrink-0" />
                    <span>
                      Commission details for this order are private and restricted to the designated manager and Super Administrators.
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {/* Historical Owner Snapshot */}
                      <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/60 space-y-1">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                          Designated Historical Owner
                        </span>
                        {ownerName ? (
                          <div className="font-semibold text-foreground">
                            <span>{ownerName}</span>
                            {ownerEmail && (
                              <span className="text-[11px] text-muted-foreground block font-mono">
                                {ownerEmail}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground italic">
                            Unassigned at order time
                          </span>
                        )}
                      </div>

                      {/* Configured Rate */}
                      <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/60 space-y-1">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                          Configured Commission Rate
                        </span>
                        {commissionType === "per_piece" && commissionValue !== null ? (
                          <div className="font-semibold text-foreground font-mono">
                            {formatCommissionRate(commissionValue)} per piece {pieceQuantity !== null ? `(${pieceQuantity.toLocaleString()} pieces)` : ""}
                          </div>
                        ) : commissionType === "flat" && commissionValue !== null ? (
                          <div className="font-semibold text-foreground font-mono">
                            ${commissionValue.toFixed(2)} flat per order
                          </div>
                        ) : commissionType === "percentage" && commissionValue !== null ? (
                          <div className="font-semibold text-foreground font-mono">
                            {commissionValue}% of net merchandise (legacy)
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground italic">
                            Not configured — historical
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Financial Snapshot for Commission */}
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/60">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                          Commissionable Merchandise Base
                        </span>
                        <span className="font-mono font-semibold text-foreground text-xs mt-0.5 block">
                          ${commissionableAmount.toFixed(2)}
                        </span>
                        <span className="text-[9px] text-muted-foreground block">
                          Strictly excludes tax, shipping & freight
                        </span>
                      </div>

                      <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                        <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 block">
                          Calculated Commission Earning
                        </span>
                        {commissionAmount !== null ? (
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm mt-0.5 block">
                            +${commissionAmount.toFixed(2)}
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-muted-foreground block mt-0.5 italic">
                            Not configured
                          </span>
                        )}
                        <span className="text-[9px] text-emerald-600/80 dark:text-emerald-400/80 block">
                          {isQualifying ? "Accrued to manager balance" : "Pending qualification"}
                        </span>
                      </div>
                    </div>

                    <div className="text-[10px] text-muted-foreground italic bg-secondary/20 p-2 rounded-lg border border-border/40">
                      {commissionType === "per_piece" && commissionValue !== null && pieceQuantity !== null ? (
                        <span>
                          Calculation: <strong className="text-foreground not-italic font-mono">Per piece: ${formatCommissionRate(commissionValue).replace(/^\$/, "")} × {pieceQuantity.toLocaleString()} pieces = ${commissionAmount?.toFixed(2) ?? "0.00"}</strong> (Capped at net merchandise base ${commissionableAmount.toFixed(2)}).
                        </span>
                      ) : commissionType === "flat" && commissionValue !== null ? (
                        <span>
                          Calculation: <strong className="text-foreground not-italic font-mono">Flat per order: ${commissionValue.toFixed(2)}</strong> once per qualifying order (Capped at net merchandise base ${commissionableAmount.toFixed(2)}).
                        </span>
                      ) : (
                        <span>
                          Formula: Commissionable merchandise (${commissionableAmount.toFixed(2)}) is calculated as Subtotal (${subtotal.toFixed(2)}) minus Customer Discounts (${(couponDiscountAmount + manualDiscountAmount).toFixed(2)}).
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Customer & Shipping Scope */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-border/70 bg-card space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5 mb-2">
                    <User size={13} className="text-primary" />
                    <span>Customer Details</span>
                  </div>
                  <div className="text-xs font-medium text-foreground">
                    {displayOrder.shipping_name || "Customer Information"}
                  </div>
                  {displayOrder.email && (
                    <div className="text-xs text-muted-foreground">
                      {displayOrder.email}
                    </div>
                  )}
                  {displayOrder.shipping_phone && (
                    <div className="text-xs text-muted-foreground">
                      Phone: {displayOrder.shipping_phone}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-border/70 bg-card space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5 mb-2">
                    <Calendar size={13} className="text-primary" />
                    <span>Order Timing & Payment</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Date: {displayOrder.placed_at || displayOrder.created_at || "—"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Payment Method: <span className="uppercase font-semibold text-foreground">{displayOrder.payment_method || "Card"}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Payment Status: <span className="capitalize font-semibold text-foreground">{displayOrder.payment_status || "Pending"}</span>
                  </div>
                </div>
              </div>

              {/* Line Items */}
              {Array.isArray(displayOrder.items) && displayOrder.items.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Order Items ({displayOrder.items.length})
                  </div>
                  <div className="border border-border/60 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-secondary/30 text-muted-foreground font-semibold">
                        <tr>
                          <th className="py-2 px-3">Product</th>
                          <th className="py-2 px-3 text-center">Qty</th>
                          <th className="py-2 px-3 text-right">Price</th>
                          <th className="py-2 px-3 text-right">Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {displayOrder.items.map((it: any) => (
                          <tr key={it.id}>
                            <td className="py-2 px-3 font-medium text-foreground">
                              {it.product_name || "Product Item"}
                              {it.variant_title && (
                                <span className="text-[11px] text-muted-foreground ml-1.5">
                                  ({it.variant_title})
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center font-mono">
                              {it.quantity}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-muted-foreground">
                              ${Number(it.unit_price || 0).toFixed(2)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-foreground">
                              ${Number(it.line_total || it.unit_price * it.quantity || 0).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-3 border-t border-border bg-secondary/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold rounded-xl border border-border text-foreground hover:bg-secondary transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
