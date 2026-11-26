import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  calculateProductPackagingSummary,
  calculateWeightBasedShipping,
} from "../src/lib/shipping-calculator";
import { resolveStorefrontPricingTiers } from "../src/lib/product-pricing";

const root = process.cwd();

function read(relPath: string): string {
  return fs.readFileSync(path.join(root, relPath), "utf8");
}

function run() {
  const estSrc = read("src/components/product/ProductShippingEstimator.tsx");
  const summarySrc = read("src/components/product/CommerceSummary.tsx");
  const pdpSrc = read("src/app/products/[slug]/ProductDetailView.tsx");
  const logisticsSrc = read("src/components/product/ProductSelectedLogisticsRow.tsx");
  const checkoutModalSrc = read("src/components/cart/CheckoutModal.tsx");

  const jsxStart = estSrc.lastIndexOf("return (");
  assert.ok(jsxStart !== -1, "ProductShippingEstimator must have a return JSX block");
  const estJsx = estSrc.slice(jsxStart);

  // 1. Heading & removal of supporting subtitle
  assert.ok(estJsx.includes("SHIPPING &amp; PRICE ESTIMATE"));
  assert.ok(!estSrc.includes("Estimated international shipping and price breakdown"));

  // 2. Top 3 summary metrics: Package Volume | Gross Weight | Shipping Cost (never Shipping Rate /kg)
  assert.ok(estSrc.includes("Package Volume"));
  assert.ok(estSrc.includes("Gross Weight"));
  assert.ok(estSrc.includes("Shipping Cost"));
  assert.ok(estSrc.includes('testId: "pdp-estimated-shipping"'));
  assert.ok(estJsx.includes('data-testid="pdp-packaging-summary"'));
  assert.ok(estJsx.includes("data-testid={item.testId}"));

  assert.ok(!estSrc.includes("Shipping Rate"));
  assert.ok(!estSrc.includes("/kg"));
  assert.ok(!estSrc.includes("Shipping Calculation"));
  assert.ok(!estSrc.includes("Calculated Shipping Weight"));
  assert.ok(!estSrc.includes("displayCalculatedWeight"));
  assert.ok(!estSrc.includes("&times;"));

  // 3. Per-piece breakdown exact labels & thin divider above Estimated Unit Price
  assert.ok(estJsx.includes("Product Price / Piece"));
  assert.ok(estJsx.includes("Shipping / Piece"));
  assert.ok(estJsx.includes("Estimated Unit Price"));
  assert.ok(estJsx.includes("border-t border-border/50"));
  assert.ok(estJsx.includes('data-testid="pdp-estimated-price-per-piece"'));

  assert.ok(!estSrc.includes("Base Product Price / Piece"));
  assert.ok(!estSrc.includes("Shipping Allocation / Piece"));
  assert.ok(!estSrc.includes("Estimated Price / Piece"));

  // 4. Top subtotal vs bottom estimated total with shipping hierarchy & labels
  assert.ok(summarySrc.includes("PRODUCT SUBTOTAL"));
  assert.ok(summarySrc.includes('data-testid="pdp-product-subtotal"'));
  assert.ok(!summarySrc.includes("Est. Total"));
  assert.ok(!summarySrc.includes("EST. TOTAL"));
  assert.ok(summarySrc.includes("{activeTierName}"));
  // Top subtotal has reduced size, neutral text color, and semibold weight (secondary to font-black estimated total)
  assert.ok(summarySrc.includes("text-base sm:text-lg"));
  assert.ok(summarySrc.includes("font-semibold"));
  assert.ok(summarySrc.includes("text-foreground/90"));
  assert.ok(!summarySrc.includes("font-extrabold"));
  assert.ok(!summarySrc.includes("font-black"));

  // Bottom total reads strictly ESTIMATED TOTAL WITH SHIPPING + supporting caption
  assert.ok(estJsx.includes("ESTIMATED TOTAL WITH SHIPPING"));
  assert.ok(estJsx.includes('"pdp-estimated-total-with-shipping"'));
  assert.ok(estJsx.includes('"pdp-estimated-fob-total"'));
  assert.ok(estJsx.includes("Product subtotal + shipping cost"));
  assert.ok(estJsx.includes('"pdp-estimated-total-caption"'));
  assert.ok(estJsx.includes("text-xl sm:text-2xl font-black font-mono text-primary"));
  // Standalone old ambiguous labels must be removed
  assert.ok(!/>\s*ESTIMATED TOTAL\s*</.test(estJsx));
  assert.ok(!estSrc.includes("ESTIMATED TOTAL PAYABLE"));
  assert.ok(!estSrc.includes("pdp-estimated-total-payable"));
  // Verify JSX contains no rendered "Payable" text
  assert.ok(!/payable/i.test(estJsx), "JSX must not render the word Payable");
  // Verify no duplicate shipping fee computation inside component
  assert.ok(estSrc.includes("Math.round((merchandiseSubtotal + shippingCost) * 100) / 100"));

  // 5. Compact two-option shipping selector (DOOR TO DOOR | FOB) with no country dropdown or /kg rate exposure
  assert.ok(!estSrc.includes("International Shipping & Landed Cost Estimator"));
  assert.ok(!estSrc.includes("pdp-destination-country"));
  assert.ok(estJsx.includes('role="radiogroup"'));
  assert.ok(estJsx.includes('data-testid="pdp-shipping-mode-door-to-door"'));
  assert.ok(estJsx.includes('data-testid="pdp-shipping-mode-fob"'));
  assert.ok(estJsx.includes("DOOR TO DOOR"));
  assert.ok(estJsx.includes("FOB"));
  assert.ok(estJsx.includes("ESTIMATED FOB TOTAL"));
  assert.ok(estJsx.includes("Product price only; freight arranged separately."));
  assert.ok(!pdpSrc.includes("ProductSelectedLogisticsRow"));
  assert.ok(pdpSrc.includes("<ProductShippingEstimator"));

  // Responsive layout & numeric alignment guards
  assert.ok(estJsx.includes("grid-cols-1"));
  assert.ok(estJsx.includes("sm:grid-cols-3"));
  assert.ok(estJsx.includes("divide-y sm:divide-y-0 sm:divide-x"));
  assert.ok(estJsx.includes("min-w-0"));
  assert.ok(estJsx.includes("shrink-0"));
  assert.ok(summarySrc.includes("flex-wrap"));
  assert.ok(estJsx.includes("tabular-nums"));
  assert.ok(estJsx.includes("text-right"));

  // Backwards-compatible wrapper delegates to shared packaging helper
  assert.ok(logisticsSrc.includes("calculateProductPackagingSummary"));

  // 6. Checkout 2-option shipping preservation (Door to Door vs FOB)
  assert.ok(
    checkoutModalSrc.includes("DOOR TO DOOR"),
    "CheckoutModal must keep DOOR TO DOOR shipping option"
  );
  assert.ok(
    checkoutModalSrc.includes('id="shipping-option-fob"'),
    "CheckoutModal must display FOB as the second shipping option"
  );
  assert.ok(
    !checkoutModalSrc.includes("DISCUSS DIRECTLY"),
    "CheckoutModal must relabel Discuss Directly to FOB"
  );

  // 7. Calculation consistency regressions using Product 252 full-stock specs
  // Full stock profile: 967 pcs in 7 cartons, 16 kg gross per carton (112 kg total),
  // 60x40x30 cm carton (0.072 m3 per carton).
  const sampleProduct = {
    id: 252,
    moq: 32,
    stock: 967,
    shipping_package_profiles: [
      {
        is_active: true,
        package_quantity: 967,
        carton_count: 7,
        gross_weight: 16,
        weight_unit: "kg",
        carton_length: 60,
        carton_width: 40,
        carton_height: 30,
        dimension_unit: "cm",
      },
    ],
  };

  const pkg32 = calculateProductPackagingSummary(sampleProduct, 32);
  const pkg64 = calculateProductPackagingSummary(sampleProduct, 64);
  const pkg200 = calculateProductPackagingSummary(sampleProduct, 200);

  assert.equal(pkg32.isConfigured, true);
  assert.equal(pkg32.totalCbm, 0.072);
  assert.equal(pkg32.grossWeightKg, 3.706308);
  assert.ok((pkg64.grossWeightKg ?? 0) > (pkg32.grossWeightKg ?? 0));
  assert.ok((pkg200.grossWeightKg ?? 0) > (pkg64.grossWeightKg ?? 0));
  assert.ok((pkg200.totalCbm ?? 0) > (pkg32.totalCbm ?? 0));

  const quote32 = calculateWeightBasedShipping(
    [{ product: sampleProduct, quantity: 32, unitPrice: 2.0 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 12, enabled: true, merchandiseSubtotal: 64.0 }
  );
  assert.equal(quote32.isAvailable, true);
  assert.equal(quote32.shippingCost, 44.48);
  assert.equal(quote32.shippingPerPiece, 1.39);
  assert.equal(quote32.effectiveUnitPriceWithShipping, 3.39);
  assert.equal(quote32.totalPayable, 108.48);

  const quote64 = calculateWeightBasedShipping(
    [{ product: sampleProduct, quantity: 64, unitPrice: 2.0 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 12, enabled: true, merchandiseSubtotal: 128.0 }
  );
  assert.equal(quote64.isAvailable, true);
  assert.ok((quote64.shippingCost ?? 0) > (quote32.shippingCost ?? 0));
  assert.equal(
    quote64.totalPayable,
    Math.round((128 + (quote64.shippingCost ?? 0)) * 100) / 100
  );

  // Quantity jump to 200 pcs + tier price adjustment ($1.75) updates unit & total while keeping shippingCost proportional solely to weight
  const quote200 = calculateWeightBasedShipping(
    [{ product: sampleProduct, quantity: 200, unitPrice: 1.75 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 12, enabled: true, merchandiseSubtotal: 350.0 }
  );
  assert.equal(quote200.isAvailable, true);
  assert.ok((quote200.shippingCost ?? 0) > (quote64.shippingCost ?? 0));
  assert.equal(
    quote200.totalPayable,
    Math.round((350 + (quote200.shippingCost ?? 0)) * 100) / 100
  );
  assert.equal(
    quote200.effectiveUnitPriceWithShipping,
    Math.round((quote200.totalPayable / 200) * 100) / 100
  );

  // Admin rate update ($12 -> $15/kg) recalculates shipping without changing merchandise subtotal
  const quoteRate15 = calculateWeightBasedShipping(
    [{ product: sampleProduct, quantity: 32, unitPrice: 2.0 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 15, enabled: true, merchandiseSubtotal: 64.0 }
  );
  assert.equal(quoteRate15.isAvailable, true);
  assert.ok((quoteRate15.shippingCost ?? 0) > (quote32.shippingCost ?? 0));
  assert.equal(
    quoteRate15.totalPayable,
    Math.round((64 + (quoteRate15.shippingCost ?? 0)) * 100) / 100
  );

  // Missing weight & disabled weight shipping never fabricate $0 shipping cost
  const missingWeightQuote = calculateWeightBasedShipping(
    [{ product: { id: 999, moq: 32 }, quantity: 32, unitPrice: 2.0 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 12, enabled: true, merchandiseSubtotal: 64.0 }
  );
  assert.equal(missingWeightQuote.isAvailable, false);
  assert.equal(missingWeightQuote.hasMissingWeights, true);
  assert.equal(missingWeightQuote.shippingCost, null);
  assert.equal(missingWeightQuote.shippingPerPiece, null);
  assert.equal(missingWeightQuote.totalPayable, null);

  const disabledQuote = calculateWeightBasedShipping(
    [{ product: sampleProduct, quantity: 32, unitPrice: 2.0 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 12, enabled: false, merchandiseSubtotal: 64.0 }
  );
  assert.equal(disabledQuote.isAvailable, false);
  assert.equal(disabledQuote.shippingCost, null);
  assert.equal(disabledQuote.shippingPerPiece, null);
  assert.equal(disabledQuote.totalPayable, null);

  // Storefront tier resolution continues hiding unconfigured Bulk tier
  const tierVisibility = resolveStorefrontPricingTiers({
    moq: 32,
    price: 2.0,
    bulk_pricing_enabled: false,
    bulk_price: null,
    full_stock_price: 2.0,
    stock: 32,
  });
  assert.equal(tierVisibility.standardVisible, true);
  assert.equal(tierVisibility.bulkVisible, false);
  assert.equal(tierVisibility.fullStockVisible, true);

  // 8. Exact AYC-175 fixture (100 pcs @ $1.00, 1 carton 60x40x30cm = 0.072m3, 22 kg gross @ $12/kg)
  const ayc175 = {
    id: 275,
    sku: "AYC-175",
    name: "G.Q.C Men's Solid Short Sleeve T-Shirt",
    moq: 100,
    unit_weight_kg: null,
    weight_grams: null,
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

  const ayc175Pkg = calculateProductPackagingSummary(ayc175, 100);
  assert.equal(ayc175Pkg.totalCbm, 0.072);
  assert.equal(ayc175Pkg.grossWeightKg, 22);

  const ayc175Door = calculateWeightBasedShipping(
    [{ product: ayc175, quantity: 100, unitPrice: 1.0 }],
    { deliveryMode: "door_to_door", ratePerKgUsd: 12, enabled: true, merchandiseSubtotal: 100 }
  );
  assert.equal(ayc175Door.totalWeightKg, 22);
  assert.equal(ayc175Door.shippingCost, 264);
  assert.equal(ayc175Door.shippingPerPiece, 2.64);
  assert.equal(ayc175Door.effectiveUnitPriceWithShipping, 3.64);
  assert.equal(ayc175Door.totalPayable, 364);

  const ayc175Fob = calculateWeightBasedShipping(
    [{ product: ayc175, quantity: 100, unitPrice: 1.0 }],
    { deliveryMode: "fob", ratePerKgUsd: 12, enabled: true, merchandiseSubtotal: 100 }
  );
  assert.equal(ayc175Fob.isAvailable, true);
  assert.equal(ayc175Fob.shippingCost, 0);
  assert.equal(ayc175Fob.shippingPerPiece, 0);
  assert.equal(ayc175Fob.effectiveUnitPriceWithShipping, 1);
  assert.equal(ayc175Fob.totalPayable, 100);

  console.log("PASS: ProductShippingEstimator final refinement, calculations, and boundaries verified");
}

run();
