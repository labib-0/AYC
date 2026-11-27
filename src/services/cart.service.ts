import { Product } from "@/types";
import { isFrontendOnly } from "@/lib/frontend-mode";
import { apiClient } from "./api-client";
import { mockStore } from "@/lib/mock-data/mock-store";
import { calculateApplicableUnitPrice } from "@/lib/product-pricing";

export class InsufficientStockError extends Error {
  errorCode: string = "INSUFFICIENT_STOCK";
  productId?: string | number;
  productName?: string;
  variantId?: string | number;
  size?: string;
  requestedQuantity: number;
  availableQuantity: number;
  existingCartQuantity?: number;
  currentRequestedQuantity?: number;

  constructor(
    message: string,
    details: {
      productId?: string | number;
      productName?: string;
      variantId?: string | number;
      size?: string;
      requestedQuantity: number;
      availableQuantity: number;
      existingCartQuantity?: number;
      currentRequestedQuantity?: number;
    }
  ) {
    super(message);
    this.name = "InsufficientStockError";
    this.productId = details.productId;
    this.productName = details.productName;
    this.variantId = details.variantId;
    this.size = details.size;
    this.requestedQuantity = details.requestedQuantity;
    this.availableQuantity = details.availableQuantity;
    this.existingCartQuantity = details.existingCartQuantity;
    this.currentRequestedQuantity = details.currentRequestedQuantity;
  }
}

export class InvalidMoqMultipleError extends Error {
  errorCode: string = "INVALID_MOQ_MULTIPLE";
  productId?: string | number;
  productName?: string;
  moq: number;
  requestedQuantity: number;

  constructor(
    message: string,
    details: {
      productId?: string | number;
      productName?: string;
      moq: number;
      requestedQuantity: number;
      errorCode?: string;
    }
  ) {
    super(message);
    this.name = "InvalidMoqMultipleError";
    this.errorCode = details.errorCode || "INVALID_MOQ_MULTIPLE";
    this.productId = details.productId;
    this.productName = details.productName;
    this.moq = details.moq;
    this.requestedQuantity = details.requestedQuantity;
  }
}

export interface CartStockViolation {
  item_id?: string;
  product_id: string | number;
  product_name: string;
  variant_id?: string | number;
  size?: string;
  color?: string;
  sku?: string;
  requested_quantity: number;
  available_quantity: number;
  moq?: number;
  error_code?: string;
  message: string;
}

export interface CartRevalidationResult {
  isValid: boolean;
  violations: CartStockViolation[];
  items: CartItemData[];
}

export interface CartItemData {
  id: string;
  cart_id?: string;
  product_id: string;
  product_variant_id?: string;
  product: Product;
  size: string;
  color?: string;
  quantity: number;
  pricing_mode?: string;
  shipping_method?: string | null;
  shipping_country_code?: string | null;
  shipping_country_name?: string | null;
  applied_shipping_rate_usd?: number | null;
  applied_shipping_line_total_usd?: number | null;
  shipping_rate_source?: string | null;
  unit_price: number;
  line_total: number;
  package_breakdown?: import("@/types").PackageBreakdown[];
}

export interface CartData {
  id?: string;
  user_id?: number | string | null;
  session_id?: string;
  items: CartItemData[];
  total_items: number;
  total_units?: number;
  subtotal: number;
  currency: string;
  shipping_reconciliation?: import("@/lib/shipping-calculator").CartShippingReconciliationSummary | any;
}

export class CartService {
  private localKey = "ayaan_cart";

  /**
   * Generates a stable unique key for cart items including shipping selection tuple
   */
  public getCartItemKey(item: any): string {
    if (!item) return "";
    const pid = item.product_id || item.product?.id || "";
    const vid = item.product_variant_id || item.variant?.id || "";
    const size = item.size || "Standard Assorted";
    const shipMethod = item.shipping_method || "none";
    const shipCountry = item.shipping_country_code || "none";
    return `${pid}_${vid}_${size}_${shipMethod}_${shipCountry}`;
  }

  /**
   * Determine authoritative unit price based on unified quantity-tier pricing model:
   * - FULL STOCK: available stock / complete package quantity -> full_stock_price (when eligible)
   * - BULK: enabled bulk tier with quantity >= threshold -> bulk_price
   * - STANDARD: base wholesale / MOQ price
   */
  public calculateTierUnitPrice(product: Product, quantity: number, pricingMode?: string): number {
    const computed = calculateApplicableUnitPrice(product, quantity, pricingMode);
    if (computed !== null && computed > 0) {
      return computed;
    }
    return product.wholesalePrice || product.price || 15;
  }

  /**
   * Get user's active cart
   */
  async getCart(): Promise<CartData> {
    if (!isFrontendOnly() && typeof window !== "undefined") {
      try {
        const res = await apiClient.get<any>("/cart");
        const cartData = res?.data || res;
        if (cartData && Array.isArray(cartData.items) && cartData.items.length > 0) {
          const normalizedItems = cartData.items.map((i: any) => this.normalizeCartItem(i));
          this.saveLocal(normalizedItems);
          const total_items = normalizedItems.length;
          const total_units = normalizedItems.reduce((sum: number, item: any) => sum + (Number(item.quantity) || 0), 0);
          const subtotal = Math.round(
            normalizedItems.reduce((sum: number, item: any) => sum + (Number(item.line_total) || ((Number(item.unit_price) || 0) * item.quantity)), 0) * 100
          ) / 100;
          return {
            items: normalizedItems,
            total_items,
            total_units,
            subtotal,
            currency: "USD",
            shipping_reconciliation: cartData.shipping_reconciliation,
          };
        }
      } catch {
        // Fallback to local storage if API call fails or offline
      }
    }

    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(this.localKey);
        if (saved) {
          const rawItems = JSON.parse(saved);
          if (Array.isArray(rawItems)) {
            let items = rawItems.map((i: any) => this.normalizeCartItem(i));

            // In full-stack mode, sanitize legacy mock items (e.g., "prd0010")
            if (!isFrontendOnly()) {
              const sanitized = items.filter((item) => {
                const pid = String(item.product_id || item.product?.id || "");
                return pid && !pid.startsWith("prd") && (/^\d+$/.test(pid) || Boolean(item.product?.slug));
              });
              if (sanitized.length !== items.length) {
                this.saveLocal(sanitized);
                items = sanitized;
              }
            }

            const total_items = items.length;
            const total_units = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
            const subtotal = items.reduce((sum, item) => sum + (((item.unit_price ?? item.product?.price) || 0) * item.quantity), 0);
            return { items, total_items, total_units, subtotal, currency: "USD" };
          }
        }
      } catch {
        // Ignore
      }
    }

    return { items: [], total_items: 0, total_units: 0, subtotal: 0, currency: "USD" };
  }

  /**
   * Add item to cart with authoritative backend validation
   */
  async addToCart(
    product: Product,
    size: string,
    quantity: number = 1,
    variantId?: string,
    packageBreakdown?: import("@/types").PackageBreakdown[],
    pricingMode?: string,
    shippingSelection?: {
      shippingMethod?: string | null;
      countryCode?: string | null;
    }
  ): Promise<CartData> {
    const selectedMethod = shippingSelection?.shippingMethod || null;
    const selectedCountry = shippingSelection?.countryCode ? String(shippingSelection.countryCode).trim().toUpperCase() : null;
    const currentCart = await this.getCart();
    const items = [...currentCart.items];
    const existingIndex = items.findIndex(
      (item) =>
        String(item.product.id) === String(product.id) &&
        item.size === (size || "Standard Assorted") &&
        (item.shipping_method || null) === selectedMethod &&
        (item.shipping_country_code || null) === selectedCountry
    );

    const newQty = existingIndex > -1 ? items[existingIndex].quantity + quantity : quantity;

    const isIncomingPreorder = Boolean(product.isPreorder ?? (product as any).is_preorder);
    const isIncomingSoldOut = Boolean(product.isSoldOut ?? (product as any).is_sold_out);

    if (isIncomingSoldOut) {
      throw new Error(`'${product.name}' is sold out and cannot be purchased.`);
    }

    if (items.length > 0) {
      const hasPreorderInCart = items.some((item) => Boolean(item.product?.isPreorder ?? (item.product as any)?.is_preorder));
      const hasReadyStockInCart = items.some((item) => !Boolean(item.product?.isPreorder ?? (item.product as any)?.is_preorder));

      if (isIncomingPreorder && hasReadyStockInCart) {
        throw new Error("Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.");
      }
      if (!isIncomingPreorder && hasPreorderInCart) {
        throw new Error("Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.");
      }
    }

    // Authoritative backend validation
    if (!isFrontendOnly()) {
      try {
        const payload: any = {
          product_id: product.id,
          product_variant_id: variantId,
          variant_id: variantId,
          size: size || "Standard Assorted",
          quantity: quantity,
          pricing_mode: pricingMode,
        };
        if (selectedMethod) {
          payload.shipping_method = selectedMethod;
        }
        if (selectedCountry) {
          payload.shipping_country_code = selectedCountry;
        }
        const res = await apiClient.post<any>("/cart/items", payload);

        const cartData = res?.data || res;
        if (cartData && Array.isArray(cartData.items)) {
          const normalizedItems = cartData.items.map((i: any) => this.normalizeCartItem(i));
          this.saveLocal(normalizedItems);
          const total_items = normalizedItems.length;
          const total_units = normalizedItems.reduce((sum: number, item: any) => sum + (Number(item.quantity) || 0), 0);
          const subtotal = normalizedItems.reduce((sum: number, item: any) => sum + (((item.unit_price ?? item.product?.price) || 0) * item.quantity), 0);
          return {
            items: normalizedItems,
            total_items,
            total_units,
            subtotal,
            currency: "USD",
            shipping_reconciliation: cartData.shipping_reconciliation,
          };
        }
      } catch (err: any) {
        const errorData = err?.data?.data || err?.data;
        if (err?.data?.error_code === "INSUFFICIENT_STOCK" || errorData?.available_quantity !== undefined) {
          const avail = Number(errorData?.available_quantity ?? 0);
          const req = Number(errorData?.requested_quantity ?? newQty);
          const existingCartQty = Number(errorData?.existing_cart_quantity ?? 0);
          const currentRequested = Number(errorData?.current_request_quantity ?? quantity);
          const sizeName = size && size !== "Standard Assorted" && size !== "Assorted" ? ` size ${size}` : "";
          const defaultMsg = existingCartQty > 0
            ? `Insufficient stock for '${product.name}'${sizeName}. Adding ${currentRequested} pcs to your existing cart quantity of ${existingCartQty} pcs (total: ${req} pcs) exceeds available stock of ${avail} pcs.`
            : `Insufficient stock for '${product.name}'${sizeName}. Requested: ${req}, Available: ${avail}.`;

          throw new InsufficientStockError(
            err?.data?.message || err?.message || defaultMsg,
            {
              productId: product.id,
              productName: product.name,
              variantId: variantId,
              size: size || "Standard Assorted",
              requestedQuantity: req,
              availableQuantity: avail,
              existingCartQuantity: existingCartQty,
              currentRequestedQuantity: currentRequested,
            }
          );
        }
        if (
          err?.data?.error_code === "INVALID_MOQ_MULTIPLE" ||
          err?.data?.error_code === "BELOW_MOQ" ||
          errorData?.code === "INVALID_MOQ_MULTIPLE" ||
          errorData?.code === "BELOW_MOQ"
        ) {
          const effectiveMoq = Number(errorData?.moq || product.moq || 1);
          throw new InvalidMoqMultipleError(
            err?.message || `Order quantity must be an exact multiple of the MOQ (${effectiveMoq} pcs).`,
            {
              productId: product.id,
              productName: product.name,
              moq: effectiveMoq,
              requestedQuantity: errorData?.requested_quantity ?? newQty,
              errorCode: err?.data?.error_code || errorData?.code,
            }
          );
        }
        if (err?.status === 404 || err?.statusCode === 404) {
          console.warn("Item not found on backend cart, proceeding with local update:", err.message);
        } else {
          throw err;
        }
      }
    }

    const unitPrice = this.calculateTierUnitPrice(product, quantity, pricingMode);

    if (existingIndex > -1) {
      const effectiveMode = pricingMode ?? items[existingIndex].pricing_mode;
      const newUnitPrice = this.calculateTierUnitPrice(product, newQty, effectiveMode);
      items[existingIndex].quantity = newQty;
      if (pricingMode) items[existingIndex].pricing_mode = pricingMode;
      items[existingIndex].unit_price = newUnitPrice;
      items[existingIndex].line_total = newUnitPrice * newQty;
      if (packageBreakdown) items[existingIndex].package_breakdown = packageBreakdown;
    } else {
      items.push({
        id: `ci_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        product_id: String(product.id),
        product_variant_id: variantId,
        product,
        size: size || "Standard Assorted",
        quantity,
        pricing_mode: pricingMode,
        shipping_method: selectedMethod,
        shipping_country_code: selectedCountry,
        unit_price: unitPrice,
        line_total: unitPrice * quantity,
        package_breakdown: packageBreakdown,
      });
    }

    this.saveLocal(items);
    const total_items = items.length;
    const total_units = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    const subtotal = items.reduce((sum, item) => sum + (((item.unit_price ?? item.product?.price) || 0) * item.quantity), 0);
    return { items, total_items, total_units, subtotal, currency: "USD" };
  }

  /**
   * Update item quantity in cart with authoritative backend validation
   */
  async updateItemQuantity(itemId: string, quantity: number, size?: string, productId?: string): Promise<CartData> {
    const currentCart = await this.getCart();
    let items = [...currentCart.items];
    const targetItem = items.find((item) => {
      if (itemId && String(item.id) === String(itemId)) return true;
      const pId = productId || itemId;
      if (String(item.product?.id) === String(pId) || String(item.product_id) === String(pId)) {
        if (size !== undefined && size !== null && size !== "") {
          const itemSize = item.size || "";
          if (size === "Assorted" || size === "Standard Assorted") {
            return itemSize === "Assorted" || itemSize === "Standard Assorted" || itemSize === "";
          }
          return itemSize.toLowerCase() === size.toLowerCase();
        }
        return true;
      }
      return false;
    });

    const isBackendItem = /^\d+$/.test(String(targetItem?.id));
    if (quantity > 0 && targetItem && !isFrontendOnly() && isBackendItem) {
      try {
        const payload: any = {
          item_id: Number(targetItem.id),
          product_id: targetItem.product_id,
          product_variant_id: targetItem.product_variant_id,
          size: targetItem.size,
          quantity: quantity,
        };
        const prod = targetItem.product;
        const availStock = Number(prod.availableStock ?? (prod as any).available_stock ?? prod.stock ?? 0);
        const completeStock = Number(prod.completePackageStock ?? (prod as any).complete_package_stock ?? availStock);
        const fullStockQty = Number(prod.fullStockQuantity ?? (prod as any).full_stock_quantity ?? (completeStock > 0 ? completeStock : availStock));
        const isFullStockQty = fullStockQty > 0 && (quantity === fullStockQty || (availStock > 0 && quantity === availStock) || (completeStock > 0 && quantity === completeStock));
        const bulkEnabled = Boolean(prod.bulkPricingEnabled ?? (prod as any).bulk_pricing_enabled);
        const bulkThreshold = Number(prod.bulkThreshold ?? (prod as any).bulk_threshold ?? 0);
        const calculatedMode = isFullStockQty
          ? "full_stock"
          : (bulkEnabled && bulkThreshold > 0 && quantity >= bulkThreshold)
          ? "bulk"
          : "standard";
        payload.pricing_mode = calculatedMode;
        const res = await apiClient.put<any>("/cart/items", payload);
        const cartData = res?.data || res;
        if (cartData && Array.isArray(cartData.items)) {
          const normalizedItems = cartData.items.map((i: any) => this.normalizeCartItem(i));
          this.saveLocal(normalizedItems);
          const total_items = normalizedItems.length;
          const total_units = normalizedItems.reduce((sum: number, item: any) => sum + (Number(item.quantity) || 0), 0);
          const subtotal = Math.round(
            normalizedItems.reduce((sum: number, item: any) => sum + (Number(item.line_total) || ((Number(item.unit_price) || 0) * item.quantity)), 0) * 100
          ) / 100;
          return {
            items: normalizedItems,
            total_items,
            total_units,
            subtotal,
            currency: "USD",
            shipping_reconciliation: cartData.shipping_reconciliation,
          };
        }
      } catch (err: any) {
        const errorData = err?.data?.data || err?.data;
        if (err?.data?.error_code === "INSUFFICIENT_STOCK" || errorData?.available_quantity !== undefined) {
          const avail = errorData?.available_quantity ?? 0;
          const req = errorData?.requested_quantity ?? quantity;
          const sizeName = targetItem.size && targetItem.size !== "Standard Assorted" && targetItem.size !== "Assorted" ? ` size ${targetItem.size}` : "";
          throw new InsufficientStockError(
            err.message || `Insufficient stock for '${targetItem.product.name}'${sizeName}. Requested: ${req}, Available: ${avail}.`,
            {
              productId: targetItem.product.id,
              productName: targetItem.product.name,
              variantId: targetItem.product_variant_id,
              size: targetItem.size,
              requestedQuantity: req,
              availableQuantity: avail,
            }
          );
        }
        if (
          err?.data?.error_code === "INVALID_MOQ_MULTIPLE" ||
          err?.data?.error_code === "BELOW_MOQ" ||
          errorData?.code === "INVALID_MOQ_MULTIPLE" ||
          errorData?.code === "BELOW_MOQ"
        ) {
          const effectiveMoq = Number(errorData?.moq || targetItem.product.moq || 1);
          throw new InvalidMoqMultipleError(
            err?.message || `Order quantity must be an exact multiple of the MOQ (${effectiveMoq} pcs).`,
            {
              productId: targetItem.product.id,
              productName: targetItem.product.name,
              moq: effectiveMoq,
              requestedQuantity: errorData?.requested_quantity ?? quantity,
              errorCode: err?.data?.error_code || errorData?.code,
            }
          );
        }
        if (err?.status === 404 || err?.statusCode === 404) {
          console.warn("Item not found on backend cart, proceeding with local update:", err.message);
        } else {
          throw err;
        }
      }
    }

    if (quantity <= 0) {
      if (targetItem) {
        items = items.filter((item) => item !== targetItem);
      } else {
        items = items.filter((item) => item.id !== itemId && String(item.product.id) !== itemId);
      }
      if (!isFrontendOnly() && targetItem) {
        apiClient.delete("/cart/items", {
          params: { product_id: targetItem.product_id, size: targetItem.size },
        }).catch(() => {});
      }
    } else {
      const idx = targetItem
        ? items.indexOf(targetItem)
        : items.findIndex((item) => item.id === itemId || String(item.product.id) === itemId);
      if (idx > -1) {
        const product = items[idx].product;
        const availableStock = Number(product.availableStock ?? (product as any).available_stock ?? product.stock ?? 0);
        const completeStock = Number(product.completePackageStock ?? (product as any).complete_package_stock ?? availableStock);
        const eligibleFullStockQty = Number(product.fullStockQuantity ?? (product as any).full_stock_quantity ?? (completeStock > 0 ? completeStock : availableStock));
        const isFullStockQty = eligibleFullStockQty > 0 && (quantity === eligibleFullStockQty || (availableStock > 0 && quantity === availableStock) || (completeStock > 0 && quantity === completeStock));
        const bulkEnabled = Boolean(product.bulkPricingEnabled ?? (product as any).bulk_pricing_enabled);
        const bulkThreshold = Number(product.bulkThreshold ?? (product as any).bulk_threshold ?? 0);

        const newPricingMode = isFullStockQty
          ? "full_stock"
          : (bulkEnabled && bulkThreshold > 0 && quantity >= bulkThreshold)
          ? "bulk"
          : "standard";
        items[idx].pricing_mode = newPricingMode;
        const newUnitPrice = this.calculateTierUnitPrice(product, quantity, newPricingMode);
        items[idx].quantity = quantity;
        items[idx].unit_price = newUnitPrice;
        items[idx].line_total = Math.round(newUnitPrice * quantity * 100) / 100;
      }
    }

    this.saveLocal(items);
    const total_items = items.length;
    const total_units = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    const subtotal = Math.round(
      items.reduce((sum, item) => sum + (Number(item.line_total) || ((Number(item.unit_price) || 0) * item.quantity)), 0) * 100
    ) / 100;
    return { items, total_items, total_units, subtotal, currency: "USD" };
  }

  /**
   * Revalidate all items in cart against live backend inventory
   */
  async revalidateCart(): Promise<CartRevalidationResult> {
    const cart = await this.getCart();
    if (cart.items.length === 0) {
      return { isValid: true, violations: [], items: [] };
    }

    if (!isFrontendOnly()) {
      try {
        const payload = cart.items.map((it) => ({
          id: it.id,
          product_id: it.product_id,
          variant_id: it.product_variant_id,
          size: it.size,
          quantity: it.quantity,
          pricing_mode: it.pricing_mode,
        }));

        const res = await apiClient.post<any>("/cart/revalidate", { items: payload });
        const violations: CartStockViolation[] = res?.violations || [];
        const isValid = res?.is_valid ?? (violations.length === 0);

        return {
          isValid,
          violations,
          items: cart.items,
        };
      } catch (err) {
        console.warn("Cart revalidation failed:", err);
      }
    }

    return { isValid: true, violations: [], items: cart.items };
  }

  /**
   * Remove item from cart by ID or Product ID + Size
   */
  async removeFromCart(productId: string, _size?: string, itemId?: string): Promise<CartData> {
    const targetId = itemId || productId;
    return this.updateItemQuantity(targetId, 0);
  }

  /**
   * Update quantity alias for CartContext
   */
  async updateQuantity(productId: string, size: string, quantity: number, itemId?: string): Promise<CartData> {
    const targetId = itemId || productId;
    return this.updateItemQuantity(targetId, quantity, size, productId);
  }

  /**
   * Remove item from cart
   */
  async removeItem(itemId: string): Promise<CartData> {
    return this.updateItemQuantity(itemId, 0);
  }

  /**
   * Authoritatively remove multiple items from active cart via single bulk API call:
   * POST /api/v1/cart/items/bulk-delete with { "item_ids": [101, 102] }
   */
  async bulkRemoveItems(itemIds: (string | number)[]): Promise<CartData> {
    if (!itemIds || itemIds.length === 0) {
      return this.getCart();
    }

    const current = await this.getCart();
    const stringIds = new Set(itemIds.map(String));

    // Identify target items by item.id OR item key
    const targetItems = current.items.filter((item) =>
      stringIds.has(String(item.id)) ||
      stringIds.has(this.getCartItemKey(item))
    );

    // Extract numeric database IDs
    const numericIds = (targetItems.length > 0 ? targetItems : current.items)
      .filter((item) => stringIds.has(String(item.id)) || stringIds.has(this.getCartItemKey(item)))
      .map((item) => (typeof item.id === "number" ? item.id : parseInt(String(item.id), 10)))
      .filter((id) => !isNaN(id) && id > 0);

    // Also include any raw numeric IDs directly passed
    itemIds.forEach((id) => {
      const parsed = typeof id === "number" ? id : parseInt(String(id), 10);
      if (!isNaN(parsed) && parsed > 0 && !numericIds.includes(parsed)) {
        numericIds.push(parsed);
      }
    });

    if (!isFrontendOnly() && numericIds.length > 0) {
      try {
        const res = await apiClient.post<any>("/cart/items/bulk-delete", {
          item_ids: numericIds,
        });
        const cartData = res?.data || res;
        if (cartData && Array.isArray(cartData.items)) {
          const normalizedItems = cartData.items.map((i: any) => this.normalizeCartItem(i));
          this.saveLocal(normalizedItems);
          const total_items = normalizedItems.length;
          const total_units = normalizedItems.reduce((sum: number, item: any) => sum + (Number(item.quantity) || 0), 0);
          const subtotal = normalizedItems.reduce((sum: number, item: any) => sum + (((item.unit_price ?? item.product?.price) || 0) * item.quantity), 0);
          return { items: normalizedItems, total_items, total_units, subtotal, currency: "USD" };
        }
      } catch (err: any) {
        console.error("Bulk remove items API request failed:", err);
        if (err?.status === 404 || err?.statusCode === 404) {
          console.warn("Item not found on backend cart, proceeding with local update:", err?.message);
        } else {
          throw err;
        }
      }
    }

    // Local / fallback removal: match ONLY by item identity, NEVER cross-delete by product_id
    const targetKeySet = new Set(targetItems.map((item) => this.getCartItemKey(item)));
    const remainingItems = current.items.filter(
      (item) => !stringIds.has(String(item.id)) && !targetKeySet.has(this.getCartItemKey(item))
    );
    this.saveLocal(remainingItems);
    const total_items = remainingItems.length;
    const total_units = remainingItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    const subtotal = remainingItems.reduce((sum, item) => sum + (((item.unit_price ?? item.product?.price) || 0) * item.quantity), 0);
    return { items: remainingItems, total_items, total_units, subtotal, currency: "USD" };
  }

  /**
   * Merge guest cart upon user login
   */
  async mergeGuestCart(): Promise<CartData | null> {
    if (!isFrontendOnly()) {
      try {
        const sessionId = apiClient.getSessionId();
        if (sessionId) {
          await apiClient.post("/cart/merge", { session_id: sessionId });
        }
      } catch (e) {
        console.warn("Cart backend merge notice:", e);
      }
    }
    return this.getCart();
  }

  /**
   * Clear all items from cart
   */
  async clearCart(): Promise<CartData> {
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(this.localKey);
        window.dispatchEvent(new CustomEvent("ayaan:cart-updated", { detail: [] }));
      } catch {
        // Ignore
      }
    }

    return { items: [], total_items: 0, total_units: 0, subtotal: 0, currency: "USD" };
  }

  private normalizeCartItem(raw: any): CartItemData {
    const rawProd = raw.product || {};
    const images = Array.isArray(rawProd.images) && rawProd.images.length > 0
      ? rawProd.images
      : [rawProd.image_url || rawProd.image || "/placeholder.jpg"];

    const price = rawProd.price !== undefined
      ? Number(rawProd.price)
      : Number(rawProd.wholesale_price) || 15;

    const bulkPricingEnabled = rawProd.bulkPricingEnabled !== undefined
      ? Boolean(rawProd.bulkPricingEnabled)
      : rawProd.bulk_pricing_enabled !== undefined
      ? Boolean(rawProd.bulk_pricing_enabled)
      : Boolean((rawProd.bulkThreshold ?? rawProd.bulk_threshold) && (rawProd.bulkPrice ?? rawProd.bulk_price));

    const bulkThreshold = bulkPricingEnabled
      ? (rawProd.bulkThreshold ?? rawProd.bulk_threshold ?? rawProd.bulkMinimumQuantity ?? rawProd.bulk_minimum_quantity ?? undefined)
      : undefined;

    const bulkPrice = bulkPricingEnabled
      ? (rawProd.bulkPrice !== undefined && rawProd.bulkPrice !== null ? Number(rawProd.bulkPrice) : (rawProd.bulk_price !== undefined && rawProd.bulk_price !== null ? Number(rawProd.bulk_price) : undefined))
      : undefined;

    const pid = String(rawProd.id || raw.product_id || "");
    const canonical = typeof window !== "undefined" && pid ? mockStore.getProductByIdOrSlug(pid) : null;
    const resolvedName = canonical?.name || rawProd.name || "Product";
    const resolvedSlug = canonical?.slug || rawProd.slug || "product";

    const product: Product = {
      id: pid,
      name: resolvedName,
      slug: resolvedSlug,
      price: price,
      oldPrice: rawProd.oldPrice ?? null,
      wholesalePrice: rawProd.wholesalePrice ?? rawProd.wholesale_price ?? price,
      standardPrice: rawProd.standardPrice ?? rawProd.wholesale_price ?? price,
      bulkPricingEnabled,
      bulk_pricing_enabled: bulkPricingEnabled,
      bulkThreshold: bulkThreshold !== undefined ? Number(bulkThreshold) : undefined,
      bulkPrice: bulkPrice !== undefined ? Number(bulkPrice) : undefined,
      bulkMinimumQuantity: bulkThreshold !== undefined ? Number(bulkThreshold) : undefined,
      bulk_minimum_quantity: bulkThreshold !== undefined ? Number(bulkThreshold) : undefined,
      bulkUnitPrice: bulkPrice !== undefined ? Number(bulkPrice) : undefined,
      bulk_unit_price: bulkPrice !== undefined ? Number(bulkPrice) : undefined,
      fullStockPrice: rawProd.fullStockPrice !== undefined && rawProd.fullStockPrice !== null
        ? Number(rawProd.fullStockPrice)
        : rawProd.full_stock_price !== undefined && rawProd.full_stock_price !== null
        ? Number(rawProd.full_stock_price)
        : rawProd.configuredFullStockPrice !== undefined && rawProd.configuredFullStockPrice !== null
        ? Number(rawProd.configuredFullStockPrice)
        : undefined,
      full_stock_price: rawProd.fullStockPrice !== undefined && rawProd.fullStockPrice !== null
        ? Number(rawProd.fullStockPrice)
        : rawProd.full_stock_price !== undefined && rawProd.full_stock_price !== null
        ? Number(rawProd.full_stock_price)
        : rawProd.configuredFullStockPrice !== undefined && rawProd.configuredFullStockPrice !== null
        ? Number(rawProd.configuredFullStockPrice)
        : undefined,
      configuredFullStockPrice: rawProd.configuredFullStockPrice !== undefined && rawProd.configuredFullStockPrice !== null
        ? Number(rawProd.configuredFullStockPrice)
        : rawProd.fullStockPrice !== undefined && rawProd.fullStockPrice !== null
        ? Number(rawProd.fullStockPrice)
        : rawProd.full_stock_price !== undefined && rawProd.full_stock_price !== null
        ? Number(rawProd.full_stock_price)
        : undefined,
      isFullStockEligible: rawProd.isFullStockEligible ?? rawProd.is_full_stock_eligible,
      fullStockQuantity: rawProd.fullStockQuantity !== undefined && rawProd.fullStockQuantity !== null
        ? Number(rawProd.fullStockQuantity)
        : rawProd.full_stock_quantity !== undefined && rawProd.full_stock_quantity !== null
        ? Number(rawProd.full_stock_quantity)
        : undefined,
      completePackageStock: rawProd.completePackageStock !== undefined && rawProd.completePackageStock !== null
        ? Number(rawProd.completePackageStock)
        : rawProd.complete_package_stock !== undefined && rawProd.complete_package_stock !== null
        ? Number(rawProd.complete_package_stock)
        : undefined,
      pricingTiers: rawProd.pricingTiers ?? rawProd.pricing_tiers,
      shippingPackageProfiles: rawProd.shippingPackageProfiles ?? rawProd.shipping_package_profiles,
      shipping_package_profiles: rawProd.shipping_package_profiles ?? rawProd.shippingPackageProfiles,
      shippingDoorToDoorDefaultUsd:
        rawProd.shippingDoorToDoorDefaultUsd ?? rawProd.shipping_door_to_door_default_usd ?? null,
      shipping_door_to_door_default_usd:
        rawProd.shipping_door_to_door_default_usd ?? rawProd.shippingDoorToDoorDefaultUsd ?? null,
      shippingSeaCargoDefaultUsd: (() => {
        const v = rawProd.shippingSeaCargoDefaultUsd ?? rawProd.shipping_sea_cargo_default_usd;
        return v !== undefined && v !== null && Number(v) > 0 ? Number(v) : null;
      })(),
      shipping_sea_cargo_default_usd: (() => {
        const v = rawProd.shipping_sea_cargo_default_usd ?? rawProd.shippingSeaCargoDefaultUsd;
        return v !== undefined && v !== null && Number(v) > 0 ? Number(v) : null;
      })(),
      shippingFobDefaultUsd: null,
      shipping_fob_default_usd: null,
      shippingCountryRates: rawProd.shippingCountryRates ?? rawProd.shipping_country_rates ?? [],
      shipping_country_rates: rawProd.shipping_country_rates ?? rawProd.shippingCountryRates ?? [],
      unitWeightKg: rawProd.unitWeightKg ?? rawProd.unit_weight_kg ?? null,
      unit_weight_kg: rawProd.unit_weight_kg ?? rawProd.unitWeightKg ?? null,
      weightGrams: rawProd.weightGrams ?? rawProd.weight_grams ?? null,
      weight_grams: rawProd.weight_grams ?? rawProd.weightGrams ?? null,
      effectiveUnitWeightKg: rawProd.effectiveUnitWeightKg ?? rawProd.effective_unit_weight_kg ?? null,
      effective_unit_weight_kg: rawProd.effective_unit_weight_kg ?? rawProd.effectiveUnitWeightKg ?? null,
      categoryId: rawProd.categoryId || "c_sweaters",
      images: images,
      brand: rawProd.brand || "Ayaan",
      color: rawProd.color || rawProd.color_name,
      sku: rawProd.sku || "",
      sizes: rawProd.sizes || ["One Size"],
      moq: rawProd.moq ? Number(rawProd.moq) : 10,
      availableStock: rawProd.stock || rawProd.availableStock || 1000,
    };

    const quantity = Number(raw.quantity) || 1;
    const pricingMode = raw.pricing_mode || raw.pricingMode || undefined;
    const unitPrice = raw.unit_price !== undefined && Number(raw.unit_price) > 0
      ? Number(raw.unit_price)
      : this.calculateTierUnitPrice(product, quantity, pricingMode);

    return {
      id: String(raw.id || `ci_${Date.now()}`),
      cart_id: raw.cart_id,
      product_id: String(raw.product_id || product.id),
      product_variant_id: raw.product_variant_id,
      product,
      size: raw.size || "Standard Assorted",
      color: raw.color,
      quantity,
      pricing_mode: pricingMode,
      shipping_method: raw.shipping_method ?? null,
      shipping_country_code: raw.shipping_country_code ?? null,
      shipping_country_name: raw.shipping_country_name ?? null,
      applied_shipping_rate_usd:
        raw.applied_shipping_rate_usd !== undefined && raw.applied_shipping_rate_usd !== null
          ? Number(raw.applied_shipping_rate_usd)
          : null,
      applied_shipping_line_total_usd:
        raw.applied_shipping_line_total_usd !== undefined && raw.applied_shipping_line_total_usd !== null
          ? Number(raw.applied_shipping_line_total_usd)
          : null,
      shipping_rate_source: raw.shipping_rate_source ?? null,
      unit_price: unitPrice,
      line_total: raw.line_total !== undefined && Number(raw.line_total) > 0 ? Number(raw.line_total) : Math.round(unitPrice * quantity * 100) / 100,
      package_breakdown: raw.package_breakdown,
    };
  }

  /**
   * Update shipping selection on a cart line item (or apply consolidated selection across items).
   */
  async updateCartItemShipping(
    itemId: string,
    shippingMethod: string | null,
    countryCode: string | null
  ): Promise<CartData> {
    const cleanCountry = countryCode ? String(countryCode).trim().toUpperCase() : null;
    const isBackendItem = /^\d+$/.test(String(itemId));
    if (!isFrontendOnly() && isBackendItem) {
      const res = await apiClient.put<any>(`/cart/${itemId}`, {
        shipping_method: shippingMethod,
        shipping_country_code: cleanCountry,
      });
      const cartData = res?.data || res;
      if (cartData && Array.isArray(cartData.items)) {
        const normalizedItems = cartData.items.map((i: any) => this.normalizeCartItem(i));
        this.saveLocal(normalizedItems);
        const total_items = normalizedItems.length;
        const total_units = normalizedItems.reduce((sum: number, item: any) => sum + (Number(item.quantity) || 0), 0);
        const subtotal = normalizedItems.reduce((sum: number, item: any) => sum + (((item.unit_price ?? item.product?.price) || 0) * item.quantity), 0);
        return {
          items: normalizedItems,
          total_items,
          total_units,
          subtotal,
          currency: "USD",
          shipping_reconciliation: cartData.shipping_reconciliation,
        };
      }
    }

    const currentCart = await this.getCart();
    const updatedItems = currentCart.items.map((item) =>
      String(item.id) === String(itemId)
        ? {
            ...item,
            shipping_method: shippingMethod,
            shipping_country_code: cleanCountry,
          }
        : item
    );
    this.saveLocal(updatedItems);
    return {
      ...currentCart,
      items: updatedItems,
    };
  }

  private saveLocal(items: CartItemData[]) {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(this.localKey, JSON.stringify(items));
        window.dispatchEvent(new CustomEvent("ayaan:cart-updated", { detail: items }));
      } catch {
        // Ignore
      }
    }
  }
}

export const cartService = new CartService();
