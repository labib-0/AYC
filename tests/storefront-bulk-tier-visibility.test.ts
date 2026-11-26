import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { resolveStorefrontPricingTiers } from "../src/lib/product-pricing";

function runBulkTierVisibilityTests() {
  const cwd = process.cwd();
  const detailSrc = fs.readFileSync(
    path.join(cwd, "src/app/products/[slug]/ProductDetailView.tsx"),
    "utf-8"
  );

  // 1 & 2. Configured & enabled Standard + Full Stock visible when Bulk unconfigured
  const prod252 = {
    id: 252,
    moq: 32,
    stock: 32,
    wholesalePrice: 2.0,
    fullStockPrice: 2.0,
    bulkPricingEnabled: false,
    bulkThreshold: null,
    bulkPrice: null,
  };
  const v252 = resolveStorefrontPricingTiers(prod252);
  assert.equal(v252.standardVisible, true);
  assert.equal(v252.standardPrice, 2.0);
  assert.equal(v252.bulkVisible, false);
  assert.equal(v252.bulkThreshold, undefined);
  assert.equal(v252.bulkPrice, undefined);
  assert.equal(v252.fullStockVisible, true);
  assert.equal(v252.fullStockQuantity, 32);
  assert.equal(v252.fullStockPrice, 2.0);

  // 3. Unconfigured Bulk tier (null threshold & price) completely hidden
  assert.equal(
    resolveStorefrontPricingTiers({ moq: 20, stock: 100, wholesalePrice: 5, fullStockPrice: 4 }).bulkVisible,
    false
  );

  // 4. Disabled Bulk tier (bulk_pricing_enabled=false even if threshold/price exist) is hidden
  const vDisabledWithValues = resolveStorefrontPricingTiers({
    moq: 20,
    stock: 200,
    wholesale_price: 5.0,
    full_stock_price: 4.0,
    bulk_pricing_enabled: false,
    bulk_threshold: 100,
    bulk_price: 4.5,
  });
  assert.equal(vDisabledWithValues.bulkVisible, false);
  assert.equal(vDisabledWithValues.standardVisible, true);
  assert.equal(vDisabledWithValues.fullStockVisible, true);

  // 5. Bulk tier with invalid/missing price or threshold <= MOQ is hidden
  assert.equal(
    resolveStorefrontPricingTiers({
      moq: 20,
      stock: 200,
      wholesale_price: 5.0,
      bulk_pricing_enabled: true,
      bulk_threshold: 100,
      bulk_price: 0,
    }).bulkVisible,
    false
  );
  assert.equal(
    resolveStorefrontPricingTiers({
      moq: 20,
      stock: 200,
      wholesale_price: 5.0,
      bulk_pricing_enabled: true,
      bulk_threshold: 20, // not > moq
      bulk_price: 4.0,
    }).bulkVisible,
    false
  );
  // Bulk threshold exceeds available ready stock (not selectable) -> hidden
  assert.equal(
    resolveStorefrontPricingTiers({
      moq: 32,
      stock: 32,
      wholesale_price: 2.0,
      bulk_pricing_enabled: true,
      bulk_threshold: 100,
      bulk_price: 1.5,
      is_preorder: false,
    }).bulkVisible,
    false
  );

  // 6. Properly configured and enabled Bulk tier becomes visible cleanly
  const vEnabled = resolveStorefrontPricingTiers({
    moq: 50,
    stock: 500,
    wholesale_price: 10.0,
    full_stock_price: 7.0,
    bulk_pricing_enabled: true,
    bulk_threshold: 200,
    bulk_price: 8.5,
  });
  assert.equal(vEnabled.standardVisible, true);
  assert.equal(vEnabled.standardQuantityRange, "50–199 pcs");
  assert.equal(vEnabled.bulkVisible, true);
  assert.equal(vEnabled.bulkThreshold, 200);
  assert.equal(vEnabled.bulkPrice, 8.5);
  assert.equal(vEnabled.bulkQuantityRange, "200+ pcs");
  assert.equal(vEnabled.fullStockVisible, true);
  assert.equal(vEnabled.fullStockPrice, 7.0);

  // 7 & 9. Storefront component never renders "Optional, disabled", disabled "Not configured",
  // disabled Full Stock radio, or allows handleSelectBulk when !hasBulkTier
  assert.ok(!detailSrc.includes("Optional, disabled"));
  assert.ok(!detailSrc.includes('disabledText="Not configured"'));
  assert.ok(detailSrc.includes("if (!hasBulkTier || bulkThreshold === undefined || bulkPrice === undefined || bulkPrice <= 0) return;"));
  assert.ok(!detailSrc.includes("disabled={fullStockQuantity <= 0}"));

  // 10. One-tier layout (pre-order with stock=0 and no bulk -> Standard only)
  const vOneTier = resolveStorefrontPricingTiers({
    moq: 50,
    stock: 0,
    is_preorder: true,
    wholesale_price: 12.0,
    bulk_pricing_enabled: false,
  });
  assert.equal(vOneTier.standardVisible, true);
  assert.equal(vOneTier.bulkVisible, false);
  assert.equal(vOneTier.fullStockVisible, false);
  assert.equal(vOneTier.standardQuantityRange, "50+ pcs");

  // 11 & 12. Responsive column grid & layout hierarchy preserved cleanly
  assert.ok(detailSrc.includes('grid-cols-[105px_130px_1fr] sm:grid-cols-[120px_145px_1fr]'));
  assert.ok(detailSrc.includes('role="radiogroup" aria-label="Pricing Tiers"'));

  console.log("PASS: Storefront Bulk Tier Visibility & Layout tests (all 12 scenarios) passed.");
}

runBulkTierVisibilityTests();
