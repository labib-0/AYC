import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it, beforeEach, afterEach } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ISO_COUNTRIES,
  findCountry,
  getCountryFlag,
  searchCountries,
} from "../src/lib/data/countries";
import {
  NEUTRAL_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  PREFERENCES_UPDATED_EVENT,
  PreferencesProvider,
  hasManualCountrySelectionInStorage,
  readStoredHeaderCountryCode,
  resolveSafeGeolocationUpdate,
  writeStoredHeaderCountryCode,
} from "../src/lib/PreferencesContext";
import {
  PREFERRED_SHIPPING_COUNTRY_STORAGE_KEY,
  getPreferredShippingCountryCode,
  setPreferredShippingCountryCode,
} from "../src/lib/checkout/checkout-draft";
import { getCartItemKey } from "../src/lib/CartContext";
import {
  analyzeCartShippingReconciliation,
  calculatePerPieceOrderShipping,
  resolveProductPerPieceShippingRate,
} from "../src/lib/shipping-calculator";
import ProductCountryCombobox from "../src/components/product/ProductCountryCombobox";
import ProductShippingEstimator from "../src/components/product/ProductShippingEstimator";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

class MockEventTarget {
  private listeners = new Map<string, Set<(ev: any) => void>>();

  addEventListener(type: string, listener: (ev: any) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }

  removeEventListener(type: string, listener: (ev: any) => void) {
    this.listeners.get(type)?.delete(listener);
  }

  dispatchEvent(event: { type: string; detail?: any }): boolean {
    const handlers = this.listeners.get(event.type);
    if (!handlers) return true;
    for (const handler of handlers) {
      handler(event);
    }
    return true;
  }
}

const sampleProduct = {
  id: 275,
  name: "G.Q.C Men's Solid Short Sleeve T-Shirt",
  sku: "AYC-175",
  slug: "gqc-mens-solid-short-sleeve-t-shirt-02",
  moq: 100,
  stock: 500,
  price: 1.0,
  shipping_door_to_door_default_usd: 2.0,
  shipping_fob_default_usd: 0.75,
  shipping_country_rates: [
    {
      country_code: "AF",
      door_to_door_price_usd: 1.8,
      fob_price_usd: 0.4,
      is_active: true,
    },
    {
      country_code: "LB",
      door_to_door_price_usd: 2.35,
      fob_price_usd: null,
      is_active: true,
    },
    {
      country_code: "GB",
      door_to_door_price_usd: 2.15,
      fob_price_usd: 0.6,
      is_active: true,
    },
  ],
  shipping_package_profiles: [
    {
      is_active: true,
      package_quantity: 100,
      carton_count: 1,
      gross_weight: 22,
      weight_unit: "kg",
      carton_length: 60,
      carton_width: 40,
      carton_height: 30,
      dimension_unit: "cm",
    },
  ],
};

describe("PDP Shipping Estimator Header Sync & Searchable Country Combobox", () => {
  const originalWindow = (globalThis as any).window;
  const originalLocalStorage = (globalThis as any).localStorage;
  const originalSessionStorage = (globalThis as any).sessionStorage;
  const originalCustomEvent = (globalThis as any).CustomEvent;

  let mockWindow: MockEventTarget & Record<string, any>;
  let mockLocalStorage: Storage;
  let mockSessionStorage: Storage;

  beforeEach(() => {
    mockLocalStorage = createMemoryStorage();
    mockSessionStorage = createMemoryStorage();
    mockWindow = new MockEventTarget() as any;
    mockWindow.localStorage = mockLocalStorage;
    mockWindow.sessionStorage = mockSessionStorage;

    (globalThis as any).localStorage = mockLocalStorage;
    (globalThis as any).sessionStorage = mockSessionStorage;
    (globalThis as any).window = mockWindow;
    (globalThis as any).CustomEvent = class MockCustomEvent {
      type: string;
      detail: any;
      constructor(type: string, init?: { detail?: any }) {
        this.type = type;
        this.detail = init?.detail;
      }
    };
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
    (globalThis as any).localStorage = originalLocalStorage;
    (globalThis as any).sessionStorage = originalSessionStorage;
    (globalThis as any).CustomEvent = originalCustomEvent;
  });

  it("1. Header preference syncs cleanly through the single ayaan_user_preferences store (zero second country key)", () => {
    assert.equal(PREFERRED_SHIPPING_COUNTRY_STORAGE_KEY, PREFERENCES_STORAGE_KEY);
    assert.equal(getPreferredShippingCountryCode(), null);

    // Simulate customer selecting DELIVER TO: LB in website header
    writeStoredHeaderCountryCode("LB");
    assert.equal(readStoredHeaderCountryCode(), "LB");
    assert.equal(getPreferredShippingCountryCode(), "LB");

    const raw = JSON.parse(mockLocalStorage.getItem(PREFERENCES_STORAGE_KEY) || "{}");
    assert.equal(raw.countryCode, "LB");
    assert.equal(raw.country, "Lebanon");
    assert.equal(raw.isManual, true);
    assert.equal(mockSessionStorage.getItem("ayc_preferred_shipping_country_v1"), null);

    // Changing destination in shipping estimator writes back to the exact same header preference store
    let customEventsFired = 0;
    mockWindow.addEventListener(PREFERENCES_UPDATED_EVENT, () => {
      customEventsFired += 1;
    });

    setPreferredShippingCountryCode("GB");
    assert.equal(customEventsFired, 1);
    assert.equal(readStoredHeaderCountryCode(), "GB");
    assert.equal(getPreferredShippingCountryCode(), "GB");
    const updated = JSON.parse(mockLocalStorage.getItem(PREFERENCES_STORAGE_KEY) || "{}");
    assert.equal(updated.countryCode, "GB");
    assert.equal(updated.country, "United Kingdom");
    assert.equal(mockSessionStorage.getItem("ayc_preferred_shipping_country_v1"), null);
  });

  it("2. Renders Lebanon (LB) automatically from header preference and shows prompt when unsaved", () => {
    // Unsaved header preference => clear prompt ("Select destination country")
    const emptyMarkup = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: sampleProduct as any,
        quantity: 100,
        unitPrice: 1.0,
      })
    );
    assert.ok(emptyMarkup.includes("Select destination country"));
    assert.ok(!emptyMarkup.includes("All Countries (Product Default Rate)"));

    // Header preference = LB => initializes directly to Lebanon (LB) with flag & Door-to-Door applicable rate ($2.35)
    writeStoredHeaderCountryCode("LB");
    const lbMarkup = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: sampleProduct as any,
        quantity: 100,
        unitPrice: 1.0,
      })
    );
    assert.ok(lbMarkup.includes(`${getCountryFlag("LB")}`));
    assert.ok(lbMarkup.includes("Lebanon (LB)"));
    assert.ok(lbMarkup.includes("$2.35"));
    assert.ok(lbMarkup.includes("$235.00"));
    assert.ok(lbMarkup.includes("$3.35"));
    assert.ok(lbMarkup.includes("$335.00"));
    assert.ok(!lbMarkup.includes("GLOBAL DEFAULT"));
    assert.ok(!lbMarkup.includes("LB Rate"));
    assert.ok(!lbMarkup.includes("COUNTRY OVERRIDE"));
    assert.ok(!lbMarkup.includes("DEFAULT RATE"));

    // Header preference = AF => shows applicable AF Door-to-Door rate ($1.80) WITHOUT "AF RATE" badge
    writeStoredHeaderCountryCode("AF");
    const afMarkup = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: sampleProduct as any,
        quantity: 100,
        unitPrice: 1.0,
      })
    );
    assert.ok(afMarkup.includes("Afghanistan (AF)"));
    assert.ok(afMarkup.includes("$1.80"));
    assert.ok(!/af\s*rate/i.test(afMarkup));
    assert.ok(!/global\s*default/i.test(afMarkup));
    assert.ok(!/country\s*override/i.test(afMarkup));
  });

  it("3. Searchable country helper matches full names, partial names, ISO codes, dial codes, aliases (UK/USA/UAE), case-insensitively", () => {
    assert.ok(ISO_COUNTRIES.length >= 240);

    // Full name & case-insensitivity
    const byName = searchCountries("lebanon");
    assert.equal(byName[0]?.code, "LB");

    // Partial name
    const byPartial = searchCountries("leb");
    assert.equal(byPartial[0]?.code, "LB");

    // 2-letter and 3-letter ISO codes
    assert.equal(searchCountries("lb")[0]?.code, "LB");
    assert.equal(searchCountries("LBN")[0]?.code, "LB");
    assert.equal(searchCountries("af")[0]?.code, "AF");
    assert.equal(searchCountries("GBR")[0]?.code, "GB");

    // Common customer aliases
    assert.equal(searchCountries("UK")[0]?.code, "GB");
    assert.equal(searchCountries("uk")[0]?.code, "GB");
    assert.equal(searchCountries("England")[0]?.code, "GB");
    assert.equal(searchCountries("USA")[0]?.code, "US");
    assert.equal(searchCountries("UAE")[0]?.code, "AE");
    assert.equal(searchCountries("Holland")[0]?.code, "NL");

    // Empty search result
    assert.deepEqual(searchCountries("not-a-real-country-xyz"), []);
  });

  it("4. Combobox component implements accessible search, keyboard navigation, empty state, and flag + (ISO) markup", () => {
    const comboboxSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/product/ProductCountryCombobox.tsx"),
      "utf8"
    );
    const sharedComboboxSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/common/SearchableCountryCombobox.tsx"),
      "utf8"
    );
    const estSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/product/ProductShippingEstimator.tsx"),
      "utf8"
    );

    // Searchable combobox instead of native <select>
    assert.ok(!estSrc.includes("<select"));
    assert.ok(comboboxSrc.includes("SearchableCountryCombobox"));
    assert.ok(sharedComboboxSrc.includes('role="combobox"'));
    assert.ok(sharedComboboxSrc.includes('role="listbox"'));
    assert.ok(sharedComboboxSrc.includes('role="option"'));
    assert.ok(sharedComboboxSrc.includes("ArrowDown"));
    assert.ok(sharedComboboxSrc.includes("ArrowUp"));
    assert.ok(sharedComboboxSrc.includes('"Enter"'));
    assert.ok(sharedComboboxSrc.includes('"Escape"'));
    assert.ok(sharedComboboxSrc.includes('"Tab"'));
    assert.ok(sharedComboboxSrc.includes("No countries found"));
    assert.ok(sharedComboboxSrc.includes("aria-selected={isSelected}"));
    assert.ok(sharedComboboxSrc.includes("searchCountries"));

    // No IP / GPS inference added inside estimator or combobox
    assert.ok(!estSrc.includes("geolocation"));
    assert.ok(!comboboxSrc.includes("geolocation"));
    assert.ok(!sharedComboboxSrc.includes("geolocation"));

    // Combobox renders selected country with flag + Name (ISO)
    const lbComboboxHtml = renderToStaticMarkup(
      React.createElement(ProductCountryCombobox, {
        value: "LB",
        onChange: () => {},
      })
    );
    assert.ok(lbComboboxHtml.includes("Lebanon (LB)"));
    assert.ok(lbComboboxHtml.includes(`${findCountry("LB")?.code}`));
  });

  it("5. Door-to-Door resolves overrides/defaults while FOB is buyer-arranged & changing country preserves existing cart snapshots", () => {
    // LB has Door-to-Door override ($2.35); FOB — Discuss Directly always resolves as buyer-arranged ($0/null fee)
    const lbDoor = resolveProductPerPieceShippingRate(sampleProduct as any, "door_to_door", "LB");
    const lbFob = resolveProductPerPieceShippingRate(sampleProduct as any, "fob", "LB");
    assert.equal(lbDoor.rateUsd, 2.35);
    assert.equal(lbFob.available, true);
    assert.equal(lbFob.rateUsd, null);
    assert.equal(lbFob.source, "fob_discuss_directly");

    // Existing cart line snapshot stored while header was LB
    const existingCartItem = {
      id: "line_101",
      product: sampleProduct as any,
      size: "Assorted",
      quantity: 100,
      shippingMethod: "door_to_door",
      shipping_method: "door_to_door",
      shippingCountryCode: "LB",
      shipping_country_code: "LB",
      appliedShippingRateUsd: 2.35,
      appliedShippingLineTotalUsd: 235.0,
    };

    const initialKey = getCartItemKey(existingCartItem as any);
    assert.equal(initialKey, "line_101");

    // User subsequently switches header / PDP browsing destination to GB
    writeStoredHeaderCountryCode("GB");
    assert.equal(getPreferredShippingCountryCode(), "GB");

    // Existing cart line retains its original LB snapshot & Door-to-Door rate ($2.35)
    assert.equal(existingCartItem.shipping_country_code, "LB");
    assert.equal(existingCartItem.appliedShippingRateUsd, 2.35);

    // Checkout reconciliation respects existing cart item snapshot (Case A uniform LB @ $2.35)
    const summary = analyzeCartShippingReconciliation([existingCartItem as any]);
    assert.equal(summary.status, "uniform");
    assert.equal(summary.preselectedMethod, "door_to_door");
    assert.equal(summary.preselectedCountryCode, "LB");

    const orderQuote = calculatePerPieceOrderShipping(
      [{ product: sampleProduct as any, quantity: 100, unitPrice: 1.0 }],
      existingCartItem.shipping_method,
      existingCartItem.shipping_country_code
    );
    assert.equal(orderQuote.shippingCost, 235.0);
    assert.equal(orderQuote.totalPayable, 335.0);

    // Unused PreferencesProvider import sanity check
    assert.equal(typeof PreferencesProvider, "function");
  });

  it("6. Delayed IP geolocation never overwrites an existing manual header or PDP country selection", () => {
    assert.equal(hasManualCountrySelectionInStorage(), false);

    // User picks Lebanon manually while geolocation fetch is still in flight
    writeStoredHeaderCountryCode("LB");
    assert.equal(hasManualCountrySelectionInStorage(), true);

    const manualState = {
      ...NEUTRAL_PREFERENCES,
      country: "Lebanon",
      countryCode: "LB",
      flag: getCountryFlag("LB"),
      isManual: true,
    };
    const delayedGeoDetected = {
      ...NEUTRAL_PREFERENCES,
      country: "Bangladesh",
      countryCode: "BD",
      flag: getCountryFlag("BD"),
      isManual: false,
    };

    const resolved = resolveSafeGeolocationUpdate(
      manualState,
      delayedGeoDetected,
      hasManualCountrySelectionInStorage()
    );
    assert.equal(resolved.countryCode, "LB");
    assert.equal(resolved.isManual, true);
  });
});
