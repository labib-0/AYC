import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

describe("Backend PHP Syntax, Routing & Controller Architecture Test Suite", () => {
  const phpFilesToValidate = [
    "backend/app/Http/Controllers/Api/V1/BrandController.php",
    "backend/app/Http/Controllers/Api/V1/CategoryController.php",
    "backend/app/Http/Controllers/Api/V1/ProductController.php",
    "backend/routes/api.php",
    "backend/tests/Feature/Catalog/BrandAndCategoryPositionSortingTest.php",
  ];

  it("1. PHP syntax lexical and structural validation (balanced braces, tags, namespaces)", () => {
    for (const relPath of phpFilesToValidate) {
      const fullPath = path.resolve(relPath);
      assert.ok(fs.existsSync(fullPath), `File ${relPath} must exist`);
      const content = fs.readFileSync(fullPath, "utf8");

      // Begins with <?php
      assert.ok(content.startsWith("<?php"), `${relPath} must start with <?php`);

      // Balanced curly braces, parentheses, and square brackets
      let braceCount = 0;
      let parenCount = 0;
      let bracketCount = 0;

      // Tokenize ignoring comments and strings to ensure exact syntax balance
      let inString = false;
      let stringChar = "";
      let inSingleLineComment = false;
      let inMultiLineComment = false;

      for (let i = 0; i < content.length; i++) {
        const char = content[i];
        const nextChar = content[i + 1] || "";

        if (inSingleLineComment) {
          if (char === "\n") inSingleLineComment = false;
          continue;
        }

        if (inMultiLineComment) {
          if (char === "*" && nextChar === "/") {
            inMultiLineComment = false;
            i++;
          }
          continue;
        }

        if (inString) {
          if (char === "\\" && nextChar) {
            i++; // skip escaped char
            continue;
          }
          if (char === stringChar) {
            inString = false;
          }
          continue;
        }

        // Start of comment
        if (char === "/" && nextChar === "/") {
          inSingleLineComment = true;
          i++;
          continue;
        }
        if (char === "#") {
          inSingleLineComment = true;
          continue;
        }
        if (char === "/" && nextChar === "*") {
          inMultiLineComment = true;
          i++;
          continue;
        }

        // Start of string
        if (char === '"' || char === "'") {
          inString = true;
          stringChar = char;
          continue;
        }

        // Count delimiters
        if (char === "{") braceCount++;
        if (char === "}") braceCount--;
        if (char === "(") parenCount++;
        if (char === ")") parenCount--;
        if (char === "[") bracketCount++;
        if (char === "]") bracketCount--;
      }

      assert.equal(braceCount, 0, `${relPath} has unbalanced curly braces: diff ${braceCount}`);
      assert.equal(parenCount, 0, `${relPath} has unbalanced parentheses: diff ${parenCount}`);
      assert.equal(bracketCount, 0, `${relPath} has unbalanced square brackets: diff ${bracketCount}`);

      // Zero merge conflict markers
      assert.equal(/^[<>=]{7}/m.test(content), false, `${relPath} contains git conflict markers`);
    }
  });

  it("2. BrandController updatePosition implementation integrity", () => {
    const fullPath = path.resolve("backend/app/Http/Controllers/Api/V1/BrandController.php");
    const content = fs.readFileSync(fullPath, "utf8");

    // Method signature
    assert.match(content, /public function updatePosition\(Request \$request, string \$id\): JsonResponse/);

    // Permission enforcement
    assert.match(content, /\$this->authorization->can\(\$user, 'brand\.reorder'\)/);
    assert.match(content, /\$this->authorization->can\(\$user, 'brand\.edit'\)/);

    // Validation
    assert.match(content, /'position' => \['required', 'integer'\]/);

    // Transaction & locking
    assert.match(content, /DB::transaction/);
    assert.match(content, /lockForUpdate\(\)/);

    // Bounds checking
    assert.match(content, /\$targetPosition < 1 \|\| \$targetPosition > \$total/);

    // Same position no-op check
    assert.match(content, /\$currentPosition === \$targetPosition/);

    // Array splice reordering
    assert.match(content, /array_splice\(\$items, \$currentIndex, 1\)\[0\]/);
    assert.match(content, /array_splice\(\$items, \$targetPosition - 1, 0, \[\$movedItem\]\)/);

    // Dual sort_order and landing_sort_order update + HomepageFeaturedBrand sync
    assert.match(content, /'sort_order' => \$newPos/);
    assert.match(content, /'landing_sort_order' => \$newPos/);
    assert.match(content, /HomepageFeaturedBrand::where\('brand_id', \$brand->id\)->update\(\[/);

    // Cache invalidation
    assert.match(content, /\$this->invalidateBrandCache\(null, 'reorder'\)/);
  });

  it("3. CategoryController updatePosition implementation integrity", () => {
    const fullPath = path.resolve("backend/app/Http/Controllers/Api/V1/CategoryController.php");
    const content = fs.readFileSync(fullPath, "utf8");

    // Method signature
    assert.match(content, /public function updatePosition\(Request \$request, string \$id\): JsonResponse/);

    // Permission enforcement
    assert.match(content, /\$this->authorization->can\(\$user, 'category\.reorder'\)/);
    assert.match(content, /\$this->authorization->can\(\$user, 'category\.edit'\)/);

    // Validation
    assert.match(content, /'position' => \['required', 'integer'\]/);

    // Transaction & locking
    assert.match(content, /DB::transaction/);
    assert.match(content, /lockForUpdate\(\)/);

    // Bounds checking
    assert.match(content, /\$targetPosition < 1 \|\| \$targetPosition > \$total/);

    // Same position no-op check
    assert.match(content, /\$currentPosition === \$targetPosition/);

    // Array splice reordering
    assert.match(content, /array_splice\(\$items, \$currentIndex, 1\)\[0\]/);
    assert.match(content, /array_splice\(\$items, \$targetPosition - 1, 0, \[\$movedItem\]\)/);

    // Dual sort_order and landing_sort_order update + HomepageHotSaleCategory sync
    assert.match(content, /'sort_order' => \$newPos/);
    assert.match(content, /'landing_sort_order' => \$newPos/);
    assert.match(content, /HomepageHotSaleCategory::where\('category_id', \$category->id\)->update\(\[/);

    // Cache invalidation
    assert.match(content, /\$this->invalidateCategoryCache\(null, 'reorder'\)/);
  });

  it("4. API routes registration in backend/routes/api.php", () => {
    const fullPath = path.resolve("backend/routes/api.php");
    const content = fs.readFileSync(fullPath, "utf8");

    // Brands position routes
    assert.match(
      content,
      /Route::match\(\['put', 'post'\], '\/\{id\}\/position',\s*\[BrandController::class,\s*'updatePosition'\]\)\s*->middleware\('permission:brand\.edit'\);/
    );
    assert.match(
      content,
      /Route::match\(\['put', 'post'\], '\/\{id\}\/sort-position',\s*\[BrandController::class,\s*'updatePosition'\]\)\s*->middleware\('permission:brand\.edit'\);/
    );

    // Categories position routes
    assert.match(
      content,
      /Route::match\(\['put', 'post'\], '\/\{id\}\/position',\s*\[CategoryController::class,\s*'updatePosition'\]\)\s*->middleware\('permission:category\.edit'\);/
    );
    assert.match(
      content,
      /Route::match\(\['put', 'post'\], '\/\{id\}\/sort-position',\s*\[CategoryController::class,\s*'updatePosition'\]\)\s*->middleware\('permission:category\.edit'\);/
    );
  });

  it("5. GitHub Actions CI workflow integration and test suite inventory", () => {
    // 1. Verify CI step registration in deploy-production.yml
    const workflowPath = path.resolve(".github/workflows/deploy-production.yml");
    const workflowContent = fs.readFileSync(workflowPath, "utf8");

    assert.match(workflowContent, /- name: Run Brand & Category Position Sorting Backend Tests/);
    assert.match(
      workflowContent,
      /\.\/vendor\/bin\/phpunit tests\/Feature\/Catalog\/BrandAndCategoryPositionSortingTest\.php/
    );

    // 2. Verify all 16 required test methods exist in BrandAndCategoryPositionSortingTest.php
    const testFilePath = path.resolve(
      "backend/tests/Feature/Catalog/BrandAndCategoryPositionSortingTest.php"
    );
    const testFileContent = fs.readFileSync(testFilePath, "utf8");

    const expectedTests = [
      "test_move_brand_from_position_12_to_position_3",
      "test_move_brand_from_position_3_to_position_12",
      "test_move_first_brand_to_last_position",
      "test_move_last_brand_to_first_position",
      "test_move_brand_to_existing_position_is_noop",
      "test_invalid_brand_positions_rejected",
      "test_reordering_from_filtered_brand_view_shifts_full_catalog",
      "test_move_category_from_position_12_to_position_3",
      "test_move_category_from_position_3_to_position_12",
      "test_move_first_category_to_last_position",
      "test_move_last_category_to_first_position",
      "test_reordering_from_hot_sale_category_view_shifts_full_catalog",
      "test_move_category_to_existing_position_is_noop",
      "test_invalid_category_positions_rejected",
      "test_customer_cannot_update_brand_or_category_position",
      "test_unauthenticated_request_rejected",
    ];

    for (const testName of expectedTests) {
      assert.ok(
        testFileContent.includes(`function ${testName}`),
        `BrandAndCategoryPositionSortingTest must contain ${testName}`
      );
    }
  });
});
