"use client";

import React from "react";
import { 
  ShoppingBag, 
  Eye, 
  Tag, 
  User as UserIcon, 
  Calendar, 
  CheckCircle2, 
  Clock, 
  Truck, 
  PackageCheck,
  SearchX,
  UserCheck,
  Lock
} from "lucide-react";
import { CouponSalesOrderRecord } from "@/services/admin/coupon.service";
import AdminPagination from "@/components/admin/common/AdminPagination";
import { AdminPageSize } from "@/types/admin-listing";
import { formatCommissionRate } from "@/lib/coupon";

export interface CouponSalesOrdersTableProps {
  orders: CouponSalesOrderRecord[];
  loading?: boolean;
  currentPage: number;
  lastPage: number;
  totalItems: number;
  perPage: AdminPageSize | number;
  onPageChange: (page: number) => void;
  onPerPageChange?: (perPage: AdminPageSize) => void;
  onViewOrder: (order: CouponSalesOrderRecord) => void;
  search?: string;
}

export default function CouponSalesOrdersTable({
  orders,
  loading = false,
  currentPage,
  lastPage,
  totalItems,
  perPage,
  onPageChange,
  onPerPageChange,
  onViewOrder,
  search,
}: CouponSalesOrdersTableProps) {
  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  const formatCurrency = (amount: number, currency = "USD") => {
    const symbol = currency === "BDT" ? "৳" : currency === "EUR" ? "€" : "$";
    return `${symbol}${amount.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const renderStatusBadge = (status: string, paymentStatus?: string) => {
    const s = (status || "").toLowerCase();
    const isPaid = paymentStatus === "paid";

    if (s === "delivered") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          <PackageCheck size={11} />
          <span>Delivered</span>
        </span>
      );
    }
    if (s === "shipped") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
          <Truck size={11} />
          <span>Shipped</span>
        </span>
      );
    }
    if (s === "processing" || s === "confirmed" || isPaid) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          <CheckCircle2 size={11} />
          <span>{s === "confirmed" ? "Confirmed" : s === "processing" ? "Processing" : "Paid"}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
        <Clock size={11} />
        <span className="capitalize">{s || "Pending"}</span>
      </span>
    );
  };

  return (
    <div className="bg-card border border-border/80 rounded-xl overflow-hidden shadow-2xs">
      {/* Table Section Header */}
      <div className="px-5 py-3.5 border-b border-border/80 bg-secondary/15">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold tracking-normal text-foreground">
            Attributed orders
          </h2>
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-secondary text-xs font-mono font-semibold text-foreground border border-border/60">
            {totalItems} {totalItems === 1 ? "Order" : "Orders"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          Orders generated using assigned coupons with customer savings and manager earnings
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[840px]">
          <thead>
            <tr className="border-b border-border/80 bg-secondary/30 text-muted-foreground font-mono font-semibold uppercase tracking-wider text-[10px]">
              <th className="py-2.5 px-4">ORDER</th>
              <th className="py-2.5 px-4">DATE</th>
              <th className="py-2.5 px-4">CUSTOMER</th>
              <th className="py-2.5 px-4">COUPON</th>
              <th className="py-2.5 px-4 text-right">CUSTOMER DISCOUNT</th>
              <th className="py-2.5 px-4 text-right">MANAGER EARNING</th>
              <th className="py-2.5 px-4 text-right">ORDER TOTAL</th>
              <th className="py-2.5 px-4 text-center">STATUS</th>
              <th className="py-2.5 px-4 text-right">ACTION</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {loading ? (
              // Polished Table Skeletons
              Array.from({ length: Math.min(5, typeof perPage === "number" ? perPage : 5) }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="animate-pulse">
                  <td className="py-3.5 px-4">
                    <div className="h-4 w-28 bg-secondary/60 rounded-md mb-1" />
                    <div className="h-3 w-16 bg-secondary/40 rounded-md" />
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="h-3.5 w-20 bg-secondary/50 rounded-md" />
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="h-3.5 w-32 bg-secondary/50 rounded-md" />
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="h-5 w-24 bg-secondary/60 rounded-lg" />
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="h-3.5 w-14 bg-secondary/50 rounded-md ml-auto" />
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="h-3.5 w-14 bg-secondary/50 rounded-md ml-auto" />
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="h-4 w-18 bg-secondary/60 rounded-md ml-auto" />
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    <div className="h-5 w-20 bg-secondary/50 rounded-full mx-auto" />
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="h-6 w-14 bg-secondary/60 rounded-lg ml-auto" />
                  </td>
                </tr>
              ))
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-14 text-center">
                  <div className="max-w-xs mx-auto flex flex-col items-center">
                    <div className="p-3 rounded-2xl bg-secondary/50 text-muted-foreground mb-2.5">
                      {search ? <SearchX size={22} /> : <ShoppingBag size={22} />}
                    </div>
                    <p className="font-bold text-foreground text-xs uppercase tracking-wide">
                      {search ? "NO MATCHING ORDERS" : "NO SALES YET"}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                      {search
                        ? "No qualifying orders match your search criteria. Try a different query or reset filters."
                        : "No qualifying orders were found for the selected filters."}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              orders.map((order) => {
                const couponCode = order.coupon_code || order.coupon?.code || "COUPON";
                const totalAmount = Number(order.total_amount || 0);
                const currency = order.currency || "USD";

                const hasKnownCustomerDiscount = order.coupon_discount_amount !== null && order.coupon_discount_amount !== undefined;
                const isLegacyUnknownDiscount = Boolean(order.is_coupon_discount_unknown || (!hasKnownCustomerDiscount && order.coupon_id));

                const canViewCommission = order.can_view_commission !== false;
                const hasCommissionAmount = order.coupon_manager_commission_amount !== null && order.coupon_manager_commission_amount !== undefined;

                return (
                  <tr
                    key={order.id}
                    className="hover:bg-secondary/20 transition-colors group"
                  >
                    {/* Order Reference */}
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-foreground">
                        {order.order_number}
                      </div>
                      <div className="text-[10px] text-muted-foreground font-mono">
                        #{order.id}
                      </div>
                    </td>

                    {/* Date */}
                    <td className="py-3 px-4 text-muted-foreground whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Calendar size={12} className="text-muted-foreground/80 shrink-0" />
                        <span>{formatDate(order.placed_at || order.created_at)}</span>
                      </div>
                    </td>

                    {/* Customer */}
                    <td className="py-3 px-4 max-w-[180px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="p-1 rounded-md bg-secondary text-muted-foreground shrink-0">
                          <UserIcon size={11} />
                        </div>
                        <div className="min-w-0 truncate">
                          <div className="font-medium text-foreground truncate">
                            {order.shipping_name || "Customer"}
                          </div>
                          {order.email && (
                            <div className="text-[10px] text-muted-foreground truncate font-mono">
                              {order.email}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Coupon Used */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-primary/10 border border-primary/20 text-primary">
                        <Tag size={11} />
                        <span className="font-mono font-bold">{couponCode}</span>
                      </div>
                    </td>

                    {/* Customer Discount (Critical Correction A) */}
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono">
                      {hasKnownCustomerDiscount ? (
                        <span className="font-medium text-amber-600 dark:text-amber-400">
                          -{formatCurrency(Number(order.coupon_discount_amount), currency)}
                        </span>
                      ) : isLegacyUnknownDiscount ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-secondary text-muted-foreground border border-border/60" title="Historical order placed before dedicated coupon discount snapshots were tracked">
                          Historical — not recorded
                        </span>
                      ) : (
                        <span className="text-muted-foreground">$0.00</span>
                      )}
                    </td>

                    {/* Manager Earning (Server-side Access Control) */}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {!canViewCommission ? (
                        <span className="inline-flex items-center gap-1 text-muted-foreground font-mono text-[11px]" title="Commission details are restricted to the assigned manager and Super Admin">
                          <Lock size={10} />
                          <span>—</span>
                        </span>
                      ) : hasCommissionAmount ? (
                        <div>
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 block">
                            +{formatCurrency(Number(order.coupon_manager_commission_amount), currency)}
                          </span>
                          {order.coupon_manager_name && (
                            <span className="text-[10px] text-muted-foreground truncate max-w-[120px] block ml-auto font-sans" title={`Earned by ${order.coupon_manager_name}`}>
                              {order.coupon_manager_name}
                            </span>
                          )}
                          {order.coupon_manager_commission_type && (
                            <span className="text-[9px] text-muted-foreground/80 block ml-auto font-mono">
                              {order.coupon_manager_commission_type === "per_piece"
                                ? `${order.coupon_manager_commission_value ? `${formatCommissionRate(order.coupon_manager_commission_value)}/pc` : "per piece"}${order.coupon_manager_commission_piece_quantity ? ` (${order.coupon_manager_commission_piece_quantity} pcs)` : ""}`
                                : order.coupon_manager_commission_type === "flat"
                                ? "flat per order"
                                : "legacy %"}
                            </span>
                          )}
                        </div>
                      ) : order.coupon_id ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-secondary text-muted-foreground border border-border/60">
                          Not configured — historical
                        </span>
                      ) : (
                        <span className="font-mono text-muted-foreground">$0.00</span>
                      )}
                    </td>

                    {/* Order Total */}
                    <td className="py-3 px-4 text-right font-bold font-mono text-foreground whitespace-nowrap">
                      {formatCurrency(totalAmount, currency)}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      {renderStatusBadge(order.status, order.payment_status)}
                    </td>

                    {/* Action */}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onViewOrder(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-secondary hover:bg-primary hover:text-primary-foreground text-foreground border border-border/60 transition-all cursor-pointer shadow-2xs"
                        title="View order details and financial breakdown"
                        id={`btn-view-order-${order.id}`}
                      >
                        <Eye size={12} />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      {totalItems > 0 && (
        <div className="border-t border-border/80 px-4 py-3 bg-secondary/10 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-[11px] text-muted-foreground font-mono">
            Showing Page <span className="font-bold text-foreground">{currentPage}</span> of{" "}
            <span className="font-bold text-foreground">{Math.max(1, lastPage)}</span> ({totalItems} orders)
          </div>

          <AdminPagination
            currentPage={currentPage}
            totalPages={Math.max(1, lastPage)}
            totalItems={totalItems}
            perPage={typeof perPage === "number" ? (perPage as AdminPageSize) : perPage}
            onPageChange={onPageChange}
            onPerPageChange={onPerPageChange}
          />
        </div>
      )}
    </div>
  );
}
