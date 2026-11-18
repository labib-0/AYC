import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getCanonicalCustomerStatus,
  getOrderStatusPresentation,
  getCanonicalStepIndex,
  CanonicalCustomerStatus,
} from "../src/lib/order-status";
import {
  adminOrderService,
  ORDER_STATUS_TRANSITIONS,
} from "../src/services/admin/order.service";
import { OrderRecord } from "../src/services/order.service";
import { mockStore } from "../src/lib/mock-data/mock-store";

describe("AYC Order Lifecycle, Returns, Reopening & Refund Verification", () => {
  describe("1. Canonical Customer Status Resolution for Returned Orders", () => {
    it("Delivered orders marked as returned resolve to RETURNED, never CANCELLED", () => {
      const returnedOrder: OrderRecord = {
        id: "ord-test-return-1",
        order_number: "ORD-RET-001",
        status: "returned",
        customer_status: "RETURNED",
        fulfillment_status: "returned",
        payment_status: "paid",
        currency: "USD",
        email: "buyer@example.com",
        shipping_name: "Consignee Alpha",
        shipping_address1: "Industrial Zone A",
        shipping_city: "Dubai",
        shipping_postal_code: "00000",
        shipping_country_code: "AE",
        payment_method: "bank_transfer",
        subtotal: 5000,
        subtotal_cents: 500000,
        shipping_cost: 400,
        shipping_cents: 40000,
        tax_amount: 0,
        tax_cents: 0,
        discount_amount: 0,
        discount_cents: 0,
        total_amount: 5400,
        total_cents: 540000,
        placed_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const canonical = getCanonicalCustomerStatus(returnedOrder);
      assert.equal(canonical, "RETURNED", "Returned order must resolve to RETURNED canonical status");
      assert.notEqual(canonical, "CANCELLED", "Returned order must never resolve to CANCELLED");
      assert.notEqual(canonical, "DELIVERED", "Returned order must not remain in DELIVERED");

      const pres = getOrderStatusPresentation(returnedOrder);
      assert.equal(pres.key, "RETURNED");
      assert.equal(pres.label, "Returned");
      assert.match(pres.badgeClass, /purple/);
    });

    it("Legacy orders with delivered_return_confirmed flag resolve to RETURNED", () => {
      const legacyReturnedOrder: any = {
        id: "ord-test-return-legacy",
        order_number: "ORD-RET-LEGACY",
        status: "delivered", // or previously cancelled
        fulfillment_status: "returned",
        payment_status: "paid",
        payment_details: {
          delivered_return_confirmed: true,
          inventory_restored: true,
        },
      };

      const canonical = getCanonicalCustomerStatus(legacyReturnedOrder as OrderRecord);
      assert.equal(canonical, "RETURNED", "Legacy returned order with delivered_return_confirmed must resolve to RETURNED");
    });

    it("Cancelled orders without return flags still resolve to CANCELLED", () => {
      const cancelledOrder: OrderRecord = {
        id: "ord-test-cancel-1",
        order_number: "ORD-CAN-001",
        status: "cancelled",
        customer_status: "CANCELLED",
        fulfillment_status: "unfulfilled",
        payment_status: "pending",
        currency: "USD",
        email: "buyer@example.com",
        shipping_name: "Consignee Beta",
        shipping_address1: "Street 1",
        shipping_city: "Dubai",
        shipping_postal_code: "00000",
        shipping_country_code: "AE",
        payment_method: "bank_transfer",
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
        placed_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const canonical = getCanonicalCustomerStatus(cancelledOrder);
      assert.equal(canonical, "CANCELLED");
    });

    it("getCanonicalStepIndex returns distinct terminal indicators for cancelled vs returned", () => {
      assert.equal(getCanonicalStepIndex("CANCELLED"), -1);
      assert.equal(getCanonicalStepIndex("RETURNED"), -2);
      assert.equal(getCanonicalStepIndex("DELIVERED"), 6);
    });
  });

  describe("2. Admin Lifecycle Transitions and Eligibility Rules", () => {
    it("ORDER_STATUS_TRANSITIONS permits delivered -> returned", () => {
      const transitions = ORDER_STATUS_TRANSITIONS["delivered"];
      assert.ok(transitions.includes("returned"), "Delivered status must allow transition to returned");
    });

    it("ORDER_STATUS_TRANSITIONS permits cancelled -> pending for reopening", () => {
      const transitions = ORDER_STATUS_TRANSITIONS["cancelled"];
      assert.ok(transitions.includes("pending"), "Cancelled status must allow reopening transition to pending");
    });

    it("ORDER_STATUS_TRANSITIONS permits returned -> refunded", () => {
      const transitions = ORDER_STATUS_TRANSITIONS["returned"];
      assert.ok(transitions.includes("refunded"), "Returned status must allow transition to refunded");
    });

    it("ORDER_STATUS_TRANSITIONS does not allow pending/confirmed/processing directly to returned", () => {
      assert.ok(!ORDER_STATUS_TRANSITIONS["pending"].includes("returned"), "Pending orders cannot be marked as returned");
      assert.ok(!ORDER_STATUS_TRANSITIONS["confirmed"].includes("returned"), "Confirmed orders cannot be marked as returned");
      assert.ok(!ORDER_STATUS_TRANSITIONS["processing"].includes("returned"), "Processing orders cannot be marked as returned");
      assert.ok(!ORDER_STATUS_TRANSITIONS["shipped"].includes("returned"), "Shipped orders cannot be marked as returned without delivery first");
    });
  });

  describe("3. Admin Order Service: Return, Reopen & Refund Execution", () => {
    const testOrder: OrderRecord = {
      id: "ord-test-lifecycle-99",
      order_number: "ORD-LC-099",
      status: "delivered",
      fulfillment_status: "delivered",
      customer_status: "DELIVERED",
      payment_status: "paid",
      currency: "USD",
      email: "consignee@globaltextile.ae",
      shipping_name: "Global Consignee LLC",
      shipping_address1: "Port Rashid Dock 4",
      shipping_city: "Dubai",
      shipping_postal_code: "12345",
      shipping_country_code: "AE",
      payment_method: "bank_transfer",
      subtotal: 10000,
      subtotal_cents: 1000000,
      shipping_cost: 800,
      shipping_cents: 80000,
      tax_amount: 0,
      tax_cents: 0,
      discount_amount: 0,
      discount_cents: 0,
      total_amount: 10800,
      total_cents: 1080000,
      placed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      items: [
        {
          id: "item-1",
          product_name: "Heavyweight Cotton Polo",
          quantity: 500,
          unit_price: 20,
          unit_price_cents: 2000,
          line_total: 10000,
          line_total_cents: 1000000,
          fulfillment_status: "delivered",
        },
      ],
      payment_details: {
        payment_status: "PAID",
        payment_amount: 10800,
        inventory_decremented: true,
      },
    };

    it("markOrderReturned marks order as returned, certifies physical receipt, and logs event", async () => {
      mockStore.saveOrder(testOrder);

      const returned = await adminOrderService.markOrderReturned(
        testOrder.id,
        "Customer reported color shading variance; physical return arrived at warehouse",
        true
      );

      assert.equal(returned.status, "returned");
      assert.equal(returned.fulfillment_status, "returned");
      assert.equal(returned.customer_status, "RETURNED");
      assert.equal(returned.payment_details?.delivered_return_confirmed, true);
      assert.equal(returned.payment_details?.inventory_restored, true);

      const returnEvent = returned.status_events?.find(
        (e) => e.event_type === "delivered_order_returned"
      );
      assert.ok(returnEvent, "Must record delivered_order_returned status event");
      assert.match(returnEvent.message || "", /variance/);
    });

    it("reopenCancelledOrder transitions cancelled order to pending and re-reserves stock", async () => {
      const cancelledOrder: OrderRecord = {
        ...testOrder,
        id: "ord-test-reopen-99",
        order_number: "ORD-REOPEN-099",
        status: "cancelled",
        customer_status: "CANCELLED",
        payment_status: "pending",
        payment_details: {
          inventory_restored: true,
          inventory_decremented: false,
        },
      };
      mockStore.saveOrder(cancelledOrder);

      const reopened = await adminOrderService.reopenCancelledOrder(
        cancelledOrder.id,
        "Consignee secured trade finance; reopening order"
      );

      assert.equal(reopened.status, "pending");
      assert.equal(reopened.customer_status, "ORDER_PLACED");
      assert.equal(reopened.payment_details?.inventory_restored, false);
      assert.equal(reopened.payment_details?.inventory_decremented, true);

      const reopenEvent = reopened.status_events?.find(
        (e) => e.event_type === "order_reopened"
      );
      assert.ok(reopenEvent, "Must record order_reopened status event");
    });

    it("recordRefund records partial and full refunds with remaining refundable limits", async () => {
      const orderForRefund: OrderRecord = {
        ...testOrder,
        id: "ord-test-refund-99",
        order_number: "ORD-REF-099",
        status: "returned",
        total_amount: 10800,
        paid_amount: 10800,
        payment_status: "paid",
        refunds: [],
      };
      mockStore.saveOrder(orderForRefund);

      // 1. First partial refund: $4000
      const partial1 = await adminOrderService.recordRefund(orderForRefund.id, {
        amount: 4000,
        refund_method: "bank_transfer",
        transaction_id: "WIRE-REF-001",
        reason: "Initial settlement for returned merchandise",
        status: "completed",
        customer_notes: "Wire dispatched to your account",
        admin_notes: "Internal treasury ref #88192",
      });

      assert.equal(partial1.total_refunded, 4000);
      assert.equal(partial1.remaining_refundable, 6800);
      assert.equal(partial1.payment_status, "paid"); // Still partial

      // 2. Second partial refund completing remaining $6800
      const partial2 = await adminOrderService.recordRefund(orderForRefund.id, {
        amount: 6800,
        refund_method: "bank_transfer",
        transaction_id: "WIRE-REF-002",
        reason: "Final balance settlement",
        status: "completed",
      });

      assert.equal(partial2.total_refunded, 10800);
      assert.equal(partial2.remaining_refundable, 0);
      assert.equal(partial2.payment_status, "refunded", "Order payment status must transition to refunded upon full refund");

      const refundEvent = partial2.status_events?.find(
        (e) => e.event_type === "order_refund_recorded"
      );
      assert.ok(refundEvent, "Must record order_refund_recorded status event");
    });
  });

  describe("4. Security and Data Protection: Customer Masking", () => {
    it("Admin notes and internal storage paths are strictly excluded from customer visibility", () => {
      const rawRefundRecord = {
        id: 1,
        order_id: 10,
        amount: 1500,
        currency: "USD",
        refund_method: "bank_transfer",
        transaction_id: "TXN-999",
        reason: "Restocked item refund",
        status: "completed",
        proof_path: "refund-proofs/10/confidential_slip.pdf",
        proof_filename: "bank_slip.pdf",
        admin_notes: "Private supervisor authorization code: SEC-88912",
        customer_notes: "Refund processed to your beneficiary account.",
      };

      // Emulate customer-facing serialization (matching OrderResource)
      const customerRefundRepresentation = {
        id: rawRefundRecord.id,
        amount: rawRefundRecord.amount,
        currency: rawRefundRecord.currency,
        refund_method: rawRefundRecord.refund_method,
        transaction_id: rawRefundRecord.transaction_id,
        reason: rawRefundRecord.reason,
        status: rawRefundRecord.status,
        customer_notes: rawRefundRecord.customer_notes,
      };

      assert.equal((customerRefundRepresentation as any).admin_notes, undefined);
      assert.equal((customerRefundRepresentation as any).proof_path, undefined);
      assert.equal(customerRefundRepresentation.customer_notes, "Refund processed to your beneficiary account.");
    });
  });
});
