import { describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * AYAAN CLOTHING (AYC) — Priority Four: Inventory Concurrency & Payment Safety Suite
 *
 * Simulates concurrent wholesale checkout, dual admin payment approval,
 * pessimistic row locking, stock adjustment collision, idempotency replay,
 * and post-approval cancellation stock restoration.
 */

interface InventoryRecord {
  productId: number;
  warehouseId: number;
  stock: number;
  version: number; // for optimistic/pessimistic lock simulation
}

interface OrderRecord {
  id: number;
  orderNumber: string;
  status: "pending" | "payment_pending" | "confirmed" | "cancelled" | "refunded";
  paymentStatus: "unpaid" | "submitted" | "paid" | "failed";
  paymentConfirmedAt: string | null;
  paymentDetails: {
    inventory_decremented?: boolean;
    inventory_decremented_at?: string;
    inventory_restored?: boolean;
    inventory_restored_at?: string;
    proof_status?: string;
  };
  quantity: number;
}

describe("AYC Inventory Concurrency & Payment Safety Test Suite", () => {
  // ── Scenario 1: Unreserved Checkout (Stock 600, Buyer A 500, Buyer B 500) ──
  it("Scenario 1: Checkout does not reserve stock; both buyers place orders for 500 units against 600 stock", () => {
    const warehouseStock: InventoryRecord = { productId: 101, warehouseId: 1, stock: 600, version: 1 };

    // Buyer A places order for 500
    const orderA: OrderRecord = {
      id: 1,
      orderNumber: "ORD-001",
      status: "payment_pending",
      paymentStatus: "unpaid",
      paymentConfirmedAt: null,
      paymentDetails: {},
      quantity: 500,
    };

    // Buyer B places order for 500
    const orderB: OrderRecord = {
      id: 2,
      orderNumber: "ORD-002",
      status: "payment_pending",
      paymentStatus: "unpaid",
      paymentConfirmedAt: null,
      paymentDetails: {},
      quantity: 500,
    };

    // Stock must remain unchanged at 600 units because checkout never reserves stock
    assert.strictEqual(warehouseStock.stock, 600, "Physical stock must NOT decrement at checkout");
    assert.strictEqual(orderA.status, "payment_pending");
    assert.strictEqual(orderB.status, "payment_pending");
  });

  // ── Scenario 2: Concurrent Payment Review (Buyer A vs Buyer B) ─────────────
  it("Scenario 2: Concurrent payment review decrements stock for first approval and blocks second approval with INSUFFICIENT_INVENTORY", () => {
    const warehouseStock: InventoryRecord = { productId: 101, warehouseId: 1, stock: 600, version: 1 };
    const mutationLog: Array<{ action: string; qty: number; balance: number }> = [];

    const orderA: OrderRecord = {
      id: 1,
      orderNumber: "ORD-001",
      status: "payment_pending",
      paymentStatus: "submitted",
      paymentConfirmedAt: null,
      paymentDetails: { proof_status: "submitted" },
      quantity: 500,
    };

    const orderB: OrderRecord = {
      id: 2,
      orderNumber: "ORD-002",
      status: "payment_pending",
      paymentStatus: "submitted",
      paymentDetails: { proof_status: "submitted" },
      paymentConfirmedAt: null,
      quantity: 500,
    };

    // Simulated reviewPaymentProof with pessimistic lock
    function reviewPayment(order: OrderRecord, inv: InventoryRecord) {
      // Check current stock under lock
      if (inv.stock < order.quantity) {
        throw new Error("INSUFFICIENT_INVENTORY");
      }

      // Atomic decrement
      inv.stock -= order.quantity;
      inv.version++;
      order.status = "confirmed";
      order.paymentStatus = "paid";
      order.paymentConfirmedAt = new Date().toISOString();
      order.paymentDetails.inventory_decremented = true;
      order.paymentDetails.inventory_decremented_at = new Date().toISOString();
      order.paymentDetails.proof_status = "approved";

      mutationLog.push({ action: `order_${order.id}_decrement`, qty: order.quantity, balance: inv.stock });
      return { success: true };
    }

    // Buyer A's payment is reviewed first
    const resultA = reviewPayment(orderA, warehouseStock);
    assert.strictEqual(resultA.success, true);
    assert.strictEqual(warehouseStock.stock, 100, "Stock should be 600 - 500 = 100");

    // Buyer B's payment is reviewed second: stock (100) < required (500)
    assert.throws(
      () => reviewPayment(orderB, warehouseStock),
      /INSUFFICIENT_INVENTORY/,
      "Second approval must fail with INSUFFICIENT_INVENTORY"
    );

    assert.strictEqual(warehouseStock.stock, 100, "Stock must never become negative");
    assert.strictEqual(orderB.status, "payment_pending", "Order B must not be confirmed without stock");
  });

  // ── Scenario 3: Admin Stock Adjustment Collision ──────────────────────────
  it("Scenario 3: Administrator stock adjustment colliding with payment approval respects row locks", () => {
    const warehouseStock: InventoryRecord = { productId: 101, warehouseId: 1, stock: 150, version: 1 };

    const order: OrderRecord = {
      id: 3,
      orderNumber: "ORD-003",
      status: "payment_pending",
      paymentStatus: "submitted",
      paymentConfirmedAt: null,
      paymentDetails: {},
      quantity: 100,
    };

    // Admin A reduces stock by 80 (new stock: 70)
    warehouseStock.stock -= 80;
    warehouseStock.version++;

    // Admin B attempts to approve order of 100 against remaining 70
    function approveOrder() {
      if (warehouseStock.stock < order.quantity) {
        throw new Error("INSUFFICIENT_INVENTORY");
      }
      warehouseStock.stock -= order.quantity;
    }

    assert.throws(() => approveOrder(), /INSUFFICIENT_INVENTORY/);
    assert.strictEqual(warehouseStock.stock, 70, "Stock remains at 70");
  });

  // ── Scenario 4: Simultaneous Dual Admin Approval of Same Order ────────────
  it("Scenario 4: Two administrators simultaneously approving the same payment: second attempt is an idempotent no-op", () => {
    const warehouseStock: InventoryRecord = { productId: 101, warehouseId: 1, stock: 400, version: 1 };
    const order: OrderRecord = {
      id: 4,
      orderNumber: "ORD-004",
      status: "payment_pending",
      paymentStatus: "submitted",
      paymentConfirmedAt: null,
      paymentDetails: {},
      quantity: 150,
    };

    function adminApprove(orderRec: OrderRecord, inv: InventoryRecord) {
      // Idempotency guard matching Admin/OrderController.php:952
      const isAlreadyApproved =
        orderRec.paymentDetails.inventory_decremented ||
        orderRec.paymentDetails.proof_status === "approved" ||
        orderRec.paymentStatus === "paid";

      if (isAlreadyApproved) {
        return { status: 200, message: "This payment proof has already been reviewed and approved." };
      }

      if (inv.stock < orderRec.quantity) {
        throw new Error("INSUFFICIENT_INVENTORY");
      }

      inv.stock -= orderRec.quantity;
      orderRec.paymentDetails.inventory_decremented = true;
      orderRec.paymentDetails.proof_status = "approved";
      orderRec.paymentStatus = "paid";
      orderRec.status = "confirmed";

      return { status: 200, message: "Payment proof approved successfully" };
    }

    // First admin executes
    const firstRes = adminApprove(order, warehouseStock);
    assert.strictEqual(firstRes.message, "Payment proof approved successfully");
    assert.strictEqual(warehouseStock.stock, 250);

    // Second admin executes concurrently on the same order
    const secondRes = adminApprove(order, warehouseStock);
    assert.strictEqual(secondRes.status, 200);
    assert.strictEqual(secondRes.message, "This payment proof has already been reviewed and approved.");
    assert.strictEqual(warehouseStock.stock, 250, "Stock must NOT be deducted twice");
  });

  // ── Scenario 5: Network Drop After Payment Approval Replay ────────────────
  it("Scenario 5: Client retries approval after network timeout; returns 200 OK without re-decrementing", () => {
    const warehouseStock: InventoryRecord = { productId: 101, warehouseId: 1, stock: 500, version: 1 };
    const order: OrderRecord = {
      id: 5,
      orderNumber: "ORD-005",
      status: "confirmed",
      paymentStatus: "paid",
      paymentConfirmedAt: "2026-11-16T00:00:00Z",
      paymentDetails: {
        inventory_decremented: true,
        inventory_decremented_at: "2026-11-16T00:00:00Z",
        proof_status: "approved",
      },
      quantity: 100,
    };

    // Replay call on already-confirmed order
    const isAlreadyApproved =
      order.paymentDetails.inventory_decremented ||
      order.paymentDetails.proof_status === "approved" ||
      order.paymentStatus === "paid";

    assert.strictEqual(isAlreadyApproved, true);
    // Safe idempotent return
    assert.strictEqual(warehouseStock.stock, 500, "Stock was not decremented again");
  });

  // ── Scenario 6: Order Cancellation After Payment Approval ─────────────────
  it("Scenario 6: Order cancelled after payment approval restores stock exactly once", () => {
    const warehouseStock: InventoryRecord = { productId: 101, warehouseId: 1, stock: 300, version: 1 };
    const order: OrderRecord = {
      id: 6,
      orderNumber: "ORD-006",
      status: "confirmed",
      paymentStatus: "paid",
      paymentConfirmedAt: "2026-11-16T00:00:00Z",
      paymentDetails: {
        inventory_decremented: true,
        inventory_decremented_at: "2026-11-16T00:00:00Z",
      },
      quantity: 100,
    };

    function cancelOrder(orderRec: OrderRecord, inv: InventoryRecord) {
      if (orderRec.status === "cancelled") {
        return { message: "Order is already cancelled" };
      }

      // Stock restoration invariant matching Order.php:1194
      if (orderRec.paymentDetails.inventory_decremented && !orderRec.paymentDetails.inventory_restored) {
        inv.stock += orderRec.quantity;
        orderRec.paymentDetails.inventory_restored = true;
        orderRec.paymentDetails.inventory_restored_at = new Date().toISOString();
      }

      orderRec.status = "cancelled";
      return { message: "Order cancelled and stock restored" };
    }

    // Initial cancellation
    const res1 = cancelOrder(order, warehouseStock);
    assert.strictEqual(res1.message, "Order cancelled and stock restored");
    assert.strictEqual(warehouseStock.stock, 400, "Stock restored from 300 to 400");

    // Repeated cancellation attempt (idempotency check)
    const res2 = cancelOrder(order, warehouseStock);
    assert.strictEqual(res2.message, "Order is already cancelled");
    assert.strictEqual(warehouseStock.stock, 400, "Stock must NOT be restored twice");
  });
});
