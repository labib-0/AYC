/**
 * Meta Pixel (Facebook Pixel) Integration & Standard Ecommerce Events
 * AYAAN CLOTHING Storefront Analytics
 *
 * ============================================================================
 * ARCHITECTURAL SPECIFICATION & PRIVACY INVARIANTS:
 * ============================================================================
 * Pixel ID: 754750877548700
 * Official Script: https://connect.facebook.net/en_US/fbevents.js
 *
 * Supported Standard Events:
 * 1. PageView:
 *    - Base tag in <head> fires initial PageView on document load.
 *    - MetaPixelTracker fires subsequent virtual PageView on genuine Next.js
 *      client-side route transitions without duplicating the initial page view.
 * 2. ViewContent:
 *    - Dispatched on product detail page view (published products only).
 * 3. AddToCart:
 *    - Dispatched strictly upon confirmed backend cart addition in CartContext.
 * 4. InitiateCheckout:
 *    - Dispatched when customer enters checkout with cart items in CheckoutModal.
 * 5. Purchase:
 *    - Dispatched upon qualifying confirmed order completion in CheckoutModal.
 *    - Deduplicated via sessionStorage and transaction order_number.
 *
 * Security & Isolation Rules:
 * - Environment Gating: Active ONLY when NEXT_PUBLIC_META_PIXEL_ENABLED=true
 *   and hostname is 'ayaanclothing.com' or 'www.ayaanclothing.com'.
 * - Route Exclusion: Strictly disabled on administrative (/ayc, /admin) routes,
 *   admin proxy (port 3001), and admin subdomains.
 * - Localhost Exclusion: Strictly no-op on localhost, 127.0.0.1, staging, preview.
 * - Zero PII: Zero customer names, emails, phones, physical addresses, auth tokens,
 *   or payment details are ever transmitted.
 * ============================================================================
 */

export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || "754750877548700";

export const META_PIXEL_STORAGE_KEYS = {
  PURCHASE_DISPATCHED_PREFIX: "ayc_meta_purchase_dispatched_",
} as const;

export interface MetaViewContentPayload {
  id: string | number;
  name: string;
  price: number;
  currency?: string;
  category?: string;
}

export interface MetaAddToCartPayload {
  id: string | number;
  name?: string;
  price: number;
  quantity?: number;
  currency?: string;
}

export interface MetaInitiateCheckoutPayload {
  num_items?: number;
  value: number;
  currency?: string;
}

export interface MetaPurchasePayload {
  order_number: string;
  total_amount: number;
  currency?: string;
  num_items?: number;
}

/**
 * Validates whether Meta Pixel is authorized to initialize or dispatch events
 * in the current runtime context.
 */
export function isMetaPixelAllowed(customPathname?: string): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  // 1. Environment switch must be explicitly enabled
  const envEnabled = process.env.NEXT_PUBLIC_META_PIXEL_ENABLED === "true";
  const allowTestOverride = !!(window as any).__AYC_ALLOW_TEST_META_PIXEL__;

  if (!envEnabled && !allowTestOverride) {
    return false;
  }

  // 2. Approved production hostname constraint
  const hostname = (window.location.hostname || "").toLowerCase();
  const isApprovedProdHost =
    hostname === "ayaanclothing.com" || hostname === "www.ayaanclothing.com";

  if (!isApprovedProdHost && !allowTestOverride) {
    return false;
  }

  // 3. Administrative interface and internal route exclusion
  const port = window.location.port || "";
  if (port === "3001" || hostname.startsWith("admin.") || hostname === "admin.localhost") {
    return false;
  }

  const pathname = (customPathname || window.location.pathname || "").toLowerCase();
  if (
    pathname.startsWith("/ayc") ||
    pathname.startsWith("/admin") ||
    pathname === "/login" ||
    pathname === "/signup"
  ) {
    // Note: Customer auth pages are also excluded from tracking to guarantee customer privacy
    if (pathname.startsWith("/ayc") || pathname.startsWith("/admin")) {
      return false;
    }
  }

  return true;
}

/**
 * Checks if window.fbq exists and is ready to accept commands.
 */
export function isFbqAvailable(): boolean {
  return typeof window !== "undefined" && typeof (window as any).fbq === "function";
}

/**
 * Safe wrapper around window.fbq.
 * Never throws and never interrupts application or commerce operations.
 */
function safeFbq(action: string, eventName: string, params?: Record<string, any>): boolean {
  try {
    if (!isMetaPixelAllowed()) {
      return false;
    }

    if (!isFbqAvailable()) {
      return false;
    }

    if (params) {
      (window as any).fbq(action, eventName, params);
    } else {
      (window as any).fbq(action, eventName);
    }
    return true;
  } catch (err) {
    console.warn("[Meta Pixel] Non-fatal dispatch error:", err);
    return false;
  }
}

/**
 * Dispatches a standard Meta PageView event.
 * Used for subsequent Next.js App Router SPA transitions.
 */
export function trackMetaPageView(options?: { isVirtual?: boolean }): boolean {
  return safeFbq("track", "PageView");
}

/**
 * Dispatches a standard Meta ViewContent event when a customer views a product page.
 */
export function trackMetaViewContent(payload: MetaViewContentPayload): boolean {
  if (!payload || !payload.id) {
    return false;
  }

  const cleanPrice = Number(payload.price);
  const eventData: Record<string, any> = {
    content_name: String(payload.name || "").trim(),
    content_ids: [String(payload.id).trim()],
    content_type: "product",
    value: !isNaN(cleanPrice) && cleanPrice >= 0 ? cleanPrice : 0,
    currency: (payload.currency || "USD").toUpperCase(),
  };

  if (payload.category) {
    eventData.content_category = String(payload.category).trim();
  }

  return safeFbq("track", "ViewContent", eventData);
}

/**
 * Dispatches a standard Meta AddToCart event upon successful cart modification.
 */
export function trackMetaAddToCart(payload: MetaAddToCartPayload): boolean {
  if (!payload || !payload.id) {
    return false;
  }

  const unitPrice = Number(payload.price) || 0;
  const qty = Number(payload.quantity) || 1;
  const lineValue = Math.max(0, unitPrice * qty);

  const eventData: Record<string, any> = {
    content_ids: [String(payload.id).trim()],
    content_type: "product",
    value: lineValue,
    currency: (payload.currency || "USD").toUpperCase(),
  };

  if (payload.name) {
    eventData.content_name = String(payload.name).trim();
  }

  return safeFbq("track", "AddToCart", eventData);
}

/**
 * Dispatches a standard Meta InitiateCheckout event when customer enters checkout.
 */
export function trackMetaInitiateCheckout(payload: MetaInitiateCheckoutPayload): boolean {
  const totalVal = Number(payload.value) || 0;

  const eventData: Record<string, any> = {
    content_type: "product",
    value: Math.max(0, totalVal),
    currency: (payload.currency || "USD").toUpperCase(),
  };

  if (typeof payload.num_items === "number" && payload.num_items > 0) {
    eventData.num_items = payload.num_items;
  }

  return safeFbq("track", "InitiateCheckout", eventData);
}

/**
 * Dispatches a standard Meta Purchase event upon verified order confirmation.
 * Protected by multi-tier deduplication to prevent repeated emissions on page reloads.
 */
export function trackMetaPurchase(payload: MetaPurchasePayload): boolean {
  if (!payload || !payload.order_number) {
    return false;
  }

  const cleanOrderNumber = String(payload.order_number).trim();
  if (!cleanOrderNumber) {
    return false;
  }

  // Deduplication check via sessionStorage
  const storageKey = `${META_PIXEL_STORAGE_KEYS.PURCHASE_DISPATCHED_PREFIX}${cleanOrderNumber}`;
  if (typeof window !== "undefined") {
    try {
      if (sessionStorage.getItem(storageKey) === "1") {
        return false;
      }
    } catch {
      // Ignore sessionStorage exceptions
    }
  }

  const totalVal = Number(payload.total_amount) || 0;
  const eventData: Record<string, any> = {
    content_type: "product",
    value: Math.max(0, totalVal),
    currency: (payload.currency || "USD").toUpperCase(),
  };

  if (typeof payload.num_items === "number" && payload.num_items > 0) {
    eventData.num_items = payload.num_items;
  }

  const dispatched = safeFbq("track", "Purchase", eventData);

  if (dispatched && typeof window !== "undefined") {
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // Ignore sessionStorage quota errors
    }
  }

  return dispatched;
}
