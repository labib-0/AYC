import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  analyzeCartShippingReconciliation,
  calculatePerPieceOrderShipping,
  normalizeCustomerPerPieceShippingMethod,
  normalizeShippingCountryCode,
  parseExplicitShippingRate,
  resolveProductPerPieceShippingRate,
} from "../src/lib/shipping-calculator";
import { getCartItemKey } from "../src/lib/CartContext";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

describe("Product-Specific Per-Piece Shipping Pricing Engine & UI Contracts", () => {
  it("1. Normalizes strictly door_to_door & fob, rejecting discuss_directly, manual, aramex", () => {
    assert.equal(normalizeCustomerPerPieceShippingMethod("door_to_door"), "door_to_door");
    assert.equal(normalizeCustomerPerPieceShippingMethod("DOOR TO DOOR"), "door_to_door");
    assert.equal(normalizeCustomerPerPieceShippingMethod("fob"), "fob");
    assert.equal(normalizeCustomerPerPieceShippingMethod("FOB (Free On Board)"), "fob");

    assert.equal(normalizeCustomerPerPieceShippingMethod("discuss_directly"), null);
    assert.equal(normalizeCustomerPerPieceShippingMethod("manual"), null);
    assert.equal(normalizeCustomerPerPieceShippingMethod("aramex"), null);
    assert.equal(normalizeCustomerPerPieceShippingMethod(""), null);
    assert.equal(normalizeCustomerPerPieceShippingMethod(null), null);
  });

  it("2. Parses explicit rates cleanly (null/blank never becomes 0; explicit 0.00 allowed; negative rejected)", () => {
    assert.equal(parseExplicitShippingRate(null), null);
    assert.equal(parseExplicitShippingRate(undefined), null);
    assert.equal(parseExplicitShippingRate(""), null);
    assert.equal(parseExplicitShippingRate("   "), null);
    assert.equal(parseExplicitShippingRate(-0.01), null);
    assert.equal(parseExplicitShippingRate("0"), 0);
    assert.equal(parseExplicitShippingRate(0), 0);
    assert.equal(parseExplicitShippingRate("2.346"), 2.346);
    assert.equal(parseExplicitShippingRate("0.00032"), 0.00032);
    assert.equal(parseExplicitShippingRate("0.00000125"), 0.00000125);
  });

  it("3. Resolves Door-to-Door country overrides while treating FOB as always buyer-arranged ($0/null rate)", () => {
    const product = {
      id: 101,
      name: "Heavyweight Polo",
      shipping_door_to_door_default_usd: 3.00,
      shipping_fob_default_usd: 0.90, // legacy ignored field
      shipping_country_rates: [
        { country_code: "US", door_to_door_price_usd: 2.10, fob_price_usd: null, is_active: true },
        { country_code: "DE", door_to_door_price_usd: null, fob_price_usd: 0.50, is_active: true },
        { country_code: "AE", door_to_door_price_usd: 0, fob_price_usd: 0, is_active: true },
      ],
    };

    // US overrides D2D ($2.10); FOB always resolves as buyer-arranged Discuss Directly (null fee)
    const usD2d = resolveProductPerPieceShippingRate(product, "door_to_door", "us");
    assert.equal(usD2d.rateUsd, 2.10);
    assert.equal(usD2d.source, "country_override");

    const usFob = resolveProductPerPieceShippingRate(product, "fob", "US");
    assert.equal(usFob.available, true);
    assert.equal(usFob.rateUsd, null);
    assert.equal(usFob.source, "fob_discuss_directly");

    // DE has no Door override -> D2D uses product default $3.00; FOB stays buyer-arranged
    const deD2d = resolveProductPerPieceShippingRate(product, "door_to_door", "DE");
    assert.equal(deD2d.rateUsd, 3.00);
    assert.equal(deD2d.source, "product_default");

    const deFob = resolveProductPerPieceShippingRate(product, "fob", "DE");
    assert.equal(deFob.available, true);
    assert.equal(deFob.rateUsd, null);
    assert.equal(deFob.source, "fob_discuss_directly");

    // Explicit 0.00 D2D override on AE stays 0.00 and available
    const aeD2d = resolveProductPerPieceShippingRate(product, "door_to_door", "AE");
    assert.equal(aeD2d.available, true);
    assert.equal(aeD2d.rateUsd, 0);
    assert.equal(aeD2d.source, "country_override");
  });

  it("4. Calculates consolidated multi-product shipping once without weight multiplication", () => {
    const p1 = {
      id: 1,
      name: "Polo 1",
      shipping_door_to_door_default_usd: 2.50,
      shipping_fob_default_usd: 0.75,
      unit_weight_kg: 100, // deliberately large weight ignored by per-piece shipping math
    };
    const p2 = {
      id: 2,
      name: "Tee 2",
      shipping_door_to_door_default_usd: 1.50,
      shipping_fob_default_usd: 0.50,
      shipping_country_rates: [
        { country_code: "US", door_to_door_price_usd: 1.25, fob_price_usd: null, is_active: true },
      ],
    };

    const res = calculatePerPieceOrderShipping(
      [
        { product: p1, quantity: 10, unitPrice: 5.0 },
        { product: p2, quantity: 20, unitPrice: 3.0 },
      ],
      "door_to_door",
      "US",
      { discountAmount: 10.0, taxAmount: 10.0, otherCharges: 5.0 }
    );

    // Goods = 50 + 60 = 110; Discount = 10 -> Net = 100; Tax = 10; Other = 5;
    // Shipping = (10 * 2.50) + (20 * 1.25) = 25 + 25 = 50; Total = 100 + 10 + 50 + 5 = 165
    assert.equal(res.available, true);
    assert.equal(res.merchandiseSubtotal, 110);
    assert.equal(res.netMerchandiseValue, 100);
    assert.equal(res.shippingCost, 50);
    assert.equal(res.totalPayable, 165);
  });

  it("5. Reconciles Cart Cases A (uniform), B (conflict), C (incomplete) and Cart item keys", () => {
    const caseA = analyzeCartShippingReconciliation([
      { shipping_method: "fob", shipping_country_code: "US" },
      { shipping_method: "fob", shipping_country_code: "US" },
    ]);
    assert.equal(caseA.status, "uniform");
    assert.equal(caseA.requiresSelection, false);
    assert.equal(caseA.preselectedMethod, "fob");
    assert.equal(caseA.preselectedCountryCode, "US");

    const caseB = analyzeCartShippingReconciliation([
      { shipping_method: "door_to_door", shipping_country_code: "US" },
      { shipping_method: "fob", shipping_country_code: "DE" },
    ]);
    assert.equal(caseB.status, "conflict");
    assert.equal(caseB.requiresSelection, true);

    const caseC = analyzeCartShippingReconciliation([
      { shipping_method: null, shipping_country_code: null },
      { shipping_method: "door_to_door", shipping_country_code: "US" },
    ]);
    assert.equal(caseC.status, "incomplete");
    assert.equal(caseC.requiresSelection, true);

    // Differing shipping method or country produces distinct CartItem keys
    const key1 = getCartItemKey({
      product: { id: "10" } as any,
      size: "M",
      quantity: 10,
      shipping_method: "door_to_door",
      shipping_country_code: "US",
    });
    const key2 = getCartItemKey({
      product: { id: "10" } as any,
      size: "M",
      quantity: 10,
      shipping_method: "fob",
      shipping_country_code: "US",
    });
    const key3 = getCartItemKey({
      product: { id: "10" } as any,
      size: "M",
      quantity: 10,
      shipping_method: "door_to_door",
      shipping_country_code: "DE",
    });
    assert.notEqual(key1, key2);
    assert.notEqual(key1, key3);
    assert.equal(normalizeShippingCountryCode(" us "), "US");
  });

  it("6. Admin UI & Preferences expose optional Door-to-Door inputs, remove FOB pricing inputs, & mark weight rate legacy", () => {
    const pricingSec = read("src/components/admin/products/form/ProductShippingPricingSection.tsx");
    const shipSec = read("src/components/admin/products/form/ProductShippingSection.tsx");
    const formSrc = read("src/components/admin/products/form/ProductForm.tsx");
    const sysPrefs = read("src/components/admin/settings/preferences/SystemPreferencesSettings.tsx");
    const cartSrc = read("src/app/cart/page.tsx");

    assert.ok(pricingSec.includes('id="product-shipping-d2d-default"'));
    assert.ok(!pricingSec.includes('id="product-shipping-fob-default"'));
    assert.ok(!pricingSec.includes('id="new-shipping-country-fob"'));
    assert.ok(pricingSec.includes('placeholder="Optional USD / piece (e.g. 0.00032)"'));
    assert.ok(pricingSec.includes("FOB ALWAYS AVAILABLE"));
    assert.ok(pricingSec.includes("FOB shipping is arranged by the buyer. AYC does not charge international shipping for FOB."));
    assert.ok(pricingSec.includes('id="product-shipping-sea-cargo-default"'));
    assert.ok(!shipSec.includes("product-unit-weight-kg"));
    assert.ok(formSrc.includes("shipping_door_to_door_default_usd"));
    assert.ok(!formSrc.includes("shipping_fob_default_usd"));
    assert.ok(sysPrefs.includes("Legacy Weight-Based Shipping Rate (Historical Reference Only)"));
    assert.ok(cartSrc.includes("cart-shipping-country"));
    assert.ok(!cartSrc.includes("totalWeightKg"));
  });
});
