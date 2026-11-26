import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  calculateWeightBasedShipping,
  convertWeightToKg,
  DEFAULT_SHIPPING_RATE_PER_KG_USD,
  normalizeDeliveryMode,
  normalizeWeightUnit,
  resolveProductUnitWeight,
} from "../src/lib/shipping-calculator";
import { calculateOrderAuthoritativeTotal } from "../src/lib/financials/order-financials";

describe("Weight-Based Shipping System Calculator & UI Parity", () => {
  it("1. Converts supported weight units accurately and rejects unsupported units", () => {
    assert.equal(normalizeWeightUnit("KG"), "kg");
    assert.equal(normalizeWeightUnit(" g "), "g");
    assert.equal(normalizeWeightUnit("LBS"), "lbs");
    assert.equal(convertWeightToKg(250, "g"), 0.25);
    assert.equal(convertWeightToKg(1, "kg"), 1);
    assert.equal(convertWeightToKg(31, "lbs", 6), 14.061363);

    assert.throws(() => normalizeWeightUnit("oz"));
    assert.throws(() => normalizeWeightUnit(""));
    assert.throws(() => convertWeightToKg(-1, "kg"));
  });

  it("2. Resolves unit weight strictly by priority without fabricating defaults", () => {
    const byExplicit = resolveProductUnitWeight({
      name: "Explicit Weight Item",
      unit_weight_kg: 0.4,
      weight_grams: 250,
      shipping_package_profiles: [{ package_quantity: 100, carton_count: 2, gross_weight: 50, weight_unit: "kg" }],
    });
    assert.equal(byExplicit.source, "product_unit_weight_kg");
    assert.equal(byExplicit.unitWeightKg, 0.4);

    const byGrams = resolveProductUnitWeight({
      name: "Grams Weight Item",
      weight_grams: 350,
    });
    assert.equal(byGrams.source, "product_weight_grams");
    assert.equal(byGrams.unitWeightKg, 0.35);

    const byLbsProfile = resolveProductUnitWeight({
      name: "Lbs Carton Item",
      moq: 88,
      shipping_package_profiles: [{ package_quantity: 88, carton_count: 1, gross_weight: 31, weight_unit: "lbs", is_active: true }],
    });
    assert.equal(byLbsProfile.source, "package_profile");
    assert.ok(byLbsProfile.unitWeightKg !== null && Math.abs(byLbsProfile.unitWeightKg - 0.159788) < 0.00001);

    const missing = resolveProductUnitWeight({ id: 9, name: "Missing Item", sku: "MISS-1" });
    assert.equal(missing.isAvailable, false);
    assert.equal(missing.unitWeightKg, null);
    assert.equal(missing.source, "missing");
  });

  it("3. Reconciles worked example: 232 pcs x $1.40, 45 kg @ $12/kg = $540 ship, $864.80 total ($3.73/pc)", () => {
    const product = {
      id: 1,
      name: "Boys Cotton Tee",
      sku: "TEE-232",
      moq: 232,
      shipping_package_profiles: [
        {
          package_quantity: 232,
          carton_count: 3,
          gross_weight: 15, // 3 * 15 = 45 kg
          weight_unit: "kg",
          is_active: true,
        },
      ],
    };

    const res = calculateWeightBasedShipping(
      [{ product, quantity: 232, unitPrice: 1.4 }],
      { deliveryMode: "door_to_door", ratePerKgUsd: DEFAULT_SHIPPING_RATE_PER_KG_USD }
    );

    assert.equal(res.isAvailable, true);
    assert.equal(res.totalWeightKg, 45);
    assert.equal(res.shippingCost, 540);
    assert.equal(res.merchandiseSubtotal, 324.8);
    assert.equal(res.totalPayable, 864.8);
    assert.equal(res.shippingPerPiece, 2.33);
    assert.equal(res.effectiveUnitPriceWithShipping, 3.73);
    assert.equal(res.shippingIncludedInPayable, true);
  });

  it("4. Sums unrounded line weights without ceil() or 1kg floor", () => {
    const res = calculateWeightBasedShipping(
      [
        { product: { id: 1, name: "Tee", unit_weight_kg: 0.6 }, quantity: 5, unitPrice: 5 },
      ],
      { deliveryMode: "door_to_door", ratePerKgUsd: 12 }
    );
    assert.equal(res.totalWeightKg, 3);
    assert.equal(res.shippingCost, 36);
    assert.equal(res.totalPayable, 61);
  });

  it("5. Blocks Door-to-Door on missing weights while keeping FOB & Discuss Directly valid ($0)", () => {
    const lines = [
      { product: { id: 1, name: "Valid Tee", unit_weight_kg: 0.5 }, quantity: 10, unitPrice: 10 },
      { product: { id: 2, name: "Missing Weight Jacket", sku: "MWJ-1" }, quantity: 5, unitPrice: 20 },
    ];

    const d2d = calculateWeightBasedShipping(lines, { deliveryMode: "door_to_door" });
    assert.equal(d2d.isAvailable, false);
    assert.equal(d2d.hasMissingWeights, true);
    assert.equal(d2d.shippingCost, null);
    assert.match(d2d.errorMessage || "", /Missing Weight Jacket/);

    const fob = calculateWeightBasedShipping(lines, { deliveryMode: "fob" });
    assert.equal(fob.isAvailable, true);
    assert.equal(fob.shippingCost, 0);
    assert.equal(fob.shippingIncludedInPayable, false);
    assert.equal(fob.totalPayable, 200);

    const discuss = calculateWeightBasedShipping(lines, { deliveryMode: "discuss_directly" });
    assert.equal(discuss.isAvailable, true);
    assert.equal(discuss.shippingCost, 0);
    assert.equal(discuss.shippingIncludedInPayable, false);
    assert.equal(discuss.totalPayable, 200);
  });

  it("6. Normalizes delivery mode aliases deterministically and fails closed to discuss_directly", () => {
    assert.equal(normalizeDeliveryMode("DOOR TO DOOR"), "door_to_door");
    assert.equal(normalizeDeliveryMode("FOB (FREE ON BOARD)"), "fob");
    assert.equal(normalizeDeliveryMode("Discuss Directly — Freight Arranged by Export Team"), "discuss_directly");
    assert.equal(normalizeDeliveryMode("Unknown Option"), "discuss_directly");
  });

  it("7. Order financials respect shipping_included_in_payable vs Dual-Ledger", () => {
    const included = calculateOrderAuthoritativeTotal({
      subtotal: 324.8,
      shipping_cost: 540.0,
      shipping_included_in_payable: true,
    });
    assert.equal(included.customer_collectible_total, 864.8);
    assert.equal(included.commercial_invoice_total, 864.8);

    const excluded = calculateOrderAuthoritativeTotal({
      subtotal: 324.8,
      shipping_cost: 540.0,
      shipping_included_in_payable: false,
    });
    assert.equal(excluded.customer_collectible_total, 324.8);
    assert.equal(excluded.commercial_invoice_total, 864.8);
  });

  it("8. Frontend views & forms expose weight inputs, estimator, and zero fabricated fallbacks", () => {
    const sysPrefs = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/admin/settings/preferences/SystemPreferencesSettings.tsx"),
      "utf-8"
    );
    const prodShip = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/admin/products/form/ProductShippingSection.tsx"),
      "utf-8"
    );
    const pdpEst = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/product/ProductShippingEstimator.tsx"),
      "utf-8"
    );
    const prodSvc = fs.readFileSync(path.resolve(process.cwd(), "src/services/product.service.ts"), "utf-8");

    assert.ok(sysPrefs.includes("shipping_rate_per_kg_usd"));
    assert.ok(sysPrefs.includes("Rate Simulation Sandbox"));
    assert.ok(prodShip.includes("Unit Shipping Weight (kg / piece)"));
    assert.ok(pdpEst.includes("SHIPPING &amp; PRICE ESTIMATE"));
    assert.ok(!pdpEst.includes("pdp-destination-country"));
    assert.ok(pdpEst.includes('data-testid="pdp-shipping-mode-door-to-door"'));
    assert.ok(pdpEst.includes('data-testid="pdp-shipping-mode-fob"'));
    assert.ok(!prodSvc.includes("quantity * 0.35 + cartonCount * 1.2"));
  });
});
