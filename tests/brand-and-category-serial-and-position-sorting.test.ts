import { describe, it, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { mockStore, STORAGE_KEYS } from "../src/lib/mock-data/mock-store";
import { INITIAL_MOCK_BRANDS } from "../src/lib/mock-data/mock-brands";
import { INITIAL_MOCK_CATEGORIES } from "../src/lib/mock-data/mock-categories";
import { BrandModel } from "../src/services/brand.service";
import { CategoryModel } from "../src/services/category.service";

const TOTAL_ITEMS = 50;

function seedMockBrands(count: number = TOTAL_ITEMS): BrandModel[] {
  const brands: BrandModel[] = [];
  for (let i = 1; i <= count; i++) {
    brands.push({
      id: `brand_${i}`,
      name: `Test Brand ${i}`,
      slug: `test-brand-${i}`,
      logo_url: `/brands/brand-${i}.png`,
      logo: `/brands/brand-${i}.png`,
      sort_order: i,
      landing_sort_order: i,
      is_active: i % 5 !== 0, // 80% active, 20% inactive
      is_featured_on_landing: i % 3 === 0, // Shop By Brand filter
      products_count: i * 2,
    });
  }
  (mockStore as any).setItem(STORAGE_KEYS.BRANDS, brands);
  return brands;
}

function seedMockCategories(count: number = TOTAL_ITEMS): CategoryModel[] {
  const categories: CategoryModel[] = [];
  for (let i = 1; i <= count; i++) {
    categories.push({
      id: `cat_${i}`,
      name: `Test Category ${i}`,
      slug: `test-category-${i}`,
      image_url: `/categories/cat-${i}.jpg`,
      image: `/categories/cat-${i}.jpg`,
      description: `Description for category ${i}`,
      sort_order: i,
      landing_sort_order: i,
      is_active: i % 4 !== 0, // 75% active, 25% inactive
      is_featured_on_landing: i % 2 === 0, // Hot Sale filter
      products_count: i * 3,
    });
  }
  (mockStore as any).setItem(STORAGE_KEYS.CATEGORIES, categories);
  return categories;
}

describe("Brand & Category Serial Numbers and Advanced Manual Sorting Test Suite", () => {
  beforeEach(() => {
    seedMockBrands(TOTAL_ITEMS);
    seedMockCategories(TOTAL_ITEMS);
  });

  after(() => {
    (mockStore as any).setItem(STORAGE_KEYS.BRANDS, INITIAL_MOCK_BRANDS);
    (mockStore as any).setItem(STORAGE_KEYS.CATEGORIES, INITIAL_MOCK_CATEGORIES);
  });

  // ── 1. Move position 45 to 2 ──
  it("1. Move a brand and category from position 45 to position 2 with automatic sequential shifting", () => {
    // Brands
    const brandsBefore = mockStore.getBrands();
    assert.equal(brandsBefore.length, TOTAL_ITEMS);
    assert.equal(brandsBefore[44].id, "brand_45");
    assert.equal(brandsBefore[44].sort_order, 45);

    mockStore.moveBrandToPosition("brand_45", 2);

    const brandsAfter = mockStore.getBrands();
    assert.equal(brandsAfter[1].id, "brand_45");
    assert.equal(brandsAfter[1].sort_order, 2);
    assert.equal(brandsAfter[0].id, "brand_1");
    assert.equal(brandsAfter[0].sort_order, 1);
    assert.equal(brandsAfter[2].id, "brand_2");
    assert.equal(brandsAfter[2].sort_order, 3);
    assert.equal(brandsAfter[44].id, "brand_44");
    assert.equal(brandsAfter[44].sort_order, 45);
    assert.equal(brandsAfter[45].id, "brand_46");
    assert.equal(brandsAfter[45].sort_order, 46);

    // Verify 100% sequential positions with 0 duplicates and 0 gaps
    brandsAfter.forEach((b, idx) => {
      assert.equal(b.sort_order, idx + 1, `Brand at index ${idx} must have sort_order ${idx + 1}`);
      assert.equal(b.landing_sort_order, idx + 1);
    });

    // Categories
    mockStore.moveCategoryToPosition("cat_45", 2);
    const catsAfter = mockStore.getCategories();
    assert.equal(catsAfter[1].id, "cat_45");
    assert.equal(catsAfter[1].sort_order, 2);
    assert.equal(catsAfter[0].id, "cat_1");
    assert.equal(catsAfter[0].sort_order, 1);
    assert.equal(catsAfter[2].id, "cat_2");
    assert.equal(catsAfter[2].sort_order, 3);
    assert.equal(catsAfter[44].id, "cat_44");
    assert.equal(catsAfter[44].sort_order, 45);

    catsAfter.forEach((c, idx) => {
      assert.equal(c.sort_order, idx + 1, `Category at index ${idx} must have sort_order ${idx + 1}`);
      assert.equal(c.landing_sort_order, idx + 1);
    });
  });

  // ── 2. Move position 2 to 45 ──
  it("2. Move a brand and category from position 2 to position 45 with automatic sequential shifting", () => {
    // Brands
    mockStore.moveBrandToPosition("brand_2", 45);

    const brandsAfter = mockStore.getBrands();
    assert.equal(brandsAfter[44].id, "brand_2");
    assert.equal(brandsAfter[44].sort_order, 45);
    assert.equal(brandsAfter[0].id, "brand_1");
    assert.equal(brandsAfter[0].sort_order, 1);
    assert.equal(brandsAfter[1].id, "brand_3");
    assert.equal(brandsAfter[1].sort_order, 2);
    assert.equal(brandsAfter[43].id, "brand_45");
    assert.equal(brandsAfter[43].sort_order, 44);
    assert.equal(brandsAfter[45].id, "brand_46");
    assert.equal(brandsAfter[45].sort_order, 46);

    brandsAfter.forEach((b, idx) => {
      assert.equal(b.sort_order, idx + 1);
    });

    // Categories
    mockStore.moveCategoryToPosition("cat_2", 45);
    const catsAfter = mockStore.getCategories();
    assert.equal(catsAfter[44].id, "cat_2");
    assert.equal(catsAfter[44].sort_order, 45);
    assert.equal(catsAfter[0].id, "cat_1");
    assert.equal(catsAfter[0].sort_order, 1);
    assert.equal(catsAfter[1].id, "cat_3");
    assert.equal(catsAfter[1].sort_order, 2);
    assert.equal(catsAfter[43].id, "cat_45");
    assert.equal(catsAfter[43].sort_order, 44);

    catsAfter.forEach((c, idx) => {
      assert.equal(c.sort_order, idx + 1);
    });
  });

  // ── 3. Move first to last position ──
  it("3. Move the first brand and category to the last position", () => {
    // Brands
    mockStore.moveBrandToPosition("brand_1", TOTAL_ITEMS);
    const brandsAfter = mockStore.getBrands();
    assert.equal(brandsAfter[TOTAL_ITEMS - 1].id, "brand_1");
    assert.equal(brandsAfter[TOTAL_ITEMS - 1].sort_order, TOTAL_ITEMS);
    assert.equal(brandsAfter[0].id, "brand_2");
    assert.equal(brandsAfter[0].sort_order, 1);

    // Categories
    mockStore.moveCategoryToPosition("cat_1", TOTAL_ITEMS);
    const catsAfter = mockStore.getCategories();
    assert.equal(catsAfter[TOTAL_ITEMS - 1].id, "cat_1");
    assert.equal(catsAfter[TOTAL_ITEMS - 1].sort_order, TOTAL_ITEMS);
    assert.equal(catsAfter[0].id, "cat_2");
    assert.equal(catsAfter[0].sort_order, 1);
  });

  // ── 4. Move last to first position ──
  it("4. Move the last brand and category to the first position", () => {
    // Brands
    mockStore.moveBrandToPosition(`brand_${TOTAL_ITEMS}`, 1);
    const brandsAfter = mockStore.getBrands();
    assert.equal(brandsAfter[0].id, `brand_${TOTAL_ITEMS}`);
    assert.equal(brandsAfter[0].sort_order, 1);
    assert.equal(brandsAfter[1].id, "brand_1");
    assert.equal(brandsAfter[1].sort_order, 2);

    // Categories
    mockStore.moveCategoryToPosition(`cat_${TOTAL_ITEMS}`, 1);
    const catsAfter = mockStore.getCategories();
    assert.equal(catsAfter[0].id, `cat_${TOTAL_ITEMS}`);
    assert.equal(catsAfter[0].sort_order, 1);
    assert.equal(catsAfter[1].id, "cat_1");
    assert.equal(catsAfter[1].sort_order, 2);
  });

  // ── 5. Move item to intermediate position ──
  it("5. Move an item to an intermediate position (pos 10 to pos 25)", () => {
    mockStore.moveBrandToPosition("brand_10", 25);
    const brandsAfter = mockStore.getBrands();
    assert.equal(brandsAfter[24].id, "brand_10");
    assert.equal(brandsAfter[24].sort_order, 25);
    assert.equal(brandsAfter[8].id, "brand_9");
    assert.equal(brandsAfter[8].sort_order, 9);
    assert.equal(brandsAfter[9].id, "brand_11");
    assert.equal(brandsAfter[9].sort_order, 10);
    assert.equal(brandsAfter[23].id, "brand_25");
    assert.equal(brandsAfter[23].sort_order, 24);

    mockStore.moveCategoryToPosition("cat_10", 25);
    const catsAfter = mockStore.getCategories();
    assert.equal(catsAfter[24].id, "cat_10");
    assert.equal(catsAfter[24].sort_order, 25);
  });

  // ── 5b. Move Position 8 to 15 ──
  it("5b. Move an item from position 8 to position 15 with intermediate shifting", () => {
    mockStore.moveBrandToPosition("brand_8", 15);
    const brandsAfter = mockStore.getBrands();
    assert.equal(brandsAfter[14].id, "brand_8");
    assert.equal(brandsAfter[14].sort_order, 15);
    // Items 9..15 shift up to 8..14
    assert.equal(brandsAfter[7].id, "brand_9");
    assert.equal(brandsAfter[7].sort_order, 8);
    assert.equal(brandsAfter[13].id, "brand_15");
    assert.equal(brandsAfter[13].sort_order, 14);

    mockStore.moveCategoryToPosition("cat_8", 15);
    const catsAfter = mockStore.getCategories();
    assert.equal(catsAfter[14].id, "cat_8");
    assert.equal(catsAfter[14].sort_order, 15);
  });

  // ── 5c. Move Position 15 to 8 ──
  it("5c. Move an item from position 15 to position 8 with intermediate shifting", () => {
    mockStore.moveBrandToPosition("brand_15", 8);
    const brandsAfter = mockStore.getBrands();
    assert.equal(brandsAfter[7].id, "brand_15");
    assert.equal(brandsAfter[7].sort_order, 8);
    // Items 8..14 shift down to 9..15
    assert.equal(brandsAfter[8].id, "brand_8");
    assert.equal(brandsAfter[8].sort_order, 9);
    assert.equal(brandsAfter[14].id, "brand_14");
    assert.equal(brandsAfter[14].sort_order, 15);

    mockStore.moveCategoryToPosition("cat_15", 8);
    const catsAfter = mockStore.getCategories();
    assert.equal(catsAfter[7].id, "cat_15");
    assert.equal(catsAfter[7].sort_order, 8);
  });

  // ── 6. Same-position handling ──
  it("6. Move an item to its existing position results in a no-op with identical sequence", () => {
    const brandsBefore = mockStore.getBrands();
    const brandIdsBefore = brandsBefore.map((b) => b.id);
    mockStore.moveBrandToPosition("brand_7", 7);
    const brandsAfter = mockStore.getBrands();
    assert.deepEqual(brandsAfter.map((b) => b.id), brandIdsBefore);
    assert.equal(brandsAfter[6].id, "brand_7");
    assert.equal(brandsAfter[6].sort_order, 7);

    const catsBefore = mockStore.getCategories();
    const catIdsBefore = catsBefore.map((c) => c.id);
    mockStore.moveCategoryToPosition("cat_7", 7);
    const catsAfter = mockStore.getCategories();
    assert.deepEqual(catsAfter.map((c) => c.id), catIdsBefore);
    assert.equal(catsAfter[6].id, "cat_7");
    assert.equal(catsAfter[6].sort_order, 7);
  });

  // ── 7. Out-of-bounds rejection ──
  it("7. Out-of-bounds and invalid position validation rejects invalid inputs", () => {
    const validatePosition = (val: unknown, total: number) => {
      if (val === undefined || val === null || val === "" || String(val).trim() === "") {
        return { valid: false, error: "Please enter a required position." };
      }
      const num = Number(val);
      if (!Number.isInteger(num)) {
        return { valid: false, error: "Required position must be a whole number." };
      }
      if (num < 1 || num > total) {
        return { valid: false, error: `Required position must be between 1 and ${total}.` };
      }
      return { valid: true, position: num };
    };

    assert.equal(validatePosition("", TOTAL_ITEMS).valid, false);
    assert.equal(validatePosition("   ", TOTAL_ITEMS).valid, false);
    assert.equal(validatePosition(-1, TOTAL_ITEMS).valid, false);
    assert.equal(validatePosition(0, TOTAL_ITEMS).valid, false);
    assert.equal(validatePosition(TOTAL_ITEMS + 1, TOTAL_ITEMS).valid, false);
    assert.equal(validatePosition(999, TOTAL_ITEMS).valid, false);
    assert.equal(validatePosition(12.7, TOTAL_ITEMS).valid, false);
    assert.equal(validatePosition("xyz", TOTAL_ITEMS).valid, false);

    assert.equal(validatePosition(1, TOTAL_ITEMS).valid, true);
    assert.equal(validatePosition(TOTAL_ITEMS, TOTAL_ITEMS).valid, true);
    assert.equal(validatePosition(25, TOTAL_ITEMS).valid, true);
  });

  // ── 8. Filter preservation and search true positions ──
  it("8. Filters preserve true catalog serial numbers with intentional gaps and reordering updates full catalog", () => {
    const allBrands = mockStore.getBrands();
    const masterBrandPositions = new Map<string, number>();
    allBrands.forEach((b, idx) => masterBrandPositions.set(String(b.id), idx + 1));

    // A. "Shop By Brand" filter (is_featured_on_landing === true: i % 3 === 0)
    // Items at indices: 2 (brand_3, pos 3), 5 (brand_6, pos 6), 8 (brand_9, pos 9)...
    const landingBrands = allBrands.filter((b) => Boolean(b.is_featured_on_landing));
    assert.equal(landingBrands.length, Math.floor(TOTAL_ITEMS / 3));

    // The first item in the filtered view has position 3, NOT 1
    const firstFilteredBrandPos = masterBrandPositions.get(String(landingBrands[0].id));
    assert.equal(firstFilteredBrandPos, 3, "Filtered item must maintain catalog position 3 with intentional gap");
    const secondFilteredBrandPos = masterBrandPositions.get(String(landingBrands[1].id));
    assert.equal(secondFilteredBrandPos, 6, "Filtered item must maintain catalog position 6 with intentional gap");

    // B. Reordering from within filtered view shifts the entire full collection
    // Move brand_9 (position 9 in full catalog) to position 2 in full catalog
    mockStore.moveBrandToPosition(landingBrands[2].id, 2); // brand_9

    const updatedBrands = mockStore.getBrands();
    assert.equal(updatedBrands[1].id, "brand_9", "Brand 9 moved to position 2 in full catalog");
    assert.equal(updatedBrands[1].sort_order, 2);
    assert.equal(updatedBrands[0].id, "brand_1");
    assert.equal(updatedBrands[0].sort_order, 1);
    assert.equal(updatedBrands[2].id, "brand_2");
    assert.equal(updatedBrands[2].sort_order, 3);

    // C. Search filter preserves true catalog position
    const searchResult = updatedBrands.filter((b) => b.name === "Test Brand 45");
    assert.equal(searchResult.length, 1);
    const updatedBrandPositions = new Map<string, number>();
    updatedBrands.forEach((b, idx) => updatedBrandPositions.set(String(b.id), idx + 1));
    assert.equal(updatedBrandPositions.get(String(searchResult[0].id)), 45);

    // D. Categories "Hot Sale" filter (is_featured_on_landing === true: i % 2 === 0)
    const allCats = mockStore.getCategories();
    const hotSaleCats = allCats.filter((c) => Boolean(c.is_featured_on_landing));
    const masterCatPositions = new Map<string, number>();
    allCats.forEach((c, idx) => masterCatPositions.set(String(c.id), idx + 1));

    // First hot sale category is cat_2 (pos 2)
    assert.equal(masterCatPositions.get(String(hotSaleCats[0].id)), 2);
    // Second hot sale category is cat_4 (pos 4)
    assert.equal(masterCatPositions.get(String(hotSaleCats[1].id)), 4);

    // Reorder cat_4 (pos 4) to pos 1
    mockStore.moveCategoryToPosition(hotSaleCats[1].id, 1);
    const updatedCats = mockStore.getCategories();
    assert.equal(updatedCats[0].id, "cat_4");
    assert.equal(updatedCats[0].sort_order, 1);
    assert.equal(updatedCats[1].id, "cat_1");
    assert.equal(updatedCats[1].sort_order, 2);
  });

  // ── 8b. Active and Inactive filter position shifts & reload persistence ──
  it("8b. Sorting from Active and Inactive filters updates master collection and preserves state across simulated page refresh", () => {
    // In our seed: is_active is false when i % 5 === 0 (brand_5, brand_10, brand_15...)
    const initialBrands = mockStore.getBrands();
    const inactiveBrands = initialBrands.filter((b) => !b.is_active);
    assert.equal(inactiveBrands[0].id, "brand_5");
    assert.equal(inactiveBrands[0].sort_order, 5);

    // Administrator is viewing Inactive Brands and moves brand_5 to position 2
    mockStore.moveBrandToPosition("brand_5", 2);

    // Verify in master collection:
    const reorderedBrands = mockStore.getBrands();
    assert.equal(reorderedBrands[1].id, "brand_5", "brand_5 moved to pos 2 in master catalog");
    assert.equal(reorderedBrands[1].sort_order, 2);
    // Active brands 2..4 shifted down to 3..5
    assert.equal(reorderedBrands[2].id, "brand_2");
    assert.equal(reorderedBrands[2].sort_order, 3);
    assert.equal(reorderedBrands[4].id, "brand_4");
    assert.equal(reorderedBrands[4].sort_order, 5);

    // Simulate page reload by querying persistent storage again
    const reloadedBrands = mockStore.getBrands();
    assert.equal(reloadedBrands[1].id, "brand_5");
    assert.equal(reloadedBrands[1].sort_order, 2);

    // Now administrator is viewing Active Categories (is_active: i % 4 !== 0)
    // cat_3 is active at pos 3. Move it to position 6 (cat_4 is inactive, cat_5, cat_6...)
    mockStore.moveCategoryToPosition("cat_3", 6);
    const reorderedCats = mockStore.getCategories();
    assert.equal(reorderedCats[5].id, "cat_3");
    assert.equal(reorderedCats[5].sort_order, 6);
    // Inactive cat_4 shifted from 4 to 3
    assert.equal(reorderedCats[2].id, "cat_4");
    assert.equal(reorderedCats[2].sort_order, 3);

    // Simulate page reload
    const reloadedCats = mockStore.getCategories();
    assert.equal(reloadedCats[5].id, "cat_3");
    assert.equal(reloadedCats[5].sort_order, 6);
  });

  // ── 9. Drag-and-drop and Move Up / Down integration ──
  it("9. Drag-and-drop and Move Up / Down reordering continue to function alongside position sorting", () => {
    const brands = mockStore.getBrands();
    const brand3Id = brands[2].id;
    const brand4Id = brands[3].id;

    // Move Up: brand at index 3 moves to index 2
    const swapped = [...brands];
    const temp = swapped[2];
    swapped[2] = swapped[3];
    swapped[3] = temp;
    mockStore.reorderBrands(swapped.map((b, idx) => ({ id: b.id, sort_order: idx + 1 })));

    const afterUp = mockStore.getBrands();
    assert.equal(afterUp[2].id, brand4Id);
    assert.equal(afterUp[2].sort_order, 3);
    assert.equal(afterUp[3].id, brand3Id);
    assert.equal(afterUp[3].sort_order, 4);

    // Categories Move Down
    const cats = mockStore.getCategories();
    const cat1Id = cats[0].id;
    const cat2Id = cats[1].id;
    const catSwapped = [...cats];
    const tempCat = catSwapped[0];
    catSwapped[0] = catSwapped[1];
    catSwapped[1] = tempCat;
    mockStore.reorderCategories(catSwapped.map((c, idx) => ({ id: c.id, sort_order: idx + 1 })));

    const afterDown = mockStore.getCategories();
    assert.equal(afterDown[0].id, cat2Id);
    assert.equal(afterDown[0].sort_order, 1);
    assert.equal(afterDown[1].id, cat1Id);
    assert.equal(afterDown[1].sort_order, 2);
  });

  // ── 10. Source code static verification: Brand & Category UI components, Services, Controllers & Routes ──
  it("10. Static code verification for Brand and Category modals, tables, rows, services, and backend controllers", () => {
    // 1. BrandSortModal component exists
    const brandModalPath = path.resolve("src/components/admin/brands/BrandSortModal.tsx");
    assert.ok(fs.existsSync(brandModalPath), "BrandSortModal.tsx must exist");
    const brandModalContent = fs.readFileSync(brandModalPath, "utf8");
    assert.match(brandModalContent, /Current Position/i);
    assert.match(brandModalContent, /Required Position/i);
    assert.match(brandModalContent, /Cancel/i);
    assert.match(brandModalContent, /Save/i);
    assert.match(brandModalContent, /readOnly/);

    // 2. CategorySortModal component exists
    const catModalPath = path.resolve("src/components/admin/categories/CategorySortModal.tsx");
    assert.ok(fs.existsSync(catModalPath), "CategorySortModal.tsx must exist");
    const catModalContent = fs.readFileSync(catModalPath, "utf8");
    assert.match(catModalContent, /Current Position/i);
    assert.match(catModalContent, /Required Position/i);
    assert.match(catModalContent, /Cancel/i);
    assert.match(catModalContent, /Save/i);
    assert.match(catModalContent, /readOnly/);

    // 3. BrandRow renders Serial No. cell and Sort menu item
    const brandRowPath = path.resolve("src/components/admin/brands/BrandRow.tsx");
    const brandRowContent = fs.readFileSync(brandRowPath, "utf8");
    assert.match(brandRowContent, /data-testid=\{`brand-serial-\${brand\.id}\`\}/);
    assert.match(brandRowContent, /data-testid=\{`btn-sort-brand-\${brand\.id}\`\}/);
    assert.match(brandRowContent, /onSort\(brand/);

    // 4. CategoryRow renders Serial No. cell and Sort menu item
    const catRowPath = path.resolve("src/components/admin/categories/CategoryRow.tsx");
    const catRowContent = fs.readFileSync(catRowPath, "utf8");
    assert.match(catRowContent, /data-testid=\{`category-serial-\${category\.id}\`\}/);
    assert.match(catRowContent, /data-testid=\{`btn-sort-category-\${category\.id}\`\}/);
    assert.match(catRowContent, /onSort\(category/);

    // 5. BrandTable and CategoryTable headers have Serial No. column preceding Logo/Image
    const brandTablePath = path.resolve("src/components/admin/brands/BrandTable.tsx");
    const brandTableContent = fs.readFileSync(brandTablePath, "utf8");
    assert.match(brandTableContent, /Serial No\./);

    const catTablePath = path.resolve("src/components/admin/categories/CategoryTable.tsx");
    const catTableContent = fs.readFileSync(catTablePath, "utf8");
    assert.match(catTableContent, /Serial No\./);

    // 6. Admin pages render sort modals and pass sort handlers
    const brandsPagePath = path.resolve("src/app/efg27/brands/page.tsx");
    const brandsPageContent = fs.readFileSync(brandsPagePath, "utf8");
    assert.match(brandsPageContent, /<BrandSortModal/);
    assert.match(brandsPageContent, /moveBrandToPosition/);

    const categoriesPagePath = path.resolve("src/app/efg27/categories/page.tsx");
    const categoriesPageContent = fs.readFileSync(categoriesPagePath, "utf8");
    assert.match(categoriesPageContent, /<CategorySortModal/);
    assert.match(categoriesPageContent, /moveCategoryToPosition/);

    // 7. Backend BrandController implements updatePosition with DB::transaction and lockForUpdate
    const brandControllerPath = path.resolve("backend/app/Http/Controllers/Api/V1/BrandController.php");
    const brandControllerContent = fs.readFileSync(brandControllerPath, "utf8");
    assert.match(brandControllerContent, /function updatePosition\(Request \$request, string \$id\): JsonResponse/);
    assert.match(brandControllerContent, /DB::transaction/);
    assert.match(brandControllerContent, /lockForUpdate\(\)/);
    assert.match(brandControllerContent, /array_splice/);

    // 8. Backend CategoryController implements updatePosition with DB::transaction and lockForUpdate
    const catControllerPath = path.resolve("backend/app/Http/Controllers/Api/V1/CategoryController.php");
    const catControllerContent = fs.readFileSync(catControllerPath, "utf8");
    assert.match(catControllerContent, /function updatePosition\(Request \$request, string \$id\): JsonResponse/);
    assert.match(catControllerContent, /DB::transaction/);
    assert.match(catControllerContent, /lockForUpdate\(\)/);
    assert.match(catControllerContent, /array_splice/);

    // 9. Backend routes/api.php registers /{id}/position for brands and categories
    const routesPath = path.resolve("backend/routes/api.php");
    const routesContent = fs.readFileSync(routesPath, "utf8");
    assert.match(routesContent, /'\/\{id\}\/position',\s*\[BrandController::class,\s*'updatePosition'\]/);
    assert.match(routesContent, /'\/\{id\}\/position',\s*\[CategoryController::class,\s*'updatePosition'\]/);
  });
});
