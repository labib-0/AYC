import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductShippingPricingSection from "../src/components/admin/products/form/ProductShippingPricingSection";
import ProductShippingEstimator from "../src/components/product/ProductShippingEstimator";
import { getCartItemKey } from "../src/lib/CartContext";
import {
  normalizeCustomerShippingPreference,
  normalizeNullableShippingMethod,
  setPreferredShippingMode,
} from "../src/lib/checkout/checkout-draft";
import {
  analyzeCartShippingReconciliation,
  calculatePerPieceOrderShipping,
  evaluateProductShippingMethodAvailability,
  normalizeCustomerPerPieceShippingMethod,
  parseExplicitShippingRate,
  parsePositiveShippingRate,
  resolveProductPerPieceShippingRate,
} from "../src/lib/shipping-calculator";

const root = process.cwd();

function setupStorageStub() {
  const store = new Map<string, string>();
  const storageStub = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, val: string) => {
      store.set(key, String(val));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  (globalThis as Record<string, unknown>).window = {
    localStorage: storageStub,
    sessionStorage: storageStub,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  (globalThis as Record<string, unknown>).localStorage = storageStub;
  (globalThis as Record<string, unknown>).sessionStorage = storageStub;
}

describe("Sea Cargo Independent Per-Piece Shipping Logic, Admin & Storefront UI", () => {
  beforeEach(() => {
    setupStorageStub();
  });

  const productA = {
    id: "101",
    name: "Product A Default + US Override",
    sku: "AYC-SEA-A",
    moq: 200,
    stock: 1000,
    shipping_door_to_door_default_usd: 3.2,
    shipping_sea_cargo_default_usd: 0.8,
    shipping_country_rates: [
      {
        country_code: "US",
        door_to_door_price_usd: 2.5,
        sea_cargo_price_usd: 1.1,
        is_active: true,
      },
    ],
    shipping_package_profiles: [
      {
        is_active: true,
        package_quantity: 200,
        carton_count: 4,
        gross_weight: 22.0,
        weight_unit: "kg",
        carton_length: 60,
        carton_width: 40,
        carton_height: 30,
        dimension_unit: "cm",
      },
    ],
  };

  const productB = {
    id: "102",
    name: "Product B Override Only",
    sku: "AYC-SEA-B",
    moq: 200,
    stock: 1000,
    shipping_door_to_door_default_usd: null,
    shipping_sea_cargo_default_usd: null,
    shipping_country_rates: [
      {
        country_code: "US",
        door_to_door_price_usd: null,
        sea_cargo_price_usd: 1.2,
        is_active: true,
      },
    ],
  };

  const productC = {
    id: "103",
    name: "Product C Unconfigured",
    sku: "AYC-SEA-C",
    moq: 200,
    stock: 1000,
    shipping_door_to_door_default_usd: null,
    shipping_sea_cargo_default_usd: null,
    shipping_country_rates: [],
  };

  it("1. Normalizes all Sea Cargo, Door-to-Door Courier, and FOB aliases without collisions", () => {
    assert.equal(normalizeCustomerPerPieceShippingMethod("sea_cargo"), "sea_cargo");
    assert.equal(normalizeCustomerPerPieceShippingMethod("sea-cargo"), "sea_cargo");
    assert.equal(normalizeCustomerPerPieceShippingMethod("SEA CARGO"), "sea_cargo");
    assert.equal(normalizeCustomerPerPieceShippingMethod("Door-to-Door by Sea Cargo"), "sea_cargo");
    assert.equal(normalizeCustomerPerPieceShippingMethod("door_to_door_sea_cargo"), "sea_cargo");
    assert.equal(normalizeCustomerPerPieceShippingMethod("door_to_door"), "door_to_door");
    assert.equal(normalizeCustomerPerPieceShippingMethod("Door-to-Door by Courier"), "door_to_door");
    assert.equal(normalizeCustomerPerPieceShippingMethod("fob"), "fob");
    assert.equal(normalizeCustomerPerPieceShippingMethod("discuss_directly"), null);

    assert.equal(normalizeNullableShippingMethod("Door-to-Door by Sea Cargo"), "sea_cargo");
    assert.equal(normalizeCustomerShippingPreference("sea_cargo"), "sea_cargo");
  });

  it("2. Rejects zero, negative, blank, null, and invalid Sea Cargo values while keeping D2D explicit zero untouched", () => {
    assert.equal(parsePositiveShippingRate(0), null);
    assert.equal(parsePositiveShippingRate("0"), null);
    assert.equal(parsePositiveShippingRate("0.00"), null);
    assert.equal(parsePositiveShippingRate(-0.5), null);
    assert.equal(parsePositiveShippingRate(""), null);
    assert.equal(parsePositiveShippingRate(null), null);
    assert.equal(parsePositiveShippingRate(undefined), null);
    assert.equal(parsePositiveShippingRate("abc"), null);
    assert.equal(parsePositiveShippingRate(0.00032), 0.00032);
    assert.equal(parseExplicitShippingRate(0), 0);

    // A zero rate stored directly in a fixture must never make Sea Cargo appear available
    const bogusZeroProduct = {
      id: "104",
      shipping_sea_cargo_default_usd: 0,
      shipping_country_rates: [{ country_code: "US", sea_cargo_price_usd: 0, is_active: true }],
    };
    const res = resolveProductPerPieceShippingRate(bogusZeroProduct, "sea_cargo", "US");
    assert.equal(res.available, false);
    assert.equal(res.rateUsd, null);
  });

  it("3. Covers all 10 resolver & calculation cases across defaults, overrides, missing destination, and weight independence", () => {
    // Product A US -> override $1.10; DE -> default $0.80
    const aUs = resolveProductPerPieceShippingRate(productA, "sea_cargo", "US");
    assert.equal(aUs.available, true);
    assert.equal(aUs.rateUsd, 1.1);
    assert.equal(aUs.source, "country_override");

    const aDe = resolveProductPerPieceShippingRate(productA, "sea_cargo", "DE");
    assert.equal(aDe.available, true);
    assert.equal(aDe.rateUsd, 0.8);
    assert.equal(aDe.source, "product_default");

    // Product B (no default) US -> $1.20; GB -> unavailable
    const bUs = resolveProductPerPieceShippingRate(productB, "sea_cargo", "US");
    assert.equal(bUs.available, true);
    assert.equal(bUs.rateUsd, 1.2);
    const bGb = resolveProductPerPieceShippingRate(productB, "sea_cargo", "GB");
    assert.equal(bGb.available, false);
    assert.equal(bGb.rateUsd, null);

    // Product C -> unavailable for both Sea Cargo and Courier; FOB still available
    const cAvail = evaluateProductShippingMethodAvailability(productC, "US");
    assert.equal(cAvail.seaCargoAvailableForCountry, false);
    assert.equal(cAvail.doorToDoorAvailableForCountry, false);
    assert.equal(cAvail.fobAvailableForCountry, true);

    // Missing destination follows default-rate rules cleanly
    const aMissingDest = resolveProductPerPieceShippingRate(productA, "sea_cargo", null);
    assert.equal(aMissingDest.available, true);
    assert.equal(aMissingDest.rateUsd, 0.8);
    assert.equal(aMissingDest.source, "product_default");

    const bMissingDest = resolveProductPerPieceShippingRate(productB, "sea_cargo", null);
    assert.equal(bMissingDest.available, false);
    assert.equal(bMissingDest.rateUsd, null);

    // Isolation check: Courier configured on productA never leaks into productB; weight/CBM never multiplies rate
    const mixedUsOrder = calculatePerPieceOrderShipping(
      [
        { product: productA, quantity: 200, unitPrice: 10 },
        { product: productB, quantity: 500, unitPrice: 8 },
      ],
      "sea_cargo",
      "US",
      { taxAmount: 10 }
    );
    assert.equal(mixedUsOrder.available, true);
    // 200 * $1.10 + 500 * $1.20 = $220 + $600 = $820.00; goods = $2000 + $4000 = $6000; total = $6830
    assert.equal(mixedUsOrder.shippingCost, 820.0);
    assert.equal(mixedUsOrder.totalPayable, 6830.0);
    assert.equal(mixedUsOrder.shippingIncludedInPayable, true);

    // High-precision rounding check: 37 * 1.125 = 41.625 -> $41.63
    const precOrder = calculatePerPieceOrderShipping(
      [{ product: { id: "900", shipping_sea_cargo_default_usd: 1.125 }, quantity: 37, unitPrice: 10 }],
      "sea_cargo",
      "DE"
    );
    assert.equal(precOrder.shippingCost, 41.63);
    assert.equal(precOrder.totalPayable, 411.63);
  });

  it("4. Cart reconciliation & item keys distinguish sea_cargo from door_to_door and fob", () => {
    const keyCourier = getCartItemKey({
      product: { id: "101" } as any,
      size: "Assorted",
      quantity: 200,
      shipping_method: "door_to_door",
      shipping_country_code: "US",
    });
    const keySea = getCartItemKey({
      product: { id: "101" } as any,
      size: "Assorted",
      quantity: 200,
      shipping_method: "sea_cargo",
      shipping_country_code: "US",
    });
    assert.notEqual(keyCourier, keySea);

    const uniformSea = analyzeCartShippingReconciliation([
      { shipping_method: "sea_cargo", shipping_country_code: "US" },
      { shipping_method: "sea_cargo", shipping_country_code: "US" },
    ]);
    assert.equal(uniformSea.status, "uniform");
    assert.equal(uniformSea.preselectedMethod, "sea_cargo");
    assert.equal(uniformSea.preselectedCountryCode, "US");

    const conflictMixed = analyzeCartShippingReconciliation([
      { shipping_method: "sea_cargo", shipping_country_code: "US" },
      { shipping_method: "door_to_door", shipping_country_code: "US" },
    ]);
    assert.equal(conflictMixed.status, "conflict");
    assert.equal(conflictMixed.requiresSelection, true);
  });

  it("5. Admin ProductShippingPricingSection renders unified Shipping Pricing card with independent Courier and Sea Cargo defaults and merged country row", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductShippingPricingSection, {
        doorToDoorDefaultUsd: 3.2,
        seaCargoDefaultUsd: 0.8,
        countryRates: [
          {
            country_code: "US",
            country_name: "United States",
            door_to_door_price_usd: 2.5,
            sea_cargo_price_usd: 1.1,
            fob_price_usd: null,
            currency: "USD",
            is_active: true,
          },
        ],
        onDoorToDoorDefaultChange: () => {},
        onSeaCargoDefaultChange: () => {},
        onCountryRatesChange: () => {},
      })
    );

    assert.ok(html.includes('id="product-shipping-d2d-default"'));
    assert.ok(html.includes('id="product-shipping-sea-cargo-default"'));
    assert.ok(html.includes('id="add-shipping-country-rate-btn"'));
    assert.ok(html.includes("SHIPPING PRICING"));
    assert.ok(html.includes("FOB ALWAYS AVAILABLE"));
    assert.ok(html.includes('data-testid="shipping-availability-summary"'));
    assert.ok(html.includes('data-country-row="US"'));
    assert.equal((html.match(/data-country-row="US"/g) || []).length, 1);
    assert.ok(html.includes("$2.50"));
    assert.ok(html.includes("$1.10"));
    assert.ok(!html.includes("SEA CARGO SHIPPING PRICING (USD / PIECE)"));
  });

  it("6. PDP ProductShippingEstimator renders real Sea Cargo pricing when configured and disabled Unavailable when unconfigured", () => {
    setPreferredShippingMode("sea_cargo");
    const configuredHtml = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: productA as any,
        quantity: 200,
        unitPrice: 10.0,
        selectedMethod: "sea_cargo",
        selectedCountryCode: "US",
      })
    );

    assert.ok(!configuredHtml.includes("Pending setup"));
    assert.ok(configuredHtml.includes('id="seaCard"'));
    assert.ok(configuredHtml.includes("ship ship-sea selected"));
    assert.ok(configuredHtml.includes("$1.10 / pc"));
    assert.ok(configuredHtml.includes("$220.00"));
    assert.ok(configuredHtml.includes("$2,220.00"));

    // Unconfigured Product C disables #seaCard cleanly and falls back to FOB even when sea_cargo is requested
    const unconfiguredHtml = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: productC as any,
        quantity: 200,
        unitPrice: 10.0,
        selectedMethod: "sea_cargo",
        selectedCountryCode: "US",
      })
    );
    const seaCardMatch = unconfiguredHtml.match(/<label[^>]*id="seaCard"[^>]*>/);
    assert.ok(seaCardMatch, "#seaCard label must render");
    assert.ok(!unconfiguredHtml.includes("Pending setup"));
    assert.ok(seaCardMatch[0].includes("ship-sea"));
    assert.ok(seaCardMatch[0].includes("disabled"));
    assert.ok(seaCardMatch[0].includes('aria-disabled="true"'));
    assert.ok(unconfiguredHtml.includes('data-testid="pdp-sea-cargo-status"'));
    assert.ok(unconfiguredHtml.includes("Unavailable"));
  });

  it("7. Storefront Cart, MiniCart, CheckoutModal, and ProductDetailView include Sea Cargo wiring without Discuss Directly copy", () => {
    const estimatorSrc = fs.readFileSync(path.join(root, "src/components/product/ProductShippingEstimator.tsx"), "utf8");
    const pdpSrc = fs.readFileSync(path.join(root, "src/app/products/[slug]/ProductDetailView.tsx"), "utf8");
    const checkoutSrc = fs.readFileSync(path.join(root, "src/components/cart/CheckoutModal.tsx"), "utf8");
    const cartSrc = fs.readFileSync(path.join(root, "src/app/cart/page.tsx"), "utf8");
    const miniCartSrc = fs.readFileSync(path.join(root, "src/components/cart/MiniCart.tsx"), "utf8");

    assert.ok(!estimatorSrc.includes("Pending setup"));
    assert.ok(pdpSrc.includes("Door-to-door sea cargo cost"));
    assert.ok(checkoutSrc.includes('id="shipping-option-sea-cargo"'));
    assert.ok(checkoutSrc.includes("Door-to-Door by Sea Cargo"));
    assert.ok(cartSrc.includes("SEA CARGO"));
    assert.ok(miniCartSrc.includes("SEA CARGO"));
  });
});
