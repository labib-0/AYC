import React, { useState } from "react";
import { formatPrice } from "@/lib/formatters";
import { OrderItemRecord } from "@/services/order.service";
import { ShoppingBag, Image as ImageIcon, CheckCircle2, Truck, Loader2 } from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";

export interface OrderItemsTableProps {
  items: OrderItemRecord[];
  orderStatus?: string;
  onDeliverItem?: (itemId: string, note?: string) => Promise<void>;
  isLoading?: boolean;
}

export default function OrderItemsTable({
  items,
  orderStatus: _orderStatus,
  onDeliverItem,
  isLoading = false,
}: OrderItemsTableProps) {
  const { can, isSuperAdmin } = useAdminAuth();
  const canMarkDelivered = isSuperAdmin || can("order.update_status") || can("order.mark_delivered") || can("order.update_fulfillment");
  const [deliveringItemId, setDeliveringItemId] = useState<string | null>(null);

  const lineCount = items.length;
  const totalUnits = items.reduce((sum, item) => sum + (item.quantity || 0), 0);

  const handleDeliver = async (itemId?: string) => {
    if (!itemId || !onDeliverItem) return;
    setDeliveringItemId(itemId);
    try {
      await onDeliverItem(itemId);
    } finally {
      setDeliveringItemId(null);
    }
  };

  return (
    <div className="bg-card border border-border/70 rounded-3xl p-6 shadow-xs space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-border/60">
        <h2 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
          <ShoppingBag size={16} className="text-primary" />
          <span>Purchased Line Items ({lineCount})</span>
        </h2>
        <span className="text-xs font-mono text-muted-foreground">
          {totalUnits} {totalUnits === 1 ? "unit" : "units"} total
        </span>
      </div>

      <div className="divide-y divide-border/60">
        {items.map((item, idx) => {
          let breakdown: Array<{ size: string; quantity: number }> | null = null;
          if (item.package_breakdown) {
            try {
              breakdown =
                typeof item.package_breakdown === "string"
                  ? JSON.parse(item.package_breakdown)
                  : item.package_breakdown;
            } catch {
              breakdown = null;
            }
          }

          const imageUrl =
            item.product_image_url ||
            (item.product_images && item.product_images[0]) ||
            null;

          const isItemDelivered = item.fulfillment_status === "delivered" || item.delivery_status === "delivered";
          const isItemShipped = item.fulfillment_status === "shipped";
          const isDelivering = deliveringItemId === String(item.id);

          const formattedDeliveredDate = item.delivered_at
            ? new Date(item.delivered_at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : null;

          return (
            <div key={item.id || `item-${idx}`} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                {/* Thumbnail Image — Canonical 3:4 */}
                <div className="w-14 aspect-[3/4] rounded-xl bg-secondary shrink-0 border border-border/50 overflow-hidden flex items-center justify-center relative">
                  {imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imageUrl}
                      alt={item.product_name}
                      className="w-full h-full object-contain p-0.5"
                      loading="lazy"
                    />
                  ) : (
                    <ImageIcon size={18} className="text-muted-foreground/50" />
                  )}
                </div>

                {/* Product & Variant Details */}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-foreground truncate text-sm">
                      {item.product_name}
                    </span>
                    {/* Item Fulfillment Badge */}
                    {isItemDelivered ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        <CheckCircle2 size={11} />
                        <span>Delivered {formattedDeliveredDate ? `• ${formattedDeliveredDate}` : ""}</span>
                      </span>
                    ) : isItemShipped ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                        <Truck size={11} />
                        <span>On Shipment</span>
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap text-muted-foreground font-mono text-[11px]">
                    <span>SKU: {item.sku || "—"}</span>
                    {item.size && <span>• Size: {item.size}</span>}
                    {item.color && <span>• Color: {item.color}</span>}
                    {item.variant_title && <span>• {item.variant_title}</span>}
                  </div>

                  {/* Wholesale Package Assortment Matrix */}
                  {Array.isArray(breakdown) && breakdown.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[10px]">
                      <span className="text-muted-foreground font-bold uppercase">Size Matrix:</span>
                      {breakdown.map((bd, bIdx) => (
                        <span
                          key={bIdx}
                          className="bg-secondary/80 px-1.5 py-0.5 rounded border border-border/60 font-mono text-muted-foreground"
                        >
                          {bd.size}: <strong className="text-foreground">{bd.quantity}</strong>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="text-muted-foreground font-mono text-xs pt-0.5">
                    ${Number(item.unit_price || 0).toFixed(2)} × {item.quantity} units
                  </div>
                  {item.shipping_rate_per_piece_usd !== undefined && item.shipping_rate_per_piece_usd !== null && (
                    <div className="text-[11px] font-mono text-sky-700 dark:text-sky-300 bg-sky-500/5 border border-sky-500/20 rounded-lg px-2 py-1 inline-flex items-center gap-1.5 mt-1">
                      <span>
                        Shipping ({item.shipping_method === "fob" ? "FOB" : "Door-to-Door"}
                        {item.shipping_country_code ? ` → ${item.shipping_country_code}` : ""}):{" "}
                        {formatPrice(item.shipping_rate_per_piece_usd)}/pc × {item.quantity} ={" "}
                        <strong>
                          {formatPrice(
                            Math.round(
                              (Number(
                                item.shipping_line_total_usd ??
                                  Number(item.shipping_rate_per_piece_usd) * (item.quantity || 0)
                              ) + Number.EPSILON) * 100
                            ) / 100
                          )}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Line Total & Actions */}
              <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50">
                <div className="text-right">
                  <span className="font-mono font-bold text-foreground text-sm block">
                    ${Number(item.line_total || 0).toFixed(2)}
                  </span>
                  <span className="text-[10px] text-muted-foreground uppercase font-mono">
                    USD
                  </span>
                </div>

                {/* Per-Product Commission Badge (Requirement 18 & Commission Reconciliation) */}
                {item.commission_amount !== undefined && item.commission_amount !== null && item.commission_amount > 0 && (
                  <div
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-[10px] font-semibold"
                    id={`commission-badge-item-${item.id}`}
                  >
                    <span>
                      {item.commission_allocation_type === 'allocated_flat' || item.commission_type === 'flat'
                        ? 'Allocated Flat Comm:'
                        : 'Comm:'}
                    </span>
                    <strong className="font-mono">${Number(item.commission_amount).toFixed(2)}</strong>
                    {item.commission_rate && (
                      <span className="text-muted-foreground font-normal">
                        ({item.commission_allocation_type === 'allocated_flat' || item.commission_type === 'flat'
                          ? 'Allocated Flat Commission'
                          : item.commission_rate})
                      </span>
                    )}
                  </div>
                )}

                {/* Requirement B: Mark Individual Shipped Product as Delivered (Only available for shipped items) */}
                {canMarkDelivered && isItemShipped && !isItemDelivered && onDeliverItem && (
                  <button
                    type="button"
                    onClick={() => handleDeliver(item.id)}
                    disabled={isLoading || isDelivering}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
                    id={`btn-deliver-item-${item.id}`}
                  >
                    {isDelivering ? (
                      <>
                        <Loader2 size={13} className="animate-spin" />
                        <span>Delivering...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={13} />
                        <span>Mark Delivered</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
