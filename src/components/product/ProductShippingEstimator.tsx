"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Globe, Loader2, MessageCircle, Plane, Ship } from "lucide-react";
import { shippingService, type ShippingSettings, type WeightBasedQuoteSummary } from "@/services/shipping.service";
import { useSiteSettings } from "@/lib/SiteSettingsContext";
import {
  calculateWeightBasedShipping,
  DEFAULT_SHIPPING_RATE_PER_KG_USD,
  type ProductWeightLike,
} from "@/lib/shipping-calculator";
import { formatPrice } from "@/lib/formatters";

export type EstimatorDeliveryMode = "door_to_door" | "fob" | "discuss_directly";

const DESTINATION_OPTIONS = [
  { code: "US", label: "United States (US)" },
  { code: "GB", label: "United Kingdom (GB)" },
  { code: "CA", label: "Canada (CA)" },
  { code: "DE", label: "Germany (DE)" },
  { code: "AU", label: "Australia (AU)" },
  { code: "AE", label: "United Arab Emirates (AE)" },
  { code: "FR", label: "France (FR)" },
  { code: "NL", label: "Netherlands (NL)" },
  { code: "JP", label: "Japan (JP)" },
  { code: "SG", label: "Singapore (SG)" },
];

export interface ProductShippingEstimatorProps {
  product: ProductWeightLike & { id: string | number; name?: string };
  quantity: number;
  unitPrice: number;
  pricingMode?: "standard" | "bulk" | "full_stock";
}

function formatWeightDisplay(kg: number | null): string {
  if (kg === null || !Number.isFinite(kg)) return "—";
  const rounded = Number(kg.toFixed(4));
  return `${rounded.toLocaleString(undefined, { maximumFractionDigits: 4 })} kg`;
}

export default function ProductShippingEstimator({
  product,
  quantity,
  unitPrice,
  pricingMode = "standard",
}: ProductShippingEstimatorProps) {
  const { settings: siteSettings } = useSiteSettings();
  const [selectedMode, setSelectedMode] = useState<EstimatorDeliveryMode>("door_to_door");
  const [countryCode, setCountryCode] = useState<string>("US");
  const [liveSettings, setLiveSettings] = useState<ShippingSettings | null>(null);
  const [backendQuote, setBackendQuote] = useState<WeightBasedQuoteSummary | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    shippingService
      .getSettings()
      .then((res) => {
        if (active) setLiveSettings(res);
      })
      .catch(() => {
        // Public siteSettings remains available
      });
    return () => {
      active = false;
    };
  }, []);

  const configuredRate = Number(
    liveSettings?.shipping_rate_per_kg_usd ??
      siteSettings?.shipping?.rate_per_kg_usd ??
      DEFAULT_SHIPPING_RATE_PER_KG_USD
  );
  const weightEnabled =
    liveSettings !== null
      ? liveSettings.weight_shipping_enabled !== false
      : siteSettings?.shipping?.weight_shipping_enabled !== false;

  const localEstimate = useMemo(
    () =>
      calculateWeightBasedShipping(
        [
          {
            product,
            quantity: Math.max(1, quantity),
            unitPrice,
          },
        ],
        {
          deliveryMode: selectedMode,
          ratePerKgUsd: configuredRate,
          enabled: weightEnabled,
          merchandiseSubtotal: Math.round(Math.max(1, quantity) * unitPrice * 100) / 100,
        }
      ),
    [product, quantity, unitPrice, selectedMode, configuredRate, weightEnabled]
  );

  // Sync authoritative weight-based quote preview from backend API cleanly
  useEffect(() => {
    if (!product?.id || quantity <= 0 || unitPrice <= 0) {
      setBackendQuote(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const res = await shippingService.getShippingQuotes({
          items: [
            {
              product_id: product.id,
              quantity: Math.max(1, quantity),
              pricing_mode: pricingMode,
            },
          ],
          country_code: countryCode,
          shipping_mode: "all",
          delivery_mode: selectedMode,
        });
        if (!cancelled) {
          setBackendQuote(res?.weight_based ?? null);
        }
      } catch (err: any) {
        if (!cancelled) {
          setBackendQuote(null);
          setQuoteError(err?.message || "Live quote endpoint unavailable; using local rate calculation.");
        }
      } finally {
        if (!cancelled) {
          setQuoteLoading(false);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [product?.id, quantity, unitPrice, pricingMode, countryCode, selectedMode]);

  const resolvedRatePerKg = backendQuote?.rate_per_kg_usd ?? localEstimate.ratePerKgUsd;
  const resolvedWeightEnabled = backendQuote?.enabled ?? weightEnabled;
  const resolvedTotalWeightKg = backendQuote?.total_weight_kg ?? localEstimate.totalWeightKg;
  const backendDoor = backendQuote?.modes?.door_to_door;
  const doorAvailable = backendDoor ? backendDoor.available : localEstimate.isAvailable && selectedMode === "door_to_door"
    ? true
    : !(
        !resolvedWeightEnabled ||
        (backendQuote ? backendQuote.has_missing_weights : localEstimate.hasMissingWeights)
      );

  const doorShippingCost = backendDoor?.available
    ? backendDoor.shipping_cost
    : !localEstimate.hasMissingWeights && resolvedWeightEnabled
    ? Math.round(((resolvedTotalWeightKg ?? 0) * resolvedRatePerKg) * 100) / 100
    : null;
  const doorTotalPayable =
    backendDoor?.total_payable ??
    (doorShippingCost !== null
      ? Math.round((localEstimate.merchandiseSubtotal + doorShippingCost) * 100) / 100
      : null);
  const doorShippingPerPc =
    backendDoor?.shipping_per_piece ??
    (doorShippingCost !== null && quantity > 0
      ? Math.round((doorShippingCost / quantity) * 100) / 100
      : null);
  const doorUnitWithShipping =
    backendDoor?.effective_unit_price_with_shipping ??
    (doorTotalPayable !== null && quantity > 0
      ? Math.round((doorTotalPayable / quantity) * 100) / 100
      : null);

  const missingNames =
    backendDoor?.missing_weight_products?.map((p) => p.product_name).join(", ") ||
    localEstimate.missingWeightProducts.map((p) => p.productName).join(", ");
  const doorErrorMsg =
    backendDoor?.error_message ||
    (!resolvedWeightEnabled
      ? "Door-to-Door weight-based shipping is currently disabled. Select FOB or Discuss Directly."
      : missingNames
      ? `Door-to-Door estimate unavailable because weight is not configured for: ${missingNames}. Select FOB or Discuss Directly.`
      : null);

  return (
    <div
      className="rounded-lg border border-border/80 bg-card p-2.5 sm:p-3 space-y-2.5 shadow-2xs"
      data-testid="pdp-shipping-estimator"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Plane size={14} className="text-primary" />
          <span className="text-[11px] font-display font-bold uppercase tracking-wider text-foreground">
            International Shipping &amp; Landed Cost Estimator
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Globe size={12} className="text-muted-foreground" />
          <label htmlFor="pdp-destination-country" className="sr-only">
            Destination Country
          </label>
          <select
            id="pdp-destination-country"
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            className="h-7 px-2 rounded-md border border-border bg-secondary/40 text-[11px] font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {DESTINATION_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mode Switcher Pills */}
      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Shipping estimation mode">
        <button
          type="button"
          onClick={() => setSelectedMode("door_to_door")}
          className={`px-2 py-1.5 rounded-md border text-left transition-all cursor-pointer ${
            selectedMode === "door_to_door"
              ? "border-primary bg-primary/8 text-foreground shadow-2xs"
              : "border-border/70 bg-secondary/20 text-muted-foreground hover:text-foreground"
          }`}
        >
          <div className="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide">
            <Plane size={11} className={selectedMode === "door_to_door" ? "text-primary" : ""} />
            <span>Door-to-Door</span>
          </div>
          <div className="text-[10px] font-mono text-muted-foreground mt-0.5 truncate">
            {doorAvailable ? `$${resolvedRatePerKg.toFixed(2)}/kg` : "Unavailable"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedMode("fob")}
          className={`px-2 py-1.5 rounded-md border text-left transition-all cursor-pointer ${
            selectedMode === "fob"
              ? "border-primary bg-primary/8 text-foreground shadow-2xs"
              : "border-border/70 bg-secondary/20 text-muted-foreground hover:text-foreground"
          }`}
        >
          <div className="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide">
            <Ship size={11} className={selectedMode === "fob" ? "text-primary" : ""} />
            <span>FOB</span>
          </div>
          <div className="text-[10px] font-mono text-muted-foreground mt-0.5 truncate">$0.00 AYC</div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedMode("discuss_directly")}
          className={`px-2 py-1.5 rounded-md border text-left transition-all cursor-pointer ${
            selectedMode === "discuss_directly"
              ? "border-primary bg-primary/8 text-foreground shadow-2xs"
              : "border-border/70 bg-secondary/20 text-muted-foreground hover:text-foreground"
          }`}
        >
          <div className="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide">
            <MessageCircle size={11} className={selectedMode === "discuss_directly" ? "text-primary" : ""} />
            <span>Discuss</span>
          </div>
          <div className="text-[10px] font-mono text-muted-foreground mt-0.5 truncate">Export Quote</div>
        </button>
      </div>

      {/* Mode Breakdown Details */}
      {selectedMode === "door_to_door" ? (
        doorAvailable && doorShippingCost !== null ? (
          <div className="rounded-md bg-secondary/25 border border-border/60 p-2.5 space-y-2 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Rate Applied
                </span>
                <span className="font-mono font-bold text-foreground tabular-nums">
                  ${resolvedRatePerKg.toFixed(2)}/kg
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Total Weight
                </span>
                <span className="font-mono font-bold text-foreground tabular-nums">
                  {formatWeightDisplay(resolvedTotalWeightKg)}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Est. Shipping
                </span>
                <span className="font-mono font-bold text-foreground tabular-nums">
                  {formatPrice(doorShippingCost)}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Landed / Piece
                </span>
                <span className="font-mono font-bold text-primary tabular-nums">
                  {doorUnitWithShipping !== null ? `${formatPrice(doorUnitWithShipping)}/pc` : "—"}
                </span>
              </div>
            </div>

            <div className="pt-1.5 border-t border-border/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-muted-foreground">
                Base {formatPrice(unitPrice)}/pc + Est. Shipping{" "}
                {doorShippingPerPc !== null ? `${formatPrice(doorShippingPerPc)}/pc` : "—"}
              </span>
              <span className="font-bold text-foreground tabular-nums">
                Est. Total Payable: {doorTotalPayable !== null ? formatPrice(doorTotalPayable) : "—"}
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-md bg-amber-500/10 border border-amber-500/30 p-2.5 text-xs text-amber-800 dark:text-amber-300 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                {doorErrorMsg ||
                  "Door-to-Door weight-based shipping is unavailable for this item because product shipping weight is missing."}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedMode("fob")}
                className="px-2.5 py-1 rounded bg-card border border-border text-[11px] font-semibold text-foreground hover:bg-secondary cursor-pointer"
              >
                Switch to FOB ($0.00)
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode("discuss_directly")}
                className="px-2.5 py-1 rounded bg-card border border-border text-[11px] font-semibold text-foreground hover:bg-secondary cursor-pointer"
              >
                Switch to Discuss Directly
              </button>
            </div>
          </div>
        )
      ) : selectedMode === "fob" ? (
        <div className="rounded-md bg-secondary/25 border border-border/60 p-2.5 text-xs flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
              <span>FOB (Free On Board) — Buyer Arranges Freight</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Freight is arranged directly with your designated forwarder ($0.00 AYC shipping charge). Goods Delivered to Port of Loading.
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[10px] uppercase text-muted-foreground block">Merchandise Total</span>
            <span className="font-mono font-bold text-foreground">
              {formatPrice(localEstimate.merchandiseSubtotal)}
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-md bg-secondary/25 border border-border/60 p-2.5 text-xs flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
              <span>Discuss Directly — Export Desk Coordinates Freight</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Place your order with $0.00 upfront freight and confirm bespoke air or ocean freight terms with our Export Team.
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[10px] uppercase text-muted-foreground block">Merchandise Total</span>
            <span className="font-mono font-bold text-foreground">
              {formatPrice(localEstimate.merchandiseSubtotal)}
            </span>
          </div>
        </div>
      )}

      {(quoteLoading || quoteError) && (
        <div className="flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
          {quoteLoading ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 size={11} className="animate-spin" /> Syncing live shipping quote...
            </span>
          ) : (
            <span className="text-amber-600 dark:text-amber-400">{quoteError}</span>
          )}
        </div>
      )}
    </div>
  );
}
