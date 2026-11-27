import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  calculateProductPackagingSummary,
  calculatePerPieceOrderShipping,
  resolveProductPerPieceShippingRate,
} from "../src/lib/shipping-calculator";
import { resolveStorefrontPricingTiers } from "../src/lib/product-pricing";

const root = process.cwd();

function read(relPath: string): string {
  return fs.readFileSync(path.join(root, relPath), "utf8");
}

function run() {
  const estSrc = read("src/components/product/ProductShippingEstimator.tsx");
  const comboboxSrc = read("src/components/product/ProductCountryCombobox.tsx");
  const sharedComboboxSrc = read("src/components/common/SearchableCountryCombobox.tsx");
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

  // 2. Physical packaging metadata bar & per-piece shipping breakdown (never /kg rate)
  assert.ok(estJsx.includes("Shipment Specs:"));
  assert.ok(estJsx.includes('data-testid="pdp-packaging-summary"'));
  assert.ok(estJsx.includes('data-testid="pdp-estimated-shipping"'));
  assert.ok(estJsx.includes('data-testid="pdp-shipping-rate-per-piece"'));
  assert.ok(comboboxSrc.includes('testIdPrefix="pdp-shipping-country"'));
  assert.ok(sharedComboboxSrc.includes("`${testIdPrefix}-select`"));

  // Rate-source badges (GLOBAL DEFAULT / COUNTRY OVERRIDE / {ISO} Rate) must not exist in customer UI
  assert.ok(!estSrc.includes("GLOBAL DEFAULT"));
  assert.ok(!estSrc.includes("COUNTRY OVERRIDE"));
  assert.ok(!estSrc.includes("DEFAULT RATE"));
  assert.ok(!estSrc.includes("Product Default Rate"));
  assert.ok(!estSrc.includes("rateSourceBadge"));

  assert.ok(!estSrc.includes("Shipping Rate"));
  assert.ok(!estSrc.includes("/kg"));
  assert.ok(!estSrc.includes("Shipping Calculation"));
  assert.ok(!estSrc.includes("Calculated Shipping Weight"));
  assert.ok(!estSrc.includes("displayCalculatedWeight"));
  assert.ok(!estSrc.includes("&times;"));

  // 3. Per-piece breakdown exact labels & thin divider above Estimated Unit Price
  assert.ok(estJsx.includes("Product Price / Piece"));
  assert.ok(estJsx.includes("Door-to-Door Charge / Piece"));
  assert.ok(estJsx.includes("Buyer Arranged"));
  assert.ok(estJsx.includes("Estimated Unit Price"));
  assert.ok(estJsx.includes("border-t border-border/50"));
  assert.ok(estJsx.includes('data-testid="pdp-estimated-price-per-piece"'));

  assert.ok(!estSrc.includes("FOB Charge / Piece"));
  assert.ok(!estSrc.includes("Base Product Price / Piece"));
  assert.ok(!estSrc.includes("Shipping Allocation / Piece"));
  assert.ok(!estSrc.includes("Estimated Price / Piece"));

  // 4. Top subtotal vs bottom estimated total with shipping hierarchy & labels
  assert.ok(summarySrc.includes("PRODUCT SUBTOTAL"));
  assert.ok(summarySrc.includes('data-testid="pdp-product-subtotal"'));
  assert.ok(!summarySrc.includes("Est. Total"));
  assert.ok(!summarySrc.includes("EST. TOTAL"));
  assert.ok(summarySrc.includes("activeTierName"));
  // Top subtotal has reduced size, neutral text color, and semibold weight (secondary to font-black estimated total)
  assert.ok(summarySrc.includes("text-base sm:text-lg"));
  assert.ok(summarySrc.includes("font-semibold"));
  assert.ok(summarySrc.includes("text-foreground/90"));
  assert.ok(!summarySrc.includes("font-extrabold"));
  assert.ok(!summarySrc.includes("font-black"));

  // Bottom total reads strictly ESTIMATED TOTAL WITH SHIPPING / ESTIMATED FOB TOTAL
  assert.ok(estJsx.includes("ESTIMATED TOTAL WITH SHIPPING"));
  assert.ok(estJsx.includes("ESTIMATED FOB TOTAL"));
  assert.ok(estJsx.includes('"pdp-estimated-total-with-shipping"'));
  assert.ok(estJsx.includes('"pdp-estimated-fob-total"'));
  assert.ok(estJsx.includes("Product subtotal + Door-to-Door shipping"));
  assert.ok(estJsx.includes("International shipping arranged by buyer."));
  assert.ok(estJsx.includes('"pdp-estimated-total-caption"'));
  assert.ok(estJsx.includes("text-xl sm:text-2xl font-black font-mono text-primary"));
  // Standalone old ambiguous labels must be removed
  assert.ok(!/>\s*ESTIMATED TOTAL\s*</.test(estJsx));
  assert.ok(!estSrc.includes("ESTIMATED TOTAL PAYABLE"));
  assert.ok(!estSrc.includes("pdp-estimated-total-payable"));
  // Verify JSX contains no rendered "Payable" text
  assert.ok(!/payable/i.test(estJsx), "JSX must not render the word Payable");
  // Verify per-piece total computation without weight multipliers
  assert.ok(
    estSrc.includes("Math.round((merchandiseSubtotal + shippingTotal + Number.EPSILON) * 100) / 100") ||
      estSrc.includes("Math.round((merchandiseSubtotal + shippingTotal) * 100) / 100")
  );

  // 5. Two-option shipping selector (DOOR TO DOOR | FOB) + Country Selector
  assert.ok(!estSrc.includes("International Shipping & Landed Cost Estimator"));
  assert.ok(estJsx.includes('role="radiogroup"'));
  assert.ok(estJsx.includes('data-testid="pdp-shipping-mode-door-to-door"'));
  assert.ok(estJsx.includes('data-testid="pdp-shipping-mode-fob"'));
  assert.ok(estJsx.includes("DOOR TO DOOR"));
  assert.ok(estJsx.includes('title="FOB"'));
  assert.ok(!estJsx.toLowerCase().includes("discuss directly"));
  assert.ok(!pdpSrc.includes("ProductSelectedLogisticsRow"));
  assert.ok(pdpSrc.includes("<ProductShippingEstimator"));

  // Responsive layout & numeric alignment guards
  assert.ok(estJsx.includes("min-w-0"));
  assert.ok(estJsx.includes("shrink-0"));
  assert.ok(summarySrc.includes("flex-wrap"));
  assert.ok(estJsx.includes("tabular-nums"));
  assert.ok(estJsx.includes("text-right"));

  // Backwards-compatible wrapper delegates to shared packaging helper
  assert.ok(logisticsSrc.includes("calculateProductPackagingSummary"));

  // 6. Checkout 2-option shipping preservation (DOOR TO DOOR vs FOB)
  assert.ok(
    checkoutModalSrc.includes("DOOR TO DOOR"),
    "CheckoutModal must keep DOOR TO DOOR shipping option"
  );
  assert.ok(
    checkoutModalSrc.includes('id="shipping-option-fob"'),
    "CheckoutModal must display FOB as the second shipping option"
  );
  assert.ok(
    !checkoutModalSrc.includes("FOB — DISCUSS DIRECTLY") &&
      !checkoutModalSrc.includes("FOB — Discuss Directly"),
    "CheckoutModal must NOT display Discuss Directly alongside FOB"
  );
  assert.ok(
    !checkoutModalSrc.includes('id="shipping-option-manual"'),
    "CheckoutModal must NOT contain a 3rd shipping option card"
  );

  // 7. Physical packaging & per-piece shipping regressions using Product 252 full-stock specs
  const sampleProduct = {
    id: 252,
    name: "Girls Print Barrel Trousers",
    moq: 32,
    stock: 967,
    shipping_door_to_door_default_usd: 2.50,
    shipping_fob_default_usd: 0.75,
    shipping_country_rates: [
      {
        country_code: "US",
        door_to_door_price_usd: 2.10,
        fob_price_usd: null,
        is_active: true,
      },
      {
        country_code: "DE",
        door_to_door_price_usd: 2.25,
        fob_price_usd: 0.55,
        is_active: true,
      },
    ],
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

  // Global defaults apply when no country is selected or country has no override
  const defaultDoor = resolveProductPerPieceShippingRate(sampleProduct, "door_to_door", null);
  assert.equal(defaultDoor.available, true);
  assert.equal(defaultDoor.rateUsd, 2.50);
  assert.equal(defaultDoor.source, "product_default");

  // US override only sets Door-to-Door; FOB — Discuss Directly always has $0 / null shipping fee
  const usDoor = resolveProductPerPieceShippingRate(sampleProduct, "door_to_door", "US");
  assert.equal(usDoor.available, true);
  assert.equal(usDoor.rateUsd, 2.10);
  assert.equal(usDoor.source, "country_override");

  const usFob = resolveProductPerPieceShippingRate(sampleProduct, "fob", "US");
  assert.equal(usFob.available, true);
  assert.equal(usFob.rateUsd, null);
  assert.equal(usFob.source, "fob_discuss_directly");

  // Order total math at 32 pcs @ $2.00 + Door-to-Door DE ($2.25/pc) => $64 goods + $72 shipping = $136 total
  const quoteDe32 = calculatePerPieceOrderShipping(
    [{ product: sampleProduct, quantity: 32, unitPrice: 2.0 }],
    "door_to_door",
    "DE"
  );
  assert.equal(quoteDe32.available, true);
  assert.equal(quoteDe32.merchandiseSubtotal, 64.0);
  assert.equal(quoteDe32.shippingCost, 72.0);
  assert.equal(quoteDe32.totalPayable, 136.0);

  // FOB — Discuss Directly adds $0 shipping ($64 merchandise only) and ignores legacy FOB rates
  const fobDe32 = calculatePerPieceOrderShipping(
    [{ product: sampleProduct, quantity: 32, unitPrice: 2.0 }],
    "fob",
    "DE"
  );
  assert.equal(fobDe32.available, true);
  assert.equal(fobDe32.shippingCost, 0);
  assert.equal(fobDe32.shippingIncludedInPayable, false);
  assert.equal(fobDe32.totalPayable, 64.0);

  // Unconfigured product never fabricates $12 or $0
  const unconfigured = resolveProductPerPieceShippingRate({ id: 999, name: "Draft Product" }, "door_to_door", "US");
  assert.equal(unconfigured.available, false);
  assert.equal(unconfigured.rateUsd, null);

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

  // 8. Exact AYC-175 physical specs + product-specific per-piece shipping parity
  const ayc175 = {
    id: 275,
    sku: "AYC-175",
    name: "G.Q.C Men's Solid Short Sleeve T-Shirt",
    moq: 100,
    shipping_door_to_door_default_usd: 1.85,
    shipping_fob_default_usd: 0.45,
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

  const ayc175Door = calculatePerPieceOrderShipping(
    [{ product: ayc175, quantity: 100, unitPrice: 1.0 }],
    "door_to_door",
    "US"
  );
  assert.equal(ayc175Door.available, true);
  assert.equal(ayc175Door.shippingCost, 185);
  assert.equal(ayc175Door.totalPayable, 285);

  const ayc175Fob = calculatePerPieceOrderShipping(
    [{ product: ayc175, quantity: 100, unitPrice: 1.0 }],
    "fob",
    "US"
  );
  assert.equal(ayc175Fob.available, true);
  assert.equal(ayc175Fob.shippingCost, 0);
  assert.equal(ayc175Fob.shippingIncludedInPayable, false);
  assert.equal(ayc175Fob.totalPayable, 100);

  console.log("PASS: ProductShippingEstimator per-piece pricing, country overrides, and boundaries verified");
}

run();
