import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateApplicableUnitPrice,
  getApplicableTierLabel,
  getDefaultEligibleMoqUnitPrice,
} from "../src/lib/product-pricing";

describe("WHOLESALE PRICING TIER RECALCULATION & SYNCHRONIZATION SUITE", () => {
  // Test Case 1: Product with 2,100 available pcs, MOQ 300, Standard $1.92, Full Stock $1.90
  const productA = {
    id: "prod-boxer-2100",
    name: "Premium Men's Boxer (Ready Stock)",
    slug: "premium-mens-boxer",
    moq: 300,
    price: 1.92,
    wholesalePrice: 1.92,
    standardPrice: 1.92,
    availableStock: 2100,
    stock: 2100,
    completePackageStock: 2100,
    fullStockQuantity: 2100,
    configuredFullStockPrice: 1.90,
    fullStockPrice: 1.90,
    isFullStockEligible: true,
    bulkPricingEnabled: false,
    bulkThreshold: null,
    bulkPrice: null,
  };

  it("1. Selecting MOQ (300 pcs) displays Standard Tier @ $1.92", () => {
    const tier = getApplicableTierLabel(productA, 300);
    const price = calculateApplicableUnitPrice(productA, 300);
    assert.equal(tier, "Standard Tier");
    assert.equal(price, 1.92);
  });

  it("2. Selecting intermediate quantity (600 pcs) displays Standard Tier @ $1.92", () => {
    const tier = getApplicableTierLabel(productA, 600);
    const price = calculateApplicableUnitPrice(productA, 600);
    assert.equal(tier, "Standard Tier");
    assert.equal(price, 1.92);
  });

  it("3. Selecting all 2,100 available pieces displays Full Stock Tier @ $1.90 with subtotal $3,990.00", () => {
    const tier = getApplicableTierLabel(productA, 2100);
    const price = calculateApplicableUnitPrice(productA, 2100);
    assert.equal(tier, "Full Stock Tier");
    assert.equal(price, 1.90);
    const subtotal = Math.round((price ?? 0) * 2100 * 100) / 100;
    assert.equal(subtotal, 3990.00);
  });

  // Test Case 2: Multi-Tier Product (Standard, Bulk, Full Stock)
  const productB = {
    id: "prod-multi-tier",
    name: "Cotton Crew Neck T-Shirt",
    slug: "cotton-crew-neck-t-shirt",
    moq: 300,
    standardPrice: 2.50,
    wholesalePrice: 2.50,
    price: 2.50,
    bulkPricingEnabled: true,
    bulkThreshold: 1000,
    bulkPrice: 2.10,
    availableStock: 2100,
    stock: 2100,
    completePackageStock: 2100,
    fullStockQuantity: 2100,
    configuredFullStockPrice: 1.80,
    fullStockPrice: 1.80,
    isFullStockEligible: true,
  };

  it("4. Multi-tier: Quantity < Bulk Threshold (500 pcs) applies Standard Tier @ $2.50", () => {
    const tier = getApplicableTierLabel(productB, 500);
    const price = calculateApplicableUnitPrice(productB, 500);
    assert.equal(tier, "Standard Tier");
    assert.equal(price, 2.50);
  });

  it("5. Multi-tier: Quantity >= Bulk Threshold (1,000 pcs) immediately qualifies for Bulk Tier @ $2.10", () => {
    const tier = getApplicableTierLabel(productB, 1000);
    const price = calculateApplicableUnitPrice(productB, 1000);
    assert.equal(tier, "Bulk Tier");
    assert.equal(price, 2.10);
    const subtotal = Math.round((price ?? 0) * 1000 * 100) / 100;
    assert.equal(subtotal, 2100.00);
  });

  it("6. Multi-tier: Quantity between Bulk and Full Stock (1,500 pcs) remains Bulk Tier @ $2.10", () => {
    const tier = getApplicableTierLabel(productB, 1500);
    const price = calculateApplicableUnitPrice(productB, 1500);
    assert.equal(tier, "Bulk Tier");
    assert.equal(price, 2.10);
  });

  it("7. Multi-tier: Full Stock (2,100 pcs) takes precedence over Bulk Tier and selects Full Stock Tier @ $1.80", () => {
    // Both bulk condition (2100 >= 1000) and full stock condition (2100 === 2100) are met
    // Full Stock MUST take precedence over Bulk!
    const tier = getApplicableTierLabel(productB, 2100);
    const price = calculateApplicableUnitPrice(productB, 2100);
    assert.equal(tier, "Full Stock Tier");
    assert.equal(price, 1.80);
    const subtotal = Math.round((price ?? 0) * 2100 * 100) / 100;
    assert.equal(subtotal, 3780.00);
  });

  it("8. Stepping quantity downward dynamically recalculates tier: 2,100 -> 1,500 -> 300", () => {
    // 2,100 -> Full Stock
    assert.equal(getApplicableTierLabel(productB, 2100), "Full Stock Tier");
    assert.equal(calculateApplicableUnitPrice(productB, 2100), 1.80);

    // Step down to 1,500 -> Bulk Tier
    assert.equal(getApplicableTierLabel(productB, 1500), "Bulk Tier");
    assert.equal(calculateApplicableUnitPrice(productB, 1500), 2.10);

    // Step down to 300 -> Standard Tier
    assert.equal(getApplicableTierLabel(productB, 300), "Standard Tier");
    assert.equal(calculateApplicableUnitPrice(productB, 300), 2.50);
  });

  it("9. Disabled Bulk Tier is ignored and falls back to Standard Tier", () => {
    const productDisabledBulk = {
      ...productB,
      bulkPricingEnabled: false,
    };
    const tier = getApplicableTierLabel(productDisabledBulk, 1500);
    const price = calculateApplicableUnitPrice(productDisabledBulk, 1500);
    assert.equal(tier, "Standard Tier");
    assert.equal(price, 2.50);
  });

  it("10. Full Stock Price cannot exceed Standard Price (guard against misconfiguration)", () => {
    const productHighFs = {
      ...productA,
      standardPrice: 2.00,
      configuredFullStockPrice: 2.50, // Misconfigured higher than standard
      fullStockPrice: 2.50,
    };
    const price = calculateApplicableUnitPrice(productHighFs, 2100);
    assert.equal(price, 2.00, "Full stock price must clamp to standard price if higher");
  });

  it("11. Intermediate pricing_tiers array correctly maps to Bulk Tier for volume purchases", () => {
    const productWithTiers = {
      id: "prod-tiers",
      name: "Chino Pants",
      moq: 100,
      standardPrice: 10.00,
      availableStock: 5000,
      pricingTiers: [
        { minQuantity: 100, maxQuantity: 499, unitPrice: 10.00 },
        { minQuantity: 500, maxQuantity: 1999, unitPrice: 8.50 },
        { minQuantity: 2000, maxQuantity: null, unitPrice: 7.00 },
      ],
    };
    assert.equal(getApplicableTierLabel(productWithTiers, 100), "Standard Tier");
    assert.equal(calculateApplicableUnitPrice(productWithTiers, 100), 10.00);

    assert.equal(getApplicableTierLabel(productWithTiers, 500), "Bulk Tier");
    assert.equal(calculateApplicableUnitPrice(productWithTiers, 500), 8.50);

    assert.equal(getApplicableTierLabel(productWithTiers, 2500), "Bulk Tier");
    assert.equal(calculateApplicableUnitPrice(productWithTiers, 2500), 7.00);
  });
});
