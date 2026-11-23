import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  calculateApplicableUnitPrice,
  getApplicableTierLabel,
} from "../src/lib/product-pricing";
import { cartService } from "../src/services/cart.service";

console.log("==================================================================");
console.log("TESTING CART FULL STOCK AUTHORITATIVE PRICING & ZERO-DISCOUNT FIX");
console.log("==================================================================");

// Fixture matching the exact incident:
// Product: "Premium Men's Boxer (Ready Stock)"
// Standard: 200 PCS @ $1.92
// Bulk: Disabled
// Full Stock: 600 PCS available @ $1.90
const boxerIncidentProduct: any = {
  id: "34",
  name: "Premium Men's Boxer (Ready Stock)",
  slug: "calvin-klein-mens-3pack-boxer-set-wholesale",
  sku: "CAL-BOX-PRE-1151-02",
  moq: 200,
  wholesalePrice: 1.92,
  wholesale_price: 1.92,
  standardPrice: 1.92,
  standard_price: 1.92,
  price: 1.92,
  bulkPricingEnabled: false,
  bulk_pricing_enabled: false,
  bulkThreshold: null,
  bulkPrice: null,
  fullStockPrice: 1.90,
  full_stock_price: 1.90,
  configuredFullStockPrice: 1.90,
  isFullStockEligible: true,
  is_full_stock_eligible: true,
  availableStock: 600,
  stock: 600,
  fullStockQuantity: 600,
  completePackageStock: 600,
};

// 1. Authoritative Pricing Resolver across Quantity Steps
console.log("\n▶ 1. Authoritative Tier Price Steps (200, 400, 600 PCS)");

const priceAt200 = calculateApplicableUnitPrice(boxerIncidentProduct, 200, "standard");
assert.strictEqual(priceAt200, 1.92, "At 200 PCS, unit price must be $1.92 (subtotal: $384.00)");
assert.strictEqual(getApplicableTierLabel(boxerIncidentProduct, 200, "standard"), "Standard Tier");
console.log("✓ 200 PCS resolves to Standard Tier: $1.92 ($384.00 subtotal)");

const priceAt400 = calculateApplicableUnitPrice(boxerIncidentProduct, 400, "standard");
assert.strictEqual(priceAt400, 1.92, "At 400 PCS with bulk disabled, unit price must be $1.92 (subtotal: $768.00)");
assert.strictEqual(getApplicableTierLabel(boxerIncidentProduct, 400, "standard"), "Standard Tier");
console.log("✓ 400 PCS resolves to Standard Tier: $1.92 ($768.00 subtotal)");

const priceAt600 = calculateApplicableUnitPrice(boxerIncidentProduct, 600, "full_stock");
assert.strictEqual(priceAt600, 1.90, "At 600 PCS, unit price must be authoritative $1.90 (subtotal: $1,140.00)");
assert.strictEqual(getApplicableTierLabel(boxerIncidentProduct, 600, "full_stock"), "Full Stock Tier");
console.log("✓ 600 PCS resolves to Full Stock Tier: $1.90 ($1,140.00 subtotal)");

// STRICT REJECTION OF PHANTOM $1.34 / $804.00
assert.notStrictEqual(priceAt600, 1.34, "CRITICAL: Unit price must NEVER be corrupted $1.34!");
const subtotalAt600 = Math.round(priceAt600! * 600 * 100) / 100;
assert.strictEqual(subtotalAt600, 1140.00, "Subtotal for 600 PCS must be exactly $1,140.00");
assert.notStrictEqual(subtotalAt600, 804.00, "CRITICAL: Subtotal must NEVER be phantom $804.00!");
console.log("✓ Verified: 600 * $1.90 = $1,140.00 (strictly not $1.34 / $804.00)");

// 2. CartService calculateTierUnitPrice
console.log("\n▶ 2. cartService.calculateTierUnitPrice()");
const cartServicePrice600 = cartService.calculateTierUnitPrice(boxerIncidentProduct, 600, "full_stock");
assert.strictEqual(cartServicePrice600, 1.90, "cartService must resolve $1.90 for 600 PCS Full Stock");
assert.notStrictEqual(cartServicePrice600, 1.34, "cartService must NEVER resolve 1.34");
console.log("✓ cartService.calculateTierUnitPrice() correctly evaluates $1.90");

// 3. Static Code Audit: Absence of arbitrary 0.7 discount formula
console.log("\n▶ 3. Static Audit: Zero arbitrary * 0.7 discounts in codebase");
const cartServiceContent = fs.readFileSync(path.resolve(__dirname, "../src/services/cart.service.ts"), "utf-8");
assert.ok(
  !cartServiceContent.includes("* 0.7"),
  "cart.service.ts must NOT contain any '* 0.7' arbitrary discount formulas"
);
console.log("✓ Verified: src/services/cart.service.ts has NO '* 0.7'");

const mockProductsContent = fs.readFileSync(path.resolve(__dirname, "../src/lib/mock-data/mock-products.ts"), "utf-8");
assert.ok(
  !mockProductsContent.includes("* 0.7"),
  "mock-products.ts must NOT contain any '* 0.7' arbitrary discount formulas"
);
console.log("✓ Verified: src/lib/mock-data/mock-products.ts has NO '* 0.7'");

console.log("\n==================================================================");
console.log("ALL CART FULL STOCK PRICING TESTS PASSED (100% SUCCESS)");
console.log("==================================================================");
