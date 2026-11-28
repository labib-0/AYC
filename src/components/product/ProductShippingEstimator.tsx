"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useOptionalPreferences } from "@/lib/PreferencesContext";
import { findCountry } from "@/lib/data/countries";
import { formatPrice } from "@/lib/formatters";
import ProductCountryCombobox from "@/components/product/ProductCountryCombobox";
import {
  getPreferredShippingCountryCode,
  getStoredShippingMethodPreference,
  setPreferredShippingCountryCode,
  setPreferredShippingMode,
} from "@/lib/checkout/checkout-draft";
import {
  CustomerPerPieceShippingMethod,
  ProductShippingPricingLike,
  normalizeShippingCountryCode,
  resolveProductPerPieceShippingRate,
} from "@/lib/shipping-calculator";

export interface ProductShippingEstimatorSelection {
  shippingMethod: CustomerPerPieceShippingMethod;
  countryCode: string | null;
  countryName: string;
  rateUsd: number | null;
  shippingCost: number | null;
  shippingTotal: number | null;
  totalWithShipping: number | null;
  shippingAvailable: boolean;
  shippingUnavailable: boolean;
}

export interface ProductShippingEstimatorProps {
  product: ProductShippingPricingLike & {
    id?: string | number;
    name?: string;
    shippingSeaCargoDefaultUsd?: number | null;
    shipping_sea_cargo_default_usd?: number | null;
  };
  quantity: number;
  unitPrice?: number;
  merchandiseSubtotal?: number;
  selectedMethod?: CustomerPerPieceShippingMethod;
  selectedCountryCode?: string | null;
  onSelectionChange?: (selection: ProductShippingEstimatorSelection) => void;
  className?: string;
}

export default function ProductShippingEstimator({
  product,
  quantity,
  unitPrice = 0,
  merchandiseSubtotal,
  selectedMethod: controlledMethod,
  selectedCountryCode: controlledCountryCode,
  onSelectionChange,
  className = "",
}: ProductShippingEstimatorProps) {
  const preferencesContext = useOptionalPreferences();
  const headerCountryCode = normalizeShippingCountryCode(preferencesContext?.preferences?.countryCode);
  const prefsLoaded = preferencesContext ? preferencesContext.isLoaded : true;
  const updateLocation = preferencesContext?.updateLocation;

  const [internalMethod, setInternalMethod] = useState<CustomerPerPieceShippingMethod>("fob");
  const [internalCountryCode, setInternalCountryCode] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const hasHydratedRef = useRef(false);
  const lastHeaderCountryRef = useRef<string | null>(headerCountryCode);

  const safeQty = Math.max(0, Number.isFinite(Number(quantity)) ? Math.floor(Number(quantity)) : 0);
  const effectiveUnitPrice = Number.isFinite(Number(unitPrice)) ? Number(unitPrice) : 0;
  const effectiveMerchSubtotal =
    merchandiseSubtotal !== undefined && Number.isFinite(merchandiseSubtotal)
      ? merchandiseSubtotal
      : Math.round(safeQty * effectiveUnitPrice * 1e8) / 1e8;

  // Hydrate destination country & shipping preference once on mount without clobbering user toggles later
  useEffect(() => {
    if (!prefsLoaded) return;
    if (!hasHydratedRef.current) {
      hasHydratedRef.current = true;
      const storedMode = getStoredShippingMethodPreference();
      const storedCountry = normalizeShippingCountryCode(getPreferredShippingCountryCode());
      const resolvedInitialCountry = headerCountryCode || storedCountry || null;
      lastHeaderCountryRef.current = headerCountryCode;
      setInternalCountryCode(resolvedInitialCountry);
      setInternalMethod(storedMode || "door_to_door");
      setHydrated(true);
      return;
    }

    if (headerCountryCode !== lastHeaderCountryRef.current) {
      lastHeaderCountryRef.current = headerCountryCode;
      if (headerCountryCode) {
        setInternalCountryCode(headerCountryCode);
      }
    }
  }, [prefsLoaded, headerCountryCode]);

  const activeCountryCode =
    controlledCountryCode !== undefined
      ? normalizeShippingCountryCode(controlledCountryCode)
      : internalCountryCode ?? headerCountryCode;

  const activeCountryInfo = useMemo(
    () => (activeCountryCode ? findCountry(activeCountryCode) : undefined),
    [activeCountryCode]
  );
  const countryLabel = activeCountryInfo?.name || activeCountryCode || "";

  const courierResolution = useMemo(
    () => resolveProductPerPieceShippingRate(product, "door_to_door", activeCountryCode),
    [product, activeCountryCode]
  );

  const seaCargoResolution = useMemo(
    () => resolveProductPerPieceShippingRate(product, "sea_cargo", activeCountryCode),
    [product, activeCountryCode]
  );

  const courierAvailable = courierResolution.available && courierResolution.rateUsd !== null;
  const courierShippingTotal = useMemo(() => {
    if (!courierAvailable || courierResolution.rateUsd === null) return null;
    return Math.round(safeQty * courierResolution.rateUsd * 1e8) / 1e8;
  }, [courierAvailable, courierResolution.rateUsd, safeQty]);

  const courierGrandTotal = useMemo(() => {
    if (courierShippingTotal === null) return null;
    return Math.round((effectiveMerchSubtotal + courierShippingTotal) * 1e8) / 1e8;
  }, [effectiveMerchSubtotal, courierShippingTotal]);

  const seaCargoAvailable = seaCargoResolution.available && seaCargoResolution.rateUsd !== null;
  const seaCargoShippingTotal = useMemo(() => {
    if (!seaCargoAvailable || seaCargoResolution.rateUsd === null) return null;
    return Math.round(safeQty * seaCargoResolution.rateUsd * 1e8) / 1e8;
  }, [seaCargoAvailable, seaCargoResolution.rateUsd, safeQty]);

  const seaCargoGrandTotal = useMemo(() => {
    if (seaCargoShippingTotal === null) return null;
    return Math.round((effectiveMerchSubtotal + seaCargoShippingTotal) * 1e8) / 1e8;
  }, [effectiveMerchSubtotal, seaCargoShippingTotal]);

  const requestedMethod = controlledMethod !== undefined ? controlledMethod : internalMethod;
  const effectiveMethod: CustomerPerPieceShippingMethod =
    requestedMethod === "door_to_door" && !courierAvailable
      ? "fob"
      : requestedMethod === "sea_cargo" && !seaCargoAvailable
      ? "fob"
      : requestedMethod;

  const isDoorSelected = effectiveMethod === "door_to_door" && courierAvailable;
  const isSeaSelected = effectiveMethod === "sea_cargo" && seaCargoAvailable;
  const isFobSelected = effectiveMethod === "fob";

  const activeShippingTotal = isDoorSelected
    ? courierShippingTotal
    : isSeaSelected
    ? seaCargoShippingTotal
    : 0;
  const activeRateUsd = isDoorSelected
    ? courierResolution.rateUsd
    : isSeaSelected
    ? seaCargoResolution.rateUsd
    : null;
  const activeGrandTotal = isDoorSelected
    ? courierGrandTotal
    : isSeaSelected
    ? seaCargoGrandTotal
    : Math.round(effectiveMerchSubtotal * 1e8) / 1e8;
  const isPricedSelected = isDoorSelected || isSeaSelected;

  // Emit unified shipping selection back to PDP order summary & Add-to-Cart action
  const onSelectionChangeRef = useRef(onSelectionChange);
  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
  }, [onSelectionChange]);
  const lastEmittedKeyRef = useRef<string>("");

  useEffect(() => {
    if (!hydrated && controlledMethod === undefined) return;
    const payload: ProductShippingEstimatorSelection = {
      shippingMethod: effectiveMethod,
      countryCode: activeCountryCode,
      countryName: countryLabel,
      rateUsd: activeRateUsd,
      shippingCost: isPricedSelected ? activeShippingTotal : 0,
      shippingTotal: isPricedSelected ? activeShippingTotal : 0,
      totalWithShipping: activeGrandTotal,
      shippingAvailable: isDoorSelected ? courierAvailable : isSeaSelected ? seaCargoAvailable : true,
      shippingUnavailable: isDoorSelected ? !courierAvailable : isSeaSelected ? !seaCargoAvailable : false,
    };
    const key = JSON.stringify(payload);
    if (key === lastEmittedKeyRef.current) return;
    lastEmittedKeyRef.current = key;
    onSelectionChangeRef.current?.(payload);
  }, [
    hydrated,
    controlledMethod,
    effectiveMethod,
    activeCountryCode,
    countryLabel,
    activeRateUsd,
    isDoorSelected,
    isSeaSelected,
    isPricedSelected,
    activeShippingTotal,
    activeGrandTotal,
    effectiveMerchSubtotal,
    courierAvailable,
    seaCargoAvailable,
  ]);

  const buildSelectionForState = (
    method: CustomerPerPieceShippingMethod,
    countryCode: string | null
  ): ProductShippingEstimatorSelection => {
    const doorRes = resolveProductPerPieceShippingRate(product, "door_to_door", countryCode);
    const doorAvail = doorRes.available && doorRes.rateUsd !== null;
    const seaRes = resolveProductPerPieceShippingRate(product, "sea_cargo", countryCode);
    const seaAvail = seaRes.available && seaRes.rateUsd !== null;

    const resolvedMethod: CustomerPerPieceShippingMethod =
      method === "door_to_door" && !doorAvail
        ? "fob"
        : method === "sea_cargo" && !seaAvail
        ? "fob"
        : method;

    const resolvedIsDoor = resolvedMethod === "door_to_door" && doorAvail;
    const resolvedIsSea = resolvedMethod === "sea_cargo" && seaAvail;
    const resolvedRate = resolvedIsDoor
      ? doorRes.rateUsd
      : resolvedIsSea
      ? seaRes.rateUsd
      : null;

    const shipTotal =
      (resolvedIsDoor || resolvedIsSea) && resolvedRate !== null
        ? Math.round(safeQty * resolvedRate * 1e8) / 1e8
        : 0;
    const grandTotal = Math.round((effectiveMerchSubtotal + shipTotal) * 1e8) / 1e8;
    const info = countryCode ? findCountry(countryCode) : undefined;
    return {
      shippingMethod: resolvedMethod,
      countryCode,
      countryName: info?.name || countryCode || "",
      rateUsd: resolvedRate,
      shippingCost: shipTotal,
      shippingTotal: shipTotal,
      totalWithShipping: grandTotal,
      shippingAvailable: resolvedIsDoor ? doorAvail : resolvedIsSea ? seaAvail : true,
      shippingUnavailable: resolvedIsDoor ? !doorAvail : resolvedIsSea ? !seaAvail : false,
    };
  };

  const handleSelectMethod = (method: CustomerPerPieceShippingMethod) => {
    if (method === "door_to_door" && !courierAvailable) return;
    if (method === "sea_cargo" && !seaCargoAvailable) return;
    setInternalMethod(method);
    setPreferredShippingMode(method);
    const nextPayload = buildSelectionForState(method, activeCountryCode);
    lastEmittedKeyRef.current = JSON.stringify(nextPayload);
    onSelectionChangeRef.current?.(nextPayload);
  };

  const handleCountryChange = (nextCode: string | null) => {
    const normalized = normalizeShippingCountryCode(nextCode);
    setInternalCountryCode(normalized);
    if (normalized) {
      setPreferredShippingCountryCode(normalized);
      if (updateLocation) {
        updateLocation(normalized);
      }
    }
    const nextPayload = buildSelectionForState(requestedMethod, normalized);
    lastEmittedKeyRef.current = JSON.stringify(nextPayload);
    onSelectionChangeRef.current?.(nextPayload);
  };

  const destinationForCopy = countryLabel || "your destination";
  const courierDescription = courierAvailable
    ? `Door-to-door courier is available for ${destinationForCopy}. Estimated costs are shown below; final quote is confirmed separately.`
    : `Door-to-door courier is unavailable for ${destinationForCopy}.`;

  const seaDescription = seaCargoAvailable
    ? `Door-to-door sea cargo is available for ${destinationForCopy}. Estimated costs are shown below; final quote is confirmed separately.`
    : `Door-to-door sea cargo is unavailable for ${destinationForCopy}.`;

  const availablePricedLabels = [
    courierAvailable ? "door-to-door courier" : null,
    seaCargoAvailable ? "sea cargo" : null,
  ].filter(Boolean);

  const deliveryInfoMessage = isSeaSelected
    ? `Door-to-door by Sea Cargo is available for ${destinationForCopy}. The estimate is shown above; import duty and destination charges are not included.`
    : isDoorSelected
    ? `Door-to-door by Courier (Aramex / UPS / DHL) is available for ${destinationForCopy}. The estimate is shown above; import duty and destination charges are not included.`
    : availablePricedLabels.length > 0
    ? `For ${destinationForCopy}, ${availablePricedLabels.join(" and ")} ${availablePricedLabels.length === 1 ? "is" : "are"} available. Select an option above, or choose FOB; the buyer arranges international shipping / freight and destination import.`
    : `For ${destinationForCopy}, door-to-door courier and sea cargo are unavailable. FOB is available; the buyer arranges international shipping / freight and destination import.`;

  return (
    <section
      className={`section ${className}`.trim()}
      aria-labelledby="delivery-title"
      data-testid="pdp-shipping-estimator"
    >
      <div className="country">
        <label htmlFor="pdp-shipping-country">1. Select destination</label>
        <ProductCountryCombobox
          id="pdp-shipping-country"
          value={activeCountryCode || ""}
          onChange={handleCountryChange}
          ariaLabel="1. Select destination"
          placeholder="Select destination country..."
        />
      </div>

      <div className="section-head" style={{ marginTop: "16px" }}>
        <h2 id="delivery-title">2. Select shipping method</h2>
        <p>Availability depends on country</p>
      </div>

      <div className="ship-options" role="radiogroup" aria-label="Shipping option">
        {/* Option 1: Door-to-door by Courier */}
        <label
          id="courierCard"
          data-testid="pdp-shipping-mode-door-to-door"
          role="radio"
          aria-checked={isDoorSelected}
          aria-disabled={!courierAvailable}
          tabIndex={courierAvailable ? 0 : -1}
          onKeyDown={(e) => {
            if (!courierAvailable) return;
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              handleSelectMethod("door_to_door");
            } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
              e.preventDefault();
              if (seaCargoAvailable) {
                handleSelectMethod("sea_cargo");
                document.getElementById("seaCard")?.focus();
              } else {
                handleSelectMethod("fob");
                document.getElementById("fobCard")?.focus();
              }
            }
          }}
          className={`ship ship-courier ${isDoorSelected ? "selected" : ""} ${!courierAvailable ? "disabled" : ""}`.trim()}
        >
          <input
            type="radio"
            name="pdp-shipping"
            value="door_to_door"
            checked={isDoorSelected}
            disabled={!courierAvailable}
            onChange={() => handleSelectMethod("door_to_door")}
          />
          <div className="ship-top">
            <span className="ship-title">Door-to-door by Courier</span>
            <span
              id="courierStatus"
              className={`status ${courierAvailable ? "ok" : ""}`.trim()}
              data-testid={courierAvailable ? "pdp-door-to-door-available-badge" : "pdp-door-to-door-unavailable-badge"}
            >
              {courierAvailable ? "Available" : "Unavailable"}
            </span>
          </div>
          <p id="courierText">{courierDescription}</p>
          <div
            className="courier-logos"
            aria-label="Supported courier carriers: Aramex, UPS, and DHL"
            data-testid="pdp-door-to-door-carrier-logos"
          >
            <span className="courier-logo-card" data-testid="pdp-courier-card-aramex" title="Aramex">
              <img
                src="/brands/aramex.svg"
                alt="Aramex"
                width={79}
                height={13}
                className="courier-logo-img courier-logo-img--aramex"
              />
            </span>
            <span className="courier-logo-card courier-logo-card--ups" data-testid="pdp-courier-card-ups" title="UPS">
              <img
                src="/brands/ups.svg"
                alt="UPS"
                width={52}
                height={62}
                className="courier-logo-img courier-logo-img--ups"
              />
              <span className="courier-ups-label" aria-hidden="true">
                UPS
              </span>
            </span>
            <span className="courier-logo-card courier-logo-card--dhl" data-testid="pdp-courier-card-dhl" title="DHL">
              <img
                src="/DHL_Logo.svg"
                alt="DHL"
                width={176}
                height={39}
                className="courier-logo-img courier-logo-img--dhl"
              />
            </span>
          </div>
          <div className="ship-cost" aria-label="Courier shipping cost estimate">
            <div className="cost-row">
              <span>Shipping per piece</span>
              <strong id="courierPerPc" data-testid="pdp-shipping-rate-per-piece">
                {courierAvailable && courierResolution.rateUsd !== null
                  ? `${formatPrice(courierResolution.rateUsd)} / pc`
                  : "Unavailable"}
              </strong>
            </div>
            <div className="cost-row">
              <span>
                Total shipping for <b id="courierQty">{safeQty.toLocaleString("en-US")}</b> pcs
              </span>
              <strong id="courierShippingTotal" data-testid="pdp-estimated-shipping">
                {courierShippingTotal !== null ? formatPrice(courierShippingTotal) : "—"}
              </strong>
            </div>
            <div className="cost-row cost-total">
              <span>Total incl. product</span>
              <strong id="courierGrandTotal">
                {courierGrandTotal !== null ? formatPrice(courierGrandTotal) : "—"}
              </strong>
            </div>
            <p className="ship-cost-note">
              {courierResolution.source === "country_override"
                ? "Destination-specific courier rate; final destination quote is confirmed separately."
                : "Product default courier rate; final destination quote is confirmed separately."}
            </p>
          </div>
        </label>

        {/* Option 2: Door-to-door by Sea Cargo */}
        <label
          id="seaCard"
          data-testid="pdp-shipping-mode-sea-cargo"
          role="radio"
          aria-checked={isSeaSelected}
          aria-disabled={!seaCargoAvailable}
          tabIndex={seaCargoAvailable ? 0 : -1}
          onKeyDown={(e) => {
            if (!seaCargoAvailable) return;
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              handleSelectMethod("sea_cargo");
            } else if ((e.key === "ArrowUp" || e.key === "ArrowLeft") && courierAvailable) {
              e.preventDefault();
              handleSelectMethod("door_to_door");
              document.getElementById("courierCard")?.focus();
            } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
              e.preventDefault();
              handleSelectMethod("fob");
              document.getElementById("fobCard")?.focus();
            }
          }}
          className={`ship ship-sea ${isSeaSelected ? "selected" : ""} ${!seaCargoAvailable ? "disabled" : ""}`.trim()}
        >
          <input
            type="radio"
            name="pdp-shipping"
            value="sea_cargo"
            checked={isSeaSelected}
            disabled={!seaCargoAvailable}
            onChange={() => handleSelectMethod("sea_cargo")}
            aria-label="Door-to-door by Sea Cargo"
          />
          <div className="ship-top">
            <span className="ship-title">
              <span className="ship-icon" aria-hidden="true">🚢</span>
              Door-to-door by Sea Cargo
            </span>
            <span
              id="seaStatus"
              className={`status ${seaCargoAvailable ? "ok" : ""}`.trim()}
              data-testid="pdp-sea-cargo-status"
            >
              {seaCargoAvailable ? "Available" : "Unavailable"}
            </span>
          </div>
          <p id="seaText">{seaDescription}</p>
          <div className="ship-cost" aria-label="Sea cargo shipping cost estimate">
            <div className="cost-row">
              <span>Shipping per piece</span>
              <strong id="seaPerPc" data-testid="pdp-sea-cargo-rate-per-piece">
                {seaCargoAvailable && seaCargoResolution.rateUsd !== null
                  ? `${formatPrice(seaCargoResolution.rateUsd)} / pc`
                  : "Unavailable"}
              </strong>
            </div>
            <div className="cost-row">
              <span>
                Total shipping for <b id="seaQty">{safeQty.toLocaleString("en-US")}</b> pcs
              </span>
              <strong id="seaShippingTotal" data-testid="pdp-sea-cargo-estimated-shipping">
                {seaCargoShippingTotal !== null ? formatPrice(seaCargoShippingTotal) : "—"}
              </strong>
            </div>
            <div className="cost-row cost-total">
              <span>Total incl. product</span>
              <strong id="seaGrandTotal" data-testid="pdp-sea-cargo-total-with-shipping">
                {seaCargoGrandTotal !== null ? formatPrice(seaCargoGrandTotal) : "—"}
              </strong>
            </div>
            <p className="ship-cost-note">
              {!seaCargoAvailable
                ? "Sea cargo delivery is unavailable until a positive per-piece rate is configured."
                : seaCargoResolution.source === "country_override"
                ? "Destination-specific sea cargo rate; final destination quote is confirmed separately."
                : "Product default sea cargo rate; final destination quote is confirmed separately."}
            </p>
          </div>
        </label>

        {/* Option 3: FOB · Chattogram, Bangladesh (Always available, no courier logos) */}
        <label
          id="fobCard"
          data-testid="pdp-shipping-mode-fob"
          role="radio"
          aria-checked={isFobSelected}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              handleSelectMethod("fob");
            } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
              if (seaCargoAvailable) {
                e.preventDefault();
                handleSelectMethod("sea_cargo");
                document.getElementById("seaCard")?.focus();
              } else if (courierAvailable) {
                e.preventDefault();
                handleSelectMethod("door_to_door");
                document.getElementById("courierCard")?.focus();
              }
            }
          }}
          className={`ship ${isFobSelected ? "selected" : ""}`.trim()}
        >
          <input
            type="radio"
            name="pdp-shipping"
            value="fob"
            checked={isFobSelected}
            onChange={() => handleSelectMethod("fob")}
          />
          <div className="ship-top">
            <span className="ship-title">FOB · Chattogram, Bangladesh</span>
            <span className="status ok">Available</span>
          </div>
          <p>
            Buyer arranges international shipping / freight and destination import. Shipping cost is not included in the total order value.
          </p>
        </label>
      </div>

      <div className="info" id="deliveryInfo" data-testid="pdp-shipping-delivery-info">
        {deliveryInfoMessage}
      </div>
    </section>
  );
}
