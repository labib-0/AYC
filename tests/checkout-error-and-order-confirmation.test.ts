import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  getCanonicalCustomerStatus,
  getOrderStatusPresentation,
  getPaymentPresentation,
  getCanonicalStepIndex,
  CanonicalCustomerStatus,
} from "../src/lib/order-status.js";
import {
  setFlashToast,
  consumeFlashToast,
  FLASH_TOAST_STORAGE_KEY,
  FLASH_TOAST_EVENT_NAME,
} from "../src/lib/flash-toast.js";

describe("AYC Prompt 3 — Checkout Error Handling, Order Confirmation & Refund Lifecycle", () => {
  test("1. GlobalToast is strictly positioned in the top-right corner with highest z-index", () => {
    const toastSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/common/GlobalToast.tsx"),
      "utf8"
    );

    // Verify top-right positioning
    assert.match(
      toastSource,
      /fixed (?:top-6 right-6|top-4 right-4 sm:top-6 sm:right-6) z-\[9999\]/,
      "GlobalToast must be positioned at top-6 right-6 (or responsive sm:top-6 sm:right-6) with z-[9999]"
    );

    // Verify support for multiple alert types
    assert.ok(toastSource.includes('case "error":'), "GlobalToast handles error toasts");
    assert.ok(toastSource.includes('case "warning":'), "GlobalToast handles warning toasts");
    assert.ok(toastSource.includes('case "success":'), "GlobalToast handles success toasts");
  });

  test("2. CheckoutModal triggers top-right toast on validation, stock, and API errors without wiping cart", () => {
    const modalSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/cart/CheckoutModal.tsx"),
      "utf8"
    );

    // Verify import and notifyCheckoutError helper
    assert.match(
      modalSource,
      /import\s+{[^}]*setFlashToast[^}]*}\s+from\s+["']@\/lib\/flash-toast["']/,
      "CheckoutModal must import setFlashToast"
    );
    assert.match(
      modalSource,
      /const\s+notifyCheckoutError\s*=\s*\([^)]*\)\s*=>\s*{[\s\S]*setFlashToast\("error"/,
      "CheckoutModal must define notifyCheckoutError calling setFlashToast('error', ...)"
    );

    // Verify stock, MOQ, price change error handlers
    assert.ok(
      modalSource.includes("INSUFFICIENT_STOCK"),
      "Handles INSUFFICIENT_STOCK errors"
    );
    assert.ok(
      modalSource.includes("INVALID_MOQ_MULTIPLE"),
      "Handles INVALID_MOQ_MULTIPLE errors"
    );
    assert.ok(
      modalSource.includes("BELOW_MOQ"),
      "Handles BELOW_MOQ errors"
    );
    assert.ok(
      modalSource.includes("PRICE_CHANGED"),
      "Handles PRICE_CHANGED errors"
    );

    // Verify that clearCart is NEVER called in catch block
    const catchIndex = modalSource.indexOf("} catch (err: any) {");
    assert.ok(catchIndex > 0, "Catch block must exist");
    const catchBlock = modalSource.slice(catchIndex, catchIndex + 2500);
    assert.ok(
      !catchBlock.includes("clearCart()"),
      "Cart must never be cleared inside catch block on error"
    );
  });

  test("3. CheckoutModal immediately redirects successful order to canonical order details view", () => {
    const modalSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/cart/CheckoutModal.tsx"),
      "utf8"
    );

    // Verify success toast dispatch
    assert.match(
      modalSource,
      /setFlashToast\(\s*["']success["'],\s*`Order #\${[^`]+} placed successfully!/,
      "Must dispatch success toast on order confirmation"
    );

    // Verify immediate redirect to /dashboard/orders/[id]
    assert.match(
      modalSource,
      /router\.push\(`\/dashboard\/orders\/\${[^`]+}`\)/,
      "Must redirect customer directly to canonical order details URL /dashboard/orders/${id}"
    );
  });

  test("4. Canonical customer order status correctly resolves REFUNDED terminal stage", () => {
    // Backend customer_status attribute = REFUNDED
    const orderWithAttribute = {
      id: "ord_101",
      customer_status: "REFUNDED",
      payment_status: "refunded",
      status: "refunded",
    } as any;
    assert.strictEqual(
      getCanonicalCustomerStatus(orderWithAttribute),
      "REFUNDED"
    );

    // Legacy fallback resolution with payment_status = refunded
    const legacyRefundedOrder = {
      id: "ord_102",
      payment_status: "refunded",
      status: "refunded",
    } as any;
    assert.strictEqual(
      getCanonicalCustomerStatus(legacyRefundedOrder),
      "REFUNDED"
    );

    // Status Presentation
    const presentation = getOrderStatusPresentation(legacyRefundedOrder);
    assert.strictEqual(presentation.key, "REFUNDED");
    assert.strictEqual(presentation.label, "Refunded");

    // Terminal step index for Refunded is -3
    assert.strictEqual(getCanonicalStepIndex("REFUNDED"), -3);
  });

  test("5. Payment Presentation supports both refunded and partially_refunded statuses", () => {
    const refundedPres = getPaymentPresentation("refunded");
    assert.strictEqual(refundedPres.label, "Refunded");

    const partiallyRefundedPres = getPaymentPresentation("partially_refunded");
    assert.strictEqual(partiallyRefundedPres.label, "Partially Refunded");

    const partialRefundAlias = getPaymentPresentation("partial_refund");
    assert.strictEqual(partialRefundAlias.label, "Partially Refunded");

    const paidPres = getPaymentPresentation("paid");
    assert.strictEqual(paidPres.label, "Paid");

    const pendingPres = getPaymentPresentation("pending");
    assert.strictEqual(pendingPres.label, "Payment Pending");
  });

  test("6. Customer Order Details view isolates refunded orders from wire payment instructions", () => {
    const pageSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/dashboard/orders/[id]/page.tsx"),
      "utf8"
    );

    // Verify isRefunded check guards pending payment
    assert.match(
      pageSource,
      /const isRefunded\s*=[\s\S]*canonicalStatus === "REFUNDED"[\s\S]*order\.payment_status === "refunded"[\s\S]*order\.status === "refunded"/,
      "isRefunded guard correctly detects refunded orders"
    );

    // Verify wire transfer form is excluded for refunded orders
    assert.match(
      pageSource,
      /!isRefunded &&[\s\S]*\(showSubmitForm \|\| order\.payment_status === "pending"/,
      "Payment submission form must not be rendered for refunded orders"
    );

    // Verify dedicated Refunded State Banner
    assert.ok(
      pageSource.includes("Wholesale Order Refunded"),
      "Dedicated terminal refunded state banner must be present"
    );
  });
});
