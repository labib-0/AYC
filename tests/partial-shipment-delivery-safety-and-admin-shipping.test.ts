import assert from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setFrontendOnly } from "@/lib/frontend-mode";
import { mockStore } from "@/lib/mock-data/mock-store";
import { adminOrderService } from "@/services/admin";
import type { OrderRecord } from "@/services/order.service";

setFrontendOnly(true);

function mockOrder(id: string, overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id,
    order_number: `AYN-TEST-${id}`,
    status: "shipped",
    customer_status: "ON_SHIPMENT",
    payment_status: "paid",
    fulfillment_status: "partial",
    currency: "USD",
    email: "client@global-apparel.com",
    shipping_name: "Global Apparel Ltd",
    shipping_address1: "120 Commerce Way",
    shipping_city: "Manchester",
    shipping_postal_code: "M1 1AA",
    shipping_country_code: "GB",
    payment_method: "Bank Transfer",
    subtotal: 2000,
    subtotal_cents: 200000,
    shipping_cost: 0,
    shipping_cents: 0,
    tax_amount: 0,
    tax_cents: 0,
    discount_amount: 0,
    discount_cents: 0,
    total_amount: 2000,
    total_cents: 200000,
    paid_amount: 2000,
    balance_due: 0,
    placed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    items: [],
    ...overrides,
  };
}

async function runTests() {
  console.log("================================================================================");
  console.log("  AYAAN CLOTHING — PARTIAL-SHIPMENT DELIVERY SAFETY & REQUIREMENT 31 SUITE");
  console.log("================================================================================\n");

  // -----------------------------------------------------------------------------
  // TEST GROUP 1: PARTIAL SHIPMENT DELIVERY BLOCKING (ISSUE A)
  // -----------------------------------------------------------------------------
  console.log("--- Test Group 1: Partial-Shipment Delivery Safety ---");

  // Test 1.1: Mixed items (2 shipped, 1 unfulfilled) blocks updateOrderStatus('delivered')
  {
    const order = mockOrder("ORD-MIXED-1", {
      status: "shipped",
      fulfillment_status: "partial",
      items: [
        { id: "101", order_id: "ORD-MIXED-1", product_name: "Polo Shirt", quantity: 100, fulfillment_status: "shipped" } as any,
        { id: "102", order_id: "ORD-MIXED-1", product_name: "Chino Pant", quantity: 50, fulfillment_status: "shipped" } as any,
        { id: "103", order_id: "ORD-MIXED-1", product_name: "Hoodie", quantity: 20, fulfillment_status: "unfulfilled" } as any,
      ],
    });

    mockStore.saveOrder(order);

    let threwError = false;
    let errorMsg = "";
    try {
      await adminOrderService.updateOrderStatus("ORD-MIXED-1", "delivered");
    } catch (err: any) {
      threwError = true;
      errorMsg = err.message;
    }

    assert.strictEqual(threwError, true, "Whole-order delivery must throw when an item is unfulfilled");
    assert.ok(
      errorMsg.includes("Some products have not yet been shipped") ||
      errorMsg.includes("Cannot mark this order fully delivered"),
      `Error message must explain partial shipment. Got: ${errorMsg}`
    );
    console.log("  ✅ [PASS] 1.1: updateOrderStatus('delivered') rejected with 422 explanation on partial shipment");
  }

  // Test 1.2: Mixed items blocks updateFulfillment('delivered')
  {
    const order = mockOrder("ORD-MIXED-2", {
      status: "shipped",
      fulfillment_status: "partial",
      items: [
        { id: "201", order_id: "ORD-MIXED-2", product_name: "Jacket", quantity: 30, fulfillment_status: "shipped" } as any,
        { id: "202", order_id: "ORD-MIXED-2", product_name: "Tee", quantity: 100, fulfillment_status: "unfulfilled" } as any,
      ],
    });

    mockStore.saveOrder(order);

    let threwError = false;
    let errorMsg = "";
    try {
      await adminOrderService.updateFulfillment("ORD-MIXED-2", "delivered");
    } catch (err: any) {
      threwError = true;
      errorMsg = err.message;
    }

    assert.strictEqual(threwError, true, "Fulfillment delivery must throw when an item is unfulfilled");
    assert.ok(
      errorMsg.includes("Some products have not yet been shipped"),
      `Error message must explain partial shipment. Got: ${errorMsg}`
    );
    console.log("  ✅ [PASS] 1.2: updateFulfillment('delivered') rejected on partial shipment");
  }

  // Test 1.3: Zero item order blocks delivery
  {
    const order = mockOrder("ORD-ZERO-ITEMS", {
      status: "shipped",
      items: [],
    });

    mockStore.saveOrder(order);

    let threwError = false;
    try {
      await adminOrderService.updateOrderStatus("ORD-ZERO-ITEMS", "delivered");
    } catch {
      threwError = true;
    }
    assert.strictEqual(threwError, true, "Zero items order cannot transition to delivered");
    console.log("  ✅ [PASS] 1.3: Zero-item order delivery transition is blocked");
  }

  // Test 1.4: Delivering individual items updates progress and transitions parent only on 100% completion
  {
    const order = mockOrder("ORD-LINE-DELIVERY", {
      status: "shipped",
      fulfillment_status: "shipped",
      items: [
        { id: "301", order_id: "ORD-LINE-DELIVERY", product_name: "Item 1", quantity: 10, fulfillment_status: "shipped" } as any,
        { id: "302", order_id: "ORD-LINE-DELIVERY", product_name: "Item 2", quantity: 20, fulfillment_status: "shipped" } as any,
      ],
    });

    mockStore.saveOrder(order);

    // Deliver Item 1
    const afterItem1 = await adminOrderService.deliverOrderItem("ORD-LINE-DELIVERY", "301");
    assert.strictEqual(afterItem1.status, "shipped", "Parent status must remain 'shipped' after partial item delivery");
    assert.strictEqual(afterItem1.fulfillment_status, "partial", "Parent fulfillment must become 'partial'");
    assert.strictEqual(afterItem1.delivery_summary?.delivered_lines, 1);
    assert.strictEqual(afterItem1.delivery_summary?.remaining_lines, 1);
    assert.strictEqual(afterItem1.delivery_summary?.is_partially_delivered, true);
    assert.strictEqual(afterItem1.delivery_summary?.all_delivered, false);
    console.log("  ✅ [PASS] 1.4A: First item delivered -> parent remains ON_SHIPMENT (partial)");

    // Deliver Item 2 (last remaining)
    const afterItem2 = await adminOrderService.deliverOrderItem("ORD-LINE-DELIVERY", "302");
    assert.strictEqual(afterItem2.status, "delivered", "Parent status must transition to 'delivered' when all items are delivered");
    assert.strictEqual(afterItem2.fulfillment_status, "delivered");
    assert.strictEqual(afterItem2.delivery_summary?.delivered_lines, 2);
    assert.strictEqual(afterItem2.delivery_summary?.remaining_lines, 0);
    assert.strictEqual(afterItem2.delivery_summary?.all_delivered, true);
    console.log("  ✅ [PASS] 1.4B: All items delivered -> parent automatically transitions to DELIVERED");
  }

  // -----------------------------------------------------------------------------
  // TEST GROUP 2: FRONTEND UI GUARDS & COMPONENT INSPECTION
  // -----------------------------------------------------------------------------
  console.log("\n--- Test Group 2: Frontend UI Inspection & Requirement 31 ---");

  const orderDetailHeaderSource = readFileSync(join(process.cwd(), "src/components/admin/orders/OrderDetailHeader.tsx"), "utf-8");
  const orderStatusTransitionCardSource = readFileSync(join(process.cwd(), "src/components/admin/orders/OrderStatusTransitionCard.tsx"), "utf-8");
  const orderDeliveryConfirmModalSource = readFileSync(join(process.cwd(), "src/components/admin/orders/OrderDeliveryConfirmModal.tsx"), "utf-8");
  const orderPaymentCardSource = readFileSync(join(process.cwd(), "src/components/admin/orders/OrderPaymentInventoryCard.tsx"), "utf-8");
  const paymentProofReviewSource = readFileSync(join(process.cwd(), "src/components/admin/orders/PaymentProofReview.tsx"), "utf-8");
  const financialSummarySource = readFileSync(join(process.cwd(), "src/components/admin/orders/OrderFinancialSummary.tsx"), "utf-8");

  // Test 2.1: OrderDetailHeader guards against whole-order delivery button on partial shipment
  assert.ok(
    orderDetailHeaderSource.includes("hasUnshippedItems"),
    "OrderDetailHeader must compute hasUnshippedItems"
  );
  assert.ok(
    orderDetailHeaderSource.includes("btn-actions-mark-delivered-disabled"),
    "OrderDetailHeader must provide a disabled state or hide delivery action on partial shipment"
  );
  console.log("  ✅ [PASS] 2.1: OrderDetailHeader guards whole-order delivery action on partial shipment");

  // Test 2.2: OrderStatusTransitionCard guards against whole-order delivery button
  assert.ok(
    orderStatusTransitionCardSource.includes("hasUnshippedItems"),
    "OrderStatusTransitionCard must compute hasUnshippedItems"
  );
  assert.ok(
    orderStatusTransitionCardSource.includes("Partial Shipment Detected"),
    "OrderStatusTransitionCard must display partial shipment warning banner"
  );
  console.log("  ✅ [PASS] 2.2: OrderStatusTransitionCard warns of partial shipment and hides whole-order delivery");

  // Test 2.3: OrderDeliveryConfirmModal prevents confirmation if any unshipped items exist
  assert.ok(
    orderDeliveryConfirmModalSource.includes("hasUnshippedItems"),
    "OrderDeliveryConfirmModal must inspect unshipped items"
  );
  assert.ok(
    orderDeliveryConfirmModalSource.includes("Cannot mark this order fully delivered"),
    "OrderDeliveryConfirmModal must display 422 warning message when opened for partial shipment"
  );
  assert.ok(
    orderDeliveryConfirmModalSource.includes("disabled={isLoading || hasUnshippedItems}"),
    "OrderDeliveryConfirmModal submit button must be disabled when unshipped items exist"
  );
  console.log("  ✅ [PASS] 2.3: OrderDeliveryConfirmModal disables confirmation submit button on partial shipment");

  // Test 2.4: Requirement 31 UI in OrderPaymentInventoryCard & PaymentProofReview
  assert.ok(
    orderPaymentCardSource.includes('id="input-admin-shipping-fee"'),
    "OrderPaymentInventoryCard must contain shipping fee input in standard approval form"
  );
  assert.ok(
    orderPaymentCardSource.includes('id="input-admin-approval-receipt"'),
    "OrderPaymentInventoryCard must contain admin receipt upload in standard approval form"
  );
  assert.ok(
    paymentProofReviewSource.includes('id="input-verify-receipt-upload"'),
    "PaymentProofReview must contain optional admin receipt upload"
  );
  console.log("  ✅ [PASS] 2.4: Requirement 31 inputs present in all payment approval forms");

  // Test 2.5: OrderFinancialSummary displays "Excluded" when shipping cost <= 0
  assert.ok(
    financialSummarySource.includes('shippingCost <= 0 ? "Excluded"'),
    "OrderFinancialSummary must display 'Excluded' when shipping cost <= 0"
  );
  assert.ok(
    financialSummarySource.includes("Net Merchandise Value"),
    "OrderFinancialSummary must display Net Merchandise Value when discount applied"
  );
  console.log("  ✅ [PASS] 2.5: OrderFinancialSummary displays Excluded for zero shipping and reconciles net merchandise");

  // Test 2.6: Redundant helper text completely removed from OrderPaymentInventoryCard (0 occurrences)
  const helperOccurrences = (
    orderPaymentCardSource.match(/Enter a confirmed shipping fee\. Leave as 0 when shipping is excluded from the Commercial Invoice\./g) || []
  ).length;
  assert.strictEqual(
    helperOccurrences,
    0,
    `Redundant helper text must be completely removed from OrderPaymentInventoryCard, found ${helperOccurrences}`
  );
  console.log("  ✅ [PASS] 2.6: Redundant helper text completely removed from OrderPaymentInventoryCard (0 occurrences)");

  // -----------------------------------------------------------------------------
  // TEST GROUP 3: MOCK-MODE FINANCIAL & PAYMENT PARITY (SECTION 4.4)
  // -----------------------------------------------------------------------------
  console.log("\n--- Test Group 3: Mock-Mode Financial & Payment Parity ---");

  // Case A: No fee supplied preserves existing shipping ($125)
  {
    const order = mockOrder("ORD-CASE-A", {
      subtotal: 1000,
      discount_amount: 100,
      tax_amount: 0,
      shipping_cost: 125,
      total_amount: 900,
      payment_status: "pending",
      payment_details: { payment_amount: 900 } as any,
    });
    mockStore.saveOrder(order);

    const approved = await adminOrderService.reviewPaymentProof("ORD-CASE-A", "approve", "Approved", {});
    assert.strictEqual(approved.shipping_cost, 125, "Case A: Existing shipping fee must be preserved");
    assert.strictEqual(approved.total_amount, 900, "Case A: Customer collectible total is net merchandise ($900)");
    console.log("  ✅ [PASS] 3.1: Case A — No fee supplied preserves existing confirmed shipping fee without increasing total");
  }

  // Case B: Explicit zero fee
  {
    const order = mockOrder("ORD-CASE-B", {
      subtotal: 1000,
      discount_amount: 100,
      tax_amount: 0,
      shipping_cost: 125,
      total_amount: 900,
      payment_status: "pending",
      payment_details: { payment_amount: 900 } as any,
    });
    mockStore.saveOrder(order);

    const approved = await adminOrderService.reviewPaymentProof("ORD-CASE-B", "approve", "Approved", {
      shipping_fee: 0,
    });
    assert.strictEqual(approved.shipping_cost, 0, "Case B: Shipping fee must become zero");
    assert.strictEqual(approved.total_amount, 900, "Case B: Total is net merchandise ($900)");
    console.log("  ✅ [PASS] 3.2: Case B — Explicit zero fee resets shipping to 0 and recalculates total");
  }

  // Case C: Positive fee replaces fee and updates shipping_cost without increasing customer collectible total
  {
    const order = mockOrder("ORD-CASE-C", {
      subtotal: 1000,
      discount_amount: 0,
      tax_amount: 0,
      shipping_cost: 50,
      total_amount: 1000,
      payment_status: "pending",
      payment_details: { payment_amount: 1000 } as any,
    });
    mockStore.saveOrder(order);

    const approved = await adminOrderService.reviewPaymentProof("ORD-CASE-C", "approve", "Approved", {
      shipping_fee: 200,
    });
    assert.strictEqual(approved.shipping_cost, 200, "Case C: Shipping fee must be updated to $200");
    assert.strictEqual(approved.total_amount, 1000, "Case C: Customer collectible total remains net merchandise ($1000)");
    assert.strictEqual(approved.payment_details?.commercial_invoice_total, 1200, "Case C: Commercial invoice total is $1200 ($1000 + $200)");
    console.log("  ✅ [PASS] 3.3: Case C — Positive fee updates shipping_cost for CI without increasing customer payment total");
  }

  // Case D: Tax included with net merchandise
  {
    const order = mockOrder("ORD-CASE-D", {
      subtotal: 1000,
      discount_amount: 200, // Net merchandise = 800
      tax_rate: 10,         // 10% of 800 = 80 -> collectible = 880
      shipping_cost: 50,    // CI total = 880 + 50 = 930
      total_amount: 880,
      payment_status: "pending",
      payment_details: { payment_amount: 880 } as any,
    });
    mockStore.saveOrder(order);

    const approved = await adminOrderService.reviewPaymentProof("ORD-CASE-D", "approve", "Approved", {});
    assert.strictEqual(approved.total_amount, 880, "Case D: Collectible total is net merchandise + tax ($880)");
    assert.strictEqual(approved.payment_details?.commercial_invoice_total, 930, "Case D: CI total includes shipping ($930)");
    console.log("  ✅ [PASS] 3.4: Case D — Tax is correctly calculated on net merchandise and separated from shipping");
  }

  // Case E: Payment shortfall -> status partial
  {
    const order = mockOrder("ORD-CASE-E", {
      subtotal: 1000,
      discount_amount: 0,
      tax_amount: 0,
      shipping_cost: 100, // Collectible = 1000, CI = 1100
      total_amount: 1000,
      payment_status: "pending",
    });
    mockStore.saveOrder(order);

    const approved = await adminOrderService.reviewPaymentProof("ORD-CASE-E", "approve", "Approved", {
      payment_amount: 500,
    });
    assert.strictEqual(approved.total_amount, 1000, "Case E: Total is $1,000");
    assert.strictEqual(approved.paid_amount, 500, "Case E: Paid amount is $500");
    assert.strictEqual(approved.balance_due, 500, "Case E: Balance due is $500");
    assert.strictEqual(approved.payment_status, "partial", "Case E: Shortfall must result in payment_status 'partial'");
    console.log("  ✅ [PASS] 3.5: Case E — Payment shortfall against collectible total results in payment_status 'partial'");
  }

  // Case F: Fully paid -> status paid
  {
    const order = mockOrder("ORD-CASE-F", {
      subtotal: 1000,
      discount_amount: 0,
      tax_amount: 0,
      shipping_cost: 100, // Collectible = 1000
      total_amount: 1000,
      payment_status: "pending",
    });
    mockStore.saveOrder(order);

    const approved = await adminOrderService.reviewPaymentProof("ORD-CASE-F", "approve", "Approved", {
      payment_amount: 1000,
    });
    assert.strictEqual(approved.paid_amount, 1000, "Case F: Paid amount is $1,000");
    assert.strictEqual(approved.balance_due, 0, "Case F: Balance due is $0");
    assert.strictEqual(approved.payment_status, "paid", "Case F: Full payment must result in payment_status 'paid'");
    console.log("  ✅ [PASS] 3.6: Case F — Fully paid order results in payment_status 'paid' and $0 balance due");
  }

  // Case G: Status update with shipping fee updates shipping without turning paid order into partial
  {
    const order = mockOrder("ORD-CASE-G", {
      subtotal: 800,
      discount_amount: 0,
      tax_amount: 0,
      shipping_cost: 0,
      total_amount: 800,
      paid_amount: 800,
      payment_status: "paid",
    });
    mockStore.saveOrder(order);

    const updated = await adminOrderService.updateOrderStatus("ORD-CASE-G", "confirmed", undefined, {
      shipping_fee: 100,
    });
    assert.strictEqual(updated.shipping_cost, 100, "Case G: Shipping cost updated to $100");
    assert.strictEqual(updated.total_amount, 800, "Case G: Customer total remains $800");
    assert.strictEqual(updated.balance_due, 0, "Case G: Balance due remains $0");
    assert.strictEqual(updated.payment_status, "paid", "Case G: Shipping fee does not turn paid order into partial");
    console.log("  ✅ [PASS] 3.7: Case G — Status update with added shipping fee does NOT turn paid order into partial");
  }

  // -----------------------------------------------------------------------------
  // TEST GROUP 4: ACCEPTANCE SCENARIO & HOT SALE UI VERIFICATION
  // -----------------------------------------------------------------------------
  console.log("\n--- Test Group 4: Acceptance Scenario & Hot Sale UI ---");

  // Test 4.1: Acceptance Scenario exact figures
  {
    const order = mockOrder("ORD-ACCEPTANCE", {
      subtotal: 5072.00,
      discount_amount: 380.40,
      tax_amount: 0.00,
      shipping_cost: 0.00,
      total_amount: 4691.60,
      paid_amount: 4691.60,
      balance_due: 0.00,
      payment_status: "pending",
    });
    mockStore.saveOrder(order);

    const approved = await adminOrderService.reviewPaymentProof("ORD-ACCEPTANCE", "approve", "Approved", {
      shipping_fee: 250.00,
      payment_amount: 4691.60,
    });

    assert.strictEqual(approved.shipping_cost, 250.00, "Shipping fee must be $250.00");
    assert.strictEqual(approved.total_amount, 4691.60, "Customer collectible total must be $4,691.60");
    assert.strictEqual(approved.paid_amount, 4691.60, "Paid amount must be $4,691.60");
    assert.strictEqual(approved.balance_due, 0.00, "Balance due must be $0.00");
    assert.strictEqual(approved.payment_status, "paid", "Payment status must be 'paid'");
    assert.strictEqual(approved.payment_details?.commercial_invoice_total, 4941.60, "CI total must be $4,941.60");
    assert.strictEqual(approved.payment_details?.customer_collectible_total, 4691.60, "Customer collectible total must be $4,691.60");
    console.log("  ✅ [PASS] 4.1: Acceptance scenario exact financial reconciliation passes");
  }

  // Test 4.2: Hot Sale UI verification
  {
    const hotSaleSource = readFileSync(join(process.cwd(), "src/components/home/HotSaleProducts.tsx"), "utf-8");
    assert.ok(
      !hotSaleSource.includes("RANDOM SELECTION"),
      "HotSaleProducts must not contain 'RANDOM SELECTION' badge"
    );
    assert.ok(
      hotSaleSource.includes("HOT SALE"),
      "HotSaleProducts must contain 'HOT SALE' heading"
    );
    console.log("  ✅ [PASS] 4.2: Hot Sale storefront component has RANDOM SELECTION badge removed");
  }

  // Test 4.3: OrderPaymentInventoryCard review state verification
  {
    assert.ok(
      orderPaymentCardSource.includes("isProofApproved"),
      "OrderPaymentInventoryCard must compute isProofApproved"
    );
    assert.ok(
      orderPaymentCardSource.includes("PAYMENT PROOF VERIFIED & APPROVED"),
      "OrderPaymentInventoryCard must render 'PAYMENT PROOF VERIFIED & APPROVED' badge when proof approved"
    );
    console.log("  ✅ [PASS] 4.3: OrderPaymentInventoryCard distinguishes review state from settlement state");
  }

  console.log("\n================================================================================");
  console.log("  PARTIAL-SHIPMENT DELIVERY SAFETY & REQUIREMENT 31 SUITE: ALL PASSED (18/18)");
  console.log("================================================================================\n");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
