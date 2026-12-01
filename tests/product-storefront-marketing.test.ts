/**
 * Product Management, Storefront & Marketing Automated Verification Suite
 * 
 * Verifies all 8 authoritative requirements:
 * - ID 09: Restore deleted products (conflict detection, soft-delete restoration)
 * - ID 14: Hot Sale homepage section (12 products, 2 rows of 6, randomized, no-store)
 * - ID 15: Mobile category product listing (child category expansion, subcategory param, mobile pagination)
 * - ID 16: Consistent All Category header throughout views
 * - ID 24: Optional category image for product creation and category management
 * - ID 26: Unique brands & categories (trimmed case-insensitive) + descending list order
 * - ID 27: Product date sorting (newest first, oldest first)
 * - ID 29: Centralized Marketing section for SEO & related controls
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = path.resolve(__dirname, "..");

describe("AYAAN CLOTHING — Product, Storefront & Marketing Test Suite", () => {
  // =========================================================================
  // REQUIREMENT 09: RESTORE DELETED PRODUCTS
  // =========================================================================
  describe("Requirement 09: Restore Deleted Products", () => {
    it("ProductController defines trashed and restore endpoints with conflict handling", () => {
      const controllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/ProductController.php");
      const content = fs.readFileSync(controllerPath, "utf-8");

      assert.ok(content.includes("public function trashed(Request $request)"), "ProductController must have trashed method");
      assert.ok(content.includes("public function restore(Request $request, string $id)"), "ProductController must have restore method");
      assert.ok(content.includes("Product::onlyTrashed()"), "Must query only soft-deleted products");
      assert.ok(content.includes("Product::whereNull('deleted_at')->where('slug'"), "Must check active slug collision");
      assert.ok(content.includes("Product::whereNull('deleted_at')->where('sku'"), "Must check active SKU collision");
      assert.ok(content.includes("409"), "Must return 409 Conflict when slug or SKU collision occurs");
      assert.ok(content.includes("\$product->restore()"), "Must call restore() on soft-deleted product");
    });

    it("Routes register /products/trashed and /products/{id}/restore under admin auth", () => {
      const routesPath = path.join(ROOT_DIR, "backend/routes/api.php");
      const content = fs.readFileSync(routesPath, "utf-8");

      assert.ok(content.includes("Route::get('/trashed'"), "Routes must register GET /products/trashed");
      assert.ok(content.includes("Route::post('/{id}/restore'"), "Routes must register POST /products/{id}/restore");
    });

    it("Frontend provides TrashedProductsModal and Trash button in product management", () => {
      const modalPath = path.join(ROOT_DIR, "src/components/admin/products/TrashedProductsModal.tsx");
      assert.ok(fs.existsSync(modalPath), "TrashedProductsModal.tsx must exist");

      const modalContent = fs.readFileSync(modalPath, "utf-8");
      assert.ok(modalContent.includes("productService.getTrashedProducts"), "Modal must fetch trashed products");
      assert.ok(modalContent.includes("productService.restoreProduct"), "Modal must execute product restore");
      assert.ok(modalContent.includes("has_conflict"), "Modal must display conflict warnings");

      const pagePath = path.join(ROOT_DIR, "src/app/efg27/products/page.tsx");
      const pageContent = fs.readFileSync(pagePath, "utf-8");
      assert.ok(pageContent.includes("TrashedProductsModal"), "Admin products page must embed TrashedProductsModal");
      assert.ok(pageContent.includes("btn-view-trashed-products"), "Admin products page must have trash button");
    });
  });

  // =========================================================================
  // REQUIREMENT 14: HOT SALE HOMEPAGE SECTION
  // =========================================================================
  describe("Requirement 14: Hot Sale Homepage Section", () => {
    it("Backend implements 12 randomized storefront-eligible products with no-cache headers", () => {
      const prodControllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/ProductController.php");
      const prodContent = fs.readFileSync(prodControllerPath, "utf-8");
      assert.ok(prodContent.includes("public function hotSale(Request $request)"), "ProductController must have hotSale method");
      assert.ok(prodContent.includes("inRandomOrder()"), "Must randomize products in SQL");
      assert.ok(prodContent.includes("limit(12)"), "Must limit to exactly 12 products");
      assert.ok(prodContent.includes("storefrontVisible()"), "Must enforce storefront eligibility");
      assert.ok(prodContent.includes("no-cache, no-store, must-revalidate"), "Must send no-store cache headers");

      const homeControllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/HomepageController.php");
      const homeContent = fs.readFileSync(homeControllerPath, "utf-8");
      assert.ok(homeContent.includes("public function hotSaleProducts()"), "HomepageController must have hotSaleProducts method");
    });

    it("Frontend HotSaleProducts renders a 2-row x 6-column grid above FeaturedProducts", () => {
      const hotSaleCompPath = path.join(ROOT_DIR, "src/components/home/HotSaleProducts.tsx");
      assert.ok(fs.existsSync(hotSaleCompPath), "HotSaleProducts.tsx component must exist");

      const compContent = fs.readFileSync(hotSaleCompPath, "utf-8");
      assert.ok(compContent.includes("lg:grid-cols-6"), "Must use 6 columns on desktop (2 rows of 6 = 12 total)");
      assert.ok(compContent.includes("HOT SALE"), "Must display HOT SALE heading");
      assert.ok(compContent.includes("slice(0, 12)"), "Must guarantee 12 items");

      const homePagePath = path.join(ROOT_DIR, "src/app/page.tsx");
      const pageContent = fs.readFileSync(homePagePath, "utf-8");
      assert.ok(pageContent.includes("<HotSaleProducts />"), "page.tsx must embed HotSaleProducts");

      const hotSaleIdx = pageContent.indexOf("<HotSaleProducts />");
      const featuredIdx = pageContent.indexOf("<FeaturedProducts />");
      assert.ok(hotSaleIdx < featuredIdx, "HotSaleProducts must appear ABOVE FeaturedProducts");
    });
  });

  // =========================================================================
  // REQUIREMENT 15: MOBILE CATEGORY PRODUCT LISTING
  // =========================================================================
  describe("Requirement 15: Mobile Category Product Listing", () => {
    it("ProductController expands parent categories to include child category IDs and handles subcategory", () => {
      const controllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/ProductController.php");
      const content = fs.readFileSync(controllerPath, "utf-8");

      assert.ok(content.includes("\$request->filled('subcategory')"), "Must support subcategory request param");
      assert.ok(content.includes("Category::whereIn('parent_id'"), "Must recursively expand parent categories to children");
    });

    it("ProductQueryRequest whitelists subcategory", () => {
      const requestPath = path.join(ROOT_DIR, "backend/app/Http/Requests/Catalog/ProductQueryRequest.php");
      const content = fs.readFileSync(requestPath, "utf-8");

      assert.ok(content.includes("'subcategory' =>"), "Must include subcategory validation rule");
    });

    it("Search page parses subcategory and provides explicit mobile load more button", () => {
      const searchPath = path.join(ROOT_DIR, "src/app/search/page.tsx");
      const content = fs.readFileSync(searchPath, "utf-8");

      assert.ok(content.includes("initialSubcategoryParam"), "Must handle initialSubcategoryParam");
      assert.ok(content.includes("handleLoadMore"), "Must implement robust handleLoadMore for mobile");
      assert.ok(content.includes("Load More Products"), "Must provide explicit load more button");
    });
  });

  // =========================================================================
  // REQUIREMENT 16: CONSISTENT ALL CATEGORY HEADER
  // =========================================================================
  describe("Requirement 16: Consistent All Category Header", () => {
    it("CategoriesSection, AudienceCard, and Mobile Navigation Header use consistent uppercase ALL CATEGORIES", () => {
      const catSectionPath = path.join(ROOT_DIR, "src/components/home/CategoriesSection.tsx");
      const catSection = fs.readFileSync(catSectionPath, "utf-8");
      assert.ok(catSection.includes("ALL CATEGORIES"), "CategoriesSection must display ALL CATEGORIES");

      const audienceCardPath = path.join(ROOT_DIR, "src/components/common/AudienceCard.tsx");
      const audienceCard = fs.readFileSync(audienceCardPath, "utf-8");
      assert.ok(audienceCard.includes('name="ALL CATEGORIES"'), "AudienceCard must display ALL CATEGORIES");

      const headerPath = path.join(ROOT_DIR, "src/components/layout/Header.tsx");
      const header = fs.readFileSync(headerPath, "utf-8");
      assert.ok(header.includes("mobile-nav-all-categories"), "Header mobile drawer must include ALL CATEGORIES link");
      assert.ok(header.includes("ALL CATEGORIES"), "Mobile drawer link must use uppercase ALL CATEGORIES");
    });
  });

  // =========================================================================
  // REQUIREMENT 24: MAKE CATEGORY IMAGES OPTIONAL
  // =========================================================================
  describe("Requirement 24: Make Category Images Optional", () => {
    it("CategoryController allows nullable image and image_url", () => {
      const controllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/CategoryController.php");
      const content = fs.readFileSync(controllerPath, "utf-8");

      assert.ok(content.includes("'image' => ['nullable'"), "Category store image must be nullable");
      assert.ok(content.includes("'image_url' => ['nullable'"), "Category store image_url must be nullable");
    });

    it("CategoryImageUploader marks image upload as optional", () => {
      const uploaderPath = path.join(ROOT_DIR, "src/components/admin/categories/CategoryImageUploader.tsx");
      const content = fs.readFileSync(uploaderPath, "utf-8");

      assert.ok(content.includes("Optional"), "Image uploader label must indicate it is optional");
    });

    it("CategoryRow and CategoryCard render clean vector fallback when image is missing", () => {
      const rowPath = path.join(ROOT_DIR, "src/components/admin/categories/CategoryRow.tsx");
      const rowContent = fs.readFileSync(rowPath, "utf-8");
      assert.ok(rowContent.includes("<Layers"), "CategoryRow must render Layers fallback icon when image is absent");

      const cardPath = path.join(ROOT_DIR, "src/components/admin/categories/CategoryCard.tsx");
      const cardContent = fs.readFileSync(cardPath, "utf-8");
      assert.ok(cardContent.includes("<Layers"), "CategoryCard must render Layers fallback icon when image is absent");
    });
  });

  // =========================================================================
  // REQUIREMENT 26: UNIQUE BRANDS AND CATEGORIES + DESCENDING LIST ORDER
  // =========================================================================
  describe("Requirement 26: Unique Brands & Categories + Descending List Order", () => {
    it("BrandController enforces trimmed case-insensitive uniqueness and descending order default", () => {
      const controllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/BrandController.php");
      const content = fs.readFileSync(controllerPath, "utf-8");

      assert.ok(content.includes("LOWER(TRIM(name)) = ?"), "Must enforce trimmed case-insensitive brand check");
      assert.ok(content.includes("orderBy('created_at', 'desc')->orderBy('id', 'desc')"), "Must default to descending order for admin");
    });

    it("CategoryController enforces trimmed case-insensitive hierarchy-scoped uniqueness and descending order default", () => {
      const controllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/CategoryController.php");
      const content = fs.readFileSync(controllerPath, "utf-8");

      assert.ok(content.includes("LOWER(TRIM(name)) = ?"), "Must enforce trimmed case-insensitive category check");
      assert.ok(content.includes("orderBy('created_at', 'desc')->orderBy('id', 'desc')"), "Must default to descending order for admin");
    });

    it("Database migration reconciles existing duplicate brands safely and creates unique functional indexes", () => {
      const migrationPath = path.join(ROOT_DIR, "backend/database/migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php");
      assert.ok(fs.existsSync(migrationPath), "Migration file must exist");

      const content = fs.readFileSync(migrationPath, "utf-8");
      assert.ok(content.includes("brands_lower_trim_name_unique"), "Must create unique functional index on brands");
      assert.ok(content.includes("categories_parent_lower_trim_name_unique"), "Must create unique functional index on categories");
      assert.ok(content.includes("Archived Duplicate"), "Must safely preserve existing duplicate records without silent data loss");
    });
  });

  // =========================================================================
  // REQUIREMENT 27: PRODUCT SORTING BY DATE
  // =========================================================================
  describe("Requirement 27: Product Sorting by Date", () => {
    it("ProductController supports newest and oldest in storefront and admin query switches", () => {
      const controllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/ProductController.php");
      const content = fs.readFileSync(controllerPath, "utf-8");

      assert.ok(content.includes("case 'oldest':"), "Must support oldest case in switch");
      assert.ok(content.includes("case 'newest':"), "Must support newest case in switch");
      assert.ok(content.includes("orderBy('created_at', 'asc')->orderBy('id', 'asc')"), "Oldest must order by created_at ASC, id ASC");
      assert.ok(content.includes("orderBy('created_at', 'desc')->orderBy('id', 'desc')"), "Newest must order by created_at DESC, id DESC");
    });

    it("ProductQueryRequest whitelists newest and oldest", () => {
      const requestPath = path.join(ROOT_DIR, "backend/app/Http/Requests/Catalog/ProductQueryRequest.php");
      const content = fs.readFileSync(requestPath, "utf-8");

      assert.ok(content.includes("newest,oldest"), "Must whitelist newest and oldest in validation rule");
    });

    it("Storefront SORT_OPTIONS includes Oldest First", () => {
      const searchPath = path.join(ROOT_DIR, "src/app/search/page.tsx");
      const content = fs.readFileSync(searchPath, "utf-8");

      assert.ok(content.includes('{ value: "oldest",     label: "Oldest First" }'), "SORT_OPTIONS must include Oldest First");
    });

    it("Admin ProductSearchFilters includes date sorting options", () => {
      const filtersPath = path.join(ROOT_DIR, "src/components/admin/products/ProductSearchFilters.tsx");
      const content = fs.readFileSync(filtersPath, "utf-8");

      assert.ok(content.includes("DATE_SORTS"), "ProductSearchFilters must define DATE_SORTS");
      assert.ok(content.includes('{ value: "newest", label: "Newest First" }'), "DATE_SORTS must include Newest First");
      assert.ok(content.includes('{ value: "oldest", label: "Oldest First" }'), "DATE_SORTS must include Oldest First");
    });
  });

  // =========================================================================
  // REQUIREMENT 29: CENTRALIZED MARKETING SECTION FOR SEO & CONTROLS
  // =========================================================================
  describe("Requirement 29: Centralized Marketing Section for SEO & Controls", () => {
    it("AdminSidebar includes Marketing & SEO navigation item", () => {
      const sidebarPath = path.join(ROOT_DIR, "src/components/admin/layout/AdminSidebar.tsx");
      const content = fs.readFileSync(sidebarPath, "utf-8");

      assert.ok(content.includes('label: "Marketing & SEO"'), "AdminSidebar must contain Marketing & SEO nav item");
      assert.ok(
        content.includes('adminRoute("/marketing")') || content.includes('href: "/efg27/marketing"'),
        "Nav item must point to marketing route"
      );
    });

    it("Admin Marketing page provides Overview, Global SEO settings, and Sitemap inspection", () => {
      const pagePath = path.join(ROOT_DIR, "src/app/efg27/marketing/page.tsx");
      assert.ok(fs.existsSync(pagePath), "/efg27/marketing/page.tsx must exist");

      const content = fs.readFileSync(pagePath, "utf-8");
      assert.ok(content.includes("MarketingOverviewData"), "Page must consume overview data");
      assert.ok(content.includes("Global SEO"), "Page must contain SEO tab");
      assert.ok(content.includes("Sitemap"), "Page must contain Sitemap tab");
      assert.ok(content.includes("marketingService.updateSeoSettings"), "Page must save SEO settings");
    });

    it("Backend MarketingController and routes are configured under /admin/marketing with granular RBAC", () => {
      const controllerPath = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/Admin/MarketingController.php");
      assert.ok(fs.existsSync(controllerPath), "MarketingController.php must exist");

      const content = fs.readFileSync(controllerPath, "utf-8");
      assert.ok(content.includes("public function overview"), "Must implement overview method");
      assert.ok(content.includes("public function getSeoSettings"), "Must implement getSeoSettings method");
      assert.ok(content.includes("public function updateSeoSettings"), "Must implement updateSeoSettings method");
      assert.ok(content.includes("marketing.view"), "Must check marketing.view permission");
      assert.ok(content.includes("marketing.manage"), "Must check marketing.manage permission");
      assert.ok(!content.includes("isAdmin()"), "Must NOT use broad isAdmin() bypasses in MarketingController");

      const routesPath = path.join(ROOT_DIR, "backend/routes/api.php");
      const routesContent = fs.readFileSync(routesPath, "utf-8");
      assert.ok(routesContent.includes("Route::prefix('marketing')"), "Routes must define /admin/marketing prefix");
      assert.ok(routesContent.includes("permission:marketing.view"), "Routes must enforce marketing.view");
      assert.ok(routesContent.includes("permission:marketing.manage"), "Routes must enforce marketing.manage");
    });

    it("Frontend AdminSidebar and Marketing page strictly use marketing permissions without fallbacks", () => {
      const sidebarPath = path.join(ROOT_DIR, "src/components/admin/layout/AdminSidebar.tsx");
      const sidebarContent = fs.readFileSync(sidebarPath, "utf-8");
      assert.ok(sidebarContent.includes('label: "Marketing & SEO"'), "AdminSidebar must contain Marketing & SEO nav item");
      assert.ok(sidebarContent.includes("permission: ADMIN_PERMISSIONS.MARKETING_VIEW"), "AdminSidebar must require MARKETING_VIEW");
      
      const marketingBlock = sidebarContent.slice(
        sidebarContent.indexOf('label: "Marketing & SEO"'),
        sidebarContent.indexOf('label: "Coupons"')
      );
      assert.ok(!marketingBlock.includes("fallbackPermission"), "Marketing nav item must not have fallbackPermission");

      const pagePath = path.join(ROOT_DIR, "src/app/efg27/marketing/page.tsx");
      const pageContent = fs.readFileSync(pagePath, "utf-8");
      assert.ok(pageContent.includes("permission={ADMIN_PERMISSIONS.MARKETING_VIEW}"), "Marketing page gate must require MARKETING_VIEW");
      assert.ok(pageContent.includes("permission={ADMIN_PERMISSIONS.MARKETING_MANAGE}"), "Marketing save action must require MARKETING_MANAGE");
    });

    it("SEO Migration down() safely preserves pre-existing settings via tracking key", () => {
      const migrationPath = path.join(ROOT_DIR, "backend/database/migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php");
      const migrationContent = fs.readFileSync(migrationPath, "utf-8");
      assert.ok(migrationContent.includes("_migration_2026_11_14_000001_created_keys"), "Migration must track created keys");
      assert.ok(migrationContent.includes("original_value") || migrationContent.includes("where('key', $settingKey)"), "Rollback must inspect original value to preserve admin changes");
    });

    it("Dynamic production certification script supports configurable URL, commit and release flags", () => {
      const scriptPath = path.join(ROOT_DIR, "scripts/certify-product-storefront-marketing-production-live.mjs");
      const scriptContent = fs.readFileSync(scriptPath, "utf-8");
      assert.ok(scriptContent.includes("--commit") || scriptContent.includes("EXPECTED_COMMIT_SHA"), "Script must support dynamic commit");
      assert.ok(scriptContent.includes("--url") || scriptContent.includes("BASE_URL"), "Script must support dynamic base URL");
      assert.ok(scriptContent.includes("--release-id") || scriptContent.includes("EXPECTED_RELEASE_ID"), "Script must support dynamic release ID");
    });
  });
});
