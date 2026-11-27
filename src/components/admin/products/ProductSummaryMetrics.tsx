"use client";

import { Package, CheckCircle2, FileText, AlertTriangle, Truck, Clock, Star } from "lucide-react";

interface ProductSummaryMetricsProps {
  total: number;
  published: number;
  draft: number;
  lowStock: number;
  shippingFeePending?: number;
  purchasePricePending?: number;
  featured?: number;
  activeStatus?: string;
  loading?: boolean;
  onStatusClick?: (status: "all" | "published" | "draft" | "featured") => void;
  onShippingFeePendingClick?: () => void;
  isShippingFeePendingActive?: boolean;
  onPurchasePricePendingClick?: () => void;
  isPricePendingActive?: boolean;
  onLowStockClick?: () => void;
  isLowStockActive?: boolean;
  onFeaturedClick?: () => void;
  isFeaturedActive?: boolean;
}

export default function ProductSummaryMetrics({
  total,
  published,
  draft,
  lowStock,
  shippingFeePending,
  purchasePricePending,
  featured = 0,
  activeStatus = "all",
  loading = false,
  onStatusClick,
  onShippingFeePendingClick,
  isShippingFeePendingActive = false,
  onPurchasePricePendingClick,
  isPricePendingActive = false,
  onLowStockClick,
  isLowStockActive = false,
  onFeaturedClick,
  isFeaturedActive: propIsFeaturedActive,
}: ProductSummaryMetricsProps) {
  const baseCard =
    "border rounded-xl px-3.5 py-3 flex items-center gap-2.5 transition-all duration-150 text-left w-full min-w-0 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const isTotalActive =
    activeStatus === "all" && !isPricePendingActive && !isShippingFeePendingActive && !isLowStockActive;
  const isPublishedActive = activeStatus === "published" && !isLowStockActive && !isShippingFeePendingActive;
  const isDraftActive = activeStatus === "draft" && !isLowStockActive && !isShippingFeePendingActive;
  const isFeaturedActive =
    propIsFeaturedActive !== undefined
      ? propIsFeaturedActive
      : activeStatus === "featured" && !isPricePendingActive && !isLowStockActive;

  const cards = [
    {
      id: "all" as const,
      label: "Total Products",
      value: total,
      icon: Package,
      color: "text-foreground",
      isActive: isTotalActive,
      activeClasses: "bg-secondary border-foreground/30 shadow-xs",
      defaultClasses: "bg-card border-border/60 hover:bg-secondary/40 hover:border-border",
      title: "View all catalog products",
      onClick: () => onStatusClick?.("all"),
    },
    {
      id: "published" as const,
      label: "Published",
      value: published,
      icon: CheckCircle2,
      color: "text-emerald-600 dark:text-emerald-400",
      isActive: isPublishedActive,
      activeClasses:
        "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-500/60 ring-2 ring-emerald-500/20 shadow-xs",
      defaultClasses: "bg-card border-border/60 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/15 hover:border-emerald-300 dark:hover:border-emerald-800",
      title: isPublishedActive ? "Click to clear Published filter" : "Filter by Published products",
      onClick: () => onStatusClick?.(isPublishedActive ? "all" : "published"),
    },
    {
      id: "draft" as const,
      label: "Draft",
      value: draft,
      icon: FileText,
      color: "text-amber-600 dark:text-amber-400",
      isActive: isDraftActive,
      activeClasses:
        "bg-amber-500/15 dark:bg-amber-950/40 border-amber-500 ring-2 ring-amber-500/30 shadow-xs font-semibold",
      defaultClasses: "bg-card border-border/60 hover:bg-amber-500/10 dark:hover:bg-amber-950/20 hover:border-amber-400 dark:hover:border-amber-700",
      title: isDraftActive ? "Click to clear Draft filter" : "Filter by Draft products",
      onClick: () => onStatusClick?.(isDraftActive ? "all" : "draft"),
    },
    {
      id: "low_stock" as const,
      label: "Low Stock",
      value: lowStock,
      icon: AlertTriangle,
      color: "text-red-600 dark:text-red-400",
      isActive: isLowStockActive,
      activeClasses:
        "bg-red-500/15 dark:bg-red-950/40 border-red-500 ring-2 ring-red-500/30 shadow-xs font-semibold",
      defaultClasses: "bg-card border-border/60 hover:bg-red-500/10 dark:hover:bg-red-950/20 hover:border-red-400 dark:hover:border-red-700",
      title: isLowStockActive ? "Click to clear Low Stock filter" : "Filter products below low stock threshold (< 200 pcs)",
      onClick: onLowStockClick,
    },
  ];

  const cols =
    shippingFeePending !== undefined && purchasePricePending !== undefined
      ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2.5"
      : purchasePricePending !== undefined || shippingFeePending !== undefined
      ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
      : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3";

  return (
    <div className={cols} role="region" aria-label="Product Catalog Metrics and Filters">
      {cards.map((c) => {
        const Icon = c.icon;
        const Component = c.onClick ? "button" : "div";

        return (
          <Component
            key={c.label}
            id={`card-metric-${c.id}`}
            data-metric={c.id}
            type={c.onClick ? "button" : undefined}
            onClick={c.onClick}
            title={c.title}
            aria-pressed={c.onClick ? c.isActive : undefined}
            className={`${baseCard} ${c.isActive ? c.activeClasses : c.defaultClasses} ${
              !c.onClick ? "cursor-default" : ""
            }`}
          >
            <div className={`${c.color} shrink-0`}>
              <Icon size={18} strokeWidth={c.isActive ? 2.5 : 2} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider leading-tight line-clamp-2 ${
                    c.isActive ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {c.label}
                </p>
              </div>
              {loading ? (
                <div className="h-6 w-14 bg-secondary animate-pulse rounded mt-0.5" />
              ) : (
                <div className="flex items-baseline justify-between gap-1 mt-0.5">
                  <p className="text-lg font-bold tabular-nums text-foreground leading-tight">
                    {c.value.toLocaleString()}
                  </p>
                  {c.isActive && c.id !== "all" && (
                    <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                      Active
                    </span>
                  )}
                </div>
              )}
            </div>
          </Component>
        );
      })}

      {shippingFeePending !== undefined && (
        <button
          type="button"
          id="card-metric-shipping-fee-pending"
          data-metric="shipping_fee_pending"
          onClick={onShippingFeePendingClick}
          aria-pressed={isShippingFeePendingActive}
          className={`${baseCard} ${
            isShippingFeePendingActive
              ? "bg-amber-500/15 dark:bg-amber-950/40 border-amber-500 ring-2 ring-amber-500/30 shadow-xs"
              : shippingFeePending > 0
              ? "border-amber-300 dark:border-amber-700 hover:bg-amber-50/50 dark:hover:bg-amber-950/20 bg-card"
              : "border-border/60 bg-card hover:bg-secondary/40"
          }`}
          title={
            isShippingFeePendingActive
              ? "Click to clear Shipping Fee Pending filter"
              : "Filter by products without an explicit Door-to-Door shipping rate"
          }
        >
          <div
            className={`shrink-0 ${
              isShippingFeePendingActive || shippingFeePending > 0
                ? "text-amber-600 dark:text-amber-400"
                : "text-muted-foreground"
            }`}
          >
            <Truck size={18} strokeWidth={isShippingFeePendingActive ? 2.5 : 2} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <p
                className={`text-[10px] font-bold uppercase tracking-wider leading-tight line-clamp-2 ${
                  isShippingFeePendingActive || shippingFeePending > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground"
                }`}
              >
                Shipping Fee Pending
              </p>
            </div>
            {loading ? (
              <div className="h-6 w-14 bg-secondary animate-pulse rounded mt-0.5" />
            ) : (
              <div className="flex items-baseline justify-between gap-1 mt-0.5">
                <p className="text-lg font-bold tabular-nums text-foreground leading-tight">
                  {shippingFeePending.toLocaleString()}
                </p>
                {isShippingFeePendingActive && (
                  <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 shrink-0">
                    Active
                  </span>
                )}
              </div>
            )}
          </div>
        </button>
      )}

      {purchasePricePending !== undefined && (
        <button
          type="button"
          id="card-metric-cost-pending"
          data-metric="cost_pending"
          onClick={onPurchasePricePendingClick}
          aria-pressed={isPricePendingActive}
          className={`${baseCard} ${
            isPricePendingActive
              ? "bg-amber-500/15 dark:bg-amber-950/40 border-amber-500 ring-2 ring-amber-500/30 shadow-xs"
              : purchasePricePending > 0
              ? "border-amber-300 dark:border-amber-700 hover:bg-amber-50/50 dark:hover:bg-amber-950/20 bg-card"
              : "border-border/60 bg-card hover:bg-secondary/40"
          }`}
          title={isPricePendingActive ? "Click to clear Cost Pending filter" : "Filter by products with purchase cost price pending"}
        >
          <div
            className={`shrink-0 ${
              isPricePendingActive || purchasePricePending > 0
                ? "text-amber-600 dark:text-amber-400"
                : "text-muted-foreground"
            }`}
          >
            <Clock size={18} strokeWidth={isPricePendingActive ? 2.5 : 2} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <p
                className={`text-[10px] font-bold uppercase tracking-wider leading-tight line-clamp-2 ${
                  isPricePendingActive || purchasePricePending > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground"
                }`}
              >
                Cost Pending
              </p>
            </div>
            {loading ? (
              <div className="h-6 w-14 bg-secondary animate-pulse rounded mt-0.5" />
            ) : (
              <div className="flex items-baseline justify-between gap-1 mt-0.5">
                <p className="text-lg font-bold tabular-nums text-foreground leading-tight">
                  {purchasePricePending.toLocaleString()}
                </p>
                {isPricePendingActive && (
                  <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 shrink-0">
                    Active
                  </span>
                )}
              </div>
            )}
          </div>
        </button>
      )}

      {/* Featured Products Summary Tile */}
      <button
        type="button"
        id="card-metric-featured"
        data-metric="featured"
        onClick={onFeaturedClick || (() => onStatusClick?.(isFeaturedActive ? "all" : "featured"))}
        aria-pressed={isFeaturedActive}
        className={`${baseCard} ${
          isFeaturedActive
            ? "bg-purple-500/15 dark:bg-purple-950/40 border-purple-500 ring-2 ring-purple-500/30 shadow-xs font-semibold"
            : "bg-card border-border/60 hover:bg-purple-500/10 dark:hover:bg-purple-950/20 hover:border-purple-400 dark:hover:border-purple-700"
        }`}
        title={isFeaturedActive ? "Click to clear Featured filter" : "Filter by Featured products"}
      >
        <div className="text-purple-600 dark:text-purple-400 shrink-0">
          <Star size={18} strokeWidth={isFeaturedActive ? 2.5 : 2} className={isFeaturedActive ? "fill-purple-500/30" : ""} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <p
              className={`text-[10px] font-bold uppercase tracking-wider leading-tight line-clamp-2 ${
                isFeaturedActive ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              Featured
            </p>
          </div>
          {loading ? (
            <div className="h-6 w-14 bg-secondary animate-pulse rounded mt-0.5" />
          ) : (
            <div className="flex items-baseline justify-between gap-1 mt-0.5">
              <p className="text-lg font-bold tabular-nums text-foreground leading-tight">
                {featured.toLocaleString()}
              </p>
              {isFeaturedActive && (
                <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                  Active
                </span>
              )}
            </div>
          )}
        </div>
      </button>
    </div>
  );
}
