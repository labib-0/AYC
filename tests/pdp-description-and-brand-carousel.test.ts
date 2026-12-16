/**
 * REGRESSION SUITE: PDP Product Description Relocation, View More/Less,
 * "More from [Brand]" Carousel & Borderless Main Gallery
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { normalizeToB2BProduct } from "../src/services/product.service";
import { getBrandProducts } from "../src/lib/services/products";
import { apiClient } from "../src/services/api-client";
import ProductDescriptionSection from "../src/components/product/ProductDescriptionSection";
import ProductDescriptionContent from "../src/components/product/ProductDescriptionContent";
import BrandProductsCarousel from "../src/components/product/BrandProductsCarousel";

const repoRoot = path.resolve(__dirname, "..");

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err: unknown) {
    console.error(`FAIL: ${name}`);
    console.error("  Error:", err instanceof Error ? err.message : err);
    failed++;
  }
}

async function run() {
  // 1. Structural relocation & removal of legacy "Product overview & specifications"
  await test("1.1 ProductDetailView renders ProductDescriptionSection inside .pdp-left-col directly below gallery", () => {
    const src = fs.readFileSync(
      path.join(repoRoot, "src/app/products/[slug]/ProductDetailView.tsx"),
      "utf-8"
    );

    const layoutMatch = src.match(/<div className="layout">[\s\S]*?<section className="order"/);
    assert.ok(layoutMatch, "Expected .layout followed by .order section");
    const leftBlock = layoutMatch[0];

    const galleryIdx = leftBlock.indexOf("<ProductReferenceGallery");
    const descIdx = leftBlock.indexOf("<ProductDescriptionSection");
    assert.ok(galleryIdx !== -1, "Must include ProductReferenceGallery in .layout");
    assert.ok(descIdx !== -1, "Must include ProductDescriptionSection inside .pdp-left-col");
    assert.ok(galleryIdx < descIdx, "ProductDescriptionSection must appear after ProductReferenceGallery");

    // Ensure only one ProductDescriptionSection renders and old .details / Product overview are absent
    const descCount = (src.match(/<ProductDescriptionSection\b/g) || []).length;
    assert.equal(descCount, 1, `Expected single ProductDescriptionSection render, found ${descCount}`);
    assert.equal(src.includes('<section className="details"'), false, "Old .details section under .order must be removed");
    assert.equal(src.includes("Product overview & specifications"), false, "Legacy overview block must be removed");
  });

  // 2. Main gallery border removal vs preserved thumbnail borders
  await test("1.2 Main gallery stage removes outer border while preserving thumbnail borders & active indicator", () => {
    const css = fs.readFileSync(
      path.join(repoRoot, "src/app/products/[slug]/pdp-reference.css"),
      "utf-8"
    );

    const photoBlockMatch = css.match(/\.pdp-ref \.photo\s*\{[\s\S]*?\}/);
    assert.ok(photoBlockMatch, "Expected .pdp-ref .photo CSS block");
    assert.ok(photoBlockMatch[0].includes("border: 0;"), "Main .photo stage must use border: 0;");
    assert.equal(
      photoBlockMatch[0].includes("border: 1px solid var(--pdp-line)"),
      false,
      "Main .photo stage must not retain outer line border"
    );

    const thumbBlockMatch = css.match(/\.pdp-ref \.thumb\s*\{[\s\S]*?\}/);
    const thumbActiveMatch = css.match(/\.pdp-ref \.thumb\.active\s*\{[\s\S]*?\}/);
    assert.ok(thumbBlockMatch && thumbBlockMatch[0].includes("border: 1px solid var(--pdp-line);"));
    assert.ok(thumbActiveMatch && thumbActiveMatch[0].includes("border: 2px solid var(--pdp-ink);"));
  });

  // 3. Honest normalization (no synthetic description, no fake material or sizes)
  await test("2.1 normalizeToB2BProduct preserves authentic fields and omits fabricated fallbacks", () => {
    const emptyDescProduct = normalizeToB2BProduct({
      id: 101,
      name: "Authentic Unconfigured Jacket",
      slug: "authentic-unconfigured-jacket",
      brand: "ZARA",
      brand_data: { id: 12, name: "ZARA", slug: "zara", logo_url: "/brands/zara.svg" },
      description: "",
      material: "100% Cotton",
      material_configured: false,
      sizes: [],
      moq: 150,
      stock: 900,
    });

    assert.equal(emptyDescProduct.description, "", "Empty description must not fall back to fake copy");
    assert.equal(emptyDescProduct.materialConfigured, false, "Must propagate material_configured=false");
    assert.deepEqual(emptyDescProduct.sizes, [], "Empty sizes must not fall back to fake S..2XL");
    assert.equal(emptyDescProduct.brandData?.slug, "zara", "Must preserve brandData");

    const configuredMatProduct = normalizeToB2BProduct({
      id: 102,
      name: "Authentic Cotton Tee",
      slug: "authentic-cotton-tee",
      material: "100% Cotton",
      material_configured: true,
    });
    assert.equal(configuredMatProduct.materialConfigured, true);
    assert.equal(configuredMatProduct.material, "100% Cotton");
  });

  // 4. ProductDescriptionSection structured rendering, material gating, ORIGINAL badge gating
  await test("2.2 ProductDescriptionSection renders authentic attributes, conditional ORIGINAL & Material, and omits fake placeholders", () => {
    const originalWithMaterial = normalizeToB2BProduct({
      id: 201,
      name: "Export Fleece Hoodie",
      slug: "export-fleece-hoodie",
      brand: "H&M",
      brandLogo: "/brands/hm.svg",
      designType: "ORIGINAL",
      material: "320 GSM Cotton Fleece",
      material_configured: true,
      description: "**Heavyweight fleece**\n\nExport lot verified to *AQL 2.5*.\n<script>window.__xss=1</script><img src=x onerror=\"alert(1)\">",
      moq: 200,
      fullStockQuantity: 1800,
      availableStock: 1800,
    });

    const htmlOriginal = renderToStaticMarkup(
      React.createElement(ProductDescriptionSection, {
        product: originalWithMaterial,
        fullStockQuantity: 1800,
        moqQuantity: 200,
        sizeDetailLabel: "S, M, L, XL",
        colourDetailLabel: "Charcoal, Navy",
        stockDetailLabel: "1,800 pcs",
        assortmentDetailLabel: "2 colours · 4 sizes (200 pcs matrix)",
        wishlisted: false,
        wishlistProcessing: false,
        copiedLink: false,
        onToggleWishlist: () => {},
        onCopyLink: () => {},
        onShare: () => {},
      })
    );

    assert.ok(htmlOriginal.includes("PRODUCT DESCRIPTION"));
    assert.ok(htmlOriginal.includes("Export Fleece Hoodie"));
    assert.ok(htmlOriginal.includes("1,800 pcs"));
    assert.ok(htmlOriginal.includes("200 pcs"));
    assert.ok(htmlOriginal.includes("H&amp;M"));
    assert.ok(htmlOriginal.includes("/brands/hm.svg"));
    assert.ok(htmlOriginal.includes(">ORIGINAL<"));
    assert.ok(htmlOriginal.includes("320 GSM Cotton Fleece"));
    assert.ok(htmlOriginal.includes("S, M, L, XL"));
    assert.ok(htmlOriginal.includes("Charcoal, Navy"));
    assert.ok(htmlOriginal.includes("pdp-desc-inline-brand"));
    assert.equal(htmlOriginal.includes("pdp-desc-specs-grid"), false, "Separate top spec grid must be removed");
    assert.equal(htmlOriginal.includes("View more"), false, "View more/less toggle must be absent");
    assert.ok(htmlOriginal.includes("<strong>") || htmlOriginal.includes("Heavyweight fleece"));
    assert.ok(htmlOriginal.includes("<em>") || htmlOriginal.includes("AQL 2.5"));
    assert.equal(htmlOriginal.includes("<script"), false, "Dangerous script tags must never appear");
    assert.equal(htmlOriginal.includes("onerror"), false, "Dangerous img event handlers must be stripped");

    // Master copy with unconfigured legacy material and no description/sizes/colours
    const masterCopyUnconfigured = normalizeToB2BProduct({
      id: 202,
      name: "Master Copy Cargo Trouser",
      slug: "master-copy-cargo",
      brand: "NIKE",
      designType: "MASTER COPY",
      material: "100% Cotton",
      material_configured: false,
      description: "",
      moq: 100,
      availableStock: 500,
    });

    const htmlMasterCopy = renderToStaticMarkup(
      React.createElement(ProductDescriptionSection, {
        product: masterCopyUnconfigured,
        fullStockQuantity: 500,
        moqQuantity: 100,
        sizeDetailLabel: "",
        colourDetailLabel: "",
        stockDetailLabel: "500 pcs",
        assortmentDetailLabel: "All listed sizes and colours",
        wishlisted: true,
        wishlistProcessing: false,
        copiedLink: true,
        onToggleWishlist: () => {},
        onCopyLink: () => {},
        onShare: () => {},
      })
    );

    assert.equal(htmlMasterCopy.includes(">ORIGINAL<"), false, "MASTER COPY must never show ORIGINAL badge");
    assert.equal(htmlMasterCopy.includes("100% Cotton"), false, "Unconfigured Material must be omitted completely");
    assert.equal(htmlMasterCopy.includes("Sizes:"), false, "Empty Sizes must be omitted");
    assert.equal(htmlMasterCopy.includes("Colours:"), false, "Empty Colours must be omitted");
    assert.equal(htmlMasterCopy.includes("View more"), false, "View more toggle must remain removed");
    assert.ok(htmlMasterCopy.includes("Master copy export stock"), "Condition must render inside unified description");
  });

  // 5. ProductDescriptionContent renders nothing on whitespace-only input & stays permanently expanded
  await test("2.3 ProductDescriptionContent handles whitespace-only input and rich formatting safely without collapse toggle", () => {
    const blankHtml = renderToStaticMarkup(
      React.createElement(ProductDescriptionContent, { description: "   \n  \t  " })
    );
    assert.equal(blankHtml, "", "Whitespace-only description should return null");

    const richHtml = renderToStaticMarkup(
      React.createElement(ProductDescriptionContent, {
        description: "First paragraph with **bold textile**.\n\nSecond paragraph with *combed yarn*.",
      })
    );
    assert.ok(richHtml.includes("bold textile"));
    assert.ok(richHtml.includes("combed yarn"));
    assert.equal(richHtml.includes("aria-expanded"), false, "View more/less collapse button must not render");
    assert.equal(richHtml.includes("pdp-desc-toggle-btn"), false);
  });

  // 6. getBrandProducts filters current, drafts, hidden, unpriced, unrelated brands, and duplicates
  await test("3.1 getBrandProducts enforces brand matching, current exclusion, storefront visibility & deduplication", async () => {
    const origGet = apiClient.get;
    (apiClient as unknown as { get: typeof apiClient.get }).get = (async () => ({
      data: [
        { id: 10, name: "Current ZARA Tee", slug: "current-zara-tee", brand: "ZARA", status: "published", price: 3.5 },
        { id: 11, name: "Eligible ZARA Polo", slug: "eligible-zara-polo", brand: "ZARA", status: "published", wholesale_price: 4.2, moq: 100, stock: 500 },
        { id: 11, name: "Duplicate ZARA Polo", slug: "eligible-zara-polo", brand: "ZARA", status: "published", wholesale_price: 4.2 },
        { id: 12, name: "Draft ZARA Shirt", slug: "draft-zara-shirt", brand: "ZARA", status: "draft", wholesale_price: 5.0 },
        { id: 13, name: "Hidden ZARA Jacket", slug: "hidden-zara-jacket", brand: "ZARA", status: "published", is_hidden_from_storefront: true, wholesale_price: 8.0 },
        { id: 14, name: "Unpriced ZARA Pant", slug: "unpriced-zara-pant", brand: "ZARA", status: "published", has_valid_price: false, price: 0 },
        { id: 15, name: "Unrelated Brand Hoodie", slug: "other-brand-hoodie", brand: "NIKE", status: "published", wholesale_price: 9.0 },
        { id: 16, name: "Eligible ZARA Chino", slug: "eligible-zara-chino", brand: "zara", status: "published", wholesale_price: 6.5, moq: 100, stock: 400 },
      ],
    })) as typeof apiClient.get;

    try {
      const current = normalizeToB2BProduct({ id: 10, name: "Current ZARA Tee", slug: "current-zara-tee", brand: "ZARA" });
      const results = await getBrandProducts(current, 8);
      assert.deepEqual(
        results.map((r) => String(r.id)),
        ["11", "16"],
        `Expected only eligible unique same-brand priced products, got ${JSON.stringify(results.map((r) => r.id))}`
      );
    } finally {
      (apiClient as unknown as { get: typeof apiClient.get }).get = origGet;
    }
  });

  // 7. BrandProductsCarousel hides completely when missing brand or empty/excluded products
  await test("3.2 BrandProductsCarousel returns empty markup when brand missing or no eligible siblings exist", () => {
    const emptyBrandHtml = renderToStaticMarkup(
      React.createElement(BrandProductsCarousel, {
        brandName: "",
        products: [normalizeToB2BProduct({ id: 1, name: "Test", slug: "test", brand: "ZARA", price: 5 })],
      })
    );
    assert.equal(emptyBrandHtml, "");

    const onlySelfHtml = renderToStaticMarkup(
      React.createElement(BrandProductsCarousel, {
        brandName: "ZARA",
        currentProductId: 99,
        currentProductSlug: "self-slug",
        products: [
          normalizeToB2BProduct({ id: 99, name: "Self", slug: "self-slug", brand: "ZARA", status: "published", price: 5 }),
          normalizeToB2BProduct({ id: 100, name: "Hidden", slug: "hidden", brand: "ZARA", status: "published", isHiddenFromStorefront: true, price: 5 }),
          normalizeToB2BProduct({ id: 101, name: "Draft", slug: "draft", brand: "ZARA", status: "draft", price: 5 }),
        ],
      })
    );
    assert.equal(onlySelfHtml, "", "Carousel must hide cleanly when zero eligible products remain");
  });

  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Test runner failed:", err);
  process.exit(1);
});
