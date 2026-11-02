"use client";

import React from "react";
import { 
  ShoppingBag, 
  DollarSign, 
  Percent, 
  Tag, 
  CheckCircle2, 
  Users, 
  Flame, 
  Award,
  AlertTriangle,
  Info
} from "lucide-react";
import { CouponSalesSummary } from "@/services/admin/coupon.service";

export interface CouponSalesSummaryCardsProps {
  summary: CouponSalesSummary | null;
  loading?: boolean;
}

export default function CouponSalesSummaryCards({
  summary,
  loading = false,
}: CouponSalesSummaryCardsProps) {
  const currency = summary?.currency || "USD";
  const currencySymbol = currency === "BDT" ? "৳" : currency === "EUR" ? "€" : "$";
  const isSuperAdmin = Boolean(summary?.is_super_admin);

  const formatAmount = (num?: number) => {
    const val = Number(num || 0);
    return `${currencySymbol}${val.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const customerDiscounts = summary?.total_customer_discounts ?? summary?.total_discounts ?? 0;
  const legacyUnknownCount = summary?.legacy_unknown_discount_orders ?? 0;
  const managerEarnings = summary?.total_manager_earnings ?? 0;

  const primaryCards = [
    {
      title: "TOTAL QUALIFYING ORDERS",
      value: summary ? summary.total_orders.toLocaleString() : "0",
      description: isSuperAdmin ? "Global qualifying coupon orders" : "Attributed qualifying sales",
      icon: ShoppingBag,
    },
    {
      title: "TOTAL SALES",
      value: summary ? formatAmount(summary.total_sales) : `${currencySymbol}0.00`,
      description: isSuperAdmin ? "Authoritative merchandise revenue" : "Merchandise sales from your coupons",
      icon: DollarSign,
    },
    {
      title: "TOTAL CUSTOMER DISCOUNTS",
      value: summary ? formatAmount(customerDiscounts) : `${currencySymbol}0.00`,
      description: legacyUnknownCount > 0
        ? `Excludes ${legacyUnknownCount} legacy order(s) with unrecorded discount`
        : "Savings granted solely via coupons",
      icon: Percent,
      highlightWarning: legacyUnknownCount > 0,
    },
    {
      title: "TOTAL MANAGER EARNINGS",
      value: summary ? formatAmount(managerEarnings) : `${currencySymbol}0.00`,
      description: isSuperAdmin
        ? "Accrued commissions from qualifying sales"
        : "Your accrued commission (before payouts)",
      icon: Award,
    },
  ];

  return (
    <div className="space-y-3.5">
      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {primaryCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={idx}
              className="p-4 rounded-xl bg-card border border-border/80 shadow-2xs transition-all hover:border-border"
            >
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground font-mono">
                  {card.title}
                </span>
                <div className="p-1.5 rounded-lg bg-secondary/70 text-foreground border border-border/60">
                  <Icon size={14} className="text-primary" />
                </div>
              </div>
              <div className="text-2xl font-display font-bold tracking-tight text-foreground">
                {loading ? (
                  <div className="h-7 w-24 bg-secondary/60 animate-pulse rounded-md" />
                ) : (
                  card.value
                )}
              </div>
              <p
                className={`text-xs mt-1 truncate ${
                  card.highlightWarning
                    ? "text-amber-600 dark:text-amber-400 font-medium"
                    : "text-muted-foreground"
                }`}
                title={card.description}
              >
                {card.description}
              </p>
            </div>
          );
        })}
      </div>

      {/* Super Admin Extended Metrics Bar */}
      {isSuperAdmin && summary && !loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3 bg-secondary/25 border border-border/70 rounded-xl text-xs">
          <div className="flex items-center gap-2.5 px-3 py-1">
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <CheckCircle2 size={13} />
            </div>
            <div className="min-w-0">
              <span className="text-muted-foreground text-xs uppercase font-bold tracking-wider font-mono block">
                COUPONS CATALOG
              </span>
              <span className="font-semibold text-foreground truncate block">
                {summary.total_active_coupons ?? 0} active • {summary.total_inactive_coupons ?? 0} inactive
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3 py-1">
            <div className="p-1.5 rounded-lg bg-primary/10 text-primary border border-primary/20">
              <Flame size={13} />
            </div>
            <div className="min-w-0">
              <span className="text-muted-foreground text-xs uppercase font-bold tracking-wider font-mono block">
                REDEEMED COUPONS
              </span>
              <span className="font-semibold text-foreground truncate block">
                {summary.total_used_coupons ?? 0} coupons with orders
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3 py-1">
            <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <Info size={13} />
            </div>
            <div className="min-w-0">
              <span className="text-muted-foreground text-xs uppercase font-bold tracking-wider font-mono block">
                UNASSIGNED COMMISSIONS
              </span>
              <span className="font-semibold text-foreground truncate block">
                {formatAmount(summary.unassigned_commissions_amount)} ({summary.unassigned_commissions_orders ?? 0} orders)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3 py-1">
            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
              <Users size={13} />
            </div>
            <div className="min-w-0">
              <span className="text-muted-foreground text-xs uppercase font-bold tracking-wider font-mono block">
                BOUND ADMINISTRATORS
              </span>
              <span className="font-semibold text-foreground truncate block">
                {summary.eligible_admins?.length ?? 0} active agents
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
