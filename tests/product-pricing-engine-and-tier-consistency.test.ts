import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  getDefaultEligibleMoqUnitPrice,
  calculateApplicableUnitPrice,
  getApplicableTierLabel,
  getLowestValidCustomerUnitPrice,
  formatProductTilePrice,
} from "../src/lib/product-pricing";
import { toStorefrontProduct } from "../src/services/product.service";

console.log("==================================================");
console.log("TESTING WHOLESALE TIER PRICING ENGINE & CARD CONSISTENCY");
console.log("==================================================");

// Fixture matching the real Calvin Klein Boxer product from Screenshot 3
const boxerProductFixture = {
  id: "245",
  name: "Premium Men's Boxer (Ready Stock)",
  slug: "calvin-klein-mens-3pack-boxer-set-wholesale",
  sku: "CAL-BOX-PRE-1151-02",
  moq: 200,
  wholesale_price: 1.92,
  wholesalePrice: 1.92,
  standard_price: 1.92,
  standardPrice: 1.92,
  full_stock_price: 1.90,
  fullStockPrice: 1.90,
  is_full_stock_eligible: true,
  isFullStockEligible: true,
  bulk_pricing_enabled: false,
  bulkPricingEnabled: false,
  bulk_threshold: null,
  bulkThreshold: null,
  bulk_price: null,
  bulkPrice: null,
  stock: 1000,
  available_stock: 1000,
  availableStock: 1000,
  full_stock_quantity: 1000,
  fullStockQuantity: 1000,
  pricing_tiers: [
    { min_quantity: 200, max_quantity: null, unit_price: 1.92 },
  ],
  pricingTiers: [
    { min_quantity: 200, max_quantity: null, unit_price: 1.92 },
  ],
};

// 1. DEFAULT ELIGIBLE MOQ UNIT PRICE (CARD DISPLAY)
console.log("\n▶ 1. Default Eligible MOQ Unit Price Evaluation");

const defaultMoqPrice = getDefaultEligibleMoqUnitPrice(boxerProductFixture);
assert.strictEqual(
  defaultMoqPrice,
  1.92,
  "Product card must display eligible MOQ unit price ($1.92), NOT full-stock price ($1.90)"
);
console.log("✓ Default eligible MOQ unit price is $1.92");

const tilePrice = formatProductTilePrice(boxerProductFixture);
assert.strictEqual(
  tilePrice.priceText,
  "$1.92",
  "Formatted card tile price text must be '$1.92'"
);
assert.strictEqual(
  tilePrice.numericPrice,
  1.92,
  "Formatted card numeric price must be 1.92"
);
console.log("✓ Formatted card tile price is '$1.92' (valid, numeric 1.92)");

const lowestPrice = getLowestValidCustomerUnitPrice(boxerProductFixture);
assert.strictEqual(
  lowestPrice,
  1.90,
  "Lowest customer unit price reference is $1.90"
);
console.log("✓ Lowest customer unit price reference ($1.90) is preserved");

// 2. QUANTITY-BASED TIER PRICE ENGINE
console.log("\n▶ 2. Quantity-Based Tier Price Resolution Engine");

// Standard MOQ quantity: 200 pcs
const priceAtMoq = calculateApplicableUnitPrice(boxerProductFixture, 200);
assert.strictEqual(priceAtMoq, 1.92, "Quantity 200 pcs must evaluate to $1.92");
assert.strictEqual(getApplicableTierLabel(boxerProductFixture, 200), "Standard Tier");
console.log("✓ Quantity 200 pcs evaluates to $1.92 (Standard Tier)");

// Intermediate quantity: 400 pcs (multiple of MOQ)
const priceAt400 = calculateApplicableUnitPrice(boxerProductFixture, 400);
assert.strictEqual(priceAt400, 1.92, "Quantity 400 pcs must evaluate to $1.92");
assert.strictEqual(getApplicableTierLabel(boxerProductFixture, 400), "Standard Tier");
console.log("✓ Quantity 400 pcs evaluates to $1.92 (Standard Tier)");

// Attempting full_stock pricing mode with non-qualifying quantity (200 pcs)
const priceAtMoqWithFullStockMode = calculateApplicableUnitPrice(boxerProductFixture, 200, "full_stock");
assert.strictEqual(priceAtMoqWithFullStockMode, 1.92, "pricingMode='full_stock' with 200 pcs must fall through to $1.92");
console.log("✓ pricingMode='full_stock' with 200 pcs safely falls through to $1.92");

// Qualifying full-stock quantity: 1,000 pcs
const priceAtFullStock = calculateApplicableUnitPrice(boxerProductFixture, 1000);
assert.strictEqual(priceAtFullStock, 1.90, "Quantity 1,000 pcs must evaluate to full-stock price ($1.90)");
assert.strictEqual(getApplicableTierLabel(boxerProductFixture, 1000), "Full Stock Tier");
console.log("✓ Quantity 1,000 pcs evaluates to $1.90 (Full Stock Tier)");

// 3. DISABLED BULK TIER IS IGNORED
console.log("\n▶ 3. Disabled Bulk Tier Handling");
const disabledBulkProduct = {
  ...boxerProductFixture,
  bulk_pricing_enabled: false,
  bulkPricingEnabled: false,
  bulk_threshold: 400,
  bulkThreshold: 400,
  bulk_price: 1.85,
  bulkPrice: 1.85,
};
const priceAtBulkQty = calculateApplicableUnitPrice(disabledBulkProduct, 600);
assert.strictEqual(priceAtBulkQty, 1.92, "Disabled bulk tier must be completely ignored; price remains $1.92");
console.log("✓ Disabled bulk tier is completely ignored");

// 4. ACTIVE BULK TIER WHEN ENABLED
console.log("\n▶ 4. Active Bulk Tier When Enabled");
const enabledBulkProduct = {
  ...boxerProductFixture,
  bulk_pricing_enabled: true,
  bulkPricingEnabled: true,
  bulk_threshold: 400,
  bulkThreshold: 400,
  bulk_price: 1.85,
  bulkPrice: 1.85,
};
const priceWithActiveBulk = calculateApplicableUnitPrice(enabledBulkProduct, 600);
assert.strictEqual(priceWithActiveBulk, 1.85, "Active bulk tier must apply $1.85 for quantity >= 400");
assert.strictEqual(getApplicableTierLabel(enabledBulkProduct, 600), "Bulk Tier");
console.log("✓ Active bulk tier correctly applies $1.85 (Bulk Tier)");

// 5. STOREFRONT SERVICE TRANSFORMATION
console.log("\n▶ 5. Storefront Product Service Mapping");
const storefrontProduct = toStorefrontProduct(boxerProductFixture);
assert.strictEqual(storefrontProduct.price, 1.92, "toStorefrontProduct sets .price to $1.92 (MOQ price)");
assert.strictEqual(storefrontProduct.defaultEligibleMoqUnitPrice, 1.92, "toStorefrontProduct sets .defaultEligibleMoqUnitPrice to 1.92");
assert.strictEqual(storefrontProduct.lowestCustomerUnitPrice, 1.90, "toStorefrontProduct sets .lowestCustomerUnitPrice to 1.90");
assert.strictEqual(storefrontProduct.fullStockPrice, 1.90, "toStorefrontProduct preserves fullStockPrice as 1.90");
console.log("✓ toStorefrontProduct maps default eligible MOQ unit price to .price and preserves tier prices");

// 6. COMPONENT SOURCE CODE STATIC INSPECTION
console.log("\n▶ 6. Component Static Code Inspection");
const rootDir = path.resolve(__dirname, "..");

// ProductCard.tsx
const cardSrc = fs.readFileSync(path.join(rootDir, "src/components/product/ProductCard.tsx"), "utf8");
assert(cardSrc.includes("getDefaultEligibleMoqUnitPrice"), "ProductCard must use getDefaultEligibleMoqUnitPrice");
assert(cardSrc.includes("data-product-price"), "ProductCard must include data-product-price");
console.log("✓ ProductCard.tsx inspected: uses getDefaultEligibleMoqUnitPrice");

// ProductQuickAddModal.tsx
const modalSrc = fs.readFileSync(path.join(rootDir, "src/components/product/ProductQuickAddModal.tsx"), "utf8");
assert(modalSrc.includes("calculateApplicableUnitPrice"), "ProductQuickAddModal must use calculateApplicableUnitPrice");
assert(modalSrc.includes("applicableUnitPrice"), "ProductQuickAddModal must compute applicableUnitPrice");
assert(modalSrc.includes("applicableLineTotal"), "ProductQuickAddModal must compute applicableLineTotal");
console.log("✓ ProductQuickAddModal.tsx inspected: dynamically computes tier price and line total");

// ProductDetailView.tsx
const detailSrc = fs.readFileSync(path.join(rootDir, "src/app/products/[slug]/ProductDetailView.tsx"), "utf8");
assert(!detailSrc.includes("Optional, disabled"), "ProductDetailView must hide disabled bulk tier instead of showing 'Optional, disabled'");
assert(!detailSrc.includes('disabledText="Not configured"'), "ProductDetailView must not render disabled 'Not configured' bulk row");
assert(detailSrc.includes("resolveStorefrontPricingTiers"), "ProductDetailView must use resolveStorefrontPricingTiers");
console.log("✓ ProductDetailView.tsx inspected: unavailable bulk tier row is completely hidden");

console.log("\n==================================================");
console.log("ALL WHOLESALE TIER PRICING TESTS PASSED SUCCESSFULLY!");
console.log("==================================================");
