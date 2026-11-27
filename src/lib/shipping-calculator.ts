import { calculateCartonCbm } from "./services/shipping-package";

export const DEFAULT_SHIPPING_RATE_PER_KG_USD = 12.0;

export const WEIGHT_TO_KG: Record<"kg" | "g" | "lbs", number> = {
  kg: 1.0,
  g: 0.001,
  lbs: 0.45359237,
};

export type WeightUnit = keyof typeof WEIGHT_TO_KG;

export type ShippingDeliveryMode =
  | "door_to_door"
  | "fob"
  | "discuss_directly"
  | "aramex"
  | "pos_handover";

export interface ShippingProfileLike {
  package_quantity?: number | null;
  min_quantity?: number | null;
  quantity_max?: number | null;
  carton_count?: number | null;
  carton_length?: number | string | null;
  carton_width?: number | string | null;
  carton_height?: number | string | null;
  dimension_unit?: string | null;
  total_cbm?: number | string | null;
  gross_weight?: number | string | null;
  total_gross_weight?: number | string | null;
  weight_unit?: string | null;
  is_active?: boolean;
}

export interface ProductWeightLike {
  id?: string | number;
  name?: string;
  sku?: string;
  moq?: number | null;
  unit_weight_kg?: number | string | null;
  unitWeightKg?: number | string | null;
  effective_unit_weight_kg?: number | string | null;
  effectiveUnitWeightKg?: number | string | null;
  weight_grams?: number | string | null;
  weightGrams?: number | string | null;
  shipping_package_profiles?: ShippingProfileLike[] | null;
  shippingPackageProfiles?: ShippingProfileLike[] | null;
}

export interface ResolvedUnitWeight {
  isAvailable: boolean;
  unitWeightKg: number | null;
  unitWeightExact: number | null;
  source: "product_unit_weight_kg" | "product_weight_grams" | "package_profile" | "invalid_unit" | "missing";
  error: string | null;
}

export interface WeightCalculationLineInput {
  product: ProductWeightLike;
  quantity: number;
  unitPrice?: number;
}

export interface ShippingLineBreakdown {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitWeightKg: number | null;
  lineWeightKg: number | null;
  weightSource: ResolvedUnitWeight["source"];
  weightAvailable: boolean;
  error: string | null;
}

export interface MissingWeightProductItem {
  productId: string;
  productName: string;
  sku: string;
  reason: string;
}

export interface WeightBasedShippingCalculationResult {
  deliveryMode: ShippingDeliveryMode;
  weightShippingEnabled: boolean;
  isAvailable: boolean;
  errorMessage: string | null;
  ratePerKgUsd: number;
  appliedRatePerKgUsd: number | null;
  totalQuantity: number;
  totalWeightKg: number | null;
  shippingCost: number | null;
  shippingIncludedInPayable: boolean;
  shippingPerPiece: number | null;
  merchandiseSubtotal: number;
  netMerchandiseValue: number;
  taxAmount: number;
  totalPayable: number | null;
  effectiveUnitPriceWithShipping: number | null;
  hasMissingWeights: boolean;
  missingWeightProducts: MissingWeightProductItem[];
  lineBreakdowns: ShippingLineBreakdown[];
}

function roundTo(value: number, precision: number): number {
  const factor = Math.pow(10, precision);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Validate and normalize a weight unit. Rejects unsupported or empty units.
 */
export function normalizeWeightUnit(unit?: string | null): WeightUnit {
  if (unit === null || unit === undefined || String(unit).trim() === "") {
    throw new Error("Invalid weight unit: empty. Allowed: kg, g, lbs");
  }
  const normalized = String(unit).trim().toLowerCase();
  if (normalized === "kg" || normalized === "g" || normalized === "lbs") {
    return normalized;
  }
  throw new Error(`Invalid weight unit: '${unit}'. Allowed: kg, g, lbs`);
}

/**
 * Convert a weight measurement into kilograms (kg) using exact unit conversion factors.
 */
export function convertWeightToKg(weight: number, unit: string = "kg", precision: number = 6): number {
  if (!Number.isFinite(weight) || weight < 0) {
    throw new Error("Weight must be a finite non-negative number.");
  }
  const normalized = normalizeWeightUnit(unit);
  return roundTo(weight * WEIGHT_TO_KG[normalized], precision);
}

/**
 * Normalize mode strings identically to backend WeightBasedShippingService::normalizeDeliveryMode().
 */
export function normalizeDeliveryMode(
  shippingMethod?: string | null,
  explicitMode?: string | null,
  serviceType?: string | null
): ShippingDeliveryMode {
  const checkExplicit = String(explicitMode ?? "").trim().toLowerCase();
  if (checkExplicit !== "") {
    if (["door_to_door", "door-to-door", "door to door", "weight_based"].includes(checkExplicit)) {
      return "door_to_door";
    }
    if (checkExplicit === "fob" || checkExplicit.startsWith("fob ") || checkExplicit.includes("free on board")) {
      return "fob";
    }
    if (["discuss_directly", "discuss directly", "manual", "arrange_later"].includes(checkExplicit)) {
      return "discuss_directly";
    }
    if (checkExplicit === "aramex") {
      return "aramex";
    }
    if (["pos_handover", "pos", "handover"].includes(checkExplicit)) {
      return "pos_handover";
    }
  }

  const method = String(shippingMethod ?? "").trim().toLowerCase();
  if (method !== "") {
    if (
      method === "door_to_door" ||
      method === "door-to-door" ||
      method.includes("door to door") ||
      method.includes("door-to-door") ||
      method.includes("door_to_door") ||
      method.includes("weight-based") ||
      method.includes("weight_based")
    ) {
      return "door_to_door";
    }
    if (
      method === "fob" ||
      /\bfob\b/.test(method) ||
      method.includes("free on board") ||
      method.includes("buyer arranges")
    ) {
      return "fob";
    }
    if (
      method.includes("discuss") ||
      method === "manual" ||
      method.includes("arrange later") ||
      method.includes("separate")
    ) {
      return "discuss_directly";
    }
    if (method.includes("aramex")) {
      return "aramex";
    }
    if (
      method.includes("pos") ||
      method.includes("handover") ||
      method.includes("walkin") ||
      method.includes("pickup")
    ) {
      return "pos_handover";
    }
    if (method.includes("akij") || method.includes("sea") || method.includes("ocean")) {
      return "discuss_directly";
    }
  }

  const svc = String(serviceType ?? "").trim().toLowerCase();
  if (svc !== "") {
    if (["door_to_door", "door-to-door", "weight_based"].includes(svc)) {
      return "door_to_door";
    }
    if (svc === "fob") {
      return "fob";
    }
    if (["discuss_directly", "manual"].includes(svc)) {
      return "discuss_directly";
    }
  }

  return "discuss_directly";
}

function resolveWeightSourceProfile(
  product: ProductWeightLike,
  forQuantity?: number | null
): ShippingProfileLike | null {
  const profiles = product.shippingPackageProfiles || product.shipping_package_profiles;
  if (!Array.isArray(profiles) || profiles.length === 0) {
    return null;
  }

  const active = profiles.filter((p) => {
    const isActive = p.is_active !== false;
    const pkgQty = Number(p.package_quantity ?? p.min_quantity ?? 0);
    const grossWeight = Number(p.gross_weight ?? 0);
    return isActive && Number.isFinite(pkgQty) && pkgQty > 0 && Number.isFinite(grossWeight) && grossWeight > 0;
  });

  if (active.length === 0) {
    return null;
  }

  if (forQuantity !== null && forQuantity !== undefined && forQuantity > 0) {
    const exact = active.find(
      (p) => Number(p.package_quantity ?? p.min_quantity) === forQuantity && (p.quantity_max === null || p.quantity_max === undefined)
    );
    if (exact) return exact;

    const range = active.find((p) => {
      const minQ = Number(p.package_quantity ?? p.min_quantity ?? 0);
      const maxQ = p.quantity_max !== null && p.quantity_max !== undefined ? Number(p.quantity_max) : null;
      return maxQ !== null && forQuantity >= minQ && forQuantity <= maxQ;
    });
    if (range) return range;
  }

  const moqVal = Number(product.moq ?? 0);
  if (moqVal > 0) {
    const moqMatch = active.find((p) => Number(p.package_quantity ?? p.min_quantity) === moqVal);
    if (moqMatch) return moqMatch;
  }

  return [...active].sort(
    (a, b) => Number(a.package_quantity ?? a.min_quantity ?? 0) - Number(b.package_quantity ?? b.min_quantity ?? 0)
  )[0];
}

/**
 * Resolve single-piece unit weight in kg without fabricating any fallback weights.
 *
 * Priority:
 * 1. product.unit_weight_kg (> 0)
 * 2. product.weight_grams (> 0, converted g -> kg)
 * 3. active ShippingPackageProfile: (convertWeightToKg(gross_weight * carton_count, weight_unit) / package_quantity)
 */
export function resolveProductUnitWeight(
  product: ProductWeightLike,
  forQuantity?: number | null
): ResolvedUnitWeight {
  const rawUnitWeight = product.unit_weight_kg ?? product.unitWeightKg;
  if (rawUnitWeight !== null && rawUnitWeight !== undefined && rawUnitWeight !== "" && Number(rawUnitWeight) > 0) {
    const exact = Number(rawUnitWeight);
    if (Number.isFinite(exact) && exact > 0) {
      return {
        isAvailable: true,
        unitWeightKg: roundTo(exact, 6),
        unitWeightExact: exact,
        source: "product_unit_weight_kg",
        error: null,
      };
    }
  }

  const rawGrams = product.weight_grams ?? product.weightGrams;
  if (rawGrams !== null && rawGrams !== undefined && rawGrams !== "" && Number(rawGrams) > 0) {
    const grams = Number(rawGrams);
    if (Number.isFinite(grams) && grams > 0) {
      const exact = convertWeightToKg(grams, "g", 10);
      return {
        isAvailable: true,
        unitWeightKg: roundTo(exact, 6),
        unitWeightExact: exact,
        source: "product_weight_grams",
        error: null,
      };
    }
  }

  const profile = resolveWeightSourceProfile(product, forQuantity);
  if (profile) {
    try {
      const unit = normalizeWeightUnit(profile.weight_unit === undefined || profile.weight_unit === null ? "kg" : profile.weight_unit);
      const cartonCount = Math.max(1, Number(profile.carton_count ?? 1));
      const grossWeight = Number(profile.gross_weight ?? 0);
      const packageQty = Number(profile.package_quantity ?? profile.min_quantity ?? 0);

      if (packageQty > 0 && grossWeight > 0) {
        const totalGrossKg = convertWeightToKg(grossWeight * cartonCount, unit, 10);
        const exact = totalGrossKg / packageQty;
        if (exact > 0) {
          return {
            isAvailable: true,
            unitWeightKg: roundTo(exact, 6),
            unitWeightExact: exact,
            source: "package_profile",
            error: null,
          };
        }
      }
    } catch (err: any) {
      return {
        isAvailable: false,
        unitWeightKg: null,
        unitWeightExact: null,
        source: "invalid_unit",
        error: `Product '${product.name || "Unknown"}' has invalid package weight unit: ${err?.message || "Invalid unit"}`,
      };
    }
  }

  // Also check serializer-supplied effective_unit_weight_kg only as last resort when product sub-relations weren't attached
  const effectiveRaw = product.effective_unit_weight_kg ?? product.effectiveUnitWeightKg;
  if (effectiveRaw !== null && effectiveRaw !== undefined && effectiveRaw !== "" && Number(effectiveRaw) > 0) {
    const exact = Number(effectiveRaw);
    if (Number.isFinite(exact) && exact > 0) {
      return {
        isAvailable: true,
        unitWeightKg: roundTo(exact, 6),
        unitWeightExact: exact,
        source: "package_profile",
        error: null,
      };
    }
  }

  const name = product.name || "Product";
  const skuSuffix = product.sku ? ` (SKU: ${product.sku})` : "";
  return {
    isAvailable: false,
    unitWeightKg: null,
    unitWeightExact: null,
    source: "missing",
    error: `Product '${name}'${skuSuffix} does not have a valid shipping weight configured.`,
  };
}

/**
 * Compute authoritative client-side weight-based shipping preview matching backend math:
 * - Unrounded exact line weights summed across all selected items
 * - No ceil(), no 1 kg floor, no per-SKU charge multiplication
 * - Single final 2-decimal USD rounding
 */
export function calculateWeightBasedShipping(
  lines: WeightCalculationLineInput[],
  options?: {
    deliveryMode?: string | null;
    shippingMethod?: string | null;
    ratePerKgUsd?: number | null;
    enabled?: boolean;
    merchandiseSubtotal?: number;
    discountAmount?: number;
    taxAmount?: number;
  }
): WeightBasedShippingCalculationResult {
  const mode = normalizeDeliveryMode(options?.shippingMethod, options?.deliveryMode);
  const rawRate = options?.ratePerKgUsd;
  const ratePerKg =
    rawRate !== null && rawRate !== undefined && Number.isFinite(Number(rawRate)) && Number(rawRate) >= 0
      ? roundTo(Number(rawRate), 2)
      : DEFAULT_SHIPPING_RATE_PER_KG_USD;
  const weightEnabled = options?.enabled !== false;

  let totalQuantity = 0;
  let totalExactWeightKg = 0;
  let hasAnyWeight = false;
  let computedSubtotal = 0;
  const missingWeightProducts: MissingWeightProductItem[] = [];
  const lineBreakdowns: ShippingLineBreakdown[] = [];

  for (const line of lines) {
    const qty = Math.max(1, Math.round(Number(line.quantity) || 1));
    totalQuantity += qty;

    if (line.unitPrice !== undefined && Number.isFinite(Number(line.unitPrice))) {
      computedSubtotal += roundTo(Number(line.unitPrice) * qty, 2);
    }

    const resolved = resolveProductUnitWeight(line.product, qty);
    let lineWeightKg: number | null = null;

    if (resolved.isAvailable && resolved.unitWeightExact !== null) {
      hasAnyWeight = true;
      const lineExactKg = resolved.unitWeightExact * qty;
      lineWeightKg = roundTo(lineExactKg, 6);
      totalExactWeightKg += lineExactKg;
    } else {
      missingWeightProducts.push({
        productId: String(line.product.id ?? ""),
        productName: String(line.product.name ?? "Product"),
        sku: String(line.product.sku ?? ""),
        reason: resolved.error || "Shipping weight is not configured.",
      });
    }

    lineBreakdowns.push({
      productId: String(line.product.id ?? ""),
      productName: String(line.product.name ?? "Product"),
      sku: String(line.product.sku ?? ""),
      quantity: qty,
      unitWeightKg: resolved.unitWeightKg,
      lineWeightKg,
      weightSource: resolved.source,
      weightAvailable: resolved.isAvailable,
      error: resolved.error,
    });
  }

  const merchandiseSubtotal =
    options?.merchandiseSubtotal !== undefined
      ? roundTo(Math.max(0, Number(options.merchandiseSubtotal) || 0), 2)
      : roundTo(computedSubtotal, 2);
  const discountAmount = roundTo(Math.max(0, Number(options?.discountAmount) || 0), 2);
  const netMerchandiseValue = roundTo(Math.max(0, merchandiseSubtotal - discountAmount), 2);
  const taxAmount = roundTo(Math.max(0, Number(options?.taxAmount) || 0), 2);
  const basePayable = roundTo(netMerchandiseValue + taxAmount, 2);

  const hasMissingWeights = missingWeightProducts.length > 0;
  const totalWeightKg =
    hasAnyWeight && !hasMissingWeights
      ? roundTo(totalExactWeightKg, 6)
      : hasAnyWeight && mode !== "door_to_door"
      ? roundTo(totalExactWeightKg, 6)
      : null;

  let isAvailable = true;
  let errorMessage: string | null = null;
  let shippingCost: number | null = 0;
  let shippingIncludedInPayable = false;
  let appliedRatePerKgUsd: number | null = null;

  if (mode === "door_to_door") {
    if (!weightEnabled) {
      isAvailable = false;
      shippingCost = null;
      errorMessage = "Door-to-Door weight-based shipping is currently disabled. Please choose FOB.";
    } else if (hasMissingWeights) {
      isAvailable = false;
      shippingCost = null;
      const names = Array.from(new Set(missingWeightProducts.map((m) => m.productName))).join(", ");
      errorMessage = `Door-to-Door weight-based shipping is unavailable because package weight is not configured for: ${names}. Please choose FOB.`;
    } else {
      appliedRatePerKgUsd = ratePerKg;
      shippingCost = roundTo((totalWeightKg ?? 0) * ratePerKg, 2);
      shippingIncludedInPayable = true;
    }
  } else {
    shippingCost = 0;
    shippingIncludedInPayable = false;
  }

  const totalPayable =
    shippingCost !== null
      ? roundTo(basePayable + (shippingIncludedInPayable ? shippingCost : 0), 2)
      : null;

  const shippingPerPiece =
    shippingCost !== null && totalQuantity > 0
      ? roundTo(shippingCost / totalQuantity, 2)
      : null;

  const effectiveUnitPriceWithShipping =
    totalPayable !== null && totalQuantity > 0
      ? roundTo(totalPayable / totalQuantity, 2)
      : null;

  return {
    deliveryMode: mode,
    weightShippingEnabled: weightEnabled,
    isAvailable,
    errorMessage,
    ratePerKgUsd: ratePerKg,
    appliedRatePerKgUsd,
    totalQuantity,
    totalWeightKg,
    shippingCost,
    shippingIncludedInPayable,
    shippingPerPiece,
    merchandiseSubtotal,
    netMerchandiseValue,
    taxAmount,
    totalPayable,
    effectiveUnitPriceWithShipping,
    hasMissingWeights,
    missingWeightProducts,
    lineBreakdowns,
  };
}

export interface ProductPackagingSummary {
  isConfigured: boolean;
  cartonCount: number;
  totalCbm: number | null;
  grossWeightKg: number | null;
  weightUnit: string;
}

/**
 * Resolve proportional physical packaging metrics (CBM, cartons, gross weight in KG)
 * aligned 1:1 with backend WeightBasedShippingService::calculateLinePackagingSpecs().
 * Never computes unscaled full-carton gross weight when ordered quantity differs from a tier.
 */
export function calculateProductPackagingSummary(
  product: ProductWeightLike,
  quantity: number
): ProductPackagingSummary {
  const qty = Math.max(0, Math.floor(quantity));
  const profiles = product.shippingPackageProfiles || product.shipping_package_profiles;

  if (!Array.isArray(profiles) || profiles.length === 0 || qty <= 0) {
    const unitFallback = resolveProductUnitWeight(product, qty);
    return {
      isConfigured: false,
      cartonCount: 0,
      totalCbm: null,
      grossWeightKg:
        unitFallback.isAvailable && unitFallback.unitWeightExact !== null
          ? roundTo(unitFallback.unitWeightExact * qty, 6)
          : null,
      weightUnit: "KG",
    };
  }

  const active = profiles.filter((p) => {
    const isActive = p.is_active !== false;
    const pkgQty = Number(p.package_quantity ?? p.min_quantity ?? 0);
    const hasWeight = Number(p.gross_weight ?? 0) > 0 || Number(p.total_gross_weight ?? 0) > 0;
    const hasDims = Number(p.carton_length ?? 0) > 0 || Number(p.total_cbm ?? 0) > 0;
    return isActive && Number.isFinite(pkgQty) && pkgQty > 0 && (hasWeight || hasDims);
  });

  if (active.length === 0) {
    const unitFallback = resolveProductUnitWeight(product, qty);
    return {
      isConfigured: false,
      cartonCount: 0,
      totalCbm: null,
      grossWeightKg:
        unitFallback.isAvailable && unitFallback.unitWeightExact !== null
          ? roundTo(unitFallback.unitWeightExact * qty, 6)
          : null,
      weightUnit: "KG",
    };
  }

  const exactMatch = active.find(
    (p) =>
      Number(p.package_quantity ?? p.min_quantity) === qty &&
      (p.quantity_max === null || p.quantity_max === undefined)
  );
  const rangeMatch =
    exactMatch ??
    active.find((p) => {
      const minQ = Number(p.package_quantity ?? p.min_quantity ?? 0);
      const maxQ =
        p.quantity_max !== null && p.quantity_max !== undefined
          ? Number(p.quantity_max)
          : null;
      return maxQ !== null && qty >= minQ && qty <= maxQ;
    });

  const moqVal = Number(product.moq ?? 0);
  const fallbackProfile =
    rangeMatch ??
    (moqVal > 0
      ? active.find((p) => Number(p.package_quantity ?? p.min_quantity) === moqVal)
      : undefined) ??
    [...active].sort(
      (a, b) =>
        Number(a.package_quantity ?? a.min_quantity ?? 0) -
        Number(b.package_quantity ?? b.min_quantity ?? 0)
    )[0];

  const isExactTier = Boolean(exactMatch);
  const pkgQty = Math.max(
    1,
    Number(fallbackProfile.package_quantity ?? fallbackProfile.min_quantity ?? 1)
  );
  const profileCartons = Math.max(1, Number(fallbackProfile.carton_count ?? 1));
  const scaleFactor = isExactTier ? 1 : qty / pkgQty;
  const lineCartons = isExactTier
    ? profileCartons
    : Math.max(1, Math.ceil(scaleFactor * profileCartons));

  const singleCartonCbm = calculateCartonCbm(
    Number(fallbackProfile.carton_length ?? 0),
    Number(fallbackProfile.carton_width ?? 0),
    Number(fallbackProfile.carton_height ?? 0),
    ((fallbackProfile.dimension_unit as "cm" | "in" | "m") || "cm")
  );
  const rawTotalCbm =
    isExactTier && fallbackProfile.total_cbm && Number(fallbackProfile.total_cbm) > 0
      ? Number(fallbackProfile.total_cbm)
      : singleCartonCbm * lineCartons;
  const totalCbm = rawTotalCbm > 0 ? Number(rawTotalCbm.toFixed(4)) : null;

  let grossWeightKg: number | null = null;
  const rawGrossPerCarton = Number(fallbackProfile.gross_weight ?? 0);
  const rawTotalGross = Number(fallbackProfile.total_gross_weight ?? 0);
  try {
    const unit = normalizeWeightUnit(
      fallbackProfile.weight_unit === undefined || fallbackProfile.weight_unit === null
        ? "kg"
        : fallbackProfile.weight_unit
    );
    const tierGrossKg =
      rawGrossPerCarton > 0
        ? convertWeightToKg(rawGrossPerCarton * profileCartons, unit, 10)
        : rawTotalGross > 0
        ? convertWeightToKg(rawTotalGross, unit, 10)
        : 0;
    if (tierGrossKg > 0) {
      grossWeightKg = roundTo(tierGrossKg * scaleFactor, 6);
    }
  } catch {
    grossWeightKg = null;
  }

  if (grossWeightKg === null) {
    const unitFallback = resolveProductUnitWeight(product, qty);
    if (unitFallback.isAvailable && unitFallback.unitWeightExact !== null) {
      grossWeightKg = roundTo(unitFallback.unitWeightExact * qty, 6);
    }
  }

  return {
    isConfigured: totalCbm !== null || grossWeightKg !== null,
    cartonCount: lineCartons,
    totalCbm,
    grossWeightKg,
    weightUnit: "KG",
  };
}

// ============================================================================
// PRODUCT-SPECIFIC PER-PIECE SHIPPING PRICING ENGINE (DOOR TO DOOR, SEA CARGO & FOB)
// ============================================================================

export type CustomerPerPieceShippingMethod = "door_to_door" | "sea_cargo" | "fob";

export interface ProductShippingCountryRateLike {
  id?: string | number;
  country_code?: string | null;
  countryCode?: string | null;
  country_name?: string | null;
  door_to_door_price_usd?: number | string | null;
  doorToDoorPriceUsd?: number | string | null;
  sea_cargo_price_usd?: number | string | null;
  seaCargoPriceUsd?: number | string | null;
  fob_price_usd?: number | string | null;
  fobPriceUsd?: number | string | null;
  currency?: string | null;
  is_active?: boolean | null;
}

export interface ProductShippingPricingLike extends ProductWeightLike {
  shipping_door_to_door_default_usd?: number | string | null;
  shippingDoorToDoorDefaultUsd?: number | string | null;
  shipping_sea_cargo_default_usd?: number | string | null;
  shippingSeaCargoDefaultUsd?: number | string | null;
  shipping_fob_default_usd?: number | string | null;
  shippingFobDefaultUsd?: number | string | null;
  shipping_country_rates?: ProductShippingCountryRateLike[] | null;
  shippingCountryRates?: ProductShippingCountryRateLike[] | null;
}

export interface ResolvedPerPieceShippingRate {
  available: boolean;
  method: CustomerPerPieceShippingMethod | null;
  countryCode: string | null;
  rateUsd: number | null;
  source: "country_override" | "product_default" | "fob_discuss_directly" | "unavailable";
  error: string | null;
}

export interface PerPieceShippingLineInput {
  product: ProductShippingPricingLike;
  quantity: number;
  unitPrice?: number;
}

export interface PerPieceShippingLineBreakdown {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  method: CustomerPerPieceShippingMethod;
  countryCode: string | null;
  ratePerPieceUsd: number | null;
  lineShippingTotalUsd: number | null;
  rateSource: "country_override" | "product_default" | "fob_discuss_directly" | "unavailable";
  available: boolean;
  error: string | null;
}

export interface PerPieceOrderShippingResult {
  shippingPricingModel: "per_piece_product" | "fob_discuss_directly";
  shippingMethod: CustomerPerPieceShippingMethod | null;
  shippingMethodLabel: string;
  countryCode: string | null;
  available: boolean;
  errorMessage: string | null;
  totalQuantity: number;
  shippingCost: number | null;
  shippingPerPieceAverage: number | null;
  shippingIncludedInPayable: boolean;
  merchandiseSubtotal: number;
  netMerchandiseValue: number;
  taxAmount: number;
  otherCharges: number;
  totalPayable: number | null;
  effectiveUnitPriceWithShipping: number | null;
  missingProducts: MissingWeightProductItem[];
  lineItems: PerPieceShippingLineBreakdown[];
}

export interface CartShippingReconciliationSummary {
  status: "empty" | "uniform" | "conflict" | "incomplete";
  requiresSelection: boolean;
  hasConflictingSelections: boolean;
  preselectedMethod: CustomerPerPieceShippingMethod | null;
  preselectedCountryCode: string | null;
  distinctMethods: CustomerPerPieceShippingMethod[];
  distinctCountries: string[];
  missingSelectionCount: number;
  reason: string | null;
}

export function normalizeCustomerPerPieceShippingMethod(
  raw?: string | null
): CustomerPerPieceShippingMethod | null {
  if (!raw) return null;
  const clean = String(raw).trim().toLowerCase();
  if (!clean) return null;
  const underscored = clean.replace(/[\s\-—–]+/g, "_");
  if (
    underscored === "sea_cargo" ||
    underscored === "sea" ||
    underscored.includes("sea_cargo") ||
    underscored === "door_to_door_by_sea_cargo" ||
    underscored === "door_to_door_sea_cargo" ||
    underscored === "door_to_door_sea"
  ) {
    return "sea_cargo";
  }
  if (
    clean === "door_to_door" ||
    clean === "door-to-door" ||
    clean === "door to door" ||
    clean === "d2d" ||
    underscored.includes("door_to_door")
  ) {
    return "door_to_door";
  }
  if (
    clean === "fob" ||
    clean === "free on board" ||
    clean === "free_on_board" ||
    /^fob(\b|_|-|—)/i.test(clean)
  ) {
    return "fob";
  }
  return null;
}

export function normalizeShippingCountryCode(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = String(raw).trim().toUpperCase();
  return /^[A-Z]{2}$/.test(clean) ? clean : null;
}

export function parseExplicitShippingRate(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") {
    return null;
  }
  if (typeof raw === "boolean") {
    return null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") {
      return null;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) {
      return null;
    }
    return roundTo(num, 8);
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return roundTo(num, 8);
}

/**
 * Parse an explicit positive USD/piece rate strictly > 0 (up to 8 decimals).
 * Used for Sea Cargo so 0, negative, null, blank, or invalid inputs never make an
 * unconfigured rate appear available.
 */
export function parsePositiveShippingRate(raw: unknown): number | null {
  const parsed = parseExplicitShippingRate(raw);
  if (parsed === null || parsed <= 0) {
    return null;
  }
  return parsed;
}

export interface ProductShippingMethodAvailability {
  doorToDoorAvailableForCountry: boolean;
  seaCargoAvailableForCountry: boolean;
  fobAvailableForCountry: boolean;
  doorToDoorConfiguredAnywhere: boolean;
  seaCargoConfiguredAnywhere: boolean;
  fobConfiguredAnywhere: boolean;
  hasAnyConfiguredAnywhere: boolean;
  availableMethodsForCountry: CustomerPerPieceShippingMethod[];
  configuredMethodsAnywhere: CustomerPerPieceShippingMethod[];
}

/**
 * Determine which shipping methods are configured on a product overall and
 * specifically usable for a given destination country.
 *
 * - FOB is ALWAYS available on every product and destination.
 * - DOOR TO DOOR is available for a country iff either an active country override exists
 *   (`door_to_door_price_usd`) OR the product default (`shipping_door_to_door_default_usd`) is set.
 * - SEA CARGO is available for a country iff either an active positive country override exists
 *   (`sea_cargo_price_usd` > 0) OR a positive product default (`shipping_sea_cargo_default_usd` > 0) is set.
 */
export function evaluateProductShippingMethodAvailability(
  product: ProductShippingPricingLike | null | undefined,
  rawCountryCode?: string | null
): ProductShippingMethodAvailability {
  if (!product) {
    return {
      doorToDoorAvailableForCountry: false,
      seaCargoAvailableForCountry: false,
      fobAvailableForCountry: true,
      doorToDoorConfiguredAnywhere: false,
      seaCargoConfiguredAnywhere: false,
      fobConfiguredAnywhere: true,
      hasAnyConfiguredAnywhere: true,
      availableMethodsForCountry: ["fob"],
      configuredMethodsAnywhere: ["fob"],
    };
  }

  const overrides = product.shipping_country_rates ?? product.shippingCountryRates ?? [];
  const defaultDoor = parseExplicitShippingRate(
    product.shipping_door_to_door_default_usd ?? product.shippingDoorToDoorDefaultUsd
  );
  const defaultSea = parsePositiveShippingRate(
    product.shipping_sea_cargo_default_usd ?? product.shippingSeaCargoDefaultUsd
  );

  let anyCountryDoor = false;
  let anyCountrySea = false;
  if (Array.isArray(overrides)) {
    for (const row of overrides) {
      if (row?.is_active === false) continue;
      if (!anyCountryDoor && parseExplicitShippingRate(row?.door_to_door_price_usd ?? row?.doorToDoorPriceUsd) !== null) {
        anyCountryDoor = true;
      }
      if (!anyCountrySea && parsePositiveShippingRate(row?.sea_cargo_price_usd ?? row?.seaCargoPriceUsd) !== null) {
        anyCountrySea = true;
      }
      if (anyCountryDoor && anyCountrySea) {
        break;
      }
    }
  }

  const doorConfiguredAnywhere = defaultDoor !== null || anyCountryDoor;
  const seaConfiguredAnywhere = defaultSea !== null || anyCountrySea;
  const countryCode = normalizeShippingCountryCode(rawCountryCode);
  const doorForCountry = countryCode
    ? resolveProductPerPieceShippingRate(product, "door_to_door", countryCode).available
    : defaultDoor !== null;
  const seaForCountry = countryCode
    ? resolveProductPerPieceShippingRate(product, "sea_cargo", countryCode).available
    : defaultSea !== null;

  const availableMethodsForCountry: CustomerPerPieceShippingMethod[] = [];
  if (doorForCountry) availableMethodsForCountry.push("door_to_door");
  if (seaForCountry) availableMethodsForCountry.push("sea_cargo");
  availableMethodsForCountry.push("fob");

  const configuredMethodsAnywhere: CustomerPerPieceShippingMethod[] = [];
  if (doorConfiguredAnywhere) configuredMethodsAnywhere.push("door_to_door");
  if (seaConfiguredAnywhere) configuredMethodsAnywhere.push("sea_cargo");
  configuredMethodsAnywhere.push("fob");

  return {
    doorToDoorAvailableForCountry: doorForCountry,
    seaCargoAvailableForCountry: seaForCountry,
    fobAvailableForCountry: true,
    doorToDoorConfiguredAnywhere: doorConfiguredAnywhere,
    seaCargoConfiguredAnywhere: seaConfiguredAnywhere,
    fobConfiguredAnywhere: true,
    hasAnyConfiguredAnywhere: true,
    availableMethodsForCountry,
    configuredMethodsAnywhere,
  };
}

/**
 * Resolve authoritative shipping rate/availability for a product, method, and optional ISO-2 country.
 *
 * - FOB: Always available with null (excluded) AYC per-piece charge.
 * - DOOR TO DOOR: Country override (`door_to_door_price_usd` >= 0) -> Product default -> Unavailable.
 * - SEA CARGO: Country override (`sea_cargo_price_usd` > 0) -> Product default (`shipping_sea_cargo_default_usd` > 0) -> Unavailable.
 */
export function resolveProductPerPieceShippingRate(
  product: ProductShippingPricingLike | null | undefined,
  rawMethod?: string | null,
  rawCountryCode?: string | null
): ResolvedPerPieceShippingRate {
  const method = normalizeCustomerPerPieceShippingMethod(rawMethod);
  const countryCode = normalizeShippingCountryCode(rawCountryCode);

  if (!method) {
    return {
      available: false,
      method: null,
      countryCode,
      rateUsd: null,
      source: "unavailable",
      error: "Please select DOOR TO DOOR, SEA CARGO, or FOB shipping.",
    };
  }

  if (method === "fob") {
    return {
      available: true,
      method: "fob",
      countryCode,
      rateUsd: null,
      source: "fob_discuss_directly",
      error: null,
    };
  }

  const isSeaCargo = method === "sea_cargo";
  const unavailableError = isSeaCargo
    ? "Door-to-Door by Sea Cargo is not currently available for this product. Choose another available shipping method."
    : "Door-to-Door delivery is not currently available for this product. Choose another available shipping method.";

  if (!product) {
    return {
      available: false,
      method,
      countryCode,
      rateUsd: null,
      source: "unavailable",
      error: unavailableError,
    };
  }

  const overrides = product.shipping_country_rates ?? product.shippingCountryRates ?? [];
  if (countryCode && Array.isArray(overrides)) {
    const matched = overrides.find((row) => {
      if (row.is_active === false) return false;
      const code = normalizeShippingCountryCode(row.country_code ?? row.countryCode);
      return code === countryCode;
    });

    if (matched) {
      const overrideVal = isSeaCargo
        ? parsePositiveShippingRate(matched.sea_cargo_price_usd ?? matched.seaCargoPriceUsd)
        : parseExplicitShippingRate(matched.door_to_door_price_usd ?? matched.doorToDoorPriceUsd);
      if (overrideVal !== null) {
        return {
          available: true,
          method,
          countryCode,
          rateUsd: overrideVal,
          source: "country_override",
          error: null,
        };
      }
    }
  }

  const defaultVal = isSeaCargo
    ? parsePositiveShippingRate(product.shipping_sea_cargo_default_usd ?? product.shippingSeaCargoDefaultUsd)
    : parseExplicitShippingRate(product.shipping_door_to_door_default_usd ?? product.shippingDoorToDoorDefaultUsd);

  if (defaultVal !== null) {
    return {
      available: true,
      method,
      countryCode,
      rateUsd: defaultVal,
      source: "product_default",
      error: null,
    };
  }

  return {
    available: false,
    method,
    countryCode,
    rateUsd: null,
    source: "unavailable",
    error: unavailableError,
  };
}

/**
 * Authoritatively calculate aggregate order shipping under one consolidated shipping method & country.
 *
 * - DOOR TO DOOR / SEA CARGO: SUM(applicable_rate_per_piece * quantity), calculated once.
 * - FOB: Always available when destination country satisfies order requirements;
 *   charges $0.00 AYC shipping (`shippingIncludedInPayable: false`).
 */
export function calculatePerPieceOrderShipping(
  lines: PerPieceShippingLineInput[],
  rawMethod?: string | null,
  rawCountryCode?: string | null,
  options: {
    merchandiseSubtotal?: number;
    discountAmount?: number;
    taxAmount?: number;
    otherCharges?: number;
    requireCountry?: boolean;
  } = {}
): PerPieceOrderShippingResult {
  const method = normalizeCustomerPerPieceShippingMethod(rawMethod);
  const countryCode = normalizeShippingCountryCode(rawCountryCode);
  const methodLabel =
    method === "fob"
      ? "FOB"
      : method === "sea_cargo"
      ? "SEA CARGO"
      : method === "door_to_door"
      ? "DOOR TO DOOR"
      : "Unselected";

  let totalQuantity = 0;
  let computedSubtotal = 0;
  let aggregateShippingExact = 0;
  const lineItems: PerPieceShippingLineBreakdown[] = [];
  const missingProducts: MissingWeightProductItem[] = [];

  for (const line of lines) {
    const qty = Math.max(0, Math.round(Number(line.quantity || 0)));
    if (qty <= 0) continue;
    totalQuantity += qty;

    const unitPrice = Number(line.unitPrice ?? 0);
    if (Number.isFinite(unitPrice) && unitPrice > 0) {
      computedSubtotal += roundTo(unitPrice * qty, 2);
    }

    const pid = String(line.product?.id ?? "");
    const pName = String(line.product?.name ?? "Product");
    const pSku = String(line.product?.sku ?? "");

    if (method === "fob") {
      lineItems.push({
        productId: pid,
        productName: pName,
        sku: pSku,
        quantity: qty,
        method: "fob",
        countryCode,
        ratePerPieceUsd: null,
        lineShippingTotalUsd: null,
        rateSource: "fob_discuss_directly",
        available: true,
        error: null,
      });
      continue;
    }

    const resolved = method
      ? resolveProductPerPieceShippingRate(line.product, method, countryCode)
      : {
          available: false,
          method: null,
          countryCode,
          rateUsd: null,
          source: "unavailable" as const,
          error: "Please select DOOR TO DOOR or FOB shipping.",
        };

    if (!resolved.available || resolved.rateUsd === null || !method) {
      missingProducts.push({
        productId: pid,
        productName: pName,
        sku: pSku,
        reason: resolved.error || "Door-to-Door rate not configured.",
      });
      lineItems.push({
        productId: pid,
        productName: pName,
        sku: pSku,
        quantity: qty,
        method: method ?? "door_to_door",
        countryCode,
        ratePerPieceUsd: null,
        lineShippingTotalUsd: null,
        rateSource: "unavailable",
        available: false,
        error: resolved.error,
      });
      continue;
    }

    const rateExact = roundTo(resolved.rateUsd, 8);
    const lineShippingExact = roundTo(rateExact * qty, 8);
    aggregateShippingExact = roundTo(aggregateShippingExact + lineShippingExact, 8);
    lineItems.push({
      productId: pid,
      productName: pName,
      sku: pSku,
      quantity: qty,
      method,
      countryCode,
      ratePerPieceUsd: rateExact,
      lineShippingTotalUsd: lineShippingExact,
      rateSource: resolved.source,
      available: true,
      error: null,
    });
  }

  const merchandiseSubtotal = roundTo(
    options.merchandiseSubtotal !== undefined ? options.merchandiseSubtotal : computedSubtotal,
    2
  );
  const discountAmount = Math.min(merchandiseSubtotal, Math.max(0, roundTo(options.discountAmount ?? 0, 2)));
  const netMerchandiseValue = Math.max(0, roundTo(merchandiseSubtotal - discountAmount, 2));
  const taxAmount = Math.max(0, roundTo(options.taxAmount ?? 0, 2));
  const otherCharges = Math.max(0, roundTo(options.otherCharges ?? 0, 2));

  const missingCountry = Boolean(options.requireCountry) && !countryCode;

  if (method === "fob") {
    const available = !missingCountry && totalQuantity > 0;
    const totalPayable = available
      ? roundTo(netMerchandiseValue + taxAmount + otherCharges, 2)
      : null;
    const effectiveUnitPriceWithShipping =
      available && totalPayable !== null && totalQuantity > 0
        ? roundTo((netMerchandiseValue + taxAmount + otherCharges) / totalQuantity, 8)
        : null;

    return {
      shippingPricingModel: "fob_discuss_directly",
      shippingMethod: "fob",
      shippingMethodLabel: methodLabel,
      countryCode,
      available,
      errorMessage: missingCountry ? "Please select a shipping destination country." : null,
      totalQuantity,
      shippingCost: 0,
      shippingPerPieceAverage: null,
      shippingIncludedInPayable: false,
      merchandiseSubtotal,
      netMerchandiseValue,
      taxAmount,
      otherCharges,
      totalPayable,
      effectiveUnitPriceWithShipping,
      missingProducts: [],
      lineItems,
    };
  }

  const available = Boolean(method) && !missingCountry && missingProducts.length === 0 && totalQuantity > 0;
  const shippingCost = available ? roundTo(aggregateShippingExact, 2) : null;
  const shippingPerPieceAverage = available && totalQuantity > 0
    ? roundTo(aggregateShippingExact / totalQuantity, 8)
    : null;
  const totalPayable = available && shippingCost !== null
    ? roundTo(netMerchandiseValue + taxAmount + shippingCost + otherCharges, 2)
    : null;
  const effectiveUnitPriceWithShipping = available && totalPayable !== null && totalQuantity > 0
    ? roundTo((netMerchandiseValue + taxAmount + aggregateShippingExact + otherCharges) / totalQuantity, 8)
    : null;

  let errorMessage: string | null = null;
  if (!method) {
    errorMessage = "Please select a shipping method (DOOR TO DOOR, SEA CARGO, or FOB).";
  } else if (missingCountry) {
    errorMessage = "Please select a shipping destination country.";
  } else if (missingProducts.length > 0) {
    errorMessage =
      method === "sea_cargo"
        ? "Door-to-Door by Sea Cargo is not currently available for all items. Choose another available shipping method."
        : "Door-to-Door delivery is not currently available for all items. Choose another available shipping method.";
  }

  return {
    shippingPricingModel: "per_piece_product",
    shippingMethod: method,
    shippingMethodLabel: methodLabel,
    countryCode,
    available,
    errorMessage,
    totalQuantity,
    shippingCost,
    shippingPerPieceAverage,
    shippingIncludedInPayable: true,
    merchandiseSubtotal,
    netMerchandiseValue,
    taxAmount,
    otherCharges,
    totalPayable,
    effectiveUnitPriceWithShipping,
    missingProducts,
    lineItems,
  };
}

/**
 * Analyze cart items to determine whether Checkout can auto-preselect Case A
 * or must ask the customer for a single consolidated shipping selection (Cases B & C).
 */
export function analyzeCartShippingReconciliation(
  items: Array<{
    shipping_method?: string | null;
    shipping_country_code?: string | null;
  }>
): CartShippingReconciliationSummary {
  if (!items || items.length === 0) {
    return {
      status: "empty",
      requiresSelection: true,
      hasConflictingSelections: false,
      preselectedMethod: null,
      preselectedCountryCode: null,
      distinctMethods: [],
      distinctCountries: [],
      missingSelectionCount: 0,
      reason: null,
    };
  }

  const methods: CustomerPerPieceShippingMethod[] = [];
  const countries: string[] = [];
  let missingSelectionCount = 0;

  for (const item of items) {
    const method = normalizeCustomerPerPieceShippingMethod(item.shipping_method);
    const country = normalizeShippingCountryCode(item.shipping_country_code);
    if (!method || !country) {
      missingSelectionCount++;
    }
    if (method && !methods.includes(method)) {
      methods.push(method);
    }
    if (country && !countries.includes(country)) {
      countries.push(country);
    }
  }

  if (missingSelectionCount === 0 && methods.length === 1 && countries.length === 1) {
    return {
      status: "uniform",
      requiresSelection: false,
      hasConflictingSelections: false,
      preselectedMethod: methods[0],
      preselectedCountryCode: countries[0],
      distinctMethods: methods,
      distinctCountries: countries,
      missingSelectionCount: 0,
      reason: null,
    };
  }

  const hasConflict = methods.length > 1 || countries.length > 1;
  return {
    status: hasConflict ? "conflict" : "incomplete",
    requiresSelection: true,
    hasConflictingSelections: hasConflict,
    preselectedMethod: methods.length === 1 ? methods[0] : null,
    preselectedCountryCode: countries.length === 1 ? countries[0] : null,
    distinctMethods: methods,
    distinctCountries: countries,
    missingSelectionCount,
    reason: hasConflict
      ? "Items in your cart have differing shipping methods or destination countries. Please select one consolidated shipping method and country for this order."
      : "Please select one shipping method (DOOR TO DOOR, SEA CARGO, or FOB) and destination country for your order.",
  };
}
