"use client";

import React, { useMemo } from "react";
import type { ShippingPackageProfile } from "@/types";
import { calculateProductPackagingSummary } from "@/lib/shipping-calculator";

export interface ProductSelectedLogisticsRowProps {
  /** Currently selected order quantity in PCS */
  quantity: number;
  /** Available shipping package profiles on the product */
  profiles?: ShippingPackageProfile[];
  /** Minimum order quantity for the product */
  moq?: number;
  /** Optional package allocations for package assortment products */
  packageAllocations?: any[];
  className?: string;
}

/**
 * ProductSelectedLogisticsRow
 *
 * Kept for backwards-compatible imports; delegates to calculateProductPackagingSummary()
 * for consistent proportional CBM and gross weight calculations.
 */
export default function ProductSelectedLogisticsRow({
  quantity,
  profiles = [],
  moq = 1,
  className = "",
}: ProductSelectedLogisticsRowProps) {
  const logistics = useMemo(
    () =>
      calculateProductPackagingSummary(
        { moq, shippingPackageProfiles: profiles },
        quantity
      ),
    [quantity, profiles, moq]
  );

  return (
    <div
      className={`rounded-md border border-border/80 bg-secondary/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${className}`}
      data-testid="product-selected-logistics-row"
    >
      <div className="flex items-center gap-1.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          CBM:
        </span>
        <span className="font-mono font-bold text-foreground tabular-nums">
          {logistics.totalCbm !== null ? `${Number(logistics.totalCbm.toFixed(4))} m³` : "Not configured"}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          GROSS WEIGHT:
        </span>
        <span className="font-mono font-bold text-foreground tabular-nums">
          {logistics.grossWeightKg !== null
            ? `${Number(logistics.grossWeightKg.toFixed(4)).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${logistics.weightUnit}`
            : "Not configured"}
        </span>
      </div>
    </div>
  );
}
