import React from "react";
import { Plus, RefreshCw } from "lucide-react";
import { adminButtonStyles } from "@/components/admin/button-styles";

export interface CouponHeaderProps {
  onAddCoupon: () => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
}

export default function CouponHeader({
  onAddCoupon,
  onRefresh,
  isRefreshing = false,
}: CouponHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border/60 min-w-0 w-full">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-display font-bold uppercase tracking-tight text-foreground truncate">
          Coupons
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">
          Manage wholesale discount codes, order thresholds, and redemption limits.
        </p>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
        <button
          type="button"
          onClick={onAddCoupon}
          className={`${adminButtonStyles.primary} flex-1 sm:flex-initial whitespace-nowrap`}
          id="btn-add-coupon"
          data-testid="btn-add-coupon"
        >
          <Plus size={15} className="shrink-0" />
          <span>Add Coupon</span>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className={adminButtonStyles.icon}
          title="Refresh coupon data"
          aria-label="Refresh coupon data"
          id="btn-refresh-coupons"
        >
          <RefreshCw size={15} className={isRefreshing ? "animate-spin text-primary" : ""} />
        </button>
      </div>
    </div>
  );
}
