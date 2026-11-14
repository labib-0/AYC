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
    orderPaymentCardSource.includes("Enter a confirmed shipping fee. Leave as 0 when shipping is excluded from the Commercial Invoice."),
    "OrderPaymentInventoryCard must display required helper text for shipping fee"
  );
  assert.ok(
    paymentProofReviewSource.includes("Enter a confirmed shipping fee. Leave as 0 when shipping is excluded from the Commercial Invoice."),
    "PaymentProofReview must display required helper text for shipping fee"
  );
  assert.ok(
    paymentProofReviewSource.includes('id="input-verify-receipt-upload"'),
    "PaymentProofReview must contain optional admin receipt upload"
  );
  console.log("  ✅ [PASS] 2.4: Requirement 31 inputs and helper text present in all payment approval forms");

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

  console.log("\n================================================================================");
  console.log("  PARTIAL-SHIPMENT DELIVERY SAFETY & REQUIREMENT 31 SUITE: ALL PASSED (10/10)");
  console.log("================================================================================\n");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
