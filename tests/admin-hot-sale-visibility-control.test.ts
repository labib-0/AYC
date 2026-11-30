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
console.log("HOT SALE VISIBILITY CONTROL AUDIT TESTS");
console.log("==================================================");

const adminCategoriesPath = path.resolve(__dirname, "../src/app/efg27/categories/page.tsx");
const adminCategoriesSrc = fs.readFileSync(adminCategoriesPath, "utf-8");

const adminHomepagePath = path.resolve(__dirname, "../src/app/efg27/homepage/page.tsx");
const adminHomepageSrc = fs.readFileSync(adminHomepagePath, "utf-8");

const hotSaleCardPath = path.resolve(__dirname, "../src/components/admin/homepage/HomepageHotSaleVisibilityCard.tsx");
const hotSaleCardSrc = fs.readFileSync(hotSaleCardPath, "utf-8");

const hotSaleProductsPath = path.resolve(__dirname, "../src/components/home/HotSaleProducts.tsx");
const hotSaleProductsSrc = fs.readFileSync(hotSaleProductsPath, "utf-8");

const homepageServicePath = path.resolve(__dirname, "../src/services/homepage.service.ts");
const homepageServiceSrc = fs.readFileSync(homepageServicePath, "utf-8");

const backendControllerPath = path.resolve(__dirname, "../backend/app/Http/Controllers/Api/V1/Admin/HomepageManagementController.php");
const backendControllerSrc = fs.readFileSync(backendControllerPath, "utf-8");

const publicControllerPath = path.resolve(__dirname, "../backend/app/Http/Controllers/Api/V1/HomepageController.php");
const publicControllerSrc = fs.readFileSync(publicControllerPath, "utf-8");

const systemSettingPath = path.resolve(__dirname, "../backend/app/Models/SystemSetting.php");
const systemSettingSrc = fs.readFileSync(systemSettingPath, "utf-8");

// ▶ Suite 1: Clean Separation — No Hot Sale Controls in Categories Management
console.log("\n▶ Suite 1: Clean Separation — No Hot Sale Controls in Categories Management");

test("Admin Categories page does NOT contain Hot Sale section visibility toggle", () => {
  expect(adminCategoriesSrc).notToContain("Homepage Hot Sale Promotional Section");
  expect(adminCategoriesSrc).notToContain('id="btn-hot-sale-visible-on"');
  expect(adminCategoriesSrc).notToContain('id="btn-hot-sale-visible-off"');
});

test("Admin Categories page does NOT contain HOT_SALE category filter button", () => {
  expect(adminCategoriesSrc).notToContain("HOT_SALE");
  expect(adminCategoriesSrc).notToContain("hotSaleCount");
});

// ▶ Suite 2: Dedicated Hot Sale Visibility Card on Homepage Management
console.log("\n▶ Suite 2: Dedicated Hot Sale Visibility Card on Homepage Management");

test("Admin Homepage page imports and displays HomepageHotSaleVisibilityCard", () => {
  expect(adminHomepageSrc).toContain("HomepageHotSaleVisibilityCard");
  expect(adminHomepageSrc).toContain("initialVisible={hotSaleVisible}");
  expect(adminHomepageSrc).toContain("onVisibilityChange={setHotSaleVisible}");
});

test("HomepageHotSaleVisibilityCard has HOT SALE title and segmented ON / OFF buttons", () => {
  expect(hotSaleCardSrc).toContain("HOT SALE");
  expect(hotSaleCardSrc).toContain('id="btn-hot-sale-on"');
  expect(hotSaleCardSrc).toContain('id="btn-hot-sale-off"');
  expect(hotSaleCardSrc).toContain("ON");
  expect(hotSaleCardSrc).toContain("OFF");
});

test("HomepageHotSaleVisibilityCard wires to homepageService.updateHotSaleVisibility", () => {
  expect(hotSaleCardSrc).toContain("await homepageService.updateHotSaleVisibility(targetState)");
});

// ▶ Suite 3: Default State & Backend Persistence
console.log("\n▶ Suite 3: Default State & Backend Persistence");

test("SystemSetting defaults hot_sale_visible to true", () => {
  expect(systemSettingSrc).toContain("public static function isHotSaleVisible(): bool");
  expect(systemSettingSrc).toContain("return (bool) static::get('hot_sale_visible', true);");
});

test("Storefront Homepage API returns hot_sale_visible boolean", () => {
  expect(publicControllerSrc).toContain("'hot_sale_visible' => SystemSetting::isHotSaleVisible()");
});

test("Admin Homepage API returns hot_sale_visible boolean", () => {
  expect(backendControllerSrc).toContain("'hot_sale_visible' => SystemSetting::isHotSaleVisible()");
});

test("Admin controller has updateHotSaleVisibility and updateSettings methods", () => {
  expect(backendControllerSrc).toContain("public function updateHotSaleVisibility(Request $request): JsonResponse");
  expect(backendControllerSrc).toContain("SystemSetting::set('hot_sale_visible', $visible, 'boolean', 'homepage');");
  expect(backendControllerSrc).toContain("CatalogCacheService::invalidateAll();");
});

// ▶ Suite 4: Customer Storefront Hot Sale Behavior
console.log("\n▶ Suite 4: Customer Storefront Hot Sale Behavior");

test("Storefront HotSaleProducts component accepts initialVisible and tracks state", () => {
  expect(hotSaleProductsSrc).toContain("initialVisible?: boolean");
  expect(hotSaleProductsSrc).toContain("const [visible, setVisible] = useState<boolean>(initialVisible);");
});

test("Storefront HotSaleProducts returns null when visible is false (no empty container or blank space)", () => {
  expect(hotSaleProductsSrc).toContain("if (!visible || (!loading && products.length === 0)) {");
  expect(hotSaleProductsSrc).toContain("return null;");
});

test("Storefront HotSaleProducts skips API request when visible is false", () => {
  expect(hotSaleProductsSrc).toContain("if (!visible) {");
  expect(hotSaleProductsSrc).toContain("setLoading(false);");
});

// ▶ Suite 5: Isolation & Non-Interference
console.log("\n▶ Suite 5: Isolation & Non-Interference");

test("Shop by Brand remains unchanged and has no visibility control", () => {
  expect(adminHomepageSrc).notToContain("Brand Visibility");
  expect(adminHomepageSrc).notToContain("Shop by Brand Visibility");
});

test("Certificate / BrandTrust remains unchanged and has no visibility control", () => {
  expect(adminHomepageSrc).notToContain("Certificate Visibility");
  expect(adminHomepageSrc).notToContain("Brand Trust Visibility");
});

test("No generic 'Homepage Visibility' section/tab is reintroduced", () => {
  expect(adminHomepageSrc).notToContain("Homepage Visibility");
  expect(adminHomepageSrc).notToContain("HOMEPAGE VISIBILITY");
});

console.log("\n==================================================");
console.log("ALL HOT SALE VISIBILITY TESTS PASSED SUCCESSFULLY!");
console.log("==================================================");
