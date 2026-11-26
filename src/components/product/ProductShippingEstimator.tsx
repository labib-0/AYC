"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Globe2, Truck, Ship, Package, AlertCircle } from "lucide-react";
import type { ProductShippingCountryRate } from "@/types";
import { ISO_COUNTRIES } from "@/lib/data/countries";
import {
  calculateProductPackagingSummary,
  normalizeCustomerPerPieceShippingMethod,
  normalizeShippingCountryCode,
  resolveProductPerPieceShippingRate,
  type CustomerPerPieceShippingMethod,
  type ProductShippingPricingLike,
} from "@/lib/shipping-calculator";
import {
  getPreferredShippingCountryCode,
  getStoredShippingMethodPreference,
  setPreferredShippingCountryCode,
  setPreferredShippingMode,
} from "@/lib/checkout/checkout-draft";
import { formatPrice } from "@/lib/formatters";

export interface ProductShippingSelectionState {
  shippingMethod: CustomerPerPieceShippingMethod | null;
  countryCode: string | null;
}

export interface ProductShippingEstimatorProps {
  product: ProductShippingPricingLike & { id: string | number; name?: string };
  quantity: number;
  unitPrice: number;
  pricingMode?: "standard" | "bulk" | "full_stock";
  onShippingModeChange?: (mode: CustomerPerPieceShippingMethod) => void;
  onSelectionChange?: (selection: ProductShippingSelectionState) => void;
}

const COUNTRY_NAME_MAP = new Map(
  ISO_COUNTRIES.map((c) => [c.code.toUpperCase(), c.name])
);

function formatWeightKg(kg: number | null): string {
  if (kg === null || !Number.isFinite(kg) || kg <= 0) return "";
  const rounded = Number(kg.toFixed(4));
  return `${rounded.toLocaleString(undefined, { maximumFractionDigits: 4 })} kg`;
}

function formatCbmVolume(cbm: number | null): string {
  if (cbm === null || !Number.isFinite(cbm) || cbm <= 0) return "";
  const rounded = Number(cbm.toFixed(4));
  return `${rounded.toLocaleString(undefined, { maximumFractionDigits: 4 })} m³`;
}

export default function ProductShippingEstimator({
  product,
  quantity,
  unitPrice,
  onShippingModeChange,
  onSelectionChange,
}: ProductShippingEstimatorProps) {
  const [selectedMode, setSelectedMode] = useState<CustomerPerPieceShippingMethod>(() => {
    const stored = getStoredShippingMethodPreference();
    return stored ?? "door_to_door";
  });
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>(() => {
    return getPreferredShippingCountryCode() ?? "";
  });

  // Notify parent whenever selection changes cleanly
  useEffect(() => {
    onSelectionChange?.({
      shippingMethod: selectedMode,
      countryCode: normalizeShippingCountryCode(selectedCountryCode),
    });
  }, [selectedMode, selectedCountryCode, onSelectionChange]);

  const handleSelectMode = (mode: CustomerPerPieceShippingMethod) => {
    setSelectedMode(mode);
    setPreferredShippingMode(mode);
    onShippingModeChange?.(mode);
  };

  const handleSelectCountry = (rawCode: string) => {
    const normalized = normalizeShippingCountryCode(rawCode) ?? "";
    setSelectedCountryCode(normalized);
    setPreferredShippingCountryCode(normalized || null);
  };

  const safeQty = Math.max(1, quantity);
  const merchandiseSubtotal = Math.round(safeQty * unitPrice * 100) / 100;
  const activeCountryCode = normalizeShippingCountryCode(selectedCountryCode);

  const doorResolved = useMemo(
    () => resolveProductPerPieceShippingRate(product, "door_to_door", activeCountryCode),
    [product, activeCountryCode]
  );

  const fobResolved = useMemo(
    () => resolveProductPerPieceShippingRate(product, "fob", activeCountryCode),
    [product, activeCountryCode]
  );

  const activeResolution = selectedMode === "fob" ? fobResolved : doorResolved;
  const isFobMode = selectedMode === "fob";

  const activeRatePerPiece = activeResolution.available && activeResolution.rateUsd !== null
    ? activeResolution.rateUsd
    : null;

  const shippingTotal = activeRatePerPiece !== null
    ? Math.round(activeRatePerPiece * safeQty * 100) / 100
    : null;

  const estimatedUnitPrice = activeRatePerPiece !== null
    ? Math.round((unitPrice + activeRatePerPiece) * 100) / 100
    : unitPrice;

  const estimatedTotal = shippingTotal !== null
    ? Math.round((merchandiseSubtotal + shippingTotal) * 100) / 100
    : merchandiseSubtotal;

  // Physical packaging details shown strictly as shipment metadata (non-pricing)
  const localPackaging = useMemo(
    () => calculateProductPackagingSummary(product, safeQty),
    [product, safeQty]
  );

  const displayCbm = formatCbmVolume(localPackaging.totalCbm);
  const displayGrossWeight = formatWeightKg(localPackaging.grossWeightKg);

  // Put product's configured country overrides near top for quick buyer access
  const countryOptions = useMemo(() => {
    const rawOverrides = (product.shipping_country_rates ?? product.shippingCountryRates ?? []) as ProductShippingCountryRate[];
    const overrideCodes = new Set(
      rawOverrides
        .filter((r) => r.is_active !== false && r.country_code)
        .map((r) => String(r.country_code).toUpperCase())
    );
    const special = ISO_COUNTRIES.filter((c) => overrideCodes.has(c.code.toUpperCase()));
    const rest = ISO_COUNTRIES.filter((c) => !overrideCodes.has(c.code.toUpperCase()));
    return { special, rest, overrideCodes };
  }, [product.shipping_country_rates, product.shippingCountryRates]);

  const activeCountryName = activeCountryCode
    ? COUNTRY_NAME_MAP.get(activeCountryCode) || activeCountryCode
    : null;

  const rateSourceBadge =
    activeResolution.source === "country_override" && activeCountryCode
      ? `${activeCountryCode} Rate`
      : activeResolution.available
      ? "Global Default"
      : null;

  return (
    <section
      aria-label="Shipping and Price Estimate"
      data-testid="pdp-shipping-estimator"
      className="rounded-lg border border-border/80 bg-card text-card-foreground divide-y divide-border/60"
    >
      {/* Header + Strictly Two Shipping Options (DOOR TO DOOR | FOB) */}
      <div className="px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[11px] font-display font-bold uppercase tracking-wider text-foreground">
            SHIPPING &amp; PRICE ESTIMATE
          </h3>
        </div>

        <div
          role="radiogroup"
          aria-label="Shipping method"
          className="inline-flex items-center rounded-md border border-border/80 bg-secondary/40 p-0.5 gap-0.5 shrink-0"
        >
          <button
            type="button"
            role="radio"
            aria-checked={selectedMode === "door_to_door"}
            data-testid="pdp-shipping-mode-door-to-door"
            onClick={() => handleSelectMode("door_to_door")}
            className={`px-2.5 py-1 rounded text-[10px] font-display font-bold uppercase tracking-wider transition-colors cursor-pointer inline-flex items-center gap-1 ${
              selectedMode === "door_to_door"
                ? "bg-foreground text-background shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Truck size={11} />
            <span>DOOR TO DOOR</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={selectedMode === "fob"}
            data-testid="pdp-shipping-mode-fob"
            onClick={() => handleSelectMode("fob")}
            className={`px-2.5 py-1 rounded text-[10px] font-display font-bold uppercase tracking-wider transition-colors cursor-pointer inline-flex items-center gap-1 ${
              selectedMode === "fob"
                ? "bg-foreground text-background shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Ship size={11} />
            <span>FOB</span>
          </button>
        </div>
      </div>

      {/* Destination Country Selector */}
      <div className="px-3.5 py-2.5 sm:px-4 bg-secondary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <label
          htmlFor="pdp-shipping-country"
          className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5 shrink-0"
        >
          <Globe2 size={13} className="text-foreground/70" />
          <span>Destination Country</span>
        </label>
        <div className="flex items-center gap-2 min-w-0 flex-1 sm:max-w-[260px]">
          <select
            id="pdp-shipping-country"
            data-testid="pdp-shipping-country-select"
            value={selectedCountryCode}
            onChange={(e) => handleSelectCountry(e.target.value)}
            className="w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
          >
            <option value="">All Countries (Product Default Rate)</option>
            {countryOptions.special.length > 0 && (
              <optgroup label="Custom Rates for This Product">
                {countryOptions.special.map((c) => (
                  <option key={`sp-${c.code}`} value={c.code}>
                    {c.name} ({c.code}) ★
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="All Countries">
              {countryOptions.rest.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      {/* Non-Configured Fallback Notice (when draft or missing rate) */}
      {!activeResolution.available && (
        <div
          data-testid="pdp-shipping-unavailable"
          className="px-3.5 py-2.5 sm:px-4 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2"
        >
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>
            {activeResolution.error ||
              "Per-piece shipping pricing is not yet configured for this product. You may still add items and confirm at checkout."}
          </span>
        </div>
      )}

      {/* A. Method Summary Bar */}
      <div className="px-3.5 py-2 sm:px-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>
          {isFobMode
            ? "FOB: Buyer arranges freight forwarder; AYAAN applies per-piece FOB handling charge."
            : "Door to Door: Delivered via Aramex or UPS."}
          {activeCountryName ? ` (${activeCountryName})` : ""}
        </span>
        {rateSourceBadge && (
          <span
            data-testid="pdp-shipping-rate-source"
            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
              activeResolution.source === "country_override"
                ? "bg-primary/10 text-primary border-primary/25"
                : "bg-secondary text-foreground/80 border-border"
            }`}
          >
            {rateSourceBadge}
          </span>
        )}
      </div>

      {/* B. Price Breakdown */}
      <div className="px-3.5 py-2.5 sm:px-4 space-y-1.5 text-xs">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-muted-foreground">Product Price / Piece</span>
          <span className="font-mono text-foreground tabular-nums text-right">
            {formatPrice(unitPrice)}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <span className="text-muted-foreground">
            {isFobMode ? "FOB Charge / Piece" : "Door-to-Door Charge / Piece"}
          </span>
          <span
            data-testid="pdp-shipping-rate-per-piece"
            className="font-mono text-foreground tabular-nums text-right"
          >
            {activeRatePerPiece !== null ? formatPrice(activeRatePerPiece) : "Not Configured"}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <span className="text-muted-foreground">
            {isFobMode ? "Estimated FOB Charge Total" : "Estimated Shipping Total"} ({safeQty.toLocaleString()} pcs)
          </span>
          <span
            data-testid="pdp-estimated-shipping"
            className="font-mono text-foreground tabular-nums text-right"
          >
            {shippingTotal !== null ? formatPrice(shippingTotal) : "—"}
          </span>
        </div>

        <div className="pt-1.5 border-t border-border/50 flex items-baseline justify-between gap-3">
          <span className="font-semibold text-foreground">Estimated Unit Price</span>
          <span
            data-testid="pdp-estimated-price-per-piece"
            className="font-mono font-semibold text-foreground tabular-nums text-right"
          >
            {formatPrice(estimatedUnitPrice)}
          </span>
        </div>
      </div>

      {/* Physical Packaging Reference (Informational Only — Never Used in Shipping Price Math) */}
      {(displayCbm || displayGrossWeight || localPackaging.cartonCount) && (
        <div
          data-testid="pdp-packaging-summary"
          className="px-3.5 py-2 sm:px-4 bg-secondary/10 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground"
        >
          <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
            <Package size={12} />
            <span>Shipment Specs:</span>
          </span>
          {localPackaging.cartonCount ? (
            <span className="font-mono">{localPackaging.cartonCount} ctn</span>
          ) : null}
          {displayGrossWeight ? (
            <span className="font-mono">{displayGrossWeight} gross</span>
          ) : null}
          {displayCbm ? <span className="font-mono">{displayCbm}</span> : null}
        </div>
      )}

      {/* C. Final Estimate Total */}
      <div className="px-3.5 py-3 sm:px-4 sm:py-3.5 space-y-1">
        <div className="flex items-start sm:items-baseline justify-between gap-3">
          <span className="min-w-0 text-[11px] sm:text-xs font-display font-bold uppercase tracking-wider text-foreground leading-snug">
            {isFobMode ? "ESTIMATED TOTAL WITH FOB" : "ESTIMATED TOTAL WITH SHIPPING"}
          </span>
          <span
            data-testid={isFobMode ? "pdp-estimated-fob-total" : "pdp-estimated-total-with-shipping"}
            className="shrink-0 text-xl sm:text-2xl font-black font-mono text-primary tabular-nums text-right"
          >
            {formatPrice(estimatedTotal)}
          </span>
        </div>
        <p
          data-testid={isFobMode ? "pdp-fob-note" : "pdp-estimated-total-caption"}
          className="text-[11px] text-muted-foreground leading-snug"
        >
          {activeRatePerPiece !== null
            ? isFobMode
              ? `Product subtotal + FOB charge ($${activeRatePerPiece.toFixed(2)}/pc × ${safeQty.toLocaleString()} pcs)`
              : `Product subtotal + Door-to-Door shipping ($${activeRatePerPiece.toFixed(2)}/pc × ${safeQty.toLocaleString()} pcs)`
            : "Product subtotal (select or configure shipping at checkout)"}
        </p>
      </div>
    </section>
  );
}
