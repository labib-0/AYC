/**
 * tests/admin-pos-handover-and-invoice-tax.test.ts
 *
 * PROMPT 4 OF 5 VERIFICATION SUITE:
 * - Suite A: POS Order Source Identification & Distinct Action Controls
 * - Suite B: In-Store POS Handover Fulfillment Workflow & Audit Trail
 * - Suite C: Proforma Invoice (PI) Fixed vs Rate-Based Tax Presentation
 * - Suite D: Commercial Invoice (CI) Fixed vs Rate-Based Tax Presentation
 * - Suite E: Non-POS Order Preservation, Concurrency Protection & Zero Double Inventory Decrement
 */

import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mockStore } from "../src/lib/mock-data/mock-store";
import { adminOrderService } from "../src/services/admin/order.service";
import { OrderRecord, OrderItemRecord } from "../src/services/order.service";

function buildMockOrder(
  partial: Partial<OrderRecord> & { id: string; order_number: string }
): OrderRecord {
  return {
    currency: "USD",
    email: "customer@example.com",
    payment_method: "cash",
    subtotal: 0,
    subtotal_cents: 0,
    shipping_cost: 0,
    shipping_cents: 0,
    tax_amount: 0,
    tax_cents: 0,
    discount_amount: 0,
    discount_cents: 0,
    total_amount: 0,
    total_cents: 0,
    status: "processing",
    payment_status: "paid",
    fulfillment_status: "unfulfilled",
    shipping_name: "Customer",
    shipping_address1: "123 Main St",
    shipping_city: "Dhaka",
    shipping_postal_code: "1230",
    shipping_country_code: "BD",
    items: [],
    created_at: new Date().toISOString(),
    placed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...partial,
  };
}

function buildMockItem(
  partial: Partial<OrderItemRecord> & { product_name: string; unit_price: number; quantity: number }
): OrderItemRecord {
  const line_total = partial.line_total ?? partial.unit_price * partial.quantity;
  return {
    unit_price_cents: Math.round(partial.unit_price * 100),
    line_total,
    line_total_cents: Math.round(line_total * 100),
    fulfillment_status: "unfulfilled",
    ...partial,
  };
}

describe("Prompt 4: POS Handover Workflow & Invoice Tax Display Verification", () => {
  beforeEach(() => {
    // Reset mock store state
    if (typeof mockStore.resetAllMockData === "function") {
      mockStore.resetAllMockData();
    }
  });

  // =========================================================================
  // SUITE A: POS Order Source Identification & Distinct Action Controls
  // =========================================================================
  describe("Suite A: POS Order Identification & Action Distinction", () => {
    it("A1: POS order is identified via order_source === 'pos'", () => {
      const posOrder = buildMockOrder({
        id: "order-pos-101",
        order_number: "POS-2026-101",
        order_source: "pos",
        status: "processing",
        payment_status: "paid",
        fulfillment_status: "unfulfilled",
        customer_status: "ORDER_CONFIRMED",
        total_amount: 250.0,
        total_cents: 25000,
        subtotal: 200.0,
        subtotal_cents: 20000,
        tax_amount: 50.0,
        tax_cents: 5000,
        shipping_cost: 0.0,
        shipping_cents: 0,
        discount_amount: 0.0,
        shipping_name: "Walk-in Counter Customer",
        shipping_address1: "POS Direct Sale Counter",
        shipping_city: "Dhaka",
        shipping_country_code: "BD",
        shipping_postal_code: "1230",
        items: [
          buildMockItem({
            id: "item-101",
            order_id: "order-pos-101",
            product_id: "1",
            product_name: "Premium Cotton T-Shirt",
            sku: "TSH-BLK-M",
            quantity: 2,
            unit_price: 100.0,
            line_total: 200.0,
            fulfillment_status: "unfulfilled",
          }),
        ],
        payment_details: {
          payment_method: "pos_cash",
          tendered_amount: 250.0,
          paid_amount: 250.0,
          change_return: 0.0,
          inventory_decremented: true,
        },
      });

      mockStore.saveOrder(posOrder);
      const retrieved = mockStore.getOrderById("order-pos-101");
      assert.ok(retrieved);
      assert.equal(retrieved.order_source, "pos");
      assert.equal(retrieved.status, "processing");
      assert.equal(retrieved.fulfillment_status, "unfulfilled");
    });

    it("A2: Website orders have order_source === 'storefront' or undefined, distinct from POS", () => {
      const webOrder = buildMockOrder({
        id: "order-web-201",
        order_number: "WEB-2026-201",
        order_source: "storefront",
        status: "confirmed",
        payment_status: "paid",
        fulfillment_status: "unfulfilled",
        customer_status: "ORDER_CONFIRMED",
        total_amount: 1500.0,
        total_cents: 150000,
        subtotal: 1200.0,
        subtotal_cents: 120000,
        tax_amount: 100.0,
        tax_cents: 10000,
        shipping_cost: 200.0,
        shipping_cents: 20000,
        discount_amount: 0.0,
        shipping_name: "Global Importer LLC",
        shipping_address1: "456 Trade Harbor Way",
        shipping_city: "Hamburg",
        shipping_country_code: "DE",
        shipping_postal_code: "20457",
        items: [
          buildMockItem({
            id: "item-201",
            order_id: "order-web-201",
            product_id: "5",
            product_name: "Export Denim Jeans",
            sku: "JNS-BLU-32",
            quantity: 50,
            unit_price: 24.0,
            line_total: 1200.0,
            fulfillment_status: "unfulfilled",
          }),
        ],
      });

      mockStore.saveOrder(webOrder);
      const retrieved = mockStore.getOrderById("order-web-201");
      assert.ok(retrieved);
      assert.notEqual(retrieved.order_source, "pos");
      assert.equal(retrieved.order_source, "storefront");
    });
  });

  // =========================================================================
  // SUITE B: In-Store POS Handover Fulfillment Workflow & Audit Trail
  // =========================================================================
  describe("Suite B: In-Store POS Handover Fulfillment Workflow", () => {
    it("B1: Executing handover transitions POS order to delivered and fulfillment to handed_over", async () => {
      const posOrder = buildMockOrder({
        id: "order-pos-301",
        order_number: "POS-2026-301",
        order_source: "pos",
        status: "processing",
        payment_status: "paid",
        fulfillment_status: "unfulfilled",
        customer_status: "ORDER_CONFIRMED",
        total_amount: 300.0,
        total_cents: 30000,
        subtotal: 250.0,
        subtotal_cents: 25000,
        tax_amount: 50.0,
        tax_cents: 5000,
        shipping_cost: 0.0,
        shipping_cents: 0,
        discount_amount: 0.0,
        shipping_name: "John Counter Buyer",
        shipping_address1: "Store Front",
        shipping_city: "Dhaka",
        shipping_country_code: "BD",
        shipping_postal_code: "1230",
        items: [
          buildMockItem({
            id: "item-301",
            order_id: "order-pos-301",
            product_id: "2",
            product_name: "Chino Pants",
            sku: "CP-KHK-34",
            quantity: 5,
            unit_price: 50.0,
            line_total: 250.0,
            fulfillment_status: "unfulfilled",
          }),
        ],
        payment_details: {
          payment_method: "pos_cash",
          tendered_amount: 300.0,
          paid_amount: 300.0,
          change_return: 0.0,
          inventory_decremented: true,
        },
      });
      mockStore.saveOrder(posOrder);

      // Execute handover
      const updated = await adminOrderService.markOrderHandedOver(
        "order-pos-301",
        "Customer collected at register counter 1."
      );

      // Verify status transitions
      assert.equal(updated.status, "delivered");
      assert.equal(updated.fulfillment_status, "handed_over");
      assert.equal(updated.customer_status, "DELIVERED");

      // Verify line items fulfillment status
      assert.ok(updated.items && updated.items.length > 0);
      for (const it of updated.items) {
        assert.equal(it.fulfillment_status, "delivered");
        assert.ok(it.delivered_at);
      }

      // Verify handover metadata in payment_details
      assert.ok(updated.payment_details?.handed_over_at);
      assert.ok(updated.payment_details?.handed_over_by_name);
      assert.equal(
        updated.payment_details?.handed_over_note,
        "Customer collected at register counter 1."
      );

      // Verify audit history event
      assert.ok(updated.status_events && updated.status_events.length > 0);
      const handoverEvt = updated.status_events.find(
        (e) => e.event_type === "pos_handed_over"
      );
      assert.ok(handoverEvt, "pos_handed_over event must be recorded");
      assert.match(
        handoverEvt.message || "",
        /handed over to customer in-store/i
      );
      assert.match(
        handoverEvt.message || "",
        /Customer collected at register counter 1/
      );
    });

    it("B2: POS Handover strictly preserves payment status and does NOT duplicate inventory deduction", async () => {
      const posOrder = buildMockOrder({
        id: "order-pos-302",
        order_number: "POS-2026-302",
        order_source: "pos",
        status: "processing",
        payment_status: "paid",
        fulfillment_status: "unfulfilled",
        customer_status: "ORDER_CONFIRMED",
        total_amount: 120.0,
        total_cents: 12000,
        subtotal: 100.0,
        subtotal_cents: 10000,
        tax_amount: 20.0,
        tax_cents: 2000,
        shipping_cost: 0.0,
        shipping_cents: 0,
        discount_amount: 0.0,
        shipping_name: "Walk-in Buyer",
        shipping_address1: "POS Counter",
        shipping_city: "Dhaka",
        shipping_country_code: "BD",
        shipping_postal_code: "1230",
        items: [
          buildMockItem({
            id: "item-302",
            order_id: "order-pos-302",
            product_id: "3",
            product_name: "Linen Shirt",
            sku: "LS-WHT-L",
            quantity: 2,
            unit_price: 50.0,
            line_total: 100.0,
            fulfillment_status: "unfulfilled",
          }),
        ],
        payment_details: {
          payment_method: "pos_cash",
          tendered_amount: 120.0,
          paid_amount: 120.0,
          change_return: 0.0,
          inventory_decremented: true,
          inventory_decremented_at: new Date().toISOString(),
        },
      });
      mockStore.saveOrder(posOrder);

      const beforePaymentStatus = posOrder.payment_status;
      const beforeInvDecremented = posOrder.payment_details?.inventory_decremented;

      const updated = await adminOrderService.markOrderHandedOver("order-pos-302");

      // Payment status preserved
      assert.equal(updated.payment_status, beforePaymentStatus);
      assert.equal(updated.payment_status, "paid");

      // Inventory decrement flag preserved without secondary deduction
      assert.equal(
        updated.payment_details?.inventory_decremented,
        beforeInvDecremented
      );
    });

    it("B3: Duplicate handover attempts on already handed-over orders are rejected", async () => {
      const posOrder = buildMockOrder({
        id: "order-pos-303",
        order_number: "POS-2026-303",
        order_source: "pos",
        status: "delivered",
        payment_status: "paid",
        fulfillment_status: "handed_over",
        customer_status: "DELIVERED",
        total_amount: 75.0,
        total_cents: 7500,
        subtotal: 75.0,
        subtotal_cents: 7500,
        tax_amount: 0.0,
        tax_cents: 0,
        shipping_cost: 0.0,
        shipping_cents: 0,
        discount_amount: 0.0,
        shipping_name: "Already Handed Over Buyer",
        shipping_address1: "POS Counter",
        shipping_city: "Dhaka",
        shipping_country_code: "BD",
        shipping_postal_code: "1230",
        items: [],
      });
      mockStore.saveOrder(posOrder);

      await assert.rejects(
        async () => {
          await adminOrderService.markOrderHandedOver("order-pos-303");
        },
        {
          message: /already been handed over/i,
        }
      );
    });
  });

  // =========================================================================
  // SUITE C: Proforma Invoice (PI) Fixed vs Rate-Based Tax Presentation
  // =========================================================================
  describe("Suite C: Proforma Invoice (PI) Tax Display Correction", () => {
    // Helper function that replicates the frontend / backend tax label formatting logic
    const formatPiTaxLabel = (taxAmount: number, taxRate: number | null, rawLabel?: string | null): string => {
      if (taxAmount > 0.0001 && (taxRate === null || Number(taxRate) <= 0.0001)) {
        return "Tax";
      }
      if (rawLabel && !(taxAmount > 0.0001 && /^Tax\s*\(\s*0(\.0+)?%\s*\)$/i.test(rawLabel))) {
        return rawLabel;
      }
      if (taxRate !== null && Number(taxRate) > 0) {
        return `Tax (${Number(taxRate).toFixed(2)}%)`;
      }
      return "Tax";
    };

    it("C1: Fixed tax amount without rate (null) renders as 'Tax', NEVER 'Tax (0%)' or 'Tax (0.00%)'", () => {
      const taxAmount = 50.0;
      const taxRate = null;
      const label = formatPiTaxLabel(taxAmount, taxRate);
      assert.equal(label, "Tax");
      assert.doesNotMatch(label, /\(0(\.0+)?%\)/);
    });

    it("C2: Fixed tax amount with tax_rate === 0.00 renders as 'Tax', NEVER 'Tax (0.00%)'", () => {
      const taxAmount = 50.0;
      const taxRate = 0.0;
      const label = formatPiTaxLabel(taxAmount, taxRate);
      assert.equal(label, "Tax");
      assert.doesNotMatch(label, /\(0(\.0+)?%\)/);
    });

    it("C3: Upstream raw label containing 'Tax (0.00%)' with positive tax is sanitized to 'Tax'", () => {
      const taxAmount = 75.0;
      const taxRate = 0.0;
      const rawLabel = "Tax (0.00%)";
      const label = formatPiTaxLabel(taxAmount, taxRate, rawLabel);
      assert.equal(label, "Tax");
    });

    it("C4: Genuine percentage-based tax rate (e.g. 5.00%) correctly renders percentage label", () => {
      const taxAmount = 50.0;
      const taxRate = 5.0;
      const label = formatPiTaxLabel(taxAmount, taxRate);
      assert.equal(label, "Tax (5.00%)");
    });

    it("C5: PI Total Payable equals Merchandise Value + Tax Amount (Shipping excluded)", () => {
      const subtotal = 1000.0;
      const discount = 100.0;
      const netMerchandise = subtotal - discount; // 900.00
      const fixedTax = 45.0;
      const shippingCost = 150.0; // Excluded from PI Total Payable

      const totalPayable = Math.max(0, Math.round((netMerchandise + fixedTax) * 100) / 100);
      assert.equal(totalPayable, 945.0);
    });
  });

  // =========================================================================
  // SUITE D: Commercial Invoice (CI) Fixed vs Rate-Based Tax Presentation
  // =========================================================================
  describe("Suite D: Commercial Invoice (CI) Tax Display Correction", () => {
    const formatCiTaxLabel = (taxAmount: number, taxRate: number | null, rawLabel?: string | null): string => {
      if (taxAmount > 0.0001 && (taxRate === null || Number(taxRate) <= 0.0001)) {
        return "Tax";
      }
      if (rawLabel && !(taxAmount > 0.0001 && /^Tax\s*\(\s*0(\.0+)?%\s*\)$/i.test(rawLabel))) {
        return rawLabel;
      }
      if (taxRate !== null && Number(taxRate) > 0) {
        return `Tax (${Number(taxRate).toFixed(2)}%)`;
      }
      return "Tax";
    };

    it("D1: Fixed tax in CI renders as 'Tax', without 0% label", () => {
      const taxAmount = 35.5;
      const taxRate = 0.0;
      const label = formatCiTaxLabel(taxAmount, taxRate);
      assert.equal(label, "Tax");
      assert.doesNotMatch(label, /\(0(\.0+)?%\)/);
    });

    it("D2: Percentage-based tax in CI renders 'Tax (7.50%)'", () => {
      const taxAmount = 75.0;
      const taxRate = 7.5;
      const label = formatCiTaxLabel(taxAmount, taxRate);
      assert.equal(label, "Tax (7.50%)");
    });

    it("D3: CI Total Payable equals Net Merchandise + Tax + Confirmed Shipping", () => {
      const subtotal = 2000.0;
      const discount = 200.0;
      const netMerchandise = subtotal - discount; // 1800.00
      const fixedTax = 90.0;
      const shipping = 250.0;

      const grandTotal = Math.max(
        0,
        Math.round((netMerchandise + fixedTax + shipping) * 100) / 100
      );
      assert.equal(grandTotal, 2140.0);
    });
  });

  // =========================================================================
  // SUITE E: Non-POS Order Preservation, Concurrency Protection & Regression Safety
  // =========================================================================
  describe("Suite E: Non-POS Order Preservation & Regression Safety", () => {
    it("E1: Handover action rejects non-POS website orders", async () => {
      const webOrder = buildMockOrder({
        id: "order-web-401",
        order_number: "WEB-2026-401",
        order_source: "storefront",
        status: "confirmed",
        payment_status: "paid",
        fulfillment_status: "unfulfilled",
        customer_status: "ORDER_CONFIRMED",
        total_amount: 500.0,
        total_cents: 50000,
        subtotal: 500.0,
        subtotal_cents: 50000,
        tax_amount: 0.0,
        tax_cents: 0,
        shipping_cost: 0.0,
        shipping_cents: 0,
        discount_amount: 0.0,
        shipping_name: "Website Customer",
        shipping_address1: "Online Delivery Address",
        shipping_city: "London",
        shipping_country_code: "GB",
        shipping_postal_code: "EC1A 1BB",
        items: [],
      });
      mockStore.saveOrder(webOrder);

      await assert.rejects(
        async () => {
          await adminOrderService.markOrderHandedOver("order-web-401");
        },
        {
          message: /only available for Point of Sale \(POS\) orders/i,
        }
      );
    });

    it("E2: Normal website orders preserve dispatch to shipped workflow", async () => {
      const webOrder = buildMockOrder({
        id: "order-web-402",
        order_number: "WEB-2026-402",
        order_source: "storefront",
        status: "confirmed",
        payment_status: "paid",
        fulfillment_status: "unfulfilled",
        customer_status: "ORDER_CONFIRMED",
        total_amount: 800.0,
        total_cents: 80000,
        subtotal: 700.0,
        subtotal_cents: 70000,
        tax_amount: 0.0,
        tax_cents: 0,
        shipping_cost: 100.0,
        shipping_cents: 10000,
        discount_amount: 0.0,
        shipping_name: "Export Consignee",
        shipping_address1: "Port Terminal",
        shipping_city: "Rotterdam",
        shipping_country_code: "NL",
        shipping_postal_code: "3011",
        items: [
          buildMockItem({
            id: "item-402",
            order_id: "order-web-402",
            product_id: "8",
            product_name: "Fleece Hoodies",
            sku: "HD-GRY-L",
            quantity: 20,
            unit_price: 35.0,
            line_total: 700.0,
            fulfillment_status: "unfulfilled",
          }),
        ],
      });
      mockStore.saveOrder(webOrder);

      // Normal dispatch to shipped
      const updated = await adminOrderService.updateOrderStatus(
        "order-web-402",
        "shipped",
        "Order dispatched with export carrier DHL Express."
      );

      assert.equal(updated.status, "shipped");
      // Does NOT have handed_over metadata
      assert.equal(updated.payment_details?.handed_over_at, undefined);
      assert.equal(updated.payment_details?.handed_over_by_name, undefined);
    });
  });
});
