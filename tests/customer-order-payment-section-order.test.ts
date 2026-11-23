import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ORDER_DETAILS_PAGE_PATH = path.join(
  process.cwd(),
  "src/app/dashboard/orders/[id]/page.tsx"
);

describe("Customer Order Details Page — Section Ordering Invariant", () => {
  const source = fs.readFileSync(ORDER_DETAILS_PAGE_PATH, "utf-8");

  test("Order details page source exists and is non-empty", () => {
    assert.ok(source.length > 1000, "Order details source must exist");
  });

  test("Section comments exist in authoritative sequential order", () => {
    const idxHeader = source.indexOf("1. REFINED ORDER HEADER");
    const idxLifecycle = source.indexOf("2. CANONICAL ORDER LIFECYCLE PROGRESSION");
    const idxPayment = source.indexOf("3. PAYMENT & SETTLEMENT DETAILS (PRIMARY ACTIONABLE SECTION)");
    const idxPartialDelivery = source.indexOf("4. PARTIAL DELIVERY INFORMATIVE BANNER");
    const idxPurchased = source.indexOf("5. PURCHASED PRODUCTS SECTION");
    const idxConsigneeFinancialGrid = source.indexOf("6 & 7. CONSIGNEE/SHIPPING & FINANCIAL SUMMARY");
    const idxConsignee = source.indexOf("6. CONSIGNEE & SHIPPING DESTINATION");
    const idxFinancial = source.indexOf("7. COMMERCIAL FINANCIAL SUMMARY");
    const idxDocs = source.indexOf("8. COMMERCIAL EXPORT DOCUMENTS");

    assert.ok(idxHeader !== -1, "Header section comment must exist");
    assert.ok(idxLifecycle !== -1, "Canonical lifecycle comment must exist");
    assert.ok(idxPayment !== -1, "Payment section comment must exist");
    assert.ok(idxPartialDelivery !== -1, "Partial delivery comment must exist");
    assert.ok(idxPurchased !== -1, "Purchased products comment must exist");
    assert.ok(idxConsigneeFinancialGrid !== -1, "Consignee/Financial grid comment must exist");
    assert.ok(idxConsignee !== -1, "Consignee comment must exist");
    assert.ok(idxFinancial !== -1, "Financial summary comment must exist");
    assert.ok(idxDocs !== -1, "Commercial docs comment must exist");

    // Strict sequential ordering assertion:
    // Header -> Lifecycle -> Payment -> Partial Delivery -> Purchased -> Consignee -> Financial -> Documents
    assert.ok(idxHeader < idxLifecycle, "Order header must precede lifecycle");
    assert.ok(idxLifecycle < idxPayment, "Lifecycle must precede Payment & Settlement Details");
    assert.ok(idxPayment < idxPartialDelivery, "Payment & Settlement Details must precede Partial Delivery");
    assert.ok(idxPartialDelivery < idxPurchased, "Partial delivery must precede Purchased Products");
    assert.ok(idxPurchased < idxConsigneeFinancialGrid, "Purchased products must precede Consignee/Financial grid");
    assert.ok(idxConsignee < idxFinancial, "Consignee must precede Financial summary in grid");
    assert.ok(idxFinancial < idxDocs, "Financial summary must precede Commercial Export Documents");
  });

  test("Payment section with id 'section-payment-settlement' appears immediately after lifecycle", () => {
    const idxPaymentId = source.indexOf('id="section-payment-settlement"');
    assert.ok(idxPaymentId !== -1, "Payment section id must exist");

    // Find closing div or lifecycle markers
    const idxLifecycle = source.indexOf("2. CANONICAL ORDER LIFECYCLE PROGRESSION");
    const idxPurchased = source.indexOf("5. PURCHASED PRODUCTS SECTION");

    assert.ok(idxLifecycle < idxPaymentId, "Payment DOM element must come after lifecycle");
    assert.ok(idxPaymentId < idxPurchased, "Payment DOM element must come before purchased products");
  });
});
