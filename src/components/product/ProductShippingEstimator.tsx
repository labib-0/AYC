"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Truck, Check } from "lucide-react";
import { Product } from "@/types";
import { B2BProductInput } from "@/types/b2b";
import { formatPrice } from "@/lib/formatters";
import { useOptionalPreferences } from "@/lib/PreferencesContext";
import {
  calculateProductPackagingSummary,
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

function getShippingCardClasses(selected: boolean, disabled: boolean = false): string {
  const base =
    "group flex flex-col justify-between text-left h-full min-w-0 rounded-xl p-3 sm:p-3.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1";
  if (disabled) {
    return `${base} bg-muted/60 text-muted-foreground border border-border/60 opacity-65 cursor-not-allowed dark:bg-muted/30`;
  }
  if (selected) {
    return `${base} cursor-pointer bg-white text-[#0F172A] border-2 border-[#0F172A] shadow-sm`;
  }
  return `${base} cursor-pointer bg-secondary/85 text-slate-800 border border-border/90 hover:bg-secondary hover:border-slate-400/80 dark:bg-secondary/45 dark:text-slate-100 dark:hover:border-slate-500`;
}

function ShippingCardHeader({
  title,
  description,
  selected,
  disabled = false,
}: {
  title: string;
  description: string;
  selected: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="w-full min-w-0 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[13px] sm:text-sm uppercase tracking-wide leading-tight ${
            disabled
              ? "font-semibold text-muted-foreground"
              : selected
              ? "font-bold text-[#0F172A]"
              : "font-semibold text-slate-800 dark:text-slate-100"
          }`}
        >
          {title}
        </span>
        <span
          aria-hidden="true"
          className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition-colors ${
            disabled
              ? "bg-muted border-2 border-border"
              : selected
              ? "bg-[#0F172A] border-2 border-[#0F172A] text-white"
              : "bg-transparent border-2 border-slate-500/75 dark:border-slate-400"
          }`}
        >
          {selected && !disabled && <Check size={10} strokeWidth={3} />}
        </span>
      </div>
      <p
        className={`text-[11.5px] leading-snug ${
          disabled
            ? "font-normal text-muted-foreground"
            : selected
            ? "font-medium text-slate-700"
            : "font-normal text-slate-600 dark:text-slate-300"
        }`}
      >
        {description}
      </p>
    </div>
  );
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

  const resolvedDoorRate = useMemo(
    () => resolveProductPerPieceShippingRate(product, "door_to_door", activeCountryCode),
    [product, activeCountryCode]
  );

  const doorAvailable = Boolean(resolvedDoorRate.available && resolvedDoorRate.rateUsd !== null);

  // FOB — Discuss Directly is ALWAYS available; Door-to-Door is available only when a rate applies.
  const selectableMethods: CustomerShippingMode[] = useMemo(
    () => (doorAvailable ? ["door_to_door", "fob"] : ["fob"]),
    [doorAvailable]
  );

  const effectiveSelectedMode: CustomerShippingMode = useMemo(() => {
    if (selectedMode === "fob") return "fob";
    return doorAvailable ? "door_to_door" : "fob";
  }, [selectedMode, doorAvailable]);

  // Avoid emitting identical selections to ProductDetailView on every re-render
  const lastEmittedRef = useRef<string>("");
  useEffect(() => {
    if (!onSelectionChange) return;
    const key = `${effectiveSelectedMode}|${activeCountryCode ?? ""}|true|true`;
    if (lastEmittedRef.current === key) return;
    lastEmittedRef.current = key;
    onSelectionChange({
      shippingMethod: effectiveSelectedMode,
      countryCode: activeCountryCode,
      available: true,
      hasAnyConfiguredAnywhere: true,
    });
  }, [
    effectiveSelectedMode,
    activeCountryCode,
    onSelectionChange,
  ]);

  const handleSelectMode = (mode: CustomerShippingMode) => {
    if (mode === "door_to_door" && !doorAvailable) return;
    setSelectedMode(mode);
    setPreferredShippingMode(mode);
  };

  const handleRadioKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentMode: CustomerShippingMode
  ) => {
    if (selectableMethods.length < 2) return;
    if (
      e.key === "ArrowRight" ||
      e.key === "ArrowDown" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowUp"
    ) {
      e.preventDefault();
      const idx = selectableMethods.indexOf(currentMode);
      const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
      const nextIdx = (idx + delta + selectableMethods.length) % selectableMethods.length;
      const nextMode = selectableMethods[nextIdx];
      handleSelectMode(nextMode);
      const nextTestId =
        nextMode === "door_to_door"
          ? "pdp-shipping-mode-door-to-door"
          : "pdp-shipping-mode-fob";
      e.currentTarget.parentElement
        ?.querySelector<HTMLButtonElement>(`[data-testid="${nextTestId}"]`)
        ?.focus();
    }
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

  const isDoorSelected = effectiveSelectedMode === "door_to_door";
  const isFobSelected = effectiveSelectedMode === "fob";

  const merchandiseSubtotal = Math.round((unitPrice * safeQty + Number.EPSILON) * 100) / 100;
  const activeDoorRatePerPiece =
    isDoorSelected && doorAvailable ? resolvedDoorRate.rateUsd : null;

  const shippingTotalExact =
    activeDoorRatePerPiece !== null
      ? Math.round((activeDoorRatePerPiece * safeQty + Number.EPSILON) * 1e8) / 1e8
      : null;

  const shippingTotal =
    shippingTotalExact !== null
      ? Math.round((shippingTotalExact + Number.EPSILON) * 100) / 100
      : null;

  const estimatedUnitPrice = isDoorSelected
    ? activeDoorRatePerPiece !== null
      ? Math.round((unitPrice + activeDoorRatePerPiece + Number.EPSILON) * 1e8) / 1e8
      : unitPrice
    : unitPrice;

  const totalWithShipping = isDoorSelected
    ? shippingTotal !== null
      ? Math.round((merchandiseSubtotal + shippingTotal + Number.EPSILON) * 100) / 100
      : null
    : merchandiseSubtotal;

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

      {/* Controls: Two Prominent Method Cards + Searchable Destination Combobox */}
      <div className="space-y-3">
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch"
          role="radiogroup"
          aria-label="Shipping Method"
        >
          {/* Option A — DOOR TO DOOR (disabled grey state when rate is unavailable) */}
          <button
            type="button"
            role="radio"
            aria-checked={doorAvailable && isDoorSelected}
            aria-disabled={!doorAvailable}
            disabled={!doorAvailable}
            tabIndex={doorAvailable ? 0 : -1}
            aria-label="DOOR TO DOOR — Delivered to your destination by Aramex or UPS."
            onClick={() => handleSelectMode("door_to_door")}
            onKeyDown={(e) => handleRadioKeyDown(e, "door_to_door")}
            data-testid="pdp-shipping-mode-door-to-door"
            className={getShippingCardClasses(doorAvailable && isDoorSelected, !doorAvailable)}
          >
            <ShippingCardHeader
              title="DOOR TO DOOR"
              description="Delivered to your destination by Aramex or UPS."
              selected={doorAvailable && isDoorSelected}
              disabled={!doorAvailable}
            />

            <div className="mt-2.5 pt-1 flex items-center justify-between gap-2 flex-wrap">
              <div
                className={`flex items-center gap-3 flex-wrap ${!doorAvailable ? "opacity-50 grayscale" : ""}`}
                data-testid="pdp-door-to-door-carrier-logos"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brands/aramex.svg"
                  alt="Aramex"
                  width={79}
                  height={13}
                  className="h-3.5 w-auto max-w-full object-contain shrink-0 select-none"
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brands/ups.svg"
                  alt="UPS"
                  width={52}
                  height={62}
                  className="h-[22px] w-auto max-w-full object-contain shrink-0 select-none"
                />
              </div>

              {!doorAvailable && (
                <span
                  data-testid="pdp-door-to-door-unavailable-badge"
                  className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border shrink-0"
                >
                  Unavailable
                </span>
              )}
            </div>
          </button>

          {/* Option B — FOB — DISCUSS DIRECTLY (Always available, no carrier logos) */}
          <button
            type="button"
            role="radio"
            aria-checked={isFobSelected}
            aria-label="FOB — DISCUSS DIRECTLY — International shipping is arranged by the buyer. Our export team can discuss the arrangements with you."
            onClick={() => handleSelectMode("fob")}
            onKeyDown={(e) => handleRadioKeyDown(e, "fob")}
            data-testid="pdp-shipping-mode-fob"
            className={getShippingCardClasses(isFobSelected, false)}
          >
            <ShippingCardHeader
              title="FOB — DISCUSS DIRECTLY"
              description="International shipping is arranged by the buyer. Our export team can discuss the arrangements with you."
              selected={isFobSelected}
            />
            <p className="mt-2.5 pt-1 text-[10.5px] font-medium text-muted-foreground">
              Freight arranged separately by the buyer.
            </p>
          </button>
        </div>

        {!doorAvailable && (
          <div
            data-testid="pdp-shipping-unavailable-notice"
            className="rounded-lg border border-border/80 bg-muted/50 px-3 py-2 text-xs text-muted-foreground"
          >
            Door-to-Door delivery is not currently available for this product. Choose FOB to discuss shipping arrangements with our export team.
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

        {isDoorSelected && activeDoorRatePerPiece !== null && shippingTotal !== null ? (
          <>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground min-w-0">
                Door-to-Door Charge / Piece
              </span>
              <span
                className="font-mono font-medium text-foreground tabular-nums text-right shrink-0"
                data-testid="pdp-shipping-rate-per-piece"
              >
                {formatPrice(activeDoorRatePerPiece)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground min-w-0">
                Estimated Shipping Total ({safeQty.toLocaleString()} pcs)
              </span>
              <span
                className="font-mono font-medium text-foreground tabular-nums text-right shrink-0"
                data-testid="pdp-estimated-shipping"
              >
                {formatPrice(shippingTotal)}
              </span>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground min-w-0">
              Shipping / Freight
            </span>
            <span
              className="font-medium text-muted-foreground text-right shrink-0"
              data-testid="pdp-shipping-rate-per-piece"
            >
              Discuss Directly (Buyer Arranged)
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2 text-xs">
          <span className="font-semibold text-foreground min-w-0">Estimated Unit Price</span>
          <span
            className="font-mono font-bold text-foreground tabular-nums text-right shrink-0"
            data-testid="pdp-estimated-price-per-piece"
          >
            {formatPrice(estimatedUnitPrice)}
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
            {isDoorSelected ? "ESTIMATED TOTAL WITH SHIPPING" : "ESTIMATED FOB TOTAL"}
          </div>
          <div
            className="text-[11px] text-muted-foreground leading-tight mt-0.5"
            data-testid="pdp-estimated-total-caption"
          >
            {isDoorSelected
              ? "Product subtotal + Door-to-Door shipping"
              : "Freight arranged separately by the buyer."}
          </div>
        </div>

        <div
          className="text-xl sm:text-2xl font-black font-mono text-primary tabular-nums text-right shrink-0 whitespace-nowrap"
          data-testid={isDoorSelected ? "pdp-estimated-total-with-shipping" : "pdp-estimated-fob-total"}
        >
          {formatPrice(totalWithShipping ?? merchandiseSubtotal)}
        </div>
      </div>
    </section>
  );
}
