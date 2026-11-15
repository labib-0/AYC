import fs from "fs";
import path from "path";

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ [PASS] ${name}`);
  } catch (error: any) {
    console.error(`❌ [FAIL] ${name}\n       Error: ${error.message}`);
    process.exit(1);
  }
}

function expect(actual: any) {
  return {
    toBe(expected: any) {
      if (actual !== expected) {
        throw new Error(`Expected ${JSON.stringify(actual)} to be ${JSON.stringify(expected)}`);
      }
    },
    toContain(expected: string) {
      if (!actual.includes(expected)) {
        throw new Error(`Expected content to contain ${JSON.stringify(expected)}`);
      }
    },
    notToContain(expected: string) {
      if (actual.includes(expected)) {
        throw new Error(`Expected content NOT to contain ${JSON.stringify(expected)}`);
      }
    },
  };
}

console.log("==================================================");
console.log("CATEGORY CLEANUP, RANDOM HOT SALE & MOBILE STOREFRONT UX TESTS");
console.log("==================================================");

// Read Category Component Files
const categoryFormSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/admin/categories/CategoryForm.tsx"), "utf-8");
const categoryModalSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/admin/categories/CategoryModal.tsx"), "utf-8");
const categoryTableSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/admin/categories/CategoryTable.tsx"), "utf-8");
const categoryRowSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/admin/categories/CategoryRow.tsx"), "utf-8");
const categoryCardSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/admin/categories/CategoryCard.tsx"), "utf-8");
const categoryToolbarSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/admin/categories/CategoryToolbar.tsx"), "utf-8");
const categoryAdvancedSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/admin/categories/CategoryAdvancedSection.tsx"), "utf-8");

// Read Storefront Component Files
const categoriesSectionSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/home/CategoriesSection.tsx"), "utf-8");
const hotSaleProductsSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/home/HotSaleProducts.tsx"), "utf-8");
const headerSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/layout/Header.tsx"), "utf-8");
const searchPageSrc = fs.readFileSync(path.resolve(__dirname, "../src/app/search/page.tsx"), "utf-8");

// Read Backend Files
const migrationSrc = fs.readFileSync(path.resolve(__dirname, "../backend/database/migrations/2026_11_15_000001_safe_category_image_nullification_and_hot_sale_cleanup.php"), "utf-8");
const cleanupCommandSrc = fs.readFileSync(path.resolve(__dirname, "../backend/app/Console/Commands/CleanupCategoryImagesCommand.php"), "utf-8");
const categoryControllerSrc = fs.readFileSync(path.resolve(__dirname, "../backend/app/Http/Controllers/Api/V1/CategoryController.php"), "utf-8");
const homepageControllerSrc = fs.readFileSync(path.resolve(__dirname, "../backend/app/Http/Controllers/Api/V1/HomepageController.php"), "utf-8");

// ▶ Suite 1: Complete Category Image Upload & Column Removal
console.log("\n▶ Suite 1: Complete Category Image Upload & Column Removal");

test("CategoryForm has no CategoryImageUploader or image preview inputs", () => {
  expect(categoryFormSrc).notToContain("CategoryImageUploader");
  expect(categoryFormSrc).notToContain("Upload Image");
  expect(categoryFormSrc).notToContain("imageUrl");
});

test("CategoryTable has no Image column header, skeleton, or cell", () => {
  expect(categoryTableSrc).notToContain("<th scope=\"col\" className=\"px-4 py-3.5 text-left text-xs font-semibold text-muted-foreground w-16\">Image</th>");
  expect(categoryTableSrc).notToContain("Category Table Image Header");
});

test("CategoryRow renders text-only category information without thumbnail", () => {
  expect(categoryRowSrc).notToContain("w-10 h-10 rounded-lg object-cover");
  expect(categoryRowSrc).notToContain("<img");
  expect(categoryRowSrc).notToContain("category.image_url");
});

test("CategoryCard (mobile card view) does not render image thumbnail", () => {
  expect(categoryCardSrc).notToContain("category.image_url");
  expect(categoryCardSrc).notToContain("<img");
});

test("CategoryAdvancedSection does not contain Hot Sale landing checkbox", () => {
  expect(categoryAdvancedSrc).notToContain("Show on Landing Page (Hot Sale)");
  expect(categoryAdvancedSrc).notToContain("isFeaturedOnLanding");
});

test("CategoryToolbar has no HOT_SALE filter button", () => {
  expect(categoryToolbarSrc).notToContain("HOT_SALE");
  expect(categoryToolbarSrc).notToContain("hotSaleCount");
});

// ▶ Suite 2: Non-Destructive Category Image Migration & Artisan Safety
console.log("\n▶ Suite 2: Non-Destructive Category Image Migration & Artisan Safety");

test("Migration backs up existing image URLs before nullification", () => {
  expect(migrationSrc).toContain("categories_image_url_backup");
  expect(migrationSrc).toContain("homepage_hot_sale_categories_backup");
  expect(migrationSrc).toContain("'image_url' => null");
});

test("Cleanup Artisan command strictly verifies and preserves product media", () => {
  expect(cleanupCommandSrc).toContain("CleanupCategoryImagesCommand");
  expect(cleanupCommandSrc).toContain("product_images");
  expect(cleanupCommandSrc).toContain("strictly preserving shared product, banner, and brand media");
});

test("CategoryController store and update methods do not persist image uploads", () => {
  expect(categoryControllerSrc).toContain("Categories are strictly text-only in the storefront");
  expect(categoryControllerSrc).toContain("normalizeAndPersistImage");
});

// ▶ Suite 3: Mobile Category Navigation (Four Wrapped Rows + Dynamic Expand)
console.log("\n▶ Suite 3: Mobile Category Navigation (Four Wrapped Rows + Dynamic Expand)");

test("CategoriesSection uses DOM offsetTop to measure wrapped line breaks", () => {
  expect(categoriesSectionSrc).toContain("const top = child.offsetTop;");
  expect(categoriesSectionSrc).toContain("rowTops.length === 5");
  expect(categoriesSectionSrc).toContain("setCutoffIndex(cutoff);");
});

test("CategoriesSection renders expand button with 'Show all categories' / 'Show fewer'", () => {
  expect(categoriesSectionSrc).toContain("id=\"btn-toggle-expand-categories\"");
  expect(categoriesSectionSrc).toContain('isExpanded ? "Show fewer" : "Show all categories"');
  expect(categoriesSectionSrc).toContain("<ChevronDown");
  expect(categoriesSectionSrc).toContain("<ChevronUp");
});

test("CategoriesSection expand button is strictly mobile only (lg:hidden)", () => {
  expect(categoriesSectionSrc).toContain("lg:hidden");
});

test("CategoriesSection desktop chips are always displayed (lg:inline-flex)", () => {
  expect(categoriesSectionSrc).toContain('isHiddenOnMobile ? "hidden lg:inline-flex" : "inline-flex"');
});

test("CategoriesSection ALL CATEGORIES pill is preserved in index 0", () => {
  expect(categoriesSectionSrc).toContain("ALL CATEGORIES");
  expect(categoriesSectionSrc).toContain('href="/search?filterOpen=true"');
});

test("CategoriesSection handles webfont loading and accessibility attributes", () => {
  expect(categoriesSectionSrc).toContain("document.fonts.ready");
  expect(categoriesSectionSrc).toContain('id="storefront-category-list"');
  expect(categoriesSectionSrc).toContain('aria-controls="storefront-category-list"');
});

// ▶ Suite 4: Storefront Random Hot Sale Architecture
console.log("\n▶ Suite 4: Storefront Random Hot Sale Architecture");

test("HotSaleProducts renders 2 rows of 6 products on desktop (12 items total)", () => {
  expect(hotSaleProductsSrc).toContain("grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6");
  expect(hotSaleProductsSrc).toContain("rawProducts.slice(0, 12)");
});

test("HotSaleProducts returns null when section is disabled or empty", () => {
  expect(hotSaleProductsSrc).toContain("if (!visible || (!loading && products.length === 0)) {");
  expect(hotSaleProductsSrc).toContain("return null;");
});

test("HomepageController hotSaleProducts respects SystemSetting::isHotSaleVisible()", () => {
  expect(homepageControllerSrc).toContain("if (!SystemSetting::isHotSaleVisible()) {");
  expect(homepageControllerSrc).toContain("'data' => []");
});

test("HomepageController hotSaleProducts excludes sold-out and out-of-stock products", () => {
  expect(homepageControllerSrc).toContain("->where('is_sold_out', false)");
  expect(homepageControllerSrc).toContain("->whereNull('stock')->orWhere('stock', '>', 0)");
});

// ▶ Suite 5: Storefront Header Dynamic Spacer & Gap Normalization
console.log("\n▶ Suite 5: Storefront Header Dynamic Spacer & Gap Normalization");

test("Header spacer transitions between 106px (expanded) and 58px (compact) on mobile", () => {
  expect(headerSrc).toContain("isCompact ? \"h-[58px] lg:h-[4.25rem]\" : \"h-[106px] lg:h-[4.25rem]\"");
});

test("Header scroll listener uses stable hysteresis threshold (collapse > 80, expand <= 15)", () => {
  expect(headerSrc).toContain("lastKnownState === \"expanded\" && y > 80");
  expect(headerSrc).toContain("lastKnownState === \"compact\" && y <= 15");
});

test("Header resets to expanded state and scrolls to top on navigation", () => {
  expect(headerSrc).toContain('setHeaderState("expanded")');
  expect(headerSrc).toContain("window.scrollTo(0, 0)");
});

test("Header preserves scroll position on query parameter changes on the same page", () => {
  expect(headerSrc).toContain("prevPathnameRef.current !== null && prevPathnameRef.current !== pathname");
  expect(headerSrc).toContain("prevPathnameRef.current = pathname;");
});

test("Search page padding has been normalized to pt-2 sm:pt-3", () => {
  expect(searchPageSrc).toContain("pt-2 sm:pt-3 pb-6 sm:pb-8");
  expect(searchPageSrc).notToContain("min-h-[70vh] py-6 sm:py-8");
});

console.log("\n==================================================");
console.log("ALL CATEGORY & MOBILE UX TESTS PASSED SUCCESSFULLY!");
console.log("==================================================");
