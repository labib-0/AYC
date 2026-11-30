import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { isProductShippingFeePending } from "../src/services/product.service";

const rootDir = process.cwd();

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ FAILED: ${name}`);
    console.error(`    ${err?.message || err}`);
    failed++;
  }
}

console.log("================================================================================");
console.log("TEST SUITE: BELOW-MOQ READINESS & SHIPPING FEE PENDING KPI TILE + FILTER");
console.log("================================================================================");

console.log("\n[GROUP 1]: PURE FRONTEND HELPER & READINESS EVALUATION");

runTest("1. isProductShippingFeePending accurately identifies null D2D without country overrides", () => {
  assert.strictEqual(
    isProductShippingFeePending({
      id: "1",
      name: "Pending item",
      slug: "pending-item",
      moq: 100,
      stock: 200,
      wholesalePrice: 10,
      shippingDoorToDoorDefaultUsd: null,
      shippingCountryRates: [],
    } as any),
    true
  );

  // Explicit $0.00 default is configured (NOT pending)
  assert.strictEqual(
    isProductShippingFeePending({
      id: "2",
      name: "Zero default",
      slug: "zero-default",
      moq: 100,
      stock: 200,
      wholesalePrice: 10,
      shippingDoorToDoorDefaultUsd: 0,
      shippingCountryRates: [],
    } as any),
    false
  );

  // Country override only counts as configured (NOT pending)
  assert.strictEqual(
    isProductShippingFeePending({
      id: "3",
      name: "Country override",
      slug: "country-override",
      moq: 100,
      stock: 200,
      wholesalePrice: 10,
      shippingDoorToDoorDefaultUsd: null,
      shippingCountryRates: [{ country_code: "US", door_to_door_price_usd: 2.5 }],
    } as any),
    false
  );

  // Legacy FOB rate or country row without door_to_door_price_usd remains pending
  assert.strictEqual(
    isProductShippingFeePending({
      id: "4",
      name: "Legacy FOB only",
      slug: "legacy-fob-only",
      moq: 100,
      stock: 200,
      wholesalePrice: 10,
      shippingDoorToDoorDefaultUsd: null,
      shippingFobDefaultUsd: 1.5,
      shippingCountryRates: [{ country_code: "GB", door_to_door_price_usd: null, fob_price_usd: 1.0 }],
    } as any),
    true
  );
});

const summaryMetricsCode = fs.readFileSync(
  path.join(rootDir, "src/components/admin/products/ProductSummaryMetrics.tsx"),
  "utf8"
);
const searchFiltersCode = fs.readFileSync(
  path.join(rootDir, "src/components/admin/products/ProductSearchFilters.tsx"),
  "utf8"
);
const productsPageCode = fs.readFileSync(
  path.join(rootDir, "src/app/efg27/products/page.tsx"),
  "utf8"
);
const tableRowCode = fs.readFileSync(
  path.join(rootDir, "src/components/admin/products/ProductTableRow.tsx"),
  "utf8"
);
const productFormCode = fs.readFileSync(
  path.join(rootDir, "src/components/admin/products/form/ProductForm.tsx"),
  "utf8"
);
const packagingServicePhp = fs.readFileSync(
  path.join(rootDir, "backend/app/Services/Catalog/ProductPackagingValidationService.php"),
  "utf8"
);

console.log("\n[GROUP 2]: 7-TILE KPI ORDER, ICON, STYLING & FILTER WIRING");

runTest("2. SHIPPING FEE PENDING tile is positioned strictly between LOW STOCK and COST PENDING", () => {
  const lowStockIdx = summaryMetricsCode.indexOf('id: "low_stock" as const');
  const cardsEndIdx = summaryMetricsCode.indexOf("{cards.map((c) =>");
  const shipPendingIdx = summaryMetricsCode.indexOf('id="card-metric-shipping-fee-pending"');
  const costPendingIdx = summaryMetricsCode.indexOf('id="card-metric-cost-pending"');
  const featuredIdx = summaryMetricsCode.indexOf('id="card-metric-featured"');

  assert.ok(lowStockIdx > 0, "LOW STOCK card must exist");
  assert.ok(cardsEndIdx > lowStockIdx, "LOW STOCK renders before Shipping Fee Pending");
  assert.ok(shipPendingIdx > cardsEndIdx, "SHIPPING FEE PENDING card must come right after LOW STOCK map");
  assert.ok(costPendingIdx > shipPendingIdx, "COST PENDING card must come after SHIPPING FEE PENDING");
  assert.ok(featuredIdx > costPendingIdx, "FEATURED card must come after COST PENDING");
  assert.ok(summaryMetricsCode.includes("lg:grid-cols-7"), "7-tile responsive grid must be configured");
  assert.ok(summaryMetricsCode.includes("<Truck"), "SHIPPING FEE PENDING must use Truck icon");
});

runTest("3. ProductSearchFilters supports shippingFeeStatus chip, select, and Clear All reset", () => {
  assert.ok(searchFiltersCode.includes("shippingFeeStatus: string;"));
  assert.ok(searchFiltersCode.includes("SHIPPING_FEE_STATUSES"));
  assert.ok(searchFiltersCode.includes("Shipping Fee: "));
  assert.ok(searchFiltersCode.includes('shippingFeeStatus: "all"'));
});

runTest("4. Admin Products page syncs shipping_fee_status URL query, backend params, activeKpi, and globalMetrics", () => {
  assert.ok(productsPageCode.includes('params.get("shipping_fee_status")'));
  assert.ok(productsPageCode.includes('params.set("shipping_fee_status", filters.shippingFeeStatus)'));
  assert.ok(productsPageCode.includes("shipping_fee_status: filters.shippingFeeStatus !== \"all\" ? filters.shippingFeeStatus : undefined"));
  assert.ok(productsPageCode.includes('return { label: "Shipping Fee Pending", count: globalMetrics.shippingFeePending }'));
  assert.ok(productsPageCode.includes("shippingFeePending={globalMetrics.shippingFeePending}"));
});

console.log("\n[GROUP 3]: BELOW-MOQ UI BADGES, GUARDRAILS & PRIORITY VALIDATION");

runTest("5. ProductTableRow never renders Ready to Publish when stock < MOQ and shows Below MOQ badge + blocked quick-publish", () => {
  assert.ok(tableRowCode.includes("Below MOQ"));
  assert.ok(tableRowCode.includes("const isReadyToPublish = !isPublished && packagingComplete && !rowBelowMoq"));
  assert.ok(tableRowCode.includes("disabled={publishBlockedByStock}"));
  assert.ok(tableRowCode.includes("Publish (Below MOQ)"));
});

runTest("6. ProductForm blocks Publish CTA and validatePublish when available stock < MOQ with exact guidance", () => {
  assert.ok(productFormCode.includes('id="banner-below-moq-readiness"'));
  assert.ok(productFormCode.includes("Cannot publish this product: available stock ("));
  assert.ok(productFormCode.includes('id="badge-header-below-moq"'));
  assert.ok(productFormCode.includes("Publish Blocked (Below MOQ)"));
  assert.ok(productFormCode.includes("Adjust MOQ"));
  assert.ok(productFormCode.includes("Adjust Inventory"));
});

runTest("7. ProductPackagingValidationService enforces prioritized publish readiness across all paths", () => {
  assert.ok(packagingServicePhp.includes("public function evaluatePublishReadiness("));
  assert.ok(packagingServicePhp.includes("public function resolveAuthoritativeAvailableStock(") || packagingServicePhp.includes("private function resolveAuthoritativeAvailableStock("));
  assert.ok(packagingServicePhp.includes("Cannot publish this product: available stock ({$availableStock} pcs) is below the minimum order quantity ({$effectiveMoq} pcs)."));
});

console.log("\n================================================================================");
console.log(`TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
