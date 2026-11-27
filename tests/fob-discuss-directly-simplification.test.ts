import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductShippingEstimator from "../src/components/product/ProductShippingEstimator";
import { normalizeNullableShippingMethod } from "../src/lib/checkout/checkout-draft";
import {
  calculatePerPieceOrderShipping,
  evaluateProductShippingMethodAvailability,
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

describe("FOB — Discuss Directly Shipping Simplification", () => {
  beforeEach(() => {
    setupStorageStub();
  });

  it("1. Ignores legacy FOB defaults/overrides and always keeps FOB Discuss Directly available at $0", () => {
    const legacyProduct = {
      id: "501",
      name: "Legacy FOB Tee",
      moq: 100,
      wholesale_price: 4.5,
      shipping_door_to_door_default_usd: null,
      shipping_fob_default_usd: 1.85,
      shipping_country_rates: [
        {
          country_code: "US",
          door_to_door_price_usd: null,
          fob_price_usd: 0.95,
          is_active: true,
        },
        {
          country_code: "DE",
          door_to_door_price_usd: 0.00032,
          fob_price_usd: 0.45,
          is_active: true,
        },
      ],
    };

    // Method alias normalization
    assert.equal(normalizeNullableShippingMethod("FOB — DISCUSS DIRECTLY"), "fob");
    assert.equal(normalizeNullableShippingMethod("fob"), "fob");
    assert.equal(normalizeNullableShippingMethod("door_to_door"), "door_to_door");

    // US: Door-to-Door unavailable, FOB available at $0 (no FOB fee calculated from legacy 0.95/1.85)
    const usAvail = evaluateProductShippingMethodAvailability(legacyProduct, "US");
    assert.equal(usAvail.doorToDoorAvailableForCountry, false);
    assert.equal(usAvail.fobAvailableForCountry, true);
    const usD2dRate = resolveProductPerPieceShippingRate(legacyProduct, "door_to_door", "US");
    assert.equal(usD2dRate.available, false);
    assert.equal(usD2dRate.rateUsd, null);

    const usFobRate = resolveProductPerPieceShippingRate(legacyProduct, "fob", "US");
    assert.equal(usFobRate.available, true);
    assert.equal(usFobRate.rateUsd, null);
    assert.equal(usFobRate.source, "fob_discuss_directly");

    // DE: Door-to-Door uses exact 0.00032 override; FOB still zero/buyer-arranged
    const deAvail = evaluateProductShippingMethodAvailability(legacyProduct, "DE");
    assert.equal(deAvail.doorToDoorAvailableForCountry, true);
    assert.equal(resolveProductPerPieceShippingRate(legacyProduct, "door_to_door", "DE").rateUsd, 0.00032);
    assert.equal(deAvail.fobAvailableForCountry, true);

    const fobOrderCalc = calculatePerPieceOrderShipping(
      [{ product: legacyProduct, quantity: 1000 }],
      "fob",
      "DE"
    );
    assert.equal(fobOrderCalc.available, true);
    assert.equal(fobOrderCalc.shippingCost, 0);
    assert.equal(fobOrderCalc.shippingIncludedInPayable, false);

    // Mixed cart check: Door-to-Door blocked in US because legacyProduct has no US D2D rate
    const mixedUsD2d = calculatePerPieceOrderShipping(
      [
        { product: { id: "502", shipping_door_to_door_default_usd: 2.0 }, quantity: 10 },
        { product: legacyProduct, quantity: 100 },
      ],
      "door_to_door",
      "US"
    );
    assert.equal(mixedUsD2d.available, false);
  });

  it("2. PDP renders disabled grey Door-to-Door and selected FOB when D2D rate is missing", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductShippingEstimator, {
        product: {
          id: "503",
          name: "Buyer Freight Cargo Trouser",
          moq: 50,
          stock: 500,
          shipping_door_to_door_default_usd: null,
          shipping_fob_default_usd: 2.0,
          shipping_country_rates: [],
        } as any,
        quantity: 50,
        unitPrice: 8.0,
      })
    );

    assert.ok(html.includes("DOOR TO DOOR"));
    assert.ok(html.includes(">FOB<"));
    assert.ok(!html.includes("FOB — DISCUSS DIRECTLY"));
    assert.ok(!html.includes("Discuss Directly</button>"));
    assert.ok(!html.toLowerCase().includes("discuss directly"));
    assert.ok(html.includes('aria-disabled="true"'));
    assert.ok(html.includes('data-testid="pdp-shipping-mode-fob"'));
    assert.ok(html.includes('aria-checked="true"'));
    assert.ok(
      html.includes(
        "Door-to-Door delivery is not currently available for this product. Choose FOB (international shipping arranged by buyer)."
      )
    );
    assert.ok(html.includes("International shipping arranged by buyer."));
    assert.ok(html.includes("Buyer Arranged"));
    assert.ok(html.includes("$400.00"));
    assert.ok(!html.includes("$500.00"));
  });

  it("3. CheckoutModal, Cart, MiniCart, and PDF generator render FOB without Discuss Directly or FOB charges", () => {
    const modalSrc = fs.readFileSync(
      path.join(root, "src/components/cart/CheckoutModal.tsx"),
      "utf8"
    );
    const cartSrc = fs.readFileSync(path.join(root, "src/app/cart/page.tsx"), "utf8");
    const miniCartSrc = fs.readFileSync(path.join(root, "src/components/cart/MiniCart.tsx"), "utf8");
    const pdfGenSrc = fs.readFileSync(path.join(root, "src/lib/pdf-generator.ts"), "utf8");

    assert.ok(!modalSrc.includes("FOB — DISCUSS DIRECTLY"));
    assert.ok(!modalSrc.includes("FOB — Discuss Directly"));
    assert.ok(modalSrc.includes("International shipping arranged by buyer."));
    assert.ok(modalSrc.includes("Buyer Arranged"));
    assert.ok(modalSrc.includes("calculatePerPieceOrderShipping"));
    assert.ok(!cartSrc.includes("FOB — DISCUSS"));
    assert.ok(!cartSrc.includes("FOB — Discuss Directly"));
    assert.ok(cartSrc.includes("International shipping arranged by buyer."));
    assert.ok(!miniCartSrc.includes("FOB — Discuss Directly"));
    assert.ok(!pdfGenSrc.includes("FOB — Discuss Directly"));
    assert.ok(pdfGenSrc.includes("FOB (International shipping"));
    assert.ok(pdfGenSrc.includes("$0.00 (FOB)"));
  });

  it("4. Admin forms and table remove FOB pricing inputs and never block publishing due to missing shipping rates", () => {
    const shippingSectionSrc = fs.readFileSync(
      path.join(root, "src/components/admin/products/form/ProductShippingPricingSection.tsx"),
      "utf8"
    );
    const productFormSrc = fs.readFileSync(
      path.join(root, "src/components/admin/products/form/ProductForm.tsx"),
      "utf8"
    );
    const tableRowSrc = fs.readFileSync(
      path.join(root, "src/components/admin/products/ProductTableRow.tsx"),
      "utf8"
    );

    assert.ok(!shippingSectionSrc.includes("shipping_fob_default_usd"));
    assert.ok(!shippingSectionSrc.includes("Default FOB"));
    assert.ok(!shippingSectionSrc.includes("FOB Price"));
    assert.ok(shippingSectionSrc.includes("fob_price_usd: null"));
    assert.ok(
      shippingSectionSrc.includes(
        "Door-to-Door delivery will be unavailable until a rate is configured. FOB remains available."
      )
    );
    assert.ok(!productFormSrc.includes("shippingFobDefaultUsd"));
    assert.ok(productFormSrc.includes("errs.carton_count"));
    assert.ok(!tableRowSrc.includes("Setup Required"));
  });
});
