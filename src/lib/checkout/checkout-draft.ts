/**
 * AYC Guest-First Checkout Draft State Manager
 * Ayaan Clothing Storefront & Commercial Checkout Architecture
 *
 * Implements versioned, short-lived, tab-scoped checkout state preservation
 * across guest checkout preparation, customer authentication (sign-in & registration),
 * and safe return to the active checkout session.
 *
 * Security Invariants:
 * - Tab-scoped storage (sessionStorage) strictly isolated to same-origin browser tab
 * - Zero persistence of sensitive secrets (no passwords, auth tokens, card numbers, or CVV)
 * - Zero PII in URL parameters or public query strings
 * - Strict 2-hour TTL expiration with schema versioning
 */

export interface CheckoutDestinationDraft {
  name: string;
  company?: string;
  email: string;
  phone: string;
  address: string;
  address2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  country_code?: string;
  label?: string;
}

export interface CheckoutDraftState {
  version: 1;
  createdAt: number;
  expiresAt: number;
  destination: CheckoutDestinationDraft | null;
  selectedAddressId?: string | number | null;
  shippingMode: "door_to_door" | "manual";
  transportMethod: "air" | "sea" | "land";
  shippingServiceType: string;
  specialInstructions: string;
  appliedCouponCode: string | null;
  selectedCartKeys?: string[];
  lastCalculatedSubtotal?: number;
  lastCalculatedTotal?: number;
  returnUrl?: string;
}

export const CHECKOUT_DRAFT_STORAGE_KEY = "ayc_guest_checkout_draft_v1";
export const CHECKOUT_OPEN_STORAGE_KEY = "ayaan_open_checkout";
export const CHECKOUT_DRAFT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/**
 * Saves or updates the current checkout state in tab-scoped session storage.
 */
export function saveCheckoutDraft(
  data: Partial<Omit<CheckoutDraftState, "version" | "createdAt" | "expiresAt">>
): CheckoutDraftState | null {
  if (typeof window === "undefined") return null;

  try {
    const existing = getCheckoutDraft();
    const now = Date.now();

    const updated: CheckoutDraftState = {
      version: 1,
      createdAt: existing?.createdAt || now,
      expiresAt: now + CHECKOUT_DRAFT_TTL_MS,
      destination: data.destination !== undefined ? data.destination : (existing?.destination || null),
      selectedAddressId: data.selectedAddressId !== undefined ? data.selectedAddressId : (existing?.selectedAddressId || null),
      shippingMode: data.shippingMode || existing?.shippingMode || "door_to_door",
      transportMethod: data.transportMethod || existing?.transportMethod || "air",
      shippingServiceType: data.shippingServiceType || existing?.shippingServiceType || "door_to_door",
      specialInstructions: data.specialInstructions !== undefined ? data.specialInstructions : (existing?.specialInstructions || ""),
      appliedCouponCode: data.appliedCouponCode !== undefined ? data.appliedCouponCode : (existing?.appliedCouponCode || null),
      selectedCartKeys: data.selectedCartKeys || existing?.selectedCartKeys || [],
      lastCalculatedSubtotal: data.lastCalculatedSubtotal !== undefined ? data.lastCalculatedSubtotal : existing?.lastCalculatedSubtotal,
      lastCalculatedTotal: data.lastCalculatedTotal !== undefined ? data.lastCalculatedTotal : existing?.lastCalculatedTotal,
      returnUrl: data.returnUrl || existing?.returnUrl || "/cart?openCheckout=true",
    };

    sessionStorage.setItem(CHECKOUT_DRAFT_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch (err) {
    console.warn("Unable to persist checkout draft to sessionStorage:", err);
    return null;
  }
}

/**
 * Retrieves the active checkout draft from session storage.
 * Automatically discards and purges expired drafts or mismatched schema versions.
 */
export function getCheckoutDraft(): CheckoutDraftState | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = sessionStorage.getItem(CHECKOUT_DRAFT_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as CheckoutDraftState;
    if (!parsed || parsed.version !== 1) {
      clearCheckoutDraft();
      return null;
    }

    if (Date.now() > parsed.expiresAt) {
      clearCheckoutDraft();
      return null;
    }

    const rawMode = String((parsed as any).shippingMode || "door_to_door");
    parsed.shippingMode = rawMode === "manual" || rawMode === "discuss_directly" ? "manual" : "door_to_door";

    return parsed;
  } catch {
    clearCheckoutDraft();
    return null;
  }
}

/**
 * Clears the temporary checkout draft and open flags.
 * Invoked on successful order creation or explicit checkout abandonment.
 */
export function clearCheckoutDraft(): void {
  if (typeof window === "undefined") return;

  try {
    sessionStorage.removeItem(CHECKOUT_DRAFT_STORAGE_KEY);
    sessionStorage.removeItem(CHECKOUT_OPEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Checks whether an unexpired, valid checkout draft exists.
 */
export function hasValidCheckoutDraft(): boolean {
  return getCheckoutDraft() !== null;
}
