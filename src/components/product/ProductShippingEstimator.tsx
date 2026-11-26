"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Truck, Ship } from "lucide-react";
import { Product } from "@/types";
import { B2BProductInput } from "@/types/b2b";
import { formatPrice } from "@/lib/formatters";
import { useOptionalPreferences } from "@/lib/PreferencesContext";
import {
  calculateProductPackagingSummary,
  evaluateProductShippingMethodAvailability,
  normalizeShippingCountryCode,
  resolveProductPerPieceShippingRate,
} from "@/lib/shipping-calculator";
import {
  CustomerShippingMode,
  getPreferredShippingCountryCode,
  getStoredShippingMethodPreference,
  setPreferredShippingCountryCode,
  setPreferredShippingMode,
} from "@/lib/checkout/checkout-draft";
import ProductCountryCombobox from "./ProductCountryCombobox";

export interface ProductShippingSelectionState {
  shippingMethod: CustomerShippingMode | null;
  countryCode: string | null;
  available: boolean;
  hasAnyConfiguredAnywhere: boolean;
}

export interface ProductShippingEstimatorProps {
  product: B2BProductInput | Product;
  quantity: number;
  unitPrice: number;
  pricingMode?: "standard" | "bulk" | "full_stock";
  className?: string;
  onSelectionChange?: (selection: ProductShippingSelectionState) => void;
}

/**
 * Customer-facing Shipping & Price Estimate module synced bidirectionally
 * with the website header delivery-country preference (`PreferencesContext`).
 */
export default function ProductShippingEstimator({
  product,
  quantity,
  unitPrice,
  className = "",
  onSelectionChange,
}: ProductShippingEstimatorProps) {
  const prefsCtx = useOptionalPreferences();
  const safeQty = Math.max(1, Number(quantity) || 1);

  const [selectedMode, setSelectedMode] = useState<CustomerShippingMode>(() => {
    return getStoredShippingMethodPreference() ?? "door_to_door";
  });

  const headerCountryCode = normalizeShippingCountryCode(prefsCtx?.preferences?.countryCode) ?? null;

  const [selectedCountryCode, setSelectedCountryCode] = useState<string>(() => {
    return headerCountryCode ?? getPreferredShippingCountryCode() ?? "";
  });

  // Synchronize estimator country whenever header/shared preference hydrates or changes
  useEffect(() => {
    if (!prefsCtx) return;
    if (!prefsCtx.isLoaded && !headerCountryCode) return;
    const nextCode = headerCountryCode ?? "";
    setSelectedCountryCode((prev) => (prev === nextCode ? prev : nextCode));
  }, [headerCountryCode, prefsCtx]);

  const activeCountryCode = normalizeShippingCountryCode(selectedCountryCode);

  const packaging = useMemo(
    () => calculateProductPackagingSummary(product, safeQty),
    [product, safeQty]
  );

  const methodAvailability = useMemo(
    () => evaluateProductShippingMethodAvailability(product, activeCountryCode),
    [product, activeCountryCode]
  );

  // When country is selected, show strictly methods available for that country.
  // Before a country is selected, show methods configured anywhere on the product.
  const visibleMethods = useMemo(() => {
    return activeCountryCode
      ? methodAvailability.availableMethodsForCountry
      : methodAvailability.configuredMethodsAnywhere;
  }, [activeCountryCode, methodAvailability]);

  const effectiveSelectedMode: CustomerShippingMode | null = useMemo(() => {
    if (visibleMethods.length === 0) return null;
    if (visibleMethods.includes(selectedMode)) return selectedMode;
    return visibleMethods[0];
  }, [visibleMethods, selectedMode]);

  useEffect(() => {
    if (effectiveSelectedMode && effectiveSelectedMode !== selectedMode) {
      setSelectedMode(effectiveSelectedMode);
    }
  }, [effectiveSelectedMode, selectedMode]);

  // Avoid emitting identical selections to ProductDetailView on every re-render
  const lastEmittedRef = useRef<string>("");
  useEffect(() => {
    if (!onSelectionChange) return;
    const isSelectable = activeCountryCode
      ? methodAvailability.availableMethodsForCountry.length > 0
      : methodAvailability.hasAnyConfiguredAnywhere;
    const key = `${effectiveSelectedMode ?? ""}|${activeCountryCode ?? ""}|${isSelectable}|${methodAvailability.hasAnyConfiguredAnywhere}`;
    if (lastEmittedRef.current === key) return;
    lastEmittedRef.current = key;
    onSelectionChange({
      shippingMethod: effectiveSelectedMode,
      countryCode: activeCountryCode,
      available: isSelectable,
      hasAnyConfiguredAnywhere: methodAvailability.hasAnyConfiguredAnywhere,
    });
  }, [
    effectiveSelectedMode,
    activeCountryCode,
    methodAvailability,
    onSelectionChange,
  ]);

  const handleSelectMode = (mode: CustomerShippingMode) => {
    setSelectedMode(mode);
    setPreferredShippingMode(mode);
  };

  const handleSelectCountry = (countryCode: string) => {
    const normalized = normalizeShippingCountryCode(countryCode) ?? "";
    setSelectedCountryCode(normalized);
    if (prefsCtx) {
      prefsCtx.updateLocation(normalized);
    } else {
      setPreferredShippingCountryCode(normalized || null);
    }
  };

  const resolvedDoorRate = useMemo(
    () => resolveProductPerPieceShippingRate(product, "door_to_door", activeCountryCode),
    [product, activeCountryCode]
  );

  const resolvedFobRate = useMemo(
    () => resolveProductPerPieceShippingRate(product, "fob", activeCountryCode),
    [product, activeCountryCode]
  );

  const activeResolution =
    effectiveSelectedMode === "fob"
      ? resolvedFobRate
      : effectiveSelectedMode === "door_to_door"
      ? resolvedDoorRate
      : null;
  const isDoorToDoor = effectiveSelectedMode !== "fob";

  const merchandiseSubtotal = Math.round((unitPrice * safeQty + Number.EPSILON) * 100) / 100;
  const activeRatePerPiece =
    activeResolution && activeResolution.available && activeResolution.rateUsd !== null
      ? activeResolution.rateUsd
      : null;

  const shippingTotalExact =
    activeRatePerPiece !== null
      ? Math.round((activeRatePerPiece * safeQty + Number.EPSILON) * 1e8) / 1e8
      : null;

  const shippingTotal =
    shippingTotalExact !== null
      ? Math.round((shippingTotalExact + Number.EPSILON) * 100) / 100
      : null;

  const estimatedUnitPrice =
    activeRatePerPiece !== null
      ? Math.round((unitPrice + activeRatePerPiece + Number.EPSILON) * 1e8) / 1e8
      : null;

  const totalWithShipping =
    shippingTotal !== null
      ? Math.round((merchandiseSubtotal + shippingTotal + Number.EPSILON) * 100) / 100
      : null;

  const formatVolume = (vol: number | null) => {
    if (vol === null) return "—";
    if (vol < 0.001) return `${vol.toFixed(4)} m³`;
    return `${vol.toFixed(3)} m³`;
  };

  const formatWeight = (w: number | null) => {
    if (w === null) return "—";
    return Number(w.toFixed(2)).toLocaleString() + " kg";
  };

  const packagingMetaParts: string[] = [];
  if (packaging.cartonCount !== null) {
    packagingMetaParts.push(`${packaging.cartonCount} ctn`);
  }
  if (packaging.grossWeightKg !== null) {
    packagingMetaParts.push(`${formatWeight(packaging.grossWeightKg)} gross`);
  }
  if (packaging.totalCbm !== null) {
    packagingMetaParts.push(formatVolume(packaging.totalCbm));
  }

  return (
    <section
      className={`rounded-lg border border-border/80 bg-secondary/15 p-3 sm:p-3.5 space-y-3 shadow-2xs ${className}`}
      data-testid="pdp-shipping-estimator"
      aria-label="Shipping and price estimate"
    >
      {/* Header */}
      <div className="flex items-center gap-1.5">
        <Truck size={14} className="shrink-0 text-primary" aria-hidden="true" />
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-primary">
          SHIPPING &amp; PRICE ESTIMATE
        </h3>
      </div>

      {/* Controls: Only Show Configured Available Methods + Searchable Destination Combobox */}
      <div className="space-y-2.5">
        {visibleMethods.length > 0 ? (
          <div
            className={`grid ${visibleMethods.length > 1 ? "grid-cols-2" : "grid-cols-1"} gap-1.5 rounded-lg bg-secondary/60 p-1 border border-border/60`}
            role="radiogroup"
            aria-label="Shipping Method"
          >
            {visibleMethods.includes("door_to_door") && (
              <button
                type="button"
                role="radio"
                aria-checked={effectiveSelectedMode === "door_to_door"}
                onClick={() => handleSelectMode("door_to_door")}
                data-testid="pdp-shipping-mode-door-to-door"
                className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider transition-all min-w-0 ${
                  effectiveSelectedMode === "door_to_door"
                    ? "bg-background text-primary shadow-xs ring-1 ring-primary/30"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/40"
                }`}
              >
                <Truck size={13} className="shrink-0" aria-hidden="true" />
                <span className="truncate">DOOR TO DOOR</span>
              </button>
            )}

            {visibleMethods.includes("fob") && (
              <button
                type="button"
                role="radio"
                aria-checked={effectiveSelectedMode === "fob"}
                onClick={() => handleSelectMode("fob")}
                data-testid="pdp-shipping-mode-fob"
                className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider transition-all min-w-0 ${
                  effectiveSelectedMode === "fob"
                    ? "bg-background text-primary shadow-xs ring-1 ring-primary/30"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/40"
                }`}
              >
                <Ship size={13} className="shrink-0" aria-hidden="true" />
                <span className="truncate">FOB</span>
              </button>
            )}
          </div>
        ) : (
          <div
            data-testid="pdp-shipping-unavailable-notice"
            className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-300"
          >
            {activeCountryCode
              ? `No shipping options are available for destination ${activeCountryCode}.`
              : "Shipping options are not configured for this product."}
          </div>
        )}

        <div className="space-y-1">
          <label
            htmlFor="pdp-shipping-country"
            className="block text-[11px] font-semibold text-muted-foreground"
          >
            Destination Country
          </label>
          <ProductCountryCombobox
            id="pdp-shipping-country"
            value={selectedCountryCode}
            onChange={handleSelectCountry}
            placeholder="Select destination country"
          />
        </div>
      </div>

      {/* Pricing Breakdown */}
      <div className="rounded-md border border-border/70 bg-background/85 px-3 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground min-w-0">Product Price / Piece</span>
          <span className="font-mono font-medium text-foreground tabular-nums text-right shrink-0">
            {formatPrice(unitPrice)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground min-w-0">
            {isDoorToDoor ? "Door-to-Door Charge / Piece" : "FOB Charge / Piece"}
          </span>
          <span
            className="font-mono font-medium text-foreground tabular-nums text-right shrink-0"
            data-testid="pdp-shipping-rate-per-piece"
          >
            {activeRatePerPiece !== null ? formatPrice(activeRatePerPiece) : "Not Configured"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground min-w-0">
            {isDoorToDoor
              ? `Estimated Shipping Total (${safeQty.toLocaleString()} pcs)`
              : `Estimated FOB Charge Total (${safeQty.toLocaleString()} pcs)`}
          </span>
          <span
            className="font-mono font-medium text-foreground tabular-nums text-right shrink-0"
            data-testid="pdp-estimated-shipping"
          >
            {shippingTotal !== null ? formatPrice(shippingTotal) : "N/A"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2 text-xs">
          <span className="font-semibold text-foreground min-w-0">Estimated Unit Price</span>
          <span
            className="font-mono font-bold text-foreground tabular-nums text-right shrink-0"
            data-testid="pdp-estimated-price-per-piece"
          >
            {estimatedUnitPrice !== null ? formatPrice(estimatedUnitPrice) : formatPrice(unitPrice)}
          </span>
        </div>
      </div>

      {/* Secondary Logistics Metadata */}
      {packaging.isConfigured && packagingMetaParts.length > 0 && (
        <div
          className="text-[11px] font-mono text-muted-foreground px-0.5 leading-snug"
          data-testid="pdp-packaging-summary"
        >
          <span className="font-sans font-semibold text-foreground/75">Shipment Specs:</span>{" "}
          {packagingMetaParts.join(" · ")}
        </div>
      )}

      {/* Prominent Final Total */}
      <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-2.5">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-foreground">
            {isDoorToDoor ? "ESTIMATED TOTAL WITH SHIPPING" : "ESTIMATED TOTAL WITH FOB"}
          </div>
          <div
            className="text-[11px] text-muted-foreground leading-tight mt-0.5"
            data-testid="pdp-estimated-total-caption"
          >
            {isDoorToDoor
              ? "Product subtotal + Door-to-Door shipping"
              : "Product subtotal + FOB charge"}
          </div>
        </div>

        <div
          className="text-xl sm:text-2xl font-black font-mono text-primary tabular-nums text-right shrink-0 whitespace-nowrap"
          data-testid={isDoorToDoor ? "pdp-estimated-total-with-shipping" : "pdp-estimated-fob-total"}
        >
          {totalWithShipping !== null ? formatPrice(totalWithShipping) : "Not Configured"}
        </div>
      </div>
    </section>
  );
}
