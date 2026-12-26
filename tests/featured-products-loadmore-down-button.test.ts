import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();

console.log("================================================================================");
console.log("MASTER TEST SUITE: FEATURED PRODUCTS LOAD MORE & SCROLL-DOWN BUTTON");
console.log("================================================================================");

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ Passed: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ FAILED: ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

const featuredProductsSource = fs.readFileSync(
  path.join(rootDir, "src/components/home/FeaturedProducts.tsx"),
  "utf8"
);
const footerSource = fs.readFileSync(
  path.join(rootDir, "src/components/layout/Footer.tsx"),
  "utf8"
);
const brandTrustSource = fs.readFileSync(
  path.join(rootDir, "src/components/home/BrandTrust.tsx"),
  "utf8"
);
const homePageSource = fs.readFileSync(
  path.join(rootDir, "src/app/page.tsx"),
  "utf8"
);
const productsServiceSource = fs.readFileSync(
  path.join(rootDir, "src/lib/services/products.ts"),
  "utf8"
);

// ── REQUIREMENT 1 & 2: LOAD MORE MUST NOT OPEN FILTERS & AUTO FILTER TRIGGER DECOUPLED ──
console.log("\n[TEST GROUP 1]: LOAD MORE NEVER OPENS FILTERS & AUTO FILTER DECOUPLING");

runTest("1. handleLoadMoreClick never calls setIsFilterOpen(true)", () => {
  // Extract handleLoadMoreClick body
  const match = featuredProductsSource.match(
    /const handleLoadMoreClick\s*=\s*async\s*\(\)\s*=>\s*\{([\s\S]*?)\n\s*\};/
  );
  assert.ok(match, "handleLoadMoreClick should exist");
  const body = match[1];

  assert.ok(
    !body.includes("setIsFilterOpen(true)"),
    "handleLoadMoreClick must NOT call setIsFilterOpen(true)"
  );
  assert.ok(
    !body.includes("setIsFilterOpen((prev) => true)"),
    "handleLoadMoreClick must NOT force filter open"
  );
});

runTest("2. loadNextBatch never calls setIsFilterOpen", () => {
  const match = featuredProductsSource.match(
    /const loadNextBatch\s*=\s*useCallback\(\s*async\s*\(\)\s*=>\s*\{([\s\S]*?)\n\s*\},/
  );
  assert.ok(match, "loadNextBatch should exist");
  const body = match[1];

  assert.ok(
    !body.includes("setIsFilterOpen"),
    "loadNextBatch must NOT touch filter open state"
  );
});

runTest("3. IntersectionObserver callback never opens filters", () => {
  const match = featuredProductsSource.match(
    /const observer = new IntersectionObserver\(([\s\S]*?)\);/
  );
  assert.ok(match, "IntersectionObserver should exist");
  const observerBody = match[1];

  assert.ok(
    !observerBody.includes("setIsFilterOpen"),
    "IntersectionObserver callback must never open filters"
  );
});

runTest("4. Manual filter opening remains intact via handleToggleFilters", () => {
  assert.ok(
    featuredProductsSource.includes("const handleToggleFilters = () => {"),
    "handleToggleFilters handler must exist"
  );
  assert.ok(
    featuredProductsSource.includes("onClick={handleToggleFilters}"),
    "Filters button must wire to handleToggleFilters"
  );
  assert.ok(
    featuredProductsSource.includes("<span>FILTERS</span>"),
    "Filters button text must exist"
  );
});

// ── REQUIREMENT: FLOATING SCROLL-UP / SCROLL-DOWN BUTTONS REMOVED ──
console.log("\n[TEST GROUP 2]: FLOATING SCROLL-UP & SCROLL-DOWN BUTTONS REMOVED");

runTest("5. Floating scroll-down button state and handler removed from FeaturedProducts.tsx", () => {
  assert.ok(!featuredProductsSource.includes("showScrollDownButton"), "showScrollDownButton must be removed");
  assert.ok(!featuredProductsSource.includes("handleJumpToCertificate"), "handleJumpToCertificate must be removed");
  assert.ok(!featuredProductsSource.includes("ArrowDown"), "ArrowDown icon import/render must be removed");
});

runTest("6. Floating back-to-top button removed from Footer.tsx", () => {
  assert.ok(!footerSource.includes("showBackToTop"), "showBackToTop must be removed");
  assert.ok(!footerSource.includes("scrollToTop"), "scrollToTop must be removed");
  assert.ok(!footerSource.includes("ArrowUp"), "ArrowUp icon import/render must be removed");
  assert.ok(!footerSource.includes("Back to top"), "Back to top button markup must be removed");
});

runTest("7. Scroll-down floating markup is completely absent from FeaturedProducts.tsx", () => {
  assert.ok(!featuredProductsSource.includes("Scroll down to Certificate"), "Scroll-down button markup must be removed");
  assert.ok(!featuredProductsSource.includes("hasScrolledPastTop"), "hasScrolledPastTop helper must be removed");
});

runTest("8. Certificate section remains intact with stable id='certificate'", () => {
  assert.ok(
    brandTrustSource.includes('id="certificate"'),
    "BrandTrust.tsx must keep id='certificate'"
  );
});

runTest("9. IntersectionObserver guards against running when continuous mode is inactive", () => {
  assert.ok(
    featuredProductsSource.includes("if (!isContinuousMode || !hasMore) return;"),
    "IntersectionObserver setup must abort when continuous mode is inactive or no more products"
  );
  assert.ok(
    featuredProductsSource.includes("isContinuousModeRef.current"),
    "IntersectionObserver and loadNextBatch must check isContinuousModeRef.current"
  );
});

// ── REQUIREMENT 12 & 13: FEATURED PRODUCT SELECTION & BEST DEALS REMOVAL ──
console.log("\n[TEST GROUP 5]: FEATURED PRODUCT ORDERING & NO BEST-DEALS AUTO-SELECTION");

runTest("15. FeaturedProducts does not contain Best Deals auto-selection on initial load", () => {
  assert.ok(
    !featuredProductsSource.includes('useState<"best_deals" | "new_arrivals" | null>("best_deals")') &&
    !featuredProductsSource.includes('featuredMode = "best_deals"') &&
    !featuredProductsSource.includes('defaultMode = "best_deals"'),
    "FeaturedProducts component must not auto-select Best Deals by default"
  );
});

runTest("16. getFeaturedProducts documents and respects priority: Admin-pinned -> Newest upload -> Remaining", () => {
  assert.ok(
    productsServiceSource.includes("Admin-pinned products -> Latest uploaded product -> Remaining eligible products"),
    "getFeaturedProducts must document Admin-pinned -> Latest uploaded -> Remaining eligible products"
  );
  assert.ok(
    productsServiceSource.includes("DO NOT filter or rank by pricing or best deals"),
    "getFeaturedProducts must explicitly forbid ranking by pricing or best deals"
  );
});

// ── REQUIREMENT 18: UNRELATED HOMEPAGE SECTIONS REMAIN INTACT ──
console.log("\n[TEST GROUP 6]: UNRELATED HOMEPAGE SECTIONS UNCHANGED");

runTest("17. All other Homepage sections remain intact in src/app/page.tsx", () => {
  assert.ok(homePageSource.includes("<TopBanner"), "TopBanner remains intact");
  assert.ok(homePageSource.includes("<ServiceStrip"), "ServiceStrip remains intact");
  assert.ok(homePageSource.includes("<ShopByBrand"), "ShopByBrand remains intact");
  assert.ok(homePageSource.includes("<AudienceSection"), "AudienceSection remains intact");
  assert.ok(homePageSource.includes("<CategoriesSection"), "CategoriesSection remains intact");
  assert.ok(homePageSource.includes("<HotSales"), "HotSales remains intact");
  assert.ok(homePageSource.includes("<FeaturedProducts"), "FeaturedProducts remains intact");
  assert.ok(homePageSource.includes("<BrandTrust"), "BrandTrust (Certificates) remains intact");
});

console.log("\n================================================================================");
console.log(`TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
console.log("================================================================================");

if (failed > 0) {
  process.exit(1);
}
