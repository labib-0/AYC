import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calculateApplicableUnitPrice, resolveStorefrontPricingTiers } from "../src/lib/product-pricing";
import { normalizeToB2BProduct, toStorefrontProduct } from "../src/services/product.service";
import {
  calculatePerPieceOrderShipping,
  evaluateProductShippingMethodAvailability,
  resolveProductPerPieceShippingRate,
} from "../src/lib/shipping-calculator";

const source = readFileSync("src/app/products/[slug]/ProductDetailView.tsx", "utf8");
const css = readFileSync("src/app/products/[slug]/pdp-reference.css", "utf8");
const gallery = readFileSync("src/components/product/ProductReferenceGallery.tsx", "utf8");
const product = {
  id: "contract-product", name: "Contract product", moq: 100,
  availableStock: 1550, standardPrice: 5, bulkPricingEnabled: true,
  bulkThreshold: 500, bulkPrice: 4.5, fullStockPrice: 4,
};

test("current PDP offers selectable MOQ, bulk and full-stock cards with quantity inputs", () => {
  for (const id of ["moqCard", "bulkCard", "fullCard"]) assert.ok(source.includes(`id="${id}"`));
  for (const handler of ["handleSelectStandard", "handleSelectBulk", "handleSelectFullStock"]) {
    assert.ok(source.includes(`onChange={${handler}}`));
  }
  assert.ok(source.includes('aria-label="MOQ order quantity"'));
  assert.ok(source.includes('aria-label="Bulk order quantity"'));
  assert.ok(source.includes('id="add-to-cart-button"'));
  assert.ok(source.includes("disabled={isCartActionDisabled}"));
  assert.ok(!source.includes('id="add-to-rfq-button"'));
});

test("authoritative prices select standard, bulk and exact full-stock quantities", () => {
  assert.equal(calculateApplicableUnitPrice(product, 100), 5);
  assert.equal(calculateApplicableUnitPrice(product, 500), 4.5);
  assert.equal(calculateApplicableUnitPrice(product, 1550), 4);
  assert.equal(calculateApplicableUnitPrice(product, 1500), 4.5);
  const tiers = resolveStorefrontPricingTiers(product);
  assert.equal(tiers.fullStockQuantity, 1550);
  assert.equal(tiers.fullStockTotal, 6200);
  assert.equal(tiers.bulkVisible, true);
});

test("unconfigured and unavailable tiers do not expose internal cost prices", () => {
  assert.equal(calculateApplicableUnitPrice({ moq: 100, cost_price: 2 }, 100), null);
  assert.equal(resolveStorefrontPricingTiers({ ...product, bulkPricingEnabled: false }).bulkVisible, false);
  assert.equal(resolveStorefrontPricingTiers({ ...product, availableStock: 200 }).bulkVisible, false);
  assert.equal(resolveStorefrontPricingTiers({ ...product, availableStock: 0 }).fullStockVisible, false);
});

test("pre-orders retain bulk ordering without claiming physical full-stock availability", () => {
  const preorder = resolveStorefrontPricingTiers({ ...product, availableStock: 0, isPreorder: true });
  assert.equal(preorder.bulkVisible, true);
  assert.equal(preorder.fullStockVisible, false);
  assert.ok(source.includes('if (selectedOrderTier !== "full_stock")'));
  assert.ok(source.includes("activeQuantity % rawMoq !== 0"));
  assert.ok(source.includes("activeQuantity > effectiveStock"));
  assert.ok(source.includes("isPreorder\n      ? Number.MAX_SAFE_INTEGER"));
});

test("identity, stock and specifications use the current description section", () => {
  const purchase = source.slice(source.indexOf('<section className="order"'));
  const heading = purchase.indexOf('<h1 className="product-title">');
  const tiers = purchase.indexOf('aria-labelledby="order-type-title"');
  assert.ok(heading >= 0 && tiers > heading);
  assert.ok(!purchase.slice(heading, tiers).includes("formatPrice("));
  assert.ok(source.includes("<ProductDescriptionSection"));
  assert.ok(source.includes("fullStockQuantity={fullStockQtyDisplay}"));
  assert.ok(source.includes("moqQuantity={rawMoq}"));
  for (const action of ["onToggleWishlist", "onCopyLink", "onShare"]) assert.ok(source.includes(`${action}={`));
});

test("both product normalizers preserve manual size and colour independently of variants", () => {
  const input = {
    ...product,
    size_description: "28–38",
    colour_description: "Olive, Red, Navy",
    sizes: ["S", "M", "L"],
    variants: [{ color: "Indigo", size: "S", stock: 100 }],
  };
  for (const normalize of [normalizeToB2BProduct, toStorefrontProduct]) {
    const result = normalize(input);
    assert.equal(result.sizeDescription, "28–38");
    assert.equal(result.colourDescription, "Olive, Red, Navy");
  }
});

test("both product normalizers leave unset manual specifications empty", () => {
  const input = {
    ...product,
    size_description: null,
    colour_description: null,
    sizes: ["S", "M", "L"],
    variants: [{ color: "White", size: "S", stock: 100 }],
  };
  for (const normalize of [normalizeToB2BProduct, toStorefrontProduct]) {
    const result = normalize(input);
    assert.equal(result.sizeDescription, undefined);
    assert.equal(result.colourDescription, undefined);
  }
});

test("assortment visibility and custom message remain independent of product visibility", () => {
  for (const normalize of [normalizeToB2BProduct, toStorefrontProduct]) {
    for (const hidden of [false, true]) {
      for (const assortmentVisible of [false, true]) {
        const result = normalize({
          ...product,
          is_hidden_from_storefront: hidden,
          package_assortment_visible: assortmentVisible,
          package_assortment_message: "Custom buyer allocation disclaimer.",
        });
        assert.equal(result.isHiddenFromStorefront, hidden);
        assert.equal(result.packageAssortmentVisible, assortmentVisible);
        assert.equal(result.packageAssortmentMessage, "Custom buyer allocation disclaimer.");
      }
    }
  }
});

test("assortment rendering rejects corrupt records and empty matrices", () => {
  assert.ok(source.includes('"__PHP_Incomplete_Class_Name" in'));
  assert.ok(source.includes("sanitizeArrayRecords<B2BProductVariant>"));
  assert.ok(source.includes("sanitizeArrayRecords<PackageAllocation>"));
  assert.ok(source.includes("matrixData.grandTotal > 0"));
  assert.ok(source.includes("matrixData && hasPackageAssortmentMatrix && isAssortmentVisible"));
  assert.ok(source.includes("resolvedAssortmentMessage"));
});

test("current gallery preserves mobile fullscreen portal and 4:5 media", () => {
  assert.ok(gallery.includes("createPortal("));
  assert.ok(gallery.includes("document.body"));
  assert.ok(gallery.includes("100dvh"));
  assert.ok(gallery.includes("onPointerCancel"));
  assert.match(css, /aspect-ratio:\s*4\s*\/\s*5/);
  assert.match(css, /grid-template-columns:\s*1fr/);
});

test("single-pool product form protects initial stock with inventory permission", () => {
  const form = readFileSync("src/components/admin/products/form/ProductForm.tsx", "utf8");
  const pricing = readFileSync("src/components/admin/products/form/ProductPricingSection.tsx", "utf8");
  assert.ok(form.includes('can("inventory.adjust")'));
  assert.ok(form.includes("initial_stock: isEdit ? undefined"));
  assert.ok(form.includes("onStockChange={(val) =>"));
  assert.ok(form.includes("canAdjustInventory={canAdjustInventory}"));
  assert.ok(!form.includes("<ProductInventorySection"));
  assert.ok(pricing.includes('id="pricing-full-stock-initial-stock-input"'));
  assert.ok(pricing.includes("Initial stock setup requires the Inventory Adjust permission."));
});

test("shipping country overrides resolve independently for courier and sea cargo", () => {
  const shippingProduct = { ...product,
    shipping_door_to_door_default_usd: 2, shipping_sea_cargo_default_usd: 0.5,
    shipping_country_rates: [{ country_code: "US", door_to_door_price_usd: 1.5, sea_cargo_price_usd: 0.75, is_active: true }],
  };
  assert.equal(resolveProductPerPieceShippingRate(shippingProduct, "door_to_door", "US").rateUsd, 1.5);
  assert.equal(resolveProductPerPieceShippingRate(shippingProduct, "sea_cargo", "US").rateUsd, 0.75);
  assert.equal(resolveProductPerPieceShippingRate(shippingProduct, "sea_cargo", "GB").rateUsd, 0.5);
  assert.equal(evaluateProductShippingMethodAvailability({ ...shippingProduct, shipping_sea_cargo_default_usd: 0, shipping_country_rates: [] }, "US").seaCargoAvailableForCountry, false);
});

test("paid per-piece shipping enters payable total while FOB adds no freight", () => {
  const lines = [{ product: { ...product, shipping_door_to_door_default_usd: 2 }, quantity: 100, unitPrice: 5 }];
  const courier = calculatePerPieceOrderShipping(lines, "door_to_door", "US");
  assert.equal(courier.available, true);
  assert.equal(courier.shippingCost, 200);
  assert.equal(courier.totalPayable, 700);
  const fob = calculatePerPieceOrderShipping(lines, "fob", "US");
  assert.equal(fob.available, true);
  assert.equal(fob.totalPayable, 500);
  assert.equal(fob.shippingIncludedInPayable, false);
});
