import { Product } from "@/types";
import { formatPrice } from "./formatters";

/**
 * Authoritative resolution of the default eligible customer unit price at MOQ.
 * Used across storefront product cards, category listings, search results, and recommendations.
 * 
 * Rules:
 * 1. Checks authoritative backend MOQ price fields:
 *    - defaultEligibleMoqUnitPrice / default_eligible_moq_unit_price
 *    - moqUnitPrice / moq_unit_price
 *    - standardPrice / standard_price
 *    - wholesalePrice / wholesale_price
 * 2. If pricing tiers exist, finds the tier that covers MOQ:
 *    (moq >= tier.min_quantity && (tier.max_quantity === null || moq <= tier.max_quantity))
 * 3. Fallback to product.price if valid and positive.
 * 4. NEVER uses internal Purchase Price or Cost Price.
 * 5. NEVER chooses an ineligible full-stock price or disabled bulk tier as the default card price.
 * 6. Returns null if unpriced.
 */
export function getDefaultEligibleMoqUnitPrice(product: Product | any | null | undefined): number | null {
  if (!product) return null;

  // 1. Authoritative Backend Fields
  const backendMoqPrice =
    product.defaultEligibleMoqUnitPrice ??
    product.default_eligible_moq_unit_price ??
    product.moqUnitPrice ??
    product.moq_unit_price;

  if (backendMoqPrice !== undefined && backendMoqPrice !== null && !isNaN(Number(backendMoqPrice)) && Number(backendMoqPrice) > 0) {
    return Number(backendMoqPrice);
  }

  // 2. Standard Wholesale Base Price
  const standardPrice =
    product.standardPrice !== undefined && product.standardPrice !== null && !isNaN(Number(product.standardPrice)) && Number(product.standardPrice) > 0
      ? Number(product.standardPrice)
      : product.standard_price !== undefined && product.standard_price !== null && !isNaN(Number(product.standard_price)) && Number(product.standard_price) > 0
      ? Number(product.standard_price)
      : product.wholesalePrice !== undefined && product.wholesalePrice !== null && !isNaN(Number(product.wholesalePrice)) && Number(product.wholesalePrice) > 0
      ? Number(product.wholesalePrice)
      : product.wholesale_price !== undefined && product.wholesale_price !== null && !isNaN(Number(product.wholesale_price)) && Number(product.wholesale_price) > 0
      ? Number(product.wholesale_price)
      : null;

  if (standardPrice !== null && standardPrice > 0) {
    return standardPrice;
  }

  // 3. Pricing Tiers: match tier for MOQ
  const moq = Math.max(1, Number(product.moq) || 1);
  const tiers = Array.isArray(product.pricingTiers)
    ? product.pricingTiers
    : Array.isArray(product.pricing_tiers)
    ? product.pricing_tiers
    : [];

  if (tiers.length > 0) {
    const moqTier = tiers.find((t: any) => {
      const min = Number(t.minQuantity ?? t.min_quantity ?? 0);
      const max = t.maxQuantity ?? t.max_quantity;
      const price = Number(t.unitPrice ?? t.unit_price ?? 0);
      return price > 0 && moq >= min && (max === null || max === undefined || moq <= Number(max));
    });
    if (moqTier) {
      return Number(moqTier.unitPrice ?? moqTier.unit_price);
    }

    const firstValidTier = [...tiers]
      .filter((t: any) => Number(t.unitPrice ?? t.unit_price ?? 0) > 0)
      .sort((a: any, b: any) => Number(a.minQuantity ?? a.min_quantity ?? 0) - Number(b.minQuantity ?? b.min_quantity ?? 0))[0];
    if (firstValidTier) {
      return Number(firstValidTier.unitPrice ?? firstValidTier.unit_price);
    }
  }

  // 4. Fallback to product.price if valid
  if (product.price !== undefined && product.price !== null && !isNaN(Number(product.price)) && Number(product.price) > 0) {
    return Number(product.price);
  }

  return null;
}

/**
 * Authoritative quantity-based tier price resolution engine.
 * Calculates the exact unit price applicable for a specific product and requested quantity.
 * 
 * Rules:
 * 1. Full-Stock Price:
 *    - Applicable ONLY when Full Stock is eligible AND quantity satisfies full-stock qualification
 *      (e.g., quantity equals or exceeds available stock / complete package stock).
 * 2. Bulk Tier Price:
 *    - Applicable ONLY when Bulk Pricing is enabled AND quantity >= bulk_threshold.
 *    - Disabled bulk tiers are completely ignored.
 * 3. Intermediate Pricing Tiers:
 *    - Matches applicable quantity range if configured.
 * 4. Standard / MOQ Wholesale Price:
 *    - Applies for quantities >= MOQ up to the next tier threshold.
 */
export function calculateApplicableUnitPrice(
  product: Product | any | null | undefined,
  quantity: number,
  pricingMode?: string
): number | null {
  if (!product || quantity <= 0) return null;

  const moq = Math.max(1, Number(product.moq) || 1);
  const standardPrice = getDefaultEligibleMoqUnitPrice(product);

  const availableStock = product.availableStock !== undefined && product.availableStock !== null
    ? Number(product.availableStock)
    : product.available_stock !== undefined && product.available_stock !== null
    ? Number(product.available_stock)
    : Number(product.stock ?? 0);

  const completeStock = product.completePackageStock !== undefined && product.completePackageStock !== null
    ? Number(product.completePackageStock)
    : product.complete_package_stock !== undefined && product.complete_package_stock !== null
    ? Number(product.complete_package_stock)
    : availableStock;

  const eligibleFullStockQty =
    product.fullStockQuantity !== undefined && product.fullStockQuantity !== null && Number(product.fullStockQuantity) > 0
      ? Number(product.fullStockQuantity)
      : product.full_stock_quantity !== undefined && product.full_stock_quantity !== null && Number(product.full_stock_quantity) > 0
      ? Number(product.full_stock_quantity)
      : completeStock > 0
      ? completeStock
      : availableStock;

  const rawFsPrice = product.configuredFullStockPrice ?? product.fullStockPrice ?? product.full_stock_price;
  const fsPrice = rawFsPrice !== undefined && rawFsPrice !== null && !isNaN(Number(rawFsPrice)) && Number(rawFsPrice) > 0
    ? Number(rawFsPrice)
    : null;

  const rawBulkMin = product.bulkThreshold ?? product.bulk_threshold ?? product.bulkMinimumQuantity ?? product.bulk_minimum_quantity;
  const bulkMin = rawBulkMin !== undefined && rawBulkMin !== null && !isNaN(Number(rawBulkMin)) ? Number(rawBulkMin) : null;
  const rawBulkPrice = product.bulkPrice ?? product.bulk_price ?? product.bulkUnitPrice ?? product.bulk_unit_price;
  const bulkPrice = rawBulkPrice !== undefined && rawBulkPrice !== null && !isNaN(Number(rawBulkPrice)) ? Number(rawBulkPrice) : null;
  const bulkExplicitlyDisabled = product.bulkPricingEnabled === false || product.bulk_pricing_enabled === false;
  const hasBulkTier = !bulkExplicitlyDisabled && bulkMin !== null && bulkMin >= moq && bulkPrice !== null && bulkPrice > 0;

  // Full Stock Eligibility
  const isExplicitlyEligible = product.isFullStockEligible ?? product.is_full_stock_eligible;
  let isFullStockEligible = false;
  if (isExplicitlyEligible !== undefined) {
    isFullStockEligible = Boolean(isExplicitlyEligible) && fsPrice !== null;
  }
  if (!isFullStockEligible && fsPrice !== null && availableStock > 0) {
    if (hasBulkTier && bulkMin !== null) {
      isFullStockEligible = availableStock >= bulkMin;
    } else {
      isFullStockEligible = availableStock >= moq;
    }
  }

  // 1. Full-Stock Price Evaluation (Priority 1: takes precedence over Bulk Tier)
  const isFullStockQty = quantity > 0 && (
    (eligibleFullStockQty > 0 && quantity === eligibleFullStockQty) ||
    (availableStock > 0 && quantity === availableStock) ||
    (completeStock > 0 && quantity === completeStock)
  );
  if (isFullStockEligible && fsPrice !== null && (pricingMode === "full_stock" || isFullStockQty)) {
    if (isFullStockQty) {
      const resolvedFsPrice = standardPrice !== null ? Math.min(fsPrice, standardPrice) : fsPrice;
      return resolvedFsPrice;
    }
  }

  // 2. Bulk Tier Price Evaluation (Priority 2)
  if (hasBulkTier && bulkMin !== null && bulkPrice !== null) {
    if (quantity >= bulkMin || pricingMode === "bulk") {
      return bulkPrice;
    }
  }

  // 3. Intermediate Pricing Tiers
  const tiers = Array.isArray(product.pricingTiers)
    ? product.pricingTiers
    : Array.isArray(product.pricing_tiers)
    ? product.pricing_tiers
    : [];

  if (tiers.length > 0) {
    const matchedTier = tiers.find((t: any) => {
      const min = Number(t.minQuantity ?? t.min_quantity ?? 0);
      const max = t.maxQuantity ?? t.max_quantity;
      const price = Number(t.unitPrice ?? t.unit_price ?? 0);
      return price > 0 && quantity >= min && (max === null || max === undefined || quantity <= Number(max));
    });
    if (matchedTier) {
      return Number(matchedTier.unitPrice ?? matchedTier.unit_price);
    }
  }

  // 4. Default Standard Wholesale Price (Priority 3)
  return standardPrice;
}

/**
 * Return friendly label for current quantity's pricing tier.
 * Priority:
 * 1. Full Stock Tier when purchasing full eligible inventory. Precedes Bulk Tier.
 * 2. Bulk Tier when quantity >= bulk threshold (or matching intermediate volume tier).
 * 3. Standard Tier otherwise.
 */
export function getApplicableTierLabel(
  product: Product | any | null | undefined,
  quantity: number,
  pricingMode?: string
): "Standard Tier" | "Bulk Tier" | "Full Stock Tier" {
  if (!product || quantity <= 0) return "Standard Tier";

  const moq = Math.max(1, Number(product.moq) || 1);
  const standardPrice = getDefaultEligibleMoqUnitPrice(product);

  const availableStock = product.availableStock !== undefined && product.availableStock !== null
    ? Number(product.availableStock)
    : product.available_stock !== undefined && product.available_stock !== null
    ? Number(product.available_stock)
    : Number(product.stock ?? 0);

  const completeStock = product.completePackageStock !== undefined && product.completePackageStock !== null
    ? Number(product.completePackageStock)
    : product.complete_package_stock !== undefined && product.complete_package_stock !== null
    ? Number(product.complete_package_stock)
    : availableStock;

  const eligibleFullStockQty =
    product.fullStockQuantity !== undefined && product.fullStockQuantity !== null && Number(product.fullStockQuantity) > 0
      ? Number(product.fullStockQuantity)
      : product.full_stock_quantity !== undefined && product.full_stock_quantity !== null && Number(product.full_stock_quantity) > 0
      ? Number(product.full_stock_quantity)
      : completeStock > 0
      ? completeStock
      : availableStock;

  const rawFsPrice = product.configuredFullStockPrice ?? product.fullStockPrice ?? product.full_stock_price;
  const fsPrice = rawFsPrice !== undefined && rawFsPrice !== null && !isNaN(Number(rawFsPrice)) && Number(rawFsPrice) > 0 ? Number(rawFsPrice) : null;

  const rawBulkMin = product.bulkThreshold ?? product.bulk_threshold ?? product.bulkMinimumQuantity ?? product.bulk_minimum_quantity;
  const bulkMin = rawBulkMin !== undefined && rawBulkMin !== null && !isNaN(Number(rawBulkMin)) ? Number(rawBulkMin) : null;
  const rawBulkPrice = product.bulkPrice ?? product.bulk_price ?? product.bulkUnitPrice ?? product.bulk_unit_price;
  const bulkPrice = rawBulkPrice !== undefined && rawBulkPrice !== null && !isNaN(Number(rawBulkPrice)) ? Number(rawBulkPrice) : null;
  const bulkExplicitlyDisabled = product.bulkPricingEnabled === false || product.bulk_pricing_enabled === false;
  const hasBulkTier = !bulkExplicitlyDisabled && bulkMin !== null && bulkMin >= moq && bulkPrice !== null && bulkPrice > 0;

  const isExplicitlyEligible = product.isFullStockEligible ?? product.is_full_stock_eligible;
  let isFullStockEligible = false;
  if (isExplicitlyEligible !== undefined) {
    isFullStockEligible = Boolean(isExplicitlyEligible) && fsPrice !== null;
  }
  if (!isFullStockEligible && fsPrice !== null && availableStock > 0) {
    if (hasBulkTier && bulkMin !== null) {
      isFullStockEligible = availableStock >= bulkMin;
    } else {
      isFullStockEligible = availableStock >= moq;
    }
  }

  // 1. Full Stock Tier (Priority 1: takes precedence over Bulk if both qualify)
  const isFullStockQty = quantity > 0 && (
    (eligibleFullStockQty > 0 && quantity === eligibleFullStockQty) ||
    (availableStock > 0 && quantity === availableStock) ||
    (completeStock > 0 && quantity === completeStock)
  );
  if (isFullStockEligible && fsPrice !== null && (pricingMode === "full_stock" || isFullStockQty)) {
    if (isFullStockQty) {
      return "Full Stock Tier";
    }
  }

  // 2. Bulk Tier (Priority 2)
  if (hasBulkTier && bulkMin !== null && bulkPrice !== null && (quantity >= bulkMin || pricingMode === "bulk")) {
    return "Bulk Tier";
  }

  // Check intermediate pricing tiers for volume discount
  const tiers = Array.isArray(product.pricingTiers)
    ? product.pricingTiers
    : Array.isArray(product.pricing_tiers)
    ? product.pricing_tiers
    : [];

  if (tiers.length > 0) {
    const matchedTier = tiers.find((t: any) => {
      const min = Number(t.minQuantity ?? t.min_quantity ?? 0);
      const max = t.maxQuantity ?? t.max_quantity;
      const price = Number(t.unitPrice ?? t.unit_price ?? 0);
      return price > 0 && quantity >= min && (max === null || max === undefined || quantity <= Number(max));
    });
    if (matchedTier && standardPrice !== null && Number(matchedTier.unitPrice ?? matchedTier.unit_price) < standardPrice) {
      return "Bulk Tier";
    }
  }

  // 3. Standard Tier (Priority 3)
  return "Standard Tier";
}

/**
 * Authoritative resolution of the lowest valid customer-facing unit price across all active tiers.
 * Retained for analytics and multi-tier reference comparison.
 */
export function getLowestValidCustomerUnitPrice(product: Product | any | null | undefined): number | null {
  if (!product) return null;

  // 1. Authoritative Backend Field
  const backendLowest =
    product.lowestCustomerUnitPrice ??
    product.lowest_customer_unit_price ??
    product.effectiveCustomerUnitPrice ??
    product.effective_customer_unit_price;

  if (backendLowest !== undefined && backendLowest !== null && !isNaN(Number(backendLowest)) && Number(backendLowest) > 0) {
    return Number(backendLowest);
  }

  // 2. Client-side evaluation across candidate tiers
  const candidatePrices: number[] = [];

  const standardPrice = getDefaultEligibleMoqUnitPrice(product);
  if (standardPrice !== null && standardPrice > 0) {
    candidatePrices.push(standardPrice);
  }

  const moq = Math.max(1, Number(product.moq) || 10);
  const bulkEnabled = Boolean(product.bulkPricingEnabled ?? product.bulk_pricing_enabled);
  const rawBulkMin = product.bulkThreshold ?? product.bulk_threshold ?? product.bulkMinimumQuantity ?? product.bulk_minimum_quantity;
  const bulkMin = rawBulkMin !== undefined && rawBulkMin !== null && !isNaN(Number(rawBulkMin)) ? Number(rawBulkMin) : null;
  const rawBulkPrice = product.bulkPrice ?? product.bulk_price ?? product.bulkUnitPrice ?? product.bulk_unit_price;
  const bulkPrice = rawBulkPrice !== undefined && rawBulkPrice !== null && !isNaN(Number(rawBulkPrice)) ? Number(rawBulkPrice) : null;

  const isBulkValid = bulkEnabled && bulkMin !== null && bulkMin > moq && bulkPrice !== null && bulkPrice > 0;
  if (isBulkValid) {
    candidatePrices.push(bulkPrice);
  }

  const availableStock = product.availableStock !== undefined && product.availableStock !== null
    ? Number(product.availableStock)
    : product.available_stock !== undefined && product.available_stock !== null
    ? Number(product.available_stock)
    : Number(product.stock ?? 0);

  const rawFsPrice = product.configuredFullStockPrice ?? product.fullStockPrice ?? product.full_stock_price;
  const fsPrice = rawFsPrice !== undefined && rawFsPrice !== null && !isNaN(Number(rawFsPrice)) ? Number(rawFsPrice) : null;

  const isExplicitlyEligible = product.isFullStockEligible ?? product.is_full_stock_eligible;

  let isFullStockValid = false;
  if (isExplicitlyEligible !== undefined) {
    isFullStockValid = Boolean(isExplicitlyEligible) && fsPrice !== null && fsPrice > 0;
  } else if (fsPrice !== null && fsPrice > 0 && availableStock > 0) {
    if (bulkEnabled && bulkMin !== null && bulkMin > 0) {
      isFullStockValid = availableStock > bulkMin;
    } else {
      isFullStockValid = availableStock >= moq;
    }
  }

  if (isFullStockValid && fsPrice !== null && fsPrice > 0) {
    const resolvedFsPrice = standardPrice !== null ? Math.min(fsPrice, standardPrice) : fsPrice;
    candidatePrices.push(resolvedFsPrice);
  }

  if (candidatePrices.length === 0) {
    return null;
  }

  return Math.min(...candidatePrices);
}

/**
 * Returns formatted tile price string and validity indicator for storefront cards.
 * Uses the default eligible MOQ unit price.
 */
export function formatProductTilePrice(product: Product | any | null | undefined): {
  priceText: string;
  hasValidPrice: boolean;
  numericPrice: number | null;
} {
  const moqPrice = getDefaultEligibleMoqUnitPrice(product);
  if (moqPrice !== null && moqPrice > 0) {
    return {
      priceText: formatPrice(moqPrice),
      hasValidPrice: true,
      numericPrice: moqPrice,
    };
  }

  return {
    priceText: "Price on Request",
    hasValidPrice: false,
    numericPrice: null,
  };
}

export interface StorefrontPricingTiersVisibility {
  moq: number;
  standardVisible: boolean;
  standardPrice: number;
  standardQuantityRange: string;
  bulkVisible: boolean;
  bulkThreshold?: number;
  bulkPrice?: number;
  bulkQuantityRange?: string;
  fullStockVisible: boolean;
  fullStockQuantity: number;
  fullStockPrice: number;
  fullStockTotal: number;
}

/**
 * Authoritative visibility & pricing resolver for customer-facing storefront pricing tiers.
 * Tiers that are disabled, unconfigured, incomplete, or not selectable are strictly hidden.
 */
export function resolveStorefrontPricingTiers(
  product: Product | any | null | undefined
): StorefrontPricingTiersVisibility {
  const moq = Math.max(1, Number(product?.moq || 10));
  const isPreorder = Boolean(product?.isPreorder ?? product?.is_preorder);
  const fullStockQuantity = Math.max(
    0,
    Number(product?.availableStock ?? product?.available_stock ?? product?.stock ?? 0)
  );

  const tiersList: any[] = Array.isArray(product?.pricingTiers)
    ? product.pricingTiers
    : Array.isArray(product?.pricing_tiers)
    ? product.pricing_tiers
    : [];

  const standardPrice =
    product?.standardPrice && Number(product.standardPrice) > 0
      ? Number(product.standardPrice)
      : product?.wholesalePrice && Number(product.wholesalePrice) > 0
      ? Number(product.wholesalePrice)
      : product?.wholesale_price && Number(product.wholesale_price) > 0
      ? Number(product.wholesale_price)
      : product?.price && Number(product.price) > 0
      ? Number(product.price)
      : Number(tiersList.find((t) => Number(t?.unit_price ?? t?.unitPrice) > 0)?.unit_price ?? tiersList.find((t) => Number(t?.unit_price ?? t?.unitPrice) > 0)?.unitPrice ?? 0);

  const rawBulkEnabled =
    product?.bulkPricingEnabled !== undefined
      ? Boolean(product.bulkPricingEnabled)
      : product?.bulk_pricing_enabled !== undefined
      ? Boolean(product.bulk_pricing_enabled)
      : undefined;

  const bulkTierFromList = tiersList.find(
    (t) =>
      Number(t?.min_quantity ?? t?.minQuantity ?? 0) > moq &&
      Number(t?.min_quantity ?? t?.minQuantity ?? 0) !== fullStockQuantity
  );
  const rawBulkThreshold =
    product?.bulkThreshold ??
    product?.bulk_threshold ??
    (bulkTierFromList ? bulkTierFromList.min_quantity ?? bulkTierFromList.minQuantity : undefined);
  const rawBulkPrice =
    product?.bulkPrice ??
    product?.bulk_price ??
    (bulkTierFromList ? bulkTierFromList.unit_price ?? bulkTierFromList.unitPrice : undefined);

  const bulkEnabled =
    rawBulkEnabled !== undefined
      ? rawBulkEnabled
      : Boolean(rawBulkThreshold && rawBulkPrice);

  const parsedBulkThreshold =
    rawBulkThreshold !== undefined && rawBulkThreshold !== null
      ? Number(rawBulkThreshold)
      : NaN;
  const parsedBulkPrice =
    rawBulkPrice !== undefined && rawBulkPrice !== null ? Number(rawBulkPrice) : NaN;

  const bulkThresholdValid =
    Number.isFinite(parsedBulkThreshold) && parsedBulkThreshold > moq;
  const bulkPriceValid = Number.isFinite(parsedBulkPrice) && parsedBulkPrice > 0;
  const bulkSelectableInStock =
    isPreorder || (fullStockQuantity > 0 && fullStockQuantity >= parsedBulkThreshold);

  const bulkVisible = Boolean(
    bulkEnabled && bulkThresholdValid && bulkPriceValid && bulkSelectableInStock
  );

  const bulkThreshold = bulkVisible ? parsedBulkThreshold : undefined;
  const bulkPrice = bulkVisible ? parsedBulkPrice : undefined;

  const rawConfiguredFs =
    product?.configuredFullStockPrice ??
    product?.fullStockPrice ??
    product?.full_stock_price;
  const configuredFullStockPrice =
    rawConfiguredFs !== undefined && rawConfiguredFs !== null && !isNaN(Number(rawConfiguredFs))
      ? Number(rawConfiguredFs)
      : null;

  const isFullStockQualified =
    bulkVisible && bulkThreshold !== undefined
      ? fullStockQuantity > bulkThreshold
      : fullStockQuantity >= moq;

  let resolvedFullStockPrice = standardPrice;
  if (isFullStockQualified) {
    if (configuredFullStockPrice !== null && configuredFullStockPrice > 0) {
      resolvedFullStockPrice =
        standardPrice > 0
          ? Math.min(configuredFullStockPrice, standardPrice)
          : configuredFullStockPrice;
    } else if (configuredFullStockPrice !== null && configuredFullStockPrice > 0) {
      resolvedFullStockPrice = configuredFullStockPrice;
    }
  }

  const fullStockVisible =
    fullStockQuantity > 0 && Number.isFinite(resolvedFullStockPrice) && resolvedFullStockPrice > 0;
  const fullStockTotal = fullStockVisible
    ? Math.round(fullStockQuantity * resolvedFullStockPrice * 100) / 100
    : 0;

  const standardVisible = Number.isFinite(standardPrice) && standardPrice > 0;
  const standardQuantityRange =
    bulkVisible && bulkThreshold !== undefined
      ? `${moq}–${bulkThreshold - 1} pcs`
      : fullStockVisible && fullStockQuantity > moq
      ? `${moq}–${(fullStockQuantity - 1).toLocaleString()} pcs`
      : `${moq}+ pcs`;

  return {
    moq,
    standardVisible,
    standardPrice,
    standardQuantityRange,
    bulkVisible,
    bulkThreshold,
    bulkPrice,
    bulkQuantityRange: bulkVisible && bulkThreshold !== undefined ? `${bulkThreshold}+ pcs` : undefined,
    fullStockVisible,
    fullStockQuantity,
    fullStockPrice: resolvedFullStockPrice,
    fullStockTotal,
  };
}
