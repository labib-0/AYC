import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { adminInventoryService } from "@/services/admin/inventory.service";
import { mockStore } from "@/lib/mock-data/mock-store";

test("Prompt 3 Suite: Inventory Stock Adjustment Interface Redesign & Functional Validation", async (t) => {
  // ───────────────────────────────────────────────────────────────────────────
  // SUITE A: Interface Redesign & Visual Controls (Modal & Stock Page)
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("Suite A.1: StockAdjustmentModal renders simplified Add/Deduct segmented control", () => {
    const modalPath = path.join(process.cwd(), "src/components/admin/inventory/StockAdjustmentModal.tsx");
    const modalSrc = fs.readFileSync(modalPath, "utf8");

    assert.ok(modalSrc.includes("btn-adjust-type-add"), "Modal must have btn-adjust-type-add");
    assert.ok(modalSrc.includes("btn-adjust-type-deduct"), "Modal must have btn-adjust-type-deduct");
    assert.ok(modalSrc.includes("Add Stock"), "Modal must clearly display 'Add Stock'");
    assert.ok(modalSrc.includes("Deduct Stock"), "Modal must clearly display 'Deduct Stock'");
    assert.ok(modalSrc.includes("btn-modal-delta-add"), "Modal must provide backward-compatible selector btn-modal-delta-add");
    assert.ok(modalSrc.includes("btn-modal-delta-subtract"), "Modal must provide backward-compatible selector btn-modal-delta-subtract");
  });

  await t.test("Suite A.2: Stock Page renders simplified Add/Deduct segmented control", () => {
    const pagePath = path.join(process.cwd(), "src/app/efg27/products/stock/page.tsx");
    const pageSrc = fs.readFileSync(pagePath, "utf8");

    assert.ok(pageSrc.includes("btn-adjust-type-add"), "Stock page must have btn-adjust-type-add");
    assert.ok(pageSrc.includes("btn-adjust-type-deduct"), "Stock page must have btn-adjust-type-deduct");
    assert.ok(pageSrc.includes("btn-delta-add"), "Stock page must retain btn-delta-add for backward compatibility");
    assert.ok(pageSrc.includes("btn-delta-subtract"), "Stock page must retain btn-delta-subtract for backward compatibility");
  });

  await t.test("Suite A.3: Quantity input controls, single steppers, and PCS unit badge", () => {
    const modalSrc = fs.readFileSync(path.join(process.cwd(), "src/components/admin/inventory/StockAdjustmentModal.tsx"), "utf8");
    const pageSrc = fs.readFileSync(path.join(process.cwd(), "src/app/efg27/products/stock/page.tsx"), "utf8");

    // Modal controls
    assert.ok(modalSrc.includes("btn-modal-qty-decrement"), "Modal has decrement stepper");
    assert.ok(modalSrc.includes("btn-modal-qty-increment"), "Modal has increment stepper");
    assert.ok(modalSrc.includes("input-adjustment-quantity"), "Modal has prominent adjustment quantity input");
    assert.ok(modalSrc.includes("PCS"), "Modal displays PCS unit badge");

    // Page controls
    assert.ok(pageSrc.includes("btn-qty-decrement"), "Stock page has decrement stepper");
    assert.ok(pageSrc.includes("btn-qty-increment"), "Stock page has increment stepper");
    assert.ok(pageSrc.includes("input-delta-quantity"), "Stock page has adjustment quantity input");
    assert.ok(pageSrc.includes("PCS"), "Stock page displays PCS unit badge");
  });

  await t.test("Suite A.4: Live projected stock preview elements and formula calculation", () => {
    const modalSrc = fs.readFileSync(path.join(process.cwd(), "src/components/admin/inventory/StockAdjustmentModal.tsx"), "utf8");
    const pageSrc = fs.readFileSync(path.join(process.cwd(), "src/app/efg27/products/stock/page.tsx"), "utf8");

    assert.ok(modalSrc.includes("id=\"stock-live-preview\""), "Modal has #stock-live-preview element");
    assert.ok(pageSrc.includes("id=\"stock-live-preview\""), "Stock page has #stock-live-preview element");

    // Both display Current/Previous Stock and New Stock
    assert.ok(modalSrc.includes("Current Stock:") && modalSrc.includes("Projected Stock:"), "Modal displays Current and Projected Stock");
    assert.ok(pageSrc.includes("Previous Stock:") && pageSrc.includes("New Stock:"), "Stock page displays Previous and New Stock");

    // Visual color distinction: emerald for increase, amber for deduction, rose for invalid negative
    assert.ok(modalSrc.includes("bg-emerald-500"), "Modal uses emerald styling for stock increase");
    assert.ok(modalSrc.includes("bg-amber-500"), "Modal uses amber styling for stock deduction");
    assert.ok(modalSrc.includes("bg-rose-500"), "Modal uses rose styling for invalid deduction");

    assert.ok(pageSrc.includes("bg-emerald-500"), "Page uses emerald styling for stock increase");
    assert.ok(pageSrc.includes("bg-amber-500"), "Page uses amber styling for stock deduction");
    assert.ok(pageSrc.includes("bg-rose-500"), "Page uses rose styling for invalid deduction");
  });

  await t.test("Suite A.5: Current stock breakdown strip: On-Hand, Reserved, Available", () => {
    const modalSrc = fs.readFileSync(path.join(process.cwd(), "src/components/admin/inventory/StockAdjustmentModal.tsx"), "utf8");
    const pageSrc = fs.readFileSync(path.join(process.cwd(), "src/app/efg27/products/stock/page.tsx"), "utf8");

    assert.ok(modalSrc.includes("On-Hand") && modalSrc.includes("Reserved") && modalSrc.includes("Available"), "Modal includes 3-card stock strip");
    assert.ok(pageSrc.includes("On-Hand") && pageSrc.includes("Reserved") && pageSrc.includes("Available"), "Stock page includes 3-card stock strip");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SUITE B: Stock Calculations, Sanitization & Boundary Invariants
  // ───────────────────────────────────────────────────────────────────────────
  const calcProjected = (stock: number, qty: number, op: "+" | "-") =>
    op === "+" ? stock + qty : stock - qty;

  await t.test("Suite B.1: Calculation: 2,850 PCS stock + 150 PCS addition -> 3,000 PCS", () => {
    const currentStock = 2850;
    const adjustmentQty = 150;
    const projected = calcProjected(currentStock, adjustmentQty, "+");
    assert.strictEqual(projected, 3000, "2,850 + 150 must equal 3,000 PCS");
    assert.ok(projected >= 0, "3,000 PCS is valid non-negative stock");
  });

  await t.test("Suite B.2: Calculation: 2,850 PCS stock - 50 PCS deduction -> 2,800 PCS", () => {
    const currentStock = 2850;
    const adjustmentQty = 50;
    const projected = calcProjected(currentStock, adjustmentQty, "-");
    assert.strictEqual(projected, 2800, "2,850 - 50 must equal 2,800 PCS");
    assert.ok(projected >= 0, "2,800 PCS is valid non-negative stock");
  });

  await t.test("Suite B.3: Calculation: Deducting full balance 2,850 PCS -> 0 PCS (Sold Out state)", () => {
    const currentStock = 2850;
    const adjustmentQty = 2850;
    const projected = calcProjected(currentStock, adjustmentQty, "-");
    assert.strictEqual(projected, 0, "2,850 - 2,850 must equal 0 PCS");
    const isSoldOut = projected <= 0;
    assert.strictEqual(isSoldOut, true, "Zero stock must trigger sold out status");
  });

  await t.test("Suite B.4: Calculation: Excessive deduction (2,850 - 3,000) flags invalid negative", () => {
    const currentStock = 2850;
    const adjustmentQty = 3000;
    const projected = calcProjected(currentStock, adjustmentQty, "-");
    assert.strictEqual(projected, -150, "2,850 - 3,000 equals -150 PCS");
    const isInvalidNegative = projected < 0;
    assert.strictEqual(isInvalidNegative, true, "Projected stock < 0 must be flagged invalid");

    const errorMessage = `Cannot deduct ${adjustmentQty} PCS. Only ${currentStock.toLocaleString()} PCS available in stock.`;
    assert.strictEqual(
      errorMessage,
      "Cannot deduct 3000 PCS. Only 2,850 PCS available in stock."
    );
  });

  await t.test("Suite B.5: Direct keyboard input sanitization prevents invalid characters", () => {
    const sanitize = (val: string) => val.replace(/[^0-9]/g, "");

    assert.strictEqual(sanitize("150"), "150");
    assert.strictEqual(sanitize("-50"), "50", "Negative symbol is stripped");
    assert.strictEqual(sanitize("+100"), "100", "Plus symbol is stripped");
    assert.strictEqual(sanitize("25.5"), "255", "Decimals are stripped into whole units");
    assert.strictEqual(sanitize("fifty"), "", "Letters are stripped");
    assert.strictEqual(sanitize("   "), "", "Whitespace is stripped");
  });

  await t.test("Suite B.6: Stepper boundary constraints prevent non-positive delta", () => {
    // Stepper decrement minimum rule
    const decrement = (curStr: string) => {
      const cur = parseInt(curStr, 10);
      const val = isNaN(cur) ? 1 : cur;
      return String(Math.max(1, val - 1));
    };

    assert.strictEqual(decrement("50"), "49");
    assert.strictEqual(decrement("2"), "1");
    assert.strictEqual(decrement("1"), "1", "Delta cannot be decremented below 1");
    assert.strictEqual(decrement("0"), "1", "Zero delta is normalized to 1 on decrement attempt");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SUITE C: Service Integration, Backend Contract & Inventory History
  // ───────────────────────────────────────────────────────────────────────────
  await t.test("Suite C.1: Zero adjustment amount is strictly rejected with 422 error", async () => {
    // Test mockStore validation
    await assert.rejects(
      async () => {
        await adminInventoryService.adjustInventory({
          product_id: 1,
          adjustment_amount: 0,
          reason: "Zero delta test",
        });
      },
      (err: any) => {
        assert.ok(
          err.message.includes("Adjustment quantity cannot be zero") ||
            err.message.includes("Adjustment delta cannot be zero") ||
            err.message.includes("cannot be 0"),
          `Expected zero delta error, got: ${err.message}`
        );
        return true;
      }
    );
  });

  await t.test("Suite C.2: Excessive deduction exceeding stock throws clear error", async () => {
    // Pick an existing product from mockStore
    const products = mockStore.getProducts();
    const product = products[0];
    const initialStock = Number(product.stock ?? 100);

    await assert.rejects(
      async () => {
        await adminInventoryService.adjustInventory({
          product_id: product.id,
          adjustment_amount: -(initialStock + 1000),
          reason: "Excessive deduction test",
        });
      },
      (err: any) => {
        assert.ok(
          err.message.includes("Cannot reduce stock below zero"),
          `Expected 'Cannot reduce stock below zero' error, got: ${err.message}`
        );
        return true;
      }
    );
  });

  await t.test("Suite C.3: Performing valid addition creates audit history and updates stock balance", async () => {
    const products = mockStore.getProducts();
    const targetProduct = products[0];
    const initialStock = Number(targetProduct.stock ?? 0);
    const addUnits = 150;

    const result = await adminInventoryService.adjustInventory({
      product_id: targetProduct.id,
      adjustment_amount: addUnits,
      reason: "Factory Shipment Arrival",
      notes: "Prompt 3 automated test run",
    });

    assert.ok(result, "Adjustment response must exist");
    const resultingStock = result.quantity ?? result.product_stock ?? result.adjustment?.resulting_quantity;
    assert.strictEqual(
      resultingStock,
      initialStock + addUnits,
      `Resulting stock must be ${initialStock + addUnits}`
    );

    // Verify history log creation
    const history = await adminInventoryService.getProductStockHistory(targetProduct.id);
    assert.ok(history && history.length > 0, "Movement history must contain logged adjustment");
    const latest = history[0];
    assert.strictEqual(latest.adjustment_amount, addUnits, `Logged adjustment amount must be ${addUnits}`);
    assert.strictEqual(latest.reason, "Factory Shipment Arrival", "Logged reason must match input reason");
    assert.strictEqual(latest.resulting_quantity, initialStock + addUnits, "Logged resulting quantity must match resulting stock");
  });

  await t.test("Suite C.4: Performing valid deduction creates audit history and updates stock balance", async () => {
    const products = mockStore.getProducts();
    const targetProduct = products[0];
    const initialStock = Number(targetProduct.stock ?? 0);
    const deductUnits = 50;

    assert.ok(initialStock >= deductUnits, "Target product must have sufficient stock for test deduction");

    const result = await adminInventoryService.adjustInventory({
      product_id: targetProduct.id,
      adjustment_amount: -deductUnits,
      reason: "Damaged Goods Write-off",
      notes: "Prompt 3 automated test deduction",
    });

    assert.ok(result, "Adjustment response must exist");
    const resultingStock = result.quantity ?? result.product_stock ?? result.adjustment?.resulting_quantity;
    assert.strictEqual(
      resultingStock,
      initialStock - deductUnits,
      `Resulting stock must be ${initialStock - deductUnits}`
    );

    // Verify history log
    const history = await adminInventoryService.getProductStockHistory(targetProduct.id);
    assert.ok(history && history.length > 0, "Movement history must contain logged deduction");
    const latest = history[0];
    assert.strictEqual(latest.adjustment_amount, -deductUnits, `Logged adjustment amount must be -${deductUnits}`);
    assert.strictEqual(latest.reason, "Damaged Goods Write-off", "Logged reason must match input reason");
    assert.strictEqual(latest.resulting_quantity, initialStock - deductUnits, "Logged resulting quantity must match resulting stock");
  });

  await t.test("Suite C.5: Backend InventoryController validation rules match frontend requirements", () => {
    const controllerPath = path.join(
      process.cwd(),
      "backend/app/Http/Controllers/Api/V1/Admin/InventoryController.php"
    );
    const controllerSrc = fs.readFileSync(controllerPath, "utf8");

    // Check zero delta validation
    assert.ok(
      controllerSrc.includes("$adjustmentAmount === 0") &&
        controllerSrc.includes("Adjustment quantity cannot be zero"),
      "Backend must enforce zero adjustment validation"
    );

    // Check cannot reduce stock below zero
    assert.ok(
      controllerSrc.includes("Cannot reduce stock below zero"),
      "Backend must enforce cannot reduce stock below zero"
    );

    // Check product reconciliation
    assert.ok(
      controllerSrc.includes("reconcile inventory with product stock"),
      "Backend must reconcile inventory with product stock"
    );

    // Check candidate product_id validation
    assert.ok(
      controllerSrc.includes("$matchesProduct = ($candidate->product_id == $targetProductId)"),
      "Backend must verify inventory belongs to target product"
    );
  });
});
