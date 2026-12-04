import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("QUANTITY STEPPER & EXACT STOCK BOUNDARY TEST SUITE", () => {
  // Scenario from prompt: Available stock = 2,200 pcs, MOQ = 500 pcs
  const availableStock = 2200;
  const moq = 500;
  const step = 500;

  // Implementation of the stepper increment logic matching ProductQuickAddModal & CartQuantityInput
  function computeNextIncrement(currentQty: number, maxStock: number, stepSize: number): { nextQty: number; isDisabled: boolean; adjustedNotice: boolean } {
    if (currentQty >= maxStock) {
      return { nextQty: currentQty, isDisabled: true, adjustedNotice: false };
    }
    const nextQty = Math.min(maxStock, currentQty + stepSize);
    const adjustedNotice = nextQty === maxStock && nextQty % stepSize !== 0;
    const isDisabled = nextQty >= maxStock;
    return { nextQty, isDisabled, adjustedNotice };
  }

  // Implementation of the stepper decrement logic
  function computeNextDecrement(currentQty: number, maxStock: number, minQty: number, stepSize: number): { prevQty: number; isDisabled: boolean } {
    if (currentQty <= minQty) {
      return { prevQty: currentQty, isDisabled: true };
    }
    let prevQty: number;
    if (currentQty === maxStock && currentQty % stepSize !== 0) {
      // Step down from non-multiple maximum stock to nearest lower step multiple
      prevQty = Math.max(minQty, Math.floor((currentQty - 1) / stepSize) * stepSize);
    } else {
      prevQty = Math.max(minQty, currentQty - stepSize);
    }
    const isDisabled = prevQty <= minQty;
    return { prevQty, isDisabled };
  }

  // Validation function matching ProductQuickAddModal & Cart
  function validateOrderQuantity(qty: number, maxStock: number, minQty: number, stepSize: number): string | null {
    if (qty < minQty) {
      return `Order quantity must be at least the minimum order quantity (${minQty} pcs).`;
    }
    if (qty > maxStock) {
      return `Order quantity exceeds maximum available stock (${maxStock} pcs).`;
    }
    // Exact available stock purchase is EXEMPT from step multiple requirement
    if (qty === maxStock) {
      return null;
    }
    if (qty % stepSize !== 0) {
      return `Order quantity must be an exact multiple of the package size (${stepSize} pcs).`;
    }
    return null;
  }

  it("1. Normal increment progression in MOQ increments from 500 pcs", () => {
    const current = 500;
    const step1 = computeNextIncrement(current, availableStock, step);
    assert.equal(step1.nextQty, 1000);
    assert.equal(step1.isDisabled, false);

    const step2 = computeNextIncrement(step1.nextQty, availableStock, step);
    assert.equal(step2.nextQty, 1500);
    assert.equal(step2.isDisabled, false);

    const step3 = computeNextIncrement(step2.nextQty, availableStock, step);
    assert.equal(step3.nextQty, 2000);
    assert.equal(step3.isDisabled, false);
  });

  it("2. Exact prompt requirement: 1,500 -> 2,000 -> 2,200 -> Disabled", () => {
    // Current quantity = 1,500
    const stepA = computeNextIncrement(1500, availableStock, step);
    assert.equal(stepA.nextQty, 2000, "1500 + 500 must equal 2000");
    assert.equal(stepA.isDisabled, false);
    assert.equal(stepA.adjustedNotice, false);

    // Current quantity = 2,000 -> next Plus click MUST advance to exact 2,200!
    const stepB = computeNextIncrement(stepA.nextQty, availableStock, step);
    assert.equal(stepB.nextQty, 2200, "2000 + 500 clamped to 2200 maximum stock");
    assert.equal(stepB.isDisabled, true, "Plus button must be disabled at 2200");
    assert.equal(stepB.adjustedNotice, true, "Notice must indicate adjustment to exact remaining stock");

    // At 2,200, further increment is impossible
    const stepC = computeNextIncrement(stepB.nextQty, availableStock, step);
    assert.equal(stepC.nextQty, 2200, "Cannot exceed 2200");
    assert.equal(stepC.isDisabled, true);
  });

  it("3. Stepping down from non-multiple max: 2,200 -> 2,000 -> 1,500 -> 1,000 -> 500 (Disabled)", () => {
    // Current quantity = 2,200
    const step1 = computeNextDecrement(2200, availableStock, moq, step);
    assert.equal(step1.prevQty, 2000, "2200 must step down to nearest lower MOQ multiple 2000");
    assert.equal(step1.isDisabled, false);

    const step2 = computeNextDecrement(step1.prevQty, availableStock, moq, step);
    assert.equal(step2.prevQty, 1500);
    assert.equal(step2.isDisabled, false);

    const step3 = computeNextDecrement(step2.prevQty, availableStock, moq, step);
    assert.equal(step3.prevQty, 1000);
    assert.equal(step3.isDisabled, false);

    const step4 = computeNextDecrement(step3.prevQty, availableStock, moq, step);
    assert.equal(step4.prevQty, 500);
    assert.equal(step4.isDisabled, true, "Minus button disabled at MOQ (500)");

    // At MOQ, further decrement is impossible
    const step5 = computeNextDecrement(step4.prevQty, availableStock, moq, step);
    assert.equal(step5.prevQty, 500);
    assert.equal(step5.isDisabled, true);
  });

  it("4. Validation permits purchasing exact remaining stock (2,200 pcs) despite not being multiple of 500", () => {
    const error2200 = validateOrderQuantity(2200, availableStock, moq, step);
    assert.equal(error2200, null, "2200 must be valid when availableStock is 2200");

    const error2000 = validateOrderQuantity(2000, availableStock, moq, step);
    assert.equal(error2000, null, "2000 must be valid");

    const error2100 = validateOrderQuantity(2100, availableStock, moq, step);
    assert.ok(error2100 !== null, "2100 is not a multiple of 500 and not max stock, must be rejected");

    const errorOverstock = validateOrderQuantity(2300, availableStock, moq, step);
    assert.ok(errorOverstock !== null, "2300 exceeds available stock, must be rejected");

    const errorBelowMoq = validateOrderQuantity(400, availableStock, moq, step);
    assert.ok(errorBelowMoq !== null, "400 is below MOQ, must be rejected");
  });

  describe("5. Cart Item In-Place Editing Without Double Deduction", () => {
    // Physical inventory = 2,200 pcs
    const physicalStock = 2200;

    // Cart contains 1 item for this product with quantity = 2,000
    const cartLines = [
      { id: "cart-item-1", productId: "prod-1", quantity: 2000 },
    ];

    it("Editing existing line does NOT subtract its own quantity from sellable stock", () => {
      const lineBeingEdited = cartLines[0];
      // otherLinesQty is the sum of OTHER cart lines excluding this item
      const otherLinesQty = cartLines
        .filter((l) => l.productId === lineBeingEdited.productId && l.id !== lineBeingEdited.id)
        .reduce((sum, l) => sum + l.quantity, 0);

      assert.equal(otherLinesQty, 0, "Other lines quantity must be 0");

      const remainingStockForLine = Math.max(0, physicalStock - otherLinesQty);
      assert.equal(remainingStockForLine, 2200, "Line being edited must see full 2,200 remaining stock");

      // The line can be increased from 2,000 to 2,200
      const nextStep = computeNextIncrement(lineBeingEdited.quantity, remainingStockForLine, step);
      assert.equal(nextStep.nextQty, 2200, "Can increment from 2,000 to 2,200");
    });

    it("Other lines reservations are respected separately", () => {
      // Cart contains line 1 (1,000 pcs) and line 2 (500 pcs) for the same product
      const multiCartLines = [
        { id: "cart-item-1", productId: "prod-1", quantity: 1000 },
        { id: "cart-item-2", productId: "prod-1", quantity: 500 },
      ];

      const lineBeingEdited = multiCartLines[0]; // Line 1
      const otherLinesQty = multiCartLines
        .filter((l) => l.productId === lineBeingEdited.productId && l.id !== lineBeingEdited.id)
        .reduce((sum, l) => sum + l.quantity, 0);

      assert.equal(otherLinesQty, 500, "Line 2 holds 500 pcs");

      const remainingStockForLine1 = Math.max(0, physicalStock - otherLinesQty);
      assert.equal(remainingStockForLine1, 1700, "Line 1 can reach up to 1,700 pcs (2,200 - 500)");

      // Line 1 at 1,000 -> next increment is 1,500
      const step1 = computeNextIncrement(lineBeingEdited.quantity, remainingStockForLine1, step);
      assert.equal(step1.nextQty, 1500);

      // From 1,500 -> next increment reaches exact 1,700
      const step2 = computeNextIncrement(step1.nextQty, remainingStockForLine1, step);
      assert.equal(step2.nextQty, 1700);
      assert.equal(step2.isDisabled, true);
    });
  });
});
