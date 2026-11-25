import type { PosProduct, PosVariant } from "@/services/admin/pos.service";

export type ParsedQuantityResult =
  | { ok: true; quantity: number }
  | { ok: false; error: string };

export type PosAddValidationResult =
  | {
      ok: true;
      quantity: number;
      combinedQuantity: number;
      maxStock: number;
      unitPrice: number;
    }
  | { ok: false; error: string };

export type PosCartStepResult =
  | { action: "remove" }
  | { action: "unchanged"; error?: string }
  | { action: "update"; quantity: number; unitPrice: number; lineTotal: number };

/**
 * Parse a cashier-entered POS custom quantity string strictly as a positive whole number.
 * Never silently resets empty or invalid input back to MOQ.
 */
export function parsePosCustomQuantity(
  raw: string,
  hasBadInput = false
): ParsedQuantityResult {
  if (hasBadInput) {
    return {
      ok: false,
      error: "Quantity must be a positive whole number.",
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Please enter a valid positive whole-number quantity.",
    };
  }

  if (!/^-?\d+$/.test(trimmed)) {
    return {
      ok: false,
      error: "Quantity must be a positive whole number.",
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return {
      ok: false,
      error: "Quantity must be greater than zero.",
    };
  }

  return { ok: true, quantity: parsed };
}

/**
 * Resolve maximum sellable stock for a POS product/variant selection under single-pool inventory.
 */
export function resolvePosMaxStock(
  product: Pick<PosProduct, "total_available_stock">,
  variant: Pick<PosVariant, "stock"> | null
): number {
  return Math.max(
    0,
    Number(variant ? variant.stock : product.total_available_stock) || 0
  );
}

/**
 * Authoritative client-side preview mirror of Product::getUnitPriceForQuantity().
 * Note: Backend OrderCalculationService remains the final authoritative pricing source.
 */
export function resolvePosUnitPrice(
  product: Pick<
    PosProduct,
    | "moq"
    | "total_available_stock"
    | "unit_price"
    | "bulk_pricing_enabled"
    | "bulk_threshold"
    | "bulk_price"
    | "full_stock_price"
    | "pricing_tiers"
  >,
  variant: Pick<PosVariant, "price"> | null,
  quantity: number
): number {
  const availableStock = Math.max(0, Number(product.total_available_stock || 0));
  const moq = Math.max(1, Number(product.moq || 1));
  const basePrice = Number(variant?.price ?? product.unit_price ?? 0);

  const hasBulkTier = Boolean(
    product.bulk_pricing_enabled &&
      product.bulk_threshold !== null &&
      product.bulk_threshold !== undefined &&
      Number(product.bulk_threshold) > 0 &&
      product.bulk_price !== null &&
      product.bulk_price !== undefined &&
      Number(product.bulk_price) > 0
  );

  // Full stock discount applies ONLY when the exact full available stock is purchased.
  const fullStockPrice =
    product.full_stock_price !== null && product.full_stock_price !== undefined
      ? Number(product.full_stock_price)
      : 0;
  const fullStockEligible =
    fullStockPrice > 0 &&
    availableStock > 0 &&
    (hasBulkTier
      ? availableStock >= Number(product.bulk_threshold)
      : availableStock >= moq);

  if (fullStockEligible && quantity === availableStock) {
    if (hasBulkTier) {
      if (availableStock <= Number(product.bulk_threshold)) {
        return basePrice;
      }
      return Math.min(fullStockPrice, Number(product.bulk_price));
    }
    return Math.min(fullStockPrice, basePrice);
  }

  // Explicit bulk tier priority (matches backend Product::getUnitPriceForQuantity)
  if (hasBulkTier && quantity >= Number(product.bulk_threshold)) {
    return Number(product.bulk_price);
  }

  // Configured tier brackets fallback
  if (product.pricing_tiers?.length > 0) {
    for (const tier of product.pricing_tiers) {
      if (
        quantity >= tier.min_quantity &&
        (tier.max_quantity == null || quantity <= tier.max_quantity)
      ) {
        return Number(tier.unit_price);
      }
    }
  }

  return basePrice;
}

/**
 * Validate a POS add-to-cart operation.
 *
 * Piece-based products (!has_package_allocations) permit any integer quantity >= MOQ
 * up to available stock (no modulo MOQ restriction). Package-assorted products preserve
 * complete-package MOQ multiples.
 */
export function validatePosAddToCartQuantity(params: {
  product: PosProduct;
  variant?: PosVariant | null;
  quantity: number;
  existingLineQuantity?: number;
}): PosAddValidationResult {
  const { product, variant = null, quantity, existingLineQuantity = 0 } = params;

  if (product.is_sold_out || product.total_available_stock <= 0) {
    return {
      ok: false,
      error: `'${product.name}' is currently sold out.`,
    };
  }

  if (product.has_variants && !product.has_package_allocations && !variant) {
    return {
      ok: false,
      error: "Please select a variant option.",
    };
  }

  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    return {
      ok: false,
      error: "Quantity must be a positive whole number.",
    };
  }

  const moq = Math.max(1, Number(product.moq || 1));
  if (moq > 1 && quantity < moq) {
    return {
      ok: false,
      error: `Minimum order quantity (MOQ) for '${product.name}' is ${moq} pcs.`,
    };
  }

  if (product.has_package_allocations && moq > 1 && quantity % moq !== 0) {
    return {
      ok: false,
      error: `Package assortment quantity for '${product.name}' must be an exact multiple of the MOQ (${moq} pcs).`,
    };
  }

  const maxStock = resolvePosMaxStock(product, variant);
  if (existingLineQuantity <= 0 && quantity > maxStock) {
    return {
      ok: false,
      error: `Insufficient stock for '${product.name}'. Available: ${maxStock} pcs, Requested: ${quantity} pcs.`,
    };
  }

  const combinedQuantity = existingLineQuantity + quantity;
  if (combinedQuantity > maxStock) {
    return {
      ok: false,
      error: `Insufficient stock for '${product.name}'. Available: ${maxStock} pcs, combined cart quantity would be ${combinedQuantity} pcs.`,
    };
  }

  const unitPrice = resolvePosUnitPrice(product, variant, combinedQuantity);

  return {
    ok: true,
    quantity,
    combinedQuantity,
    maxStock,
    unitPrice,
  };
}

/**
 * Step an existing cart line quantity with +/- buttons while respecting MOQ floors,
 * package assortment rules, custom single-piece increments, and available stock.
 */
export function stepPosCartLineQuantity(params: {
  product: PosProduct;
  variant?: PosVariant | null;
  currentQuantity: number;
  delta: number;
}): PosCartStepResult {
  const { product, variant = null, currentQuantity, delta } = params;
  const moq = Math.max(1, Number(product.moq || 1));
  const step = product.has_package_allocations ? moq : 1;
  const maxStock = resolvePosMaxStock(product, variant);

  if (delta < 0 && currentQuantity <= moq) {
    return { action: "remove" };
  }

  const nextQty = currentQuantity + delta * step;
  if (nextQty <= 0) {
    return { action: "remove" };
  }

  if (moq > 1 && nextQty < moq) {
    return { action: "remove" };
  }

  if (nextQty > maxStock) {
    return {
      action: "unchanged",
      error: `Cannot exceed available stock of ${maxStock} pcs.`,
    };
  }

  const unitPrice = resolvePosUnitPrice(product, variant, nextQty);
  return {
    action: "update",
    quantity: nextQty,
    unitPrice,
    lineTotal: Math.round(unitPrice * nextQty * 100) / 100,
  };
}

/**
 * Compute next string value when pressing inline - / + controls in the POS config panel.
 */
export function stepPosConfigInputQuantity(params: {
  raw: string;
  delta: number;
  product: Pick<PosProduct, "moq" | "total_available_stock" | "has_package_allocations">;
  variant: Pick<PosVariant, "stock"> | null;
}): string {
  const { raw, delta, product, variant } = params;
  const moq = Math.max(1, Number(product.moq || 1));
  const maxStock = Math.max(moq, resolvePosMaxStock(product, variant));
  const step = product.has_package_allocations ? moq : 1;
  const parsed = Number.parseInt(raw, 10);

  if (!Number.isFinite(parsed)) {
    return String(moq);
  }

  const candidate = parsed + delta * step;
  const clamped = Math.max(moq, Math.min(maxStock, candidate));
  return String(clamped);
}
