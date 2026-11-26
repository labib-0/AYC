import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  calculateProductPackagingSummary,
  calculateWeightBasedShipping,
} from "../src/lib/shipping-calculator";

function runProductPageShippingEstimatorRedesignSuite() {
  const cwd = process.cwd();
  const estSrc = fs.readFileSync(
    path.join(cwd, "src/components/product/ProductShippingEstimator.tsx"),
    "utf-8"
  );
  const pdpSrc = fs.readFileSync(
    path.join(cwd, "src/app/products/[slug]/ProductDetailView.tsx"),
    "utf-8"
  );
  const checkoutSrc = fs.readFileSync(
    path.join(cwd, "src/components/cart/CheckoutModal.tsx"),
    "utf-8"
  );

  // 1. Country selector absent from PDP estimator
  assert.ok(!estSrc.includes("DESTINATION_OPTIONS"));
  assert.ok(!estSrc.includes("pdp-destination-country"));
  assert.ok(!estSrc.includes("Globe"));
  assert.ok(!estSrc.includes("<select"));

  // 2. Door-to-Door and Discuss Directly cards absent from PDP estimator
  assert.ok(!estSrc.includes("DOOR TO DOOR"));
  assert.ok(!estSrc.includes("DISCUSS DIRECTLY"));
  assert.ok(!estSrc.includes("Aramex / UPS"));
  assert.ok(!estSrc.includes('role="radiogroup"'));

  // 3. Separate standalone CBM/Gross Weight strip removed from ProductDetailView
  assert.ok(!pdpSrc.includes("<ProductSelectedLogisticsRow"));
  assert.ok(pdpSrc.includes("<ProductShippingEstimator"));

  // 4. Unified hierarchy elements present cleanly in ProductShippingEstimator
  assert.ok(estSrc.includes("SHIPPING &amp; PRICE ESTIMATE"));
  assert.ok(estSrc.includes("Estimated international shipping and price breakdown"));
  assert.ok(estSrc.includes("Package Volume"));
  assert.ok(estSrc.includes("Gross Weight"));
  assert.ok(estSrc.includes("Shipping Rate"));
  assert.ok(estSrc.includes("Shipping Calculation"));
  assert.ok(estSrc.includes("Calculated Shipping Weight:"));
  assert.ok(estSrc.includes("Base Product Price / Piece"));
  assert.ok(estSrc.includes("Shipping Allocation / Piece"));
  assert.ok(estSrc.includes("Estimated Price / Piece"));
  assert.ok(estSrc.includes("ESTIMATED TOTAL PAYABLE"));

  // 5. Checkout STILL preserves its two customer-facing shipping options untouched
  assert.ok(checkoutSrc.includes("DOOR TO DOOR"));
  assert.ok(checkoutSrc.includes("DISCUSS DIRECTLY"));

  // 6. Calculation integrity: Partial-tier product (Product 252: 32 pcs ordered vs 967-pc / 7-ctn / 16kg-per-ctn profile)
  const product252 = {
    id: 252,
    name: "GIRLS PRINT BARREL TROUSERS",
    moq: 32,
    unit_weight_kg: null,
    weight_grams: null,
    shippingPackageProfiles: [
      {
        package_quantity: 967,
        carton_count: 7,
        carton_length: 60,
        carton_width: 40,
        carton_height: 30,
        dimension_unit: "cm",
        gross_weight: 16.0,
        weight_unit: "kg",
        is_active: true,
      },
    ],
  };

  const pkg32 = calculateProductPackagingSummary(product252, 32);
  assert.equal(pkg32.isConfigured, true);
  assert.equal(pkg32.cartonCount, 1);
  assert.equal(pkg32.totalCbm, 0.072);
  // Scaled gross weight matches proportional shipping weight 3.706308 kg (not unscaled 16 kg full carton)
  assert.equal(pkg32.grossWeightKg, 3.706308);

  const quote32 = calculateWeightBasedShipping(
    [{ product: product252, quantity: 32, unitPrice: 2.0 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 12.0, enabled: true, merchandiseSubtotal: 64.0 }
  );
  assert.equal(quote32.totalWeightKg, 3.706308);
  assert.equal(quote32.shippingCost, 44.48);
  assert.equal(quote32.shippingPerPiece, 1.39);
  assert.equal(quote32.effectiveUnitPriceWithShipping, 3.39);
  assert.equal(quote32.totalPayable, 108.48);

  // Dynamic quantity update check (64 pcs)
  const pkg64 = calculateProductPackagingSummary(product252, 64);
  const quote64 = calculateWeightBasedShipping(
    [{ product: product252, quantity: 64, unitPrice: 2.0 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 12.0, enabled: true, merchandiseSubtotal: 128.0 }
  );
  assert.equal(pkg64.cartonCount, 1);
  assert.equal(pkg64.totalCbm, 0.072);
  assert.equal(pkg64.grossWeightKg, 7.412616);
  assert.equal(quote64.totalWeightKg, 7.412616);
  assert.equal(quote64.shippingCost, 88.95);
  assert.equal(quote64.totalPayable, 216.95);

  // Exact-tier product (200 pcs vs 200-pc profile, 2 ctns x 20 kg)
  const product239 = {
    id: 239,
    name: "Puma Mens T-shirt",
    moq: 200,
    unit_weight_kg: null,
    weight_grams: null,
    shippingPackageProfiles: [
      {
        package_quantity: 200,
        carton_count: 2,
        carton_length: 60,
        carton_width: 40,
        carton_height: 30,
        dimension_unit: "cm",
        gross_weight: 20.0,
        weight_unit: "kg",
        is_active: true,
      },
    ],
  };
  const pkg200 = calculateProductPackagingSummary(product239, 200);
  const quote200 = calculateWeightBasedShipping(
    [{ product: product239, quantity: 200, unitPrice: 3.3 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 15.0, enabled: true, merchandiseSubtotal: 660.0 }
  );
  assert.equal(pkg200.cartonCount, 2);
  assert.equal(pkg200.totalCbm, 0.144);
  assert.equal(pkg200.grossWeightKg, 40.0);
  assert.equal(quote200.totalWeightKg, 40.0);
  assert.equal(quote200.shippingCost, 600.0);
  assert.equal(quote200.shippingPerPiece, 3.0);
  assert.equal(quote200.effectiveUnitPriceWithShipping, 6.3);
  assert.equal(quote200.totalPayable, 1260.0);

  // Weight unavailable case: returns empty packaging / unconfigured cleanly without fabrication
  const noWeightProduct = { id: 999, name: "Missing Weight", unit_weight_kg: null, weight_grams: null };
  const pkgMissing = calculateProductPackagingSummary(noWeightProduct, 50);
  assert.equal(pkgMissing.isConfigured, false);
  assert.equal(pkgMissing.totalCbm, null);
  assert.equal(pkgMissing.grossWeightKg, null);

  console.log("PASS: Product Page Shipping & Price Estimate Redesign checks (all 13 assertions) passed.");
}

runProductPageShippingEstimatorRedesignSuite();
