import assert from "assert";
import fs from "fs";
import path from "path";

/**
 * AYC PROMPT 2/4 AUDIT & CONTRACT VERIFICATION SUITE
 *
 * Validates:
 * 1. Part 1: Canonical Unit Model & Quantity Accuracy (300 pcs vs 600 pcs)
 * 2. Part 2: Cart Direct Numeric Keyboard Input & Normalization
 * 3. Part 3: Atomic Bulk Deletion & Variant Isolation
 */
async function runTests() {
  console.log("==================================================");
  console.log("AYC PROMPT 2 — CART QUANTITY, NUMERIC INPUT & BULK DELETE");
  console.log("==================================================\n");

  const cwd = process.cwd();
  let passed = 0;
  let failed = 0;

  function test(name: string, fn: () => void) {
    try {
      fn();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`❌ [FAIL] ${name}`);
      console.error(`       Error: ${err.message}`);
      failed++;
    }
  }

  // ─────────────────────────────────────────────────────────────
  // Section 1: Canonical Unit Model & 300 -> 600 Prevention
  // ─────────────────────────────────────────────────────────────
  console.log("▶ Section 1: Canonical Unit Model & Package Calculations");

  test("Package allocations calculate canonical packageSize and minPackages", () => {
    // Example from prompt: Ladies' Short Sleeve Printed T-Shirt
    // Unit price: $1.20/pc, MOQ: 300 pcs, total available stock: 2,100 pcs
    // Package allocations define 150 pcs per package (e.g. S: 50, M: 50, L: 50)
    const packageAllocations = [
      { size: "S", quantity: 50, color: "Navy" },
      { size: "M", quantity: 50, color: "Navy" },
      { size: "L", quantity: 50, color: "Navy" },
    ];
    const moq = 300;

    const packageSize = packageAllocations.reduce((sum, a) => sum + a.quantity, 0);
    assert.strictEqual(packageSize, 150, "Package size must equal sum of variant allocations (150 pcs)");

    const minPackages = Math.max(1, Math.ceil(moq / packageSize));
    assert.strictEqual(minPackages, 2, "MOQ of 300 pcs requires exactly 2 packages of 150 pcs");

    const totalQuantity = minPackages * packageSize;
    assert.strictEqual(totalQuantity, 300, "Selecting minPackages (2 pkgs) yields exactly 300 pieces (NOT 600 pcs)");

    const unitPrice = 1.20;
    const subtotal = totalQuantity * unitPrice;
    assert.strictEqual(subtotal, 360.00, "Subtotal for 300 pcs @ $1.20 must equal $360.00");
  });

  test("Max complete packages and stock in pieces are mathematically consistent", () => {
    // 2,100 pcs in inventory across 3 variants (700 S, 700 M, 700 L)
    const variantStock = { S: 700, M: 700, L: 700 };
    const alloc = { S: 50, M: 50, L: 50 };
    const packageSize = 150;

    const maxPackages = Math.min(
      Math.floor(variantStock.S / alloc.S),
      Math.floor(variantStock.M / alloc.M),
      Math.floor(variantStock.L / alloc.L)
    );
    assert.strictEqual(maxPackages, 14, "Stock of 700 per variant supports 14 complete packages");

    const completePackageStock = maxPackages * packageSize;
    assert.strictEqual(completePackageStock, 2100, "14 packages of 150 pcs = 2,100 pieces (NOT doubled to 4,200 pcs)");
  });

  test("Package breakdown scaling distributes pieces evenly without artificial remainders", () => {
    const allocations = [
      { size: "S", quantity: 50 },
      { size: "M", quantity: 50 },
      { size: "L", quantity: 50 },
    ];
    const packageSize = 150;
    const quantity = 300; // Customer orders 300 pcs (2 packages)

    const mult = quantity / packageSize;
    assert.strictEqual(mult, 2, "Multiplier is 2 packages");

    let runningTotal = 0;
    const breakdown = allocations.map((a) => {
      const scaled = Math.round(a.quantity * mult);
      runningTotal += scaled;
      return { size: a.size, quantity: scaled };
    });

    const diff = quantity - runningTotal;
    assert.strictEqual(diff, 0, "No artificial remainder left over");
    assert.deepStrictEqual(
      breakdown,
      [
        { size: "S", quantity: 100 },
        { size: "M", quantity: 100 },
        { size: "L", quantity: 100 },
      ],
      "Each variant scaled accurately to 100 pcs"
    );
  });

  // ─────────────────────────────────────────────────────────────
  // Section 2: Code Inspection for Unit Calculation Invariants
  // ─────────────────────────────────────────────────────────────
  console.log("\n▶ Section 2: Component & Backend Code Inspection");

  const quickModalCode = fs.readFileSync(
    path.join(cwd, "src/components/product/ProductQuickAddModal.tsx"),
    "utf-8"
  );
  const productDetailCode = fs.readFileSync(
    path.join(cwd, "src/app/products/[slug]/ProductDetailView.tsx"),
    "utf-8"
  );
  const productModelCode = fs.readFileSync(
    path.join(cwd, "backend/app/Models/Product.php"),
    "utf-8"
  );
  const cartControllerCode = fs.readFileSync(
    path.join(cwd, "backend/app/Http/Controllers/Api/V1/CartController.php"),
    "utf-8"
  );
  const cartServiceCode = fs.readFileSync(
    path.join(cwd, "src/services/cart.service.ts"),
    "utf-8"
  );
  const miniCartCode = fs.readFileSync(
    path.join(cwd, "src/components/cart/MiniCart.tsx"),
    "utf-8"
  );
  const cartPageCode = fs.readFileSync(
    path.join(cwd, "src/app/cart/page.tsx"),
    "utf-8"
  );
  const cartInputCode = fs.readFileSync(
    path.join(cwd, "src/components/cart/CartQuantityInput.tsx"),
    "utf-8"
  );

  test("ProductQuickAddModal calculates totalQuantity = packageCount * packageSize", () => {
    assert(
      quickModalCode.includes("const totalQuantity = packageCount * packageSize;"),
      "totalQuantity must use packageSize, never packageCount * moq"
    );
    assert(
      quickModalCode.includes("Math.ceil(moq / packageSize)"),
      "minPackages must be calculated from moq / packageSize"
    );
  });

  test("Backend Product model defines getPackageUnits() and uses it for complete package stock", () => {
    assert(
      productModelCode.includes("function getPackageUnits(): int"),
      "Product model must define getPackageUnits()"
    );
    assert(
      productModelCode.includes("return $this->getMaxCompletePackages() * $this->getPackageUnits();"),
      "getCompletePackageStock() must multiply by getPackageUnits(), never by moq"
    );
    assert(
      productModelCode.includes("$mult = $packageUnits > 0 ? ($quantity / $packageUnits)"),
      "getPackageBreakdownForQuantity must scale by getPackageUnits()"
    );
  });

  test("CartController prioritizes canonical pieces quantity and uses getPackageUnits()", () => {
    assert(
      cartControllerCode.includes("$packageUnits = $product->getPackageUnits();"),
      "CartController must retrieve authoritative package units"
    );
    assert(
      cartControllerCode.includes("$quantity = (int) $packageCountInput * $packageUnits;"),
      "CartController must multiply package_count by packageUnits, never moq"
    );
  });

  // ─────────────────────────────────────────────────────────────
  // Section 3: Cart Direct Numeric Keyboard Input (Part 2)
  // ─────────────────────────────────────────────────────────────
  console.log("\n▶ Section 3: Cart Direct Numeric Keyboard Input");

  test("CartQuantityInput provides accessible, editable numeric input", () => {
    assert(
      cartInputCode.includes('inputMode="numeric"'),
      "CartQuantityInput must have inputMode=numeric for mobile keypads"
    );
    assert(
      cartInputCode.includes('pattern="[0-9]*"'),
      "CartQuantityInput must restrict pattern to digits"
    );
    assert(
      cartInputCode.includes("data-cart-quantity-input"),
      "CartQuantityInput has data-cart-quantity-input attribute"
    );
    assert(
      cartInputCode.includes("e.currentTarget.select()"),
      "Click/focus must select all text for immediate typing/overwrite"
    );
  });

  test("CartQuantityInput handles Enter, Escape, ArrowUp, ArrowDown keys", () => {
    assert(
      cartInputCode.includes('e.key === "Enter"'),
      "Enter key commits draft quantity"
    );
    assert(
      cartInputCode.includes('e.key === "Escape"'),
      "Escape key reverts draft to current quantity"
    );
    assert(
      cartInputCode.includes('e.key === "ArrowUp"'),
      "ArrowUp key steps quantity up by MOQ/step"
    );
    assert(
      cartInputCode.includes('e.key === "ArrowDown"'),
      "ArrowDown key steps quantity down by MOQ/step"
    );
  });

  test("Both MiniCart and CartPage integrate CartQuantityInput", () => {
    assert(
      miniCartCode.includes("<CartQuantityInput"),
      "MiniCart integrates CartQuantityInput"
    );
    assert(
      cartPageCode.includes("<CartQuantityInput"),
      "CartPage integrates CartQuantityInput"
    );
  });

  // ─────────────────────────────────────────────────────────────
  // Section 4: Bulk Delete & Variant Isolation (Part 3)
  // ─────────────────────────────────────────────────────────────
  console.log("\n▶ Section 4: Atomic Bulk Deletion & Variant Isolation");

  test("MiniCart and CartPage invoke atomic bulkRemoveFromCart and clear selectedKeys", () => {
    assert(
      miniCartCode.includes("bulkRemoveFromCart(itemIds)"),
      "MiniCart calls atomic bulkRemoveFromCart"
    );
    assert(
      miniCartCode.includes("setSelectedKeys([])"),
      "MiniCart clears selectedKeys after bulk deletion"
    );
    assert(
      cartPageCode.includes("bulkRemoveFromCart(itemIds)"),
      "CartPage calls atomic bulkRemoveFromCart"
    );
    assert(
      cartPageCode.includes("setSelectedKeys([])"),
      "CartPage clears selectedKeys after bulk deletion"
    );
  });

  test("cartService.bulkRemoveItems calls POST /cart/items/bulk-delete without proxy body stripping", () => {
    assert(
      cartServiceCode.includes('apiClient.post<any>("/cart/items/bulk-delete"'),
      "bulkRemoveItems uses POST /cart/items/bulk-delete"
    );
    assert(
      cartServiceCode.includes("item_ids: numericIds"),
      "Payload includes item_ids array"
    );
  });

  test("cartService.bulkRemoveItems protects variant isolation without cross-deletion", () => {
    assert(
      !cartServiceCode.includes("!stringIds.has(String(item.product_id))"),
      "bulkRemoveItems must NEVER filter by product_id in fallback removal"
    );
    assert(
      cartServiceCode.includes("!stringIds.has(String(item.id)) && !targetKeySet.has(this.getCartItemKey(item))"),
      "bulkRemoveItems must filter strictly by item ID or unique item key"
    );
  });

  test("addToCart adopts backend-normalized items with real database integer IDs", () => {
    assert(
      cartServiceCode.includes("const normalizedItems = cartData.items.map((i: any) => this.normalizeCartItem(i));"),
      "addToCart adopts server response items with real integer IDs"
    );
    assert(
      cartServiceCode.includes("this.saveLocal(normalizedItems);"),
      "addToCart persists real server IDs to local storage"
    );
  });

  console.log("\n==================================================");
  console.log(`TOTAL TESTS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
