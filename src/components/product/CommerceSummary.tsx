import React from "react";
import { formatPrice } from "@/lib/formatters";

export interface CommerceSummaryProps {
  totalAmount: number;
  quantity: number;
  unitPrice: number;
  activeTierName?: string;
  unitLabel?: string;
  className?: string;
}

/**
 * CommerceSummary
 * Dedicated commercial summary block for real-time product subtotal before shipping.
 * Keeps neutral, understated emphasis beneath the Order Quantity row so the shipping-inclusive total leads visually.
 */
export default function CommerceSummary({
  totalAmount,
  activeTierName,
  className = "",
}: CommerceSummaryProps) {
  return (
    <div
      className={`rounded-md border border-border/80 bg-secondary/25 p-1.5 sm:p-2 flex flex-col justify-between space-y-0.5 transition-all ${className}`}
      aria-label="Product subtotal summary"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[10px] sm:text-[10.5px] font-display font-semibold uppercase tracking-wider text-muted-foreground">
          PRODUCT SUBTOTAL
        </span>
        {activeTierName && (
          <span className="text-[9.5px] font-display font-bold uppercase tracking-wider px-1.5 py-0.2 rounded-full bg-primary/10 text-primary border border-primary/20">
            {activeTierName}
          </span>
        )}
      </div>

      <div
        data-testid="pdp-product-subtotal"
        className="text-base sm:text-lg font-display font-semibold text-foreground/90 tabular-nums tracking-tight leading-tight"
      >
        {totalAmount > 0 ? formatPrice(totalAmount) : "Price on Request"}
      </div>
    </div>
  );
}
