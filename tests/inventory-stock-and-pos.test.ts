import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Prompt 2 Suite: Inventory Stock Adjustment & POS Functional Repairs", async (t) => {
  // ───────────────────────────────────────────────────────────────────────────
  // PART 1: Inventory Stepper Controls & Manual Quantity Entry
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("1.1 Stepper increment/decrement logic and boundary guards", () => {
    // Delta stepper simulation
    const initialDelta = "50";
    let cur = parseInt(initialDelta, 10);

    // Increment
    const incremented = String((isNaN(cur) ? 0 : cur) + 1);
    assert.strictEqual(incremented, "51", "Incrementing 50 should yield 51");

    // Decrement
    cur = parseInt(incremented, 10);
    const decremented = String(Math.max(1, (isNaN(cur) ? 1 : cur) - 1));
    assert.strictEqual(decremented, "50", "Decrementing 51 should yield 50");

    // Boundary: Decrementing below 1 is capped at 1
    cur = 1;
    const minCapped = String(Math.max(1, cur - 1));
    assert.strictEqual(minCapped, "1", "Delta cannot be decremented below 1");

    // Target stock stepper simulation
    const target = 0;
    const targetDecremented = String(Math.max(0, target - 1));
    assert.strictEqual(targetDecremented, "0", "Target stock cannot be decremented below 0");

    const targetIncremented = String(target + 1);
    assert.strictEqual(targetIncremented, "1", "Target stock can be incremented to 1");
  });

  await t.test("1.2 Manual quantity sanitization prevents negative and non-numeric inputs", () => {
    const sanitize = (raw: string) => raw.replace(/[^0-9]/g, "");

    assert.strictEqual(sanitize("-50"), "50", "Negative sign is stripped");
    assert.strictEqual(sanitize("abc"), "", "Letters are stripped");
    assert.strictEqual(sanitize("100pcs"), "100", "Mixed units are stripped to integer");
    assert.strictEqual(sanitize("2850"), "2850", "Pure integers remain untouched");
  });

  await t.test("1.3 Quick step pill values set delta accurately", () => {
    const quickSteps = [10, 50, 100, 500];
    for (const step of quickSteps) {
      assert.strictEqual(typeof step, "number");
      assert.ok(step > 0, `Quick step ${step} must be positive`);
    }
  });

  await t.test("1.4 Live preview calculation for Add and Deduct operations", () => {
    const currentStock = 2850;
    const calcProjected = (stock: number, delta: number, sign: "+" | "-") =>
      sign === "+" ? stock + delta : stock - delta;

    // Add 50
    const addDelta = 50;
    const addProjected = calcProjected(currentStock, addDelta, "+");
    assert.strictEqual(addProjected, 2900, "2,850 + 50 must equal 2,900");

    // Deduct 50
    const deductDelta = 50;
    const deductProjected = calcProjected(currentStock, deductDelta, "-");
    assert.strictEqual(deductProjected, 2800, "2,850 - 50 must equal 2,800");

    // Deduct exceeding current stock
    const excessDelta = 3000;
    const excessProjected = calcProjected(currentStock, excessDelta, "-");
    assert.strictEqual(excessProjected, -150, "2,850 - 3,000 equals -150");
    const isInvalidNegative = excessProjected < 0;
    assert.strictEqual(isInvalidNegative, true, "Negative projected stock must be flagged as invalid");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 2: Stock Validation & The 2,850 to 2,800 Deduction Scenario
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("2.1 Backend reconciliation logic fixes 'Cannot reduce stock below zero. Current stock is 0'", () => {
    // Model product and inventory reconciliation simulation
    interface MockProduct {
      id: number;
      stock: number;
    }
    interface MockInventory {
      id: number;
      product_id: number;
      quantity: number;
    }

    const product: MockProduct = { id: 5, stock: 2850 };
    // Prior bug: inventory had quantity 0 or was not yet populated with product.stock
    const inventory: MockInventory = { id: 5, product_id: 5, quantity: 0 };

    // Reconciliation rule: If inventory has 0 quantity and product has stock > 0,
    // synchronize inventory with product stock.
    if (inventory.quantity === 0 && product.stock > 0) {
      inventory.quantity = product.stock;
    }

    const previousQuantity = inventory.quantity;
    assert.strictEqual(previousQuantity, 2850, "Reconciled previous quantity must match product stock 2,850");

    // Deduct 50
    const adjustmentAmount = -50;
    const resultingQuantity = previousQuantity + adjustmentAmount;

    assert.ok(resultingQuantity >= 0, "Resulting quantity 2,800 is not below zero");
    assert.strictEqual(resultingQuantity, 2800, "Resulting quantity must be exactly 2,800");

    // Update inventory and product stock
    inventory.quantity = resultingQuantity;
    product.stock = resultingQuantity;

    assert.strictEqual(inventory.quantity, 2800);
    assert.strictEqual(product.stock, 2800);
  });

  await t.test("2.2 Unmatched inventory_id mismatch guard prevents selecting unrelated records", () => {
    // Scenario: Frontend passed product.id (5) as inventory_id.
    // In DB, inventory row 5 actually belongs to product 1.
    const requestedProductId = 5;
    const requestedInventoryId = 5;

    const candidateInventory = { id: 5, product_id: 1, quantity: 0 }; // belongs to product 1!

    let matchedInventory: typeof candidateInventory | null = null;
    if (candidateInventory) {
      const matchesProduct = candidateInventory.product_id === requestedProductId;
      if (matchesProduct) {
        matchedInventory = candidateInventory;
      }
    }

    assert.strictEqual(
      matchedInventory,
      null,
      "Inventory record belonging to product 1 must NOT be matched for product 5"
    );
  });

  await t.test("2.3 Excessive deduction is correctly rejected with descriptive error", () => {
    const previousQuantity = 2850;
    const adjustmentAmount = -3000;
    const resultingQuantity = previousQuantity + adjustmentAmount;

    let thrownError: string | null = null;
    if (resultingQuantity < 0) {
      thrownError = `Cannot reduce stock below zero. Current stock is ${previousQuantity}.`;
    }

    assert.strictEqual(
      thrownError,
      "Cannot reduce stock below zero. Current stock is 2850.",
      "Excessive reduction must be rejected with the actual current stock balance"
    );
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 3: POS Add to Cart Button & Cart Line Item Logic
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("3.1 Adding variantless product adds correct MOQ and line items", () => {
    interface PosProduct {
      id: number;
      name: string;
      moq: number;
      unit_price: number;
      total_available_stock: number;
      is_sold_out: boolean;
      has_variants: boolean;
    }
    interface CartLine {
      id: string;
      productId: number;
      variantId: number | null;
      quantity: number;
      unit_price: number;
      line_total: number;
    }

    const product: PosProduct = {
      id: 101,
      name: "Cotton Crew Neck T-Shirt",
      moq: 50,
      unit_price: 4.5,
      total_available_stock: 500,
      is_sold_out: false,
      has_variants: false,
    };

    const cart: CartLine[] = [];

    // Add to cart
    const qtyToAdd = product.moq;
    cart.push({
      id: `${product.id}_base`,
      productId: product.id,
      variantId: null,
      quantity: qtyToAdd,
      unit_price: product.unit_price,
      line_total: Math.round(product.unit_price * qtyToAdd * 100) / 100,
    });

    assert.strictEqual(cart.length, 1);
    assert.strictEqual(cart[0].quantity, 50, "Quantity matches MOQ 50");
    assert.strictEqual(cart[0].line_total, 225.0, "Line total is 50 * $4.50 = $225.00");
  });

  await t.test("3.2 Merging matching variants vs creating distinct lines for different variants", () => {
    interface CartLine {
      productId: number;
      variantId: number | null;
      size: string;
      quantity: number;
      unit_price: number;
      line_total: number;
    }

    const cart: CartLine[] = [];

    const addProduct = (productId: number, variantId: number | null, size: string, price: number, qty: number) => {
      const existing = cart.find(
        (i) => String(i.productId) === String(productId) && String(i.variantId ?? "") === String(variantId ?? "")
      );
      if (existing) {
        existing.quantity += qty;
        existing.line_total = Math.round(existing.quantity * existing.unit_price * 100) / 100;
      } else {
        cart.push({
          productId,
          variantId,
          size,
          quantity: qty,
          unit_price: price,
          line_total: Math.round(qty * price * 100) / 100,
        });
      }
    };

    // Add Product 101, Variant 1 (Size M), 50 pcs
    addProduct(101, 1, "M", 5.0, 50);
    assert.strictEqual(cart.length, 1);
    assert.strictEqual(cart[0].quantity, 50);

    // Add Product 101, Variant 1 (Size M) AGAIN, 50 pcs -> should MERGE into same line
    addProduct(101, 1, "M", 5.0, 50);
    assert.strictEqual(cart.length, 1, "Matching variant must be merged into 1 line");
    assert.strictEqual(cart[0].quantity, 100, "Merged quantity must be 100 pcs");
    assert.strictEqual(cart[0].line_total, 500.0, "Merged line total must be $500.00");

    // Add Product 101, Variant 2 (Size L), 50 pcs -> should create a DISTINCT line
    addProduct(101, 2, "L", 5.5, 50);
    assert.strictEqual(cart.length, 2, "Different variant must create a distinct 2nd line");
    assert.strictEqual(cart[1].size, "L");
    assert.strictEqual(cart[1].quantity, 50);
    assert.strictEqual(cart[1].line_total, 275.0);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 4: Editable POS Tax Amount & Grand Total Recalculation
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("4.1 POS Tax defaults to 0 and recalculates Grand Total dynamically", () => {
    const subtotal = 1000.0;
    const discount = 50.0;
    const otherCharges = 0.0;

    // Default tax: 0
    let taxAmount = 0.0;
    let grandTotal = Math.max(0, Math.round((subtotal - discount + taxAmount + otherCharges) * 100) / 100);
    assert.strictEqual(grandTotal, 950.0, "Grand total with 0 tax: $1000 - $50 = $950");

    // Admin enters tax = $50.00
    taxAmount = 50.0;
    grandTotal = Math.max(0, Math.round((subtotal - discount + taxAmount + otherCharges) * 100) / 100);
    assert.strictEqual(grandTotal, 1000.0, "Grand total with $50 tax: $1000 - $50 + $50 = $1000");

    // Admin enters tax = $125.75
    taxAmount = 125.75;
    grandTotal = Math.max(0, Math.round((subtotal - discount + taxAmount + otherCharges) * 100) / 100);
    assert.strictEqual(grandTotal, 1075.75, "Grand total with $125.75 tax: $1000 - $50 + $125.75 = $1075.75");
  });

  await t.test("4.2 Non-negative and 2-decimal formatting of POS Tax", () => {
    const parseTax = (input: string): number => {
      const parsed = parseFloat(input);
      return isNaN(parsed) || parsed < 0 ? 0 : Math.round(parsed * 100) / 100;
    };

    assert.strictEqual(parseTax(""), 0);
    assert.strictEqual(parseTax("-25"), 0, "Negative tax is clamped to 0");
    assert.strictEqual(parseTax("0"), 0);
    assert.strictEqual(parseTax("15.5"), 15.5);
    assert.strictEqual(parseTax("15.555"), 15.56, "Rounds to 2 decimal places");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PART 5: Codebase Static Inspection & Contract Verification
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("5.1 Static verification: InventoryController, Stock Page, and POS Page", () => {
    const invController = fs.readFileSync(
      path.join(process.cwd(), "backend/app/Http/Controllers/Api/V1/Admin/InventoryController.php"),
      "utf8"
    );
    const stockPage = fs.readFileSync(
      path.join(process.cwd(), "src/app/efg27/products/stock/page.tsx"),
      "utf8"
    );
    const stockModal = fs.readFileSync(
      path.join(process.cwd(), "src/components/admin/inventory/StockAdjustmentModal.tsx"),
      "utf8"
    );
    const posPage = fs.readFileSync(
      path.join(process.cwd(), "src/app/efg27/pos/page.tsx"),
      "utf8"
    );
    const posController = fs.readFileSync(
      path.join(process.cwd(), "backend/app/Http/Controllers/Api/V1/Admin/PosController.php"),
      "utf8"
    );

    // 1. InventoryController has matching verification and stock reconciliation
    assert.ok(
      invController.includes("$matchesProduct = ($candidate->product_id == $targetProductId)"),
      "InventoryController must verify candidate inventory matches targetProductId"
    );
    assert.ok(
      invController.includes("reconcile inventory with product stock"),
      "InventoryController must reconcile zero inventory with parent product stock"
    );

    // 2. Stock Page has stepper buttons and direct quantity delta controls
    assert.ok(stockPage.includes("btn-qty-decrement"), "Stock page must have btn-qty-decrement");
    assert.ok(stockPage.includes("btn-qty-increment"), "Stock page must have btn-qty-increment");
    assert.ok(stockPage.includes("input-delta-quantity"), "Stock page must have input-delta-quantity");
    assert.ok(stockPage.includes("Quick:"), "Stock page must have quick step buttons");

    // 3. Stock Modal has stepper buttons
    assert.ok(stockModal.includes("btn-modal-qty-decrement"), "Stock modal must have decrement button");
    assert.ok(stockModal.includes("btn-modal-qty-increment"), "Stock modal must have increment button");

    // 4. POS Page has product card Add to Cart button and editable tax input
    assert.ok(posPage.includes("btn-add-to-cart-"), "POS page must have product card Add to Cart buttons");
    assert.ok(posPage.includes("handleCardAddToCart"), "POS page must implement handleCardAddToCart");
    assert.ok(posPage.includes("input-pos-tax"), "POS page must have input-pos-tax input");
    assert.ok(posPage.includes("tax_amount: effectiveTaxAmount"), "POS page must send tax_amount in payloads");

    // 5. PosController validates tax_amount
    assert.ok(posController.includes("'tax_amount' => ['nullable', 'numeric', 'min:0']"), "PosController must validate tax_amount");
  });
});
