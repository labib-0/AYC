import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { PosProduct, PosVariant } from "../src/services/admin/pos.service";
import {
  parsePosCustomQuantity,
  resolvePosUnitPrice,
  stepPosCartLineQuantity,
  stepPosConfigInputQuantity,
  validatePosAddToCartQuantity,
} from "../src/lib/pos-quantity";

const samplePieceProduct: PosProduct = {
  id: 113,
  name: "Classic Mens Crew T-Shirt",
  slug: "classic-mens-crew-t-shirt",
  sku: "TEX-TSH-MEN-7580",
  brand: "AYAAN",
  moq: 300,
  image_url: "/placeholder.jpg",
  has_variants: false,
  has_package_allocations: false,
  package_assortment_message: null,
  total_available_stock: 4200,
  selected_warehouse_stock: 4200,
  is_sold_out: false,
  unit_price: 10.0,
  bulk_pricing_enabled: true,
  bulk_threshold: 1000,
  bulk_price: 9.0,
  full_stock_price: 8.0,
  pricing_tiers: [
    { min_quantity: 300, max_quantity: 999, unit_price: 10.0 },
    { min_quantity: 1000, max_quantity: null, unit_price: 9.0 },
  ],
  variants: [],
  warehouse_breakdown: [],
};

const sampleVariantM: PosVariant = {
  id: 501,
  sku: "VAR-M",
  title: "Black / M",
  size: "M",
  color: "Black",
  stock: 500,
  price: 12.0,
  is_active: true,
};

const sampleVariantL: PosVariant = {
  id: 502,
  sku: "VAR-L",
  title: "Black / L",
  size: "L",
  color: "Black",
  stock: 700,
  price: 12.0,
  is_active: true,
};

const sampleVariantProduct: PosProduct = {
  ...samplePieceProduct,
  id: 201,
  name: "Custom Variant Hoodie",
  sku: "VAR-HOODIE-01",
  has_variants: true,
  has_package_allocations: false,
  total_available_stock: 1200,
  unit_price: 12.0,
  bulk_pricing_enabled: false,
  bulk_threshold: null,
  bulk_price: null,
  full_stock_price: null,
  pricing_tiers: [{ min_quantity: 300, max_quantity: null, unit_price: 12.0 }],
  variants: [sampleVariantM, sampleVariantL],
};

const samplePackageProduct: PosProduct = {
  ...samplePieceProduct,
  id: 301,
  name: "Assorted Pack Denim",
  sku: "PACK-DENIM-300",
  has_variants: false,
  has_package_allocations: true,
  total_available_stock: 1500,
  bulk_pricing_enabled: false,
  bulk_threshold: null,
  bulk_price: null,
  full_stock_price: null,
  pricing_tiers: [{ min_quantity: 300, max_quantity: null, unit_price: 18.0 }],
  unit_price: 18.0,
  variants: [],
};

test("POS Custom Quantity Parsing & Validation Suite", async (t) => {
  await t.test("1. Accepts non-MOQ-multiple custom quantity 4000 when MOQ=300 and stock=4200", () => {
    const parsed = parsePosCustomQuantity("4000");
    assert.strictEqual(parsed.ok, true);
    if (!parsed.ok) return;

    const result = validatePosAddToCartQuantity({
      product: samplePieceProduct,
      variant: null,
      quantity: parsed.quantity,
    });
    assert.strictEqual(result.ok, true);
    if (result.ok) {
      assert.strictEqual(result.quantity, 4000);
      assert.strictEqual(result.combinedQuantity, 4000);
      assert.strictEqual(result.unitPrice, 9.0, "4000 < 4200 must apply bulk tier ($9.00), not full-stock ($8.00)");
    }
  });

  await t.test("2. Accepts exact MOQ (300), MOQ+1 (301), and bulk boundary (1000)", () => {
    for (const [qty, expectedPrice] of [
      [300, 10.0],
      [301, 10.0],
      [999, 10.0],
      [1000, 9.0],
    ] as const) {
      const parsed = parsePosCustomQuantity(String(qty));
      assert.strictEqual(parsed.ok, true);
      if (!parsed.ok) continue;

      const res = validatePosAddToCartQuantity({
        product: samplePieceProduct,
        variant: null,
        quantity: parsed.quantity,
      });
      assert.strictEqual(res.ok, true, `Expected quantity ${qty} to succeed`);
      if (res.ok) {
        assert.strictEqual(res.unitPrice, expectedPrice);
      }
    }
  });

  await t.test("3. Accepts exact full stock (4200) and resolves full-stock price ($8.00)", () => {
    const res = validatePosAddToCartQuantity({
      product: samplePieceProduct,
      variant: null,
      quantity: 4200,
    });
    assert.strictEqual(res.ok, true);
    if (res.ok) {
      assert.strictEqual(res.combinedQuantity, 4200);
      assert.strictEqual(res.unitPrice, 8.0);
    }
  });

  await t.test("4. Rejects below MOQ (299) without silent fallback", () => {
    const parsed = parsePosCustomQuantity("299");
    assert.strictEqual(parsed.ok, true);
    if (!parsed.ok) return;

    const res = validatePosAddToCartQuantity({
      product: samplePieceProduct,
      variant: null,
      quantity: parsed.quantity,
    });
    assert.strictEqual(res.ok, false);
    if (!res.ok) {
      assert.ok(res.error.includes("300 pcs"), `Unexpected error: ${res.error}`);
    }
  });

  await t.test("5. Rejects exceeding available stock (4201)", () => {
    const res = validatePosAddToCartQuantity({
      product: samplePieceProduct,
      variant: null,
      quantity: 4201,
    });
    assert.strictEqual(res.ok, false);
    if (!res.ok) {
      assert.ok(res.error.includes("4200 pcs") && res.error.includes("4201 pcs"));
    }
  });

  await t.test("6. Rejects empty, zero, negative, decimal, non-numeric, and browser badInput values", () => {
    for (const [raw, bad] of [
      ["", false],
      ["   ", false],
      ["0", false],
      ["-10", false],
      ["300.5", false],
      ["4000.00", false],
      ["1e3", false],
      ["abc", false],
      ["", true],
    ] as const) {
      const parsed = parsePosCustomQuantity(raw, bad);
      assert.strictEqual(parsed.ok, false, `Expected raw='${raw}' bad=${bad} to fail`);
    }
  });

  await t.test("7. Merges matching line items and recalculates tier price (300 + 1250 = 1550 -> $9.00)", () => {
    const res = validatePosAddToCartQuantity({
      product: samplePieceProduct,
      variant: null,
      quantity: 1250,
      existingLineQuantity: 300,
    });
    assert.strictEqual(res.ok, true);
    if (res.ok) {
      assert.strictEqual(res.combinedQuantity, 1550);
      assert.strictEqual(res.unitPrice, 9.0);
    }
  });

  await t.test("8. Rejects combined cart quantity exceeding available stock (3000 + 1500 = 4500 > 4200)", () => {
    const res = validatePosAddToCartQuantity({
      product: samplePieceProduct,
      variant: null,
      quantity: 1500,
      existingLineQuantity: 3000,
    });
    assert.strictEqual(res.ok, false);
    if (!res.ok) {
      assert.ok(res.error.includes("4500 pcs") && res.error.includes("4200 pcs"));
    }
  });

  await t.test("9. Variant product enforces selected variant presence and selected variant stock ceiling", () => {
    const missingVariant = validatePosAddToCartQuantity({
      product: sampleVariantProduct,
      variant: null,
      quantity: 350,
    });
    assert.strictEqual(missingVariant.ok, false);

    const validVariant = validatePosAddToCartQuantity({
      product: sampleVariantProduct,
      variant: sampleVariantM,
      quantity: 350,
    });
    assert.strictEqual(validVariant.ok, true);

    const overVariantStock = validatePosAddToCartQuantity({
      product: sampleVariantProduct,
      variant: sampleVariantM,
      quantity: 501, // variantM stock=500, even though total_available_stock=1200
    });
    assert.strictEqual(overVariantStock.ok, false);
    if (!overVariantStock.ok) {
      assert.ok(overVariantStock.error.includes("500 pcs"));
    }
  });

  await t.test("10. Preserves exact MOQ/package multiple rule for package-assorted products", () => {
    const nonMultiplePack = validatePosAddToCartQuantity({
      product: samplePackageProduct,
      variant: null,
      quantity: 301,
    });
    assert.strictEqual(nonMultiplePack.ok, false);
    if (!nonMultiplePack.ok) {
      assert.ok(nonMultiplePack.error.includes("300 pcs"));
    }

    const validPack = validatePosAddToCartQuantity({
      product: samplePackageProduct,
      variant: null,
      quantity: 600,
    });
    assert.strictEqual(validPack.ok, true);
  });

  await t.test("11. Inline +/- config stepper and cart line +/- stepper handle custom quantities cleanly", () => {
    assert.strictEqual(
      stepPosConfigInputQuantity({
        raw: "",
        delta: 1,
        product: samplePieceProduct,
        variant: null,
      }),
      "300"
    );
    assert.strictEqual(
      stepPosConfigInputQuantity({
        raw: "4000",
        delta: 1,
        product: samplePieceProduct,
        variant: null,
      }),
      "4001"
    );
    assert.strictEqual(
      stepPosConfigInputQuantity({
        raw: "4200",
        delta: 1,
        product: samplePieceProduct,
        variant: null,
      }),
      "4200"
    );

    const cartUp = stepPosCartLineQuantity({
      product: samplePieceProduct,
      variant: null,
      currentQuantity: 4000,
      delta: 1,
    });
    assert.strictEqual(cartUp.action, "update");
    if (cartUp.action === "update") {
      assert.strictEqual(cartUp.quantity, 4001);
      assert.strictEqual(cartUp.unitPrice, 9.0);
    }

    const cartOver = stepPosCartLineQuantity({
      product: samplePieceProduct,
      variant: null,
      currentQuantity: 4200,
      delta: 1,
    });
    assert.strictEqual(cartOver.action, "unchanged");

    const cartRemoveAtMoq = stepPosCartLineQuantity({
      product: samplePieceProduct,
      variant: null,
      currentQuantity: 300,
      delta: -1,
    });
    assert.strictEqual(cartRemoveAtMoq.action, "remove");
  });

  await t.test("12. Frontend POS page binds string addQuantity and uses shared policy helpers without modulo blocker", () => {
    const posCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/efg27/pos/page.tsx"),
      "utf-8"
    );
    assert.ok(posCode.includes("useState<string>(\"1\")"));
    assert.ok(posCode.includes("parsePosCustomQuantity"));
    assert.ok(posCode.includes("validatePosAddToCartQuantity"));
    assert.ok(!posCode.includes("quantity % product.moq !== 0"));
    assert.ok(!posCode.includes("parseInt(e.target.value) || 1"));
    assert.ok(posCode.includes("pos-cart-feedback-banner"));
    assert.ok(posCode.includes("Min MOQ:"));
    // Confirm unit price helper aligns with tiered pricing
    assert.strictEqual(resolvePosUnitPrice(samplePieceProduct, null, 4000), 9.0);
  });
});
