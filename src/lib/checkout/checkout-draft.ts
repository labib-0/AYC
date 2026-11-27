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

import {
  PREFERENCES_STORAGE_KEY,
  readStoredHeaderCountryCode,
  writeStoredHeaderCountryCode,
} from "../PreferencesContext";

export type CustomerShippingMode = "door_to_door" | "sea_cargo" | "fob";

export interface CheckoutDraftState {
  version: 1;
  createdAt: number;
  expiresAt: number;
  destination: CheckoutDestinationDraft | null;
  selectedAddressId?: string | number | null;
  shippingMode: CustomerShippingMode;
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
export const PREFERRED_SHIPPING_MODE_STORAGE_KEY = "ayc_preferred_shipping_mode_v1";
export const PREFERRED_SHIPPING_COUNTRY_STORAGE_KEY = PREFERENCES_STORAGE_KEY;
const LEGACY_SESSION_SHIPPING_COUNTRY_KEY = "ayc_preferred_shipping_country_v1";
export const CHECKOUT_DRAFT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export function normalizeCustomerShippingPreference(raw?: string | null): CustomerShippingMode {
  return normalizeNullableShippingMethod(raw) ?? "door_to_door";
}

export function normalizeNullableShippingMethod(raw?: string | null): CustomerShippingMode | null {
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
  if (clean === "door_to_door" || clean === "door-to-door" || clean === "door to door" || clean === "d2d") {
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

export function getStoredShippingMethodPreference(): CustomerShippingMode | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PREFERRED_SHIPPING_MODE_STORAGE_KEY);
    if (raw) {
      return normalizeNullableShippingMethod(raw);
    }
  } catch {
    // ignore storage access issues
  }
  return null;
}

export function getPreferredShippingCountryCode(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const headerCode = readStoredHeaderCountryCode();
    if (headerCode) {
      return headerCode;
    }

    const legacyRaw = sessionStorage.getItem(LEGACY_SESSION_SHIPPING_COUNTRY_KEY);
    if (legacyRaw && /^[a-zA-Z]{2}$/.test(legacyRaw.trim())) {
      const normalized = legacyRaw.trim().toUpperCase();
      writeStoredHeaderCountryCode(normalized);
      sessionStorage.removeItem(LEGACY_SESSION_SHIPPING_COUNTRY_KEY);
      return normalized;
    }

    const draft = getCheckoutDraft();
    const draftCode = draft?.destination?.country_code;
    if (draftCode && /^[a-zA-Z]{2}$/.test(draftCode.trim())) {
      return draftCode.trim().toUpperCase();
    }
  } catch {
    // ignore storage access issues
  }
  return null;
}

export function setPreferredShippingCountryCode(code?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(LEGACY_SESSION_SHIPPING_COUNTRY_KEY);
    const clean = code ? String(code).trim().toUpperCase() : "";
    if (/^[A-Z]{2}$/.test(clean)) {
      writeStoredHeaderCountryCode(clean);
    } else {
      writeStoredHeaderCountryCode(null);
    }
  } catch {
    // ignore storage access issues
  }
}

export function getPreferredShippingMode(): CustomerShippingMode {
  if (typeof window === "undefined") return "door_to_door";
  try {
    const raw = sessionStorage.getItem(PREFERRED_SHIPPING_MODE_STORAGE_KEY);
    if (raw) {
      return normalizeCustomerShippingPreference(raw);
    }
    const draft = getCheckoutDraft();
    if (draft?.shippingMode) {
      return normalizeCustomerShippingPreference(draft.shippingMode);
    }
  } catch {
    // ignore storage access issues
  }
  return "door_to_door";
}

export function setPreferredShippingMode(mode: CustomerShippingMode | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!mode) {
      sessionStorage.removeItem(PREFERRED_SHIPPING_MODE_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(PREFERRED_SHIPPING_MODE_STORAGE_KEY, normalizeCustomerShippingPreference(mode));
  } catch {
    // ignore storage access issues
  }
}

/**
 * Saves or updates the current checkout state in tab-scoped session storage.
 */
export function saveCheckoutDraft(
  data: Partial<Omit<CheckoutDraftState, "version" | "createdAt" | "expiresAt" | "shippingMode">> & {
    shippingMode?: CustomerShippingMode | "manual" | "discuss_directly" | string;
  }
): CheckoutDraftState | null {
  if (typeof window === "undefined") return null;

  try {
    const existing = getCheckoutDraft();
    const now = Date.now();
    const resolvedMode = data.shippingMode
      ? normalizeCustomerShippingPreference(data.shippingMode)
      : existing?.shippingMode || "door_to_door";

    const updated: CheckoutDraftState = {
      version: 1,
      createdAt: existing?.createdAt || now,
      expiresAt: now + CHECKOUT_DRAFT_TTL_MS,
      destination: data.destination !== undefined ? data.destination : (existing?.destination || null),
      selectedAddressId: data.selectedAddressId !== undefined ? data.selectedAddressId : (existing?.selectedAddressId || null),
      shippingMode: resolvedMode,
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
    parsed.shippingMode = normalizeCustomerShippingPreference(rawMode);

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
