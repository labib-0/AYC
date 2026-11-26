import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { calculateWeightBasedShipping, resolveProductUnitWeight } from "../src/lib/shipping-calculator";

function testOrder116FrontendParityAndFobLabels() {
  // 1. Verify Order 116 exact weight & Door-to-Door fee calculation in frontend calculator
  const p1 = {
    id: 239,
    name: "Puma Mens T-shirt",
    sku: "PUM-TSH-PUM-9941-01",
    unit_weight_kg: null,
    weight_grams: null,
    shipping_package_profiles: [
      { id: 3144, package_quantity: 200, carton_count: 2, gross_weight: 20, weight_unit: "kg", is_active: true },
    ],
  };
  const p2 = {
    id: 251,
    name: "BOYS SHORT SLEEVE T-SHIRT",
    sku: "ZAR-TSH-BOY-2563-01",
    unit_weight_kg: null,
    weight_grams: null,
    shipping_package_profiles: [
      { id: 3020, package_quantity: 232, carton_count: 3, gross_weight: 20, weight_unit: "kg", is_active: true },
    ],
  };
  const p3 = {
    id: 252,
    name: "GIRLS PRINT BARREL TROUSERS",
    sku: "ZAR-TRO-GIR-1427-01",
    unit_weight_kg: null,
    weight_grams: null,
    shipping_package_profiles: [
      { id: 3168, package_quantity: 967, carton_count: 7, gross_weight: 16, weight_unit: "kg", is_active: true },
    ],
  };

  assert.equal(resolveProductUnitWeight(p1, 200).unitWeightKg, 0.2);
  assert.equal(resolveProductUnitWeight(p2, 232).unitWeightKg, 0.258621);
  assert.equal(resolveProductUnitWeight(p3, 32).unitWeightKg, 0.115822);

  const summary = calculateWeightBasedShipping(
    [
      { product: p1, quantity: 200, unitPrice: 3.3 },
      { product: p2, quantity: 232, unitPrice: 1.4 },
      { product: p3, quantity: 32, unitPrice: 2.0 },
    ],
    {
      deliveryMode: "door_to_door",
      enabled: true,
      ratePerKgUsd: 12.0,
      merchandiseSubtotal: 1048.8,
    }
  );

  assert.equal(summary.isAvailable, true);
  assert.equal(summary.merchandiseSubtotal, 1048.8);
  assert.equal(summary.totalWeightKg, 103.706308);
  assert.equal(summary.shippingCost, 1244.48);
  assert.equal(summary.totalPayable, 2293.28);

  // 2. Verify Door-to-Door customer order page no longer hardcodes "FOB Products Subtotal"
  const orderDetailSource = fs.readFileSync(
    path.join(process.cwd(), "src/app/dashboard/orders/[id]/page.tsx"),
    "utf8"
  );
  assert.ok(
    !orderDetailSource.includes("<span>FOB Products Subtotal</span>"),
    "Customer order detail page must not hardcode FOB Products Subtotal for non-FOB orders"
  );
  assert.ok(
    orderDetailSource.includes('order.shipping_delivery_mode === "fob"') &&
      orderDetailSource.includes('"Products Subtotal"'),
    "Customer order detail page must display conditional Products Subtotal label"
  );

  // 3. Verify quotation page makes FOB Products Subtotal conditional on FOB incoterm
  const quoteDetailSource = fs.readFileSync(
    path.join(process.cwd(), "src/app/dashboard/quotes/[id]/page.tsx"),
    "utf8"
  );
  assert.ok(
    !quoteDetailSource.includes("<span>FOB Products Subtotal</span>"),
    "Customer quote detail page must not hardcode FOB Products Subtotal for non-FOB quotes"
  );
  assert.ok(
    quoteDetailSource.includes('"Products Subtotal"'),
    "Customer quote detail page must support conditional Products Subtotal label"
  );

  // 4. Verify obsolete FOB error prompt is removed from shipping-calculator.ts
  const calcSource = fs.readFileSync(
    path.join(process.cwd(), "src/lib/shipping-calculator.ts"),
    "utf8"
  );
  assert.ok(
    !calcSource.includes("Please choose FOB or Discuss Directly"),
    "shipping-calculator.ts should direct users to Discuss Directly rather than removed FOB option"
  );

  console.log("PASS: Order 116 frontend calculation parity & conditional FOB subtotal label checks passed.");
}

testOrder116FrontendParityAndFobLabels();
