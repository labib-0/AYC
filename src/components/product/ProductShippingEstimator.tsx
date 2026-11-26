"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  shippingService,
  type ShipmentSpecs,
  type ShippingSettings,
  type WeightBasedQuoteSummary,
} from "@/services/shipping.service";
import { useSiteSettings } from "@/lib/SiteSettingsContext";
import {
  calculateProductPackagingSummary,
  calculateWeightBasedShipping,
  DEFAULT_SHIPPING_RATE_PER_KG_USD,
  type ProductWeightLike,
} from "@/lib/shipping-calculator";
import { formatPrice } from "@/lib/formatters";

export interface ProductShippingEstimatorProps {
  product: ProductWeightLike & { id: string | number; name?: string };
  quantity: number;
  unitPrice: number;
  pricingMode?: "standard" | "bulk" | "full_stock";
}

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
  pricingMode = "standard",
}: ProductShippingEstimatorProps) {
  const { settings: siteSettings } = useSiteSettings();
  const [liveSettings, setLiveSettings] = useState<ShippingSettings | null>(null);
  const [backendQuote, setBackendQuote] = useState<WeightBasedQuoteSummary | null>(null);
  const [backendSpecs, setBackendSpecs] = useState<ShipmentSpecs | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    shippingService
      .getSettings()
      .then((res) => {
        if (active) setLiveSettings(res);
      })
      .catch(() => {
        // Fallback smoothly to public siteSettings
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

  const safeQty = Math.max(1, quantity);
  const merchandiseSubtotal = Math.round(safeQty * unitPrice * 100) / 100;

  const localEstimate = useMemo(
    () =>
      calculateWeightBasedShipping(
        [
          {
            product,
            quantity: safeQty,
            unitPrice,
          },
        ],
        {
          deliveryMode: "door_to_door",
          ratePerKgUsd: configuredRate,
          enabled: weightEnabled,
          merchandiseSubtotal,
        }
      ),
    [product, safeQty, unitPrice, configuredRate, weightEnabled, merchandiseSubtotal]
  );

  const localPackaging = useMemo(
    () => calculateProductPackagingSummary(product, safeQty),
    [product, safeQty]
  );

  // Synchronize authoritative backend quote & scaled packaging specs when quantity or tier changes
  useEffect(() => {
    if (!product?.id || quantity <= 0 || unitPrice <= 0) {
      setBackendQuote(null);
      setBackendSpecs(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setQuoteLoading(true);
      try {
        const res = await shippingService.getShippingQuotes({
          items: [
            {
              product_id: product.id,
              quantity: safeQty,
              pricing_mode: pricingMode,
            },
          ],
          country_code: "US",
          shipping_mode: "all",
          delivery_mode: "door_to_door",
        });
        if (!cancelled) {
          setBackendQuote(res?.weight_based ?? null);
          setBackendSpecs(res?.shipment_specs ?? null);
        }
      } catch {
        if (!cancelled) {
          setBackendQuote(null);
          setBackendSpecs(null);
        }
      } finally {
        if (!cancelled) {
          setQuoteLoading(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [product?.id, safeQty, quantity, unitPrice, pricingMode]);

  const resolvedRatePerKg = backendQuote?.rate_per_kg_usd ?? localEstimate.ratePerKgUsd;
  const resolvedWeightEnabled = backendQuote?.enabled ?? weightEnabled;
  const resolvedTotalWeightKg = backendQuote?.total_weight_kg ?? localEstimate.totalWeightKg;

  const backendDoor = backendQuote?.modes?.door_to_door;
  const shippingAvailable = Boolean(
    resolvedWeightEnabled &&
      (backendDoor ? backendDoor.available : localEstimate.isAvailable && !localEstimate.hasMissingWeights)
  );

  const shippingCost = shippingAvailable
    ? backendDoor?.available && backendDoor.shipping_cost !== null
      ? backendDoor.shipping_cost
      : resolvedTotalWeightKg !== null
      ? Math.round(resolvedTotalWeightKg * resolvedRatePerKg * 100) / 100
      : null
    : null;

  const estimatedTotal =
    shippingCost !== null
      ? backendDoor?.total_payable ??
        Math.round((merchandiseSubtotal + shippingCost) * 100) / 100
      : merchandiseSubtotal;

  const shippingPerPiece =
    shippingCost !== null && safeQty > 0
      ? backendDoor?.shipping_per_piece ??
        Math.round((shippingCost / safeQty) * 100) / 100
      : null;

  const estimatedPricePerPiece =
    shippingAvailable && shippingPerPiece !== null && safeQty > 0
      ? backendDoor?.effective_unit_price_with_shipping ??
        Math.round((estimatedTotal / safeQty) * 100) / 100
      : unitPrice;

  const rawCbm = backendSpecs?.total_cbm ?? backendSpecs?.cbm ?? localPackaging.totalCbm;
  const displayCbm = formatCbmVolume(rawCbm !== undefined && rawCbm !== null ? Number(rawCbm) : null);

  const rawGrossWeight = backendSpecs?.gross_weight ?? localPackaging.grossWeightKg;
  const displayGrossWeight = formatWeightKg(
    rawGrossWeight !== undefined && rawGrossWeight !== null ? Number(rawGrossWeight) : null
  );

  const packagingItems = [
    displayCbm ? { label: "Package Volume", value: displayCbm } : null,
    displayGrossWeight ? { label: "Gross Weight", value: displayGrossWeight } : null,
    shippingAvailable && shippingCost !== null
      ? {
          label: "Shipping Cost",
          value: formatPrice(shippingCost),
          testId: "pdp-estimated-shipping",
        }
      : null,
  ].filter(Boolean) as Array<{ label: string; value: string; testId?: string }>;

  return (
    <section
      aria-label="Shipping and Price Estimate"
      data-testid="pdp-shipping-estimator"
      className="rounded-lg border border-border/80 bg-card text-card-foreground divide-y divide-border/60"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 sm:px-4 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-display font-bold uppercase tracking-wider text-foreground">
          SHIPPING &amp; PRICE ESTIMATE
        </h3>
        {quoteLoading && (
          <Loader2
            size={13}
            aria-label="Updating shipping estimate"
            className="animate-spin text-muted-foreground shrink-0"
          />
        )}
      </div>

      {/* A. Top Summary Metrics */}
      {packagingItems.length > 0 && (
        <div
          data-testid="pdp-packaging-summary"
          className={`grid grid-cols-1 ${
            packagingItems.length === 3
              ? "sm:grid-cols-3"
              : packagingItems.length === 2
              ? "sm:grid-cols-2"
              : ""
          } divide-y sm:divide-y-0 sm:divide-x divide-border/60`}
        >
          {packagingItems.map((item) => (
            <div
              key={item.label}
              className="px-3.5 py-2 sm:px-4 flex sm:block items-baseline justify-between gap-2"
            >
              <span className="text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground block">
                {item.label}
              </span>
              <span
                data-testid={item.testId}
                className="font-mono text-xs sm:text-[13px] font-semibold text-foreground tabular-nums text-right sm:text-left sm:mt-0.5 block"
              >
                {item.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {(!shippingAvailable || shippingCost === null) && (
        <p
          data-testid="pdp-shipping-unavailable"
          className="px-3.5 py-2 sm:px-4 text-xs text-muted-foreground"
        >
          Shipping arrangements are confirmed at checkout.
        </p>
      )}

      {/* B. Per-Piece Price Breakdown */}
      <div className="px-3.5 py-2.5 sm:px-4 space-y-1.5 text-xs">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-muted-foreground">Product Price / Piece</span>
          <span className="font-mono text-foreground tabular-nums text-right">
            {formatPrice(unitPrice)}
          </span>
        </div>
        {shippingAvailable && shippingPerPiece !== null && (
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">Shipping / Piece</span>
            <span className="font-mono text-foreground tabular-nums text-right">
              {formatPrice(shippingPerPiece)}
            </span>
          </div>
        )}
        <div className="pt-1.5 border-t border-border/50 flex items-baseline justify-between gap-3">
          <span className="font-semibold text-foreground">Estimated Unit Price</span>
          <span
            data-testid="pdp-estimated-price-per-piece"
            className="font-mono font-semibold text-foreground tabular-nums text-right"
          >
            {formatPrice(estimatedPricePerPiece)}
          </span>
        </div>
      </div>

      {/* C. Estimated Total with Shipping */}
      <div className="px-3.5 py-3 sm:px-4 sm:py-3.5 space-y-1">
        <div className="flex items-start sm:items-baseline justify-between gap-3">
          <span className="min-w-0 text-[11px] sm:text-xs font-display font-bold uppercase tracking-wider text-foreground leading-snug">
            ESTIMATED TOTAL WITH SHIPPING
          </span>
          <span
            data-testid="pdp-estimated-total-with-shipping"
            className="shrink-0 text-xl sm:text-2xl font-black font-mono text-primary tabular-nums text-right"
          >
            {formatPrice(estimatedTotal)}
          </span>
        </div>
        <p
          data-testid="pdp-estimated-total-caption"
          className="text-[11px] text-muted-foreground leading-snug"
        >
          Product subtotal + shipping cost
        </p>
      </div>
    </section>
  );
}
