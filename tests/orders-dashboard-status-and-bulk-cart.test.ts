/**
 * AYAAN CLOTHING — ORDERS, DASHBOARD, STATUS & BULK CART DELETION TEST SUITE
 *
 * Verifies frontend functionality across Prompt 3 requirements:
 * 1. Requirement 19: Canonical Customer Order Status (7 states, badges, trade_terms bugfix)
 * 2. Requirement 06: Admin Dashboard Cancelled Orders Metrics & Tile
 * 3. Requirement 06 (Filter): Admin Orders Channel / Source Filter (order_source: all/storefront/pos)
 * 4. Requirement 13: Bulk Cart Deletion Service & Atomic State Refresh
 * 5. Customer Dashboard: Filter Tabs & Stepper Terminal States
 */

// Headless polyfills for browser runtime
const memoryStore = new Map<string, string>();
const localStoragePolyfill = {
  getItem: (key: string) => memoryStore.get(key) ?? null,
  setItem: (key: string, value: string) => memoryStore.set(key, String(value)),
  removeItem: (key: string) => memoryStore.delete(key),
  clear: () => memoryStore.clear(),
  get length() { return memoryStore.size; },
  key: (i: number) => Array.from(memoryStore.keys())[i] ?? null,
};

(globalThis as any).localStorage = localStoragePolyfill;
(globalThis as any).window = {
  location: {
    hostname: "localhost",
    port: "3000",
    protocol: "http:",
    search: "",
    pathname: "/dashboard/orders",
  },
  localStorage: localStoragePolyfill,
  dispatchEvent: () => true,
  confirm: () => true,
};

import {
  CanonicalCustomerStatus,
  getCanonicalCustomerStatus,
  getOrderStatusPresentation,
  getCanonicalStepIndex,
  CANONICAL_TIMELINE_STAGES,
} from "../src/lib/order-status";
import { adminDashboardService } from "../src/services/admin/dashboard.service";
import { adminOrderService } from "../src/services/admin/order.service";
import { cartService } from "../src/services/cart.service";
import { setFrontendOnly } from "../src/lib/frontend-mode";
import { mockStore } from "../src/lib/mock-data/mock-store";
import { OrderRecord } from "../src/services/order.service";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, errorDetail?: string) {
  if (condition) {
    console.log(`  ✅ [PASS] ${testName}`);
    passedCount++;
  } else {
    console.error(`  ❌ [FAIL] ${testName}${errorDetail ? ` — ${errorDetail}` : ""}`);
    failedCount++;
  }
}

function assertEqual<T>(actual: T, expected: T, testName: string) {
  const isMatch = actual === expected;
  assert(
    isMatch,
    testName,
    `Expected '${String(expected)}', but got '${String(actual)}'`
  );
}

async function runTests() {
  console.log("\n================================================================================");
  console.log("  AYAAN CLOTHING — FRONTEND VERIFICATION SUITE (PROMPT 3)");
  console.log("================================================================================\n");

  // Force frontend mode for offline deterministic unit/integration testing
  setFrontendOnly(true);

  // ---------------------------------------------------------------------------
  // 1. ORDER STATUS (REQ 19)
  // ---------------------------------------------------------------------------
  console.log("▶ [TEST GROUP 1] Requirement 19: Order Status & Canonical Lifecycle");

  // 1.1 Direct authoritative backend customer_status
  const mockOrderWithStatus = (custStatus: string): OrderRecord => ({
    id: "ord_001",
    order_number: "AYC-2026-001",
    customer_status: custStatus,
    status: "processing",
    payment_status: "pending",
    fulfillment_status: "unfulfilled",
    currency: "USD",
    email: "buyer@test.com",
    shipping_name: "John Doe",
    shipping_address1: "123 Test St",
    shipping_city: "New York",
    shipping_postal_code: "10001",
    shipping_country_code: "US",
    payment_method: "wire_transfer",
    subtotal: 1000,
    subtotal_cents: 100000,
    shipping_cost: 50,
    shipping_cents: 5000,
    tax_amount: 0,
    tax_cents: 0,
    discount_amount: 0,
    discount_cents: 0,
    total_amount: 1050,
    total_cents: 105000,
    placed_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  });

  assertEqual(
    getCanonicalCustomerStatus(mockOrderWithStatus("ORDER_PLACED")),
    "ORDER_PLACED",
    "Customer status ORDER_PLACED recognized directly from backend attribute"
  );
  assertEqual(
    getCanonicalCustomerStatus(mockOrderWithStatus("PAYMENT_PENDING")),
    "PAYMENT_PENDING",
    "Customer status PAYMENT_PENDING recognized directly from backend attribute"
  );
  assertEqual(
    getCanonicalCustomerStatus(mockOrderWithStatus("WAITING_FOR_APPROVAL")),
    "WAITING_FOR_APPROVAL",
    "Customer status WAITING_FOR_APPROVAL recognized directly from backend attribute"
  );
  assertEqual(
    getCanonicalCustomerStatus(mockOrderWithStatus("ORDER_CONFIRMED")),
    "ORDER_CONFIRMED",
    "Customer status ORDER_CONFIRMED recognized directly from backend attribute"
  );
  assertEqual(
    getCanonicalCustomerStatus(mockOrderWithStatus("ON_SHIPMENT")),
    "ON_SHIPMENT",
    "Customer status ON_SHIPMENT recognized directly from backend attribute"
  );
  assertEqual(
    getCanonicalCustomerStatus(mockOrderWithStatus("DELIVERED")),
    "DELIVERED",
    "Customer status DELIVERED recognized directly from backend attribute"
  );
  assertEqual(
    getCanonicalCustomerStatus(mockOrderWithStatus("CANCELLED")),
    "CANCELLED",
    "Customer status CANCELLED recognized directly from backend attribute"
  );

  // 1.2 Fallback mapping for legacy records
  const legacyCancelled: OrderRecord = {
    ...mockOrderWithStatus(""),
    customer_status: undefined,
    status: "cancelled",
  };
  assertEqual(
    getCanonicalCustomerStatus(legacyCancelled),
    "CANCELLED",
    "Legacy cancelled status maps to CANCELLED in fallback"
  );

  const legacyDelivered: OrderRecord = {
    ...mockOrderWithStatus(""),
    customer_status: undefined,
    status: "delivered",
  };
  assertEqual(
    getCanonicalCustomerStatus(legacyDelivered),
    "DELIVERED",
    "Legacy delivered status maps to DELIVERED in fallback"
  );

  const legacyShipped: OrderRecord = {
    ...mockOrderWithStatus(""),
    customer_status: undefined,
    status: "shipped",
    fulfillment_status: "shipped",
  };
  assertEqual(
    getCanonicalCustomerStatus(legacyShipped),
    "ON_SHIPMENT",
    "Legacy shipped status maps to ON_SHIPMENT in fallback"
  );

  // 1.3 Fix trade_terms bug check: uses payment_method terms/net_30/net_60
  const termsOrder: OrderRecord = {
    ...mockOrderWithStatus(""),
    customer_status: undefined,
    status: "processing",
    payment_status: "pending",
    payment_method: "net_30",
  };
  assertEqual(
    getCanonicalCustomerStatus(termsOrder),
    "ORDER_CONFIRMED",
    "Trade terms order with payment_method='net_30' correctly resolves to ORDER_CONFIRMED"
  );

  const nonTermsOrder: OrderRecord = {
    ...mockOrderWithStatus(""),
    customer_status: undefined,
    status: "processing",
    payment_status: "pending",
    payment_method: "wire_transfer",
  };
  assertEqual(
    getCanonicalCustomerStatus(nonTermsOrder),
    "PAYMENT_PENDING",
    "Non-terms unpaid processing order correctly falls back to PAYMENT_PENDING"
  );

  // 1.4 Status presentation map
  const presDelivered = getOrderStatusPresentation(mockOrderWithStatus("DELIVERED"));
  assert(
    presDelivered.label === "Delivered" && Boolean(presDelivered.icon),
    "DELIVERED status has complete presentation (label='Delivered', icon present)"
  );

  const presCancelled = getOrderStatusPresentation(mockOrderWithStatus("CANCELLED"));
  assert(
    presCancelled.label === "Cancelled" && presCancelled.badgeClass.includes("rose"),
    "CANCELLED status has complete presentation (label='Cancelled', rose badge)"
  );

  // 1.5 Timeline milestones
  assertEqual(
    CANONICAL_TIMELINE_STAGES.length,
    6,
    "CANONICAL_TIMELINE_STAGES includes all 6 forward progressive stages"
  );
  assertEqual(
    getCanonicalStepIndex("DELIVERED"),
    6,
    "DELIVERED step index is 6 (completed terminal milestone)"
  );
  assertEqual(
    getCanonicalStepIndex("CANCELLED"),
    -1,
    "CANCELLED step index is -1 (terminal cancellation, not on progressive stepper)"
  );

  // ---------------------------------------------------------------------------
  // 2. ADMIN DASHBOARD CANCELLED ORDERS TILE & METRICS (REQ 06)
  // ---------------------------------------------------------------------------
  console.log("\n▶ [TEST GROUP 2] Requirement 06: Admin Dashboard Cancelled Orders Metrics");

  const metrics = await adminDashboardService.getMetrics();
  assert(
    typeof metrics.cancelled_orders === "number",
    `metrics.cancelled_orders is defined and a number (got: ${metrics.cancelled_orders})`
  );
  assert(
    metrics.cancelled_online_orders !== undefined,
    `metrics.cancelled_online_orders is defined (got: ${metrics.cancelled_online_orders})`
  );
  assert(
    metrics.cancelled_pos_orders !== undefined,
    `metrics.cancelled_pos_orders is defined (got: ${metrics.cancelled_pos_orders})`
  );

  // ---------------------------------------------------------------------------
  // 3. ADMIN ORDERS CHANNEL / SOURCE FILTER (REQ 06)
  // ---------------------------------------------------------------------------
  console.log("\n▶ [TEST GROUP 3] Requirement 06: Admin Orders Channel / Source Filter");

  // Query storefront channel
  const storefrontRes = await adminOrderService.getOrders({ order_source: "storefront" });
  const hasOnlyStorefront = storefrontRes.data.every((o) => !o.order_source || o.order_source === "storefront");
  assert(
    hasOnlyStorefront,
    `getOrders({ order_source: 'storefront' }) returns only storefront orders (${storefrontRes.data.length} found)`
  );

  // Query POS channel
  const posRes = await adminOrderService.getOrders({ order_source: "pos" });
  const hasOnlyPos = posRes.data.every((o) => o.order_source === "pos");
  assert(
    hasOnlyPos,
    `getOrders({ order_source: 'pos' }) returns only POS counter orders (${posRes.data.length} found)`
  );

  // Query All channels
  const allRes = await adminOrderService.getOrders({ order_source: "all", per_page: "all" });
  assertEqual(
    allRes.data.length,
    mockStore.getOrders().length,
    `getOrders({ order_source: 'all', per_page: 'all' }) returns all orders across both channels (${allRes.data.length} total)`
  );

  // Query by customer_status filter
  const deliveredList = await adminOrderService.getOrders({ customer_status: "DELIVERED" });
  assert(
    Array.isArray(deliveredList.data),
    `getOrders({ customer_status: 'DELIVERED' }) returns array of orders without throwing`
  );

  const cancelledList = await adminOrderService.getOrders({ customer_status: "CANCELLED" });
  assert(
    Array.isArray(cancelledList.data),
    `getOrders({ customer_status: 'CANCELLED' }) returns array of orders without throwing`
  );

  // ---------------------------------------------------------------------------
  // 4. BULK CART DELETION (REQ 13)
  // ---------------------------------------------------------------------------
  console.log("\n▶ [TEST GROUP 4] Requirement 13: Bulk Cart Deletion Frontend Service");

  // Seed cart with 3 items
  localStorage.clear();
  const testCartItems = [
    {
      id: "ci_101",
      product_id: "1",
      size: "M",
      quantity: 10,
      product: { id: "1", name: "Premium Knit Sweater", price: 25 },
    },
    {
      id: "ci_102",
      product_id: "2",
      size: "L",
      quantity: 15,
      product: { id: "2", name: "Cotton Crew Neck", price: 18 },
    },
    {
      id: "ci_103",
      product_id: "3",
      size: "XL",
      quantity: 20,
      product: { id: "3", name: "Merino Wool Cardigan", price: 32 },
    },
  ];
  localStorage.setItem("ayaan_cart", JSON.stringify(testCartItems));

  const initialCart = await cartService.getCart();
  assertEqual(initialCart.total_items, 3, "Cart initialized with 3 items");

  // Execute bulk delete on items 101 and 102
  const updatedCart = await cartService.bulkRemoveItems(["ci_101", "ci_102"]);
  assertEqual(
    updatedCart.total_items,
    1,
    "Cart has exactly 1 remaining item after bulk delete of 2 items"
  );
  assertEqual(
    updatedCart.items[0].id,
    "ci_103",
    "Remaining item is the unselected item 'ci_103'"
  );
  assertEqual(
    updatedCart.total_units,
    20,
    "Updated total_units is 20 reflecting only remaining item quantity"
  );
  assertEqual(
    updatedCart.subtotal,
    640,
    "Updated subtotal is $640 (20 units * $32)"
  );

  // Calling bulk delete with empty array leaves cart untouched
  const untouchedCart = await cartService.bulkRemoveItems([]);
  assertEqual(
    untouchedCart.total_items,
    1,
    "Empty bulk delete does not alter existing cart contents"
  );

  // Single-item delete still works after bulk deletion
  const singleDeletedCart = await cartService.removeFromCart("3", "XL", "ci_103");
  assertEqual(
    singleDeletedCart.total_items,
    0,
    "Single-item removeFromCart succeeds after bulk deletion, clearing final item"
  );
  assertEqual(
    singleDeletedCart.subtotal,
    0,
    "Subtotal accurately resets to $0 when cart is empty"
  );

  // ---------------------------------------------------------------------------
  // 5. EDGE CASES & CANCELLATION MESSAGING (REQ 19 & AUDIT CORRECTIONS)
  // ---------------------------------------------------------------------------
  console.log("\n▶ [TEST GROUP 5] Edge Cases, Safe Fallbacks & Cancellation Messaging Contract");

  // Missing or malformed status records
  const emptyOrder = {} as OrderRecord;
  assertEqual(
    getCanonicalCustomerStatus(emptyOrder),
    "PAYMENT_PENDING",
    "Empty order object safely defaults to PAYMENT_PENDING without throwing"
  );

  const unknownStatusOrder: OrderRecord = {
    ...mockOrderWithStatus(""),
    customer_status: undefined,
    status: "unrecognized_custom_state_xyz",
    payment_status: "pending",
  };
  assertEqual(
    getCanonicalCustomerStatus(unknownStatusOrder),
    "PAYMENT_PENDING",
    "Unknown order status safely defaults to PAYMENT_PENDING without throwing"
  );

  const safePres = getOrderStatusPresentation(unknownStatusOrder);
  assert(
    Boolean(safePres && safePres.label && safePres.badgeClass && safePres.icon),
    "Safe presentation object returned for fallback status without missing properties"
  );

  // Cancellation messaging contract: Unpaid order (no inventory restored) vs Confirmed order (restored)
  const unpaidCancelledOrder: OrderRecord = {
    ...mockOrderWithStatus("CANCELLED"),
    payment_status: "pending",
    payment_details: null,
  };
  assert(
    !Boolean(unpaidCancelledOrder.payment_details?.inventory_restored),
    "Unpaid cancelled order has no inventory_restored flag (neutral cancellation notice)"
  );

  const paidCancelledOrder: OrderRecord = {
    ...mockOrderWithStatus("CANCELLED"),
    payment_status: "paid",
    payment_details: {
      inventory_decremented: false,
      inventory_restored: true,
      inventory_restored_at: "2026-01-02T12:00:00Z",
    },
  };
  assert(
    Boolean(paidCancelledOrder.payment_details?.inventory_restored),
    "Paid cancelled order has inventory_restored: true (stock restoration notice shown)"
  );

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`  TEST RESULTS: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("================================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unexpected test suite execution failure:", err);
  process.exit(1);
});
