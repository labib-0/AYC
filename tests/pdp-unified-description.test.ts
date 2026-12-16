import { describe, it } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { composePdpDescriptionText } from "@/lib/product-description-display";
import {
  buildProductDescriptionTemplate,
  syncProductDescription,
} from "@/lib/product-description-template";
import { normalizeToB2BProduct } from "@/services/product.service";
import ProductDescriptionSection from "@/components/product/ProductDescriptionSection";
import ProductDescriptionContent from "@/components/product/ProductDescriptionContent";

describe("PDP Unified Product Description & Smart Spec Merging", () => {
  it("adds Product, Brand (Original), missing Material/Condition/Assortment, and blank-line breaks on Q/S s.Oliver layout", () => {
    const raw = [
      "Original Q/S by s.Oliver women’s graphic T-shirts with short sleeves and assorted front prints. This lot is for T-shirts only.",
      "",
      "**Stock:** 2,000 pcs, intact goods",
      "**Colours:** 4–5 assorted colours",
      "**Sizes:** S–4XL / 38–52",
      "**Minimum order:** 300 pcs at USD 1.50/pc (USD 450)",
      "**Full lot:** 2,000 pcs at USD 1.50/pc (USD 3,000)",
      "**Packing:** 7 pcs per kg; 120 pcs per full carton.",
    ].join("\n");

    const composed = composePdpDescriptionText({
      rawDescription: raw,
      productName: "Q/S by s.Oliver Women’s Graphic T-Shirts",
      brandName: "Q/S by s.Oliver",
      designType: "ORIGINAL",
      material: "100% Cotton",
      stockLabel: "2,000 pcs",
      coloursLabel: "4–5 assorted colours",
      sizesLabel: "S–4XL / 38–52",
      assortmentLabel: "All listed sizes and colours, subject to stock mix",
      assortmentNote: "Each package includes a mixed assortment of all available colours and sizes.",
    });

    assert.ok(composed.includes("**Product:** Q/S by s.Oliver Women’s Graphic T-Shirts"));
    assert.ok(composed.includes("**Brand:** Q/S by s.Oliver (Original)"));
    assert.ok(composed.includes("**Sizes:** S–4XL / 38–52\n\n**Minimum order:** 300 pcs"), "Blank line must follow Sizes");
    assert.ok(composed.includes("**Full lot:** 2,000 pcs at USD 1.50/pc (USD 3,000)\n\n**Packing:** 7 pcs"), "Blank line must follow Full lot");
    assert.ok(composed.includes("**Material:** 100% Cotton"));
    assert.ok(composed.includes("**Condition:** Original branded stock"));
    assert.ok(composed.includes("**Assortment:** All listed sizes and colours, subject to stock mix"));
    assert.ok(composed.includes("Each package includes a mixed assortment"));

    // Already-present Stock, Colours, Sizes must NOT be duplicated at the bottom
    assert.strictEqual((composed.match(/\*\*Stock:\*\*/g) || []).length, 1);
    assert.strictEqual((composed.match(/\*\*Colours:\*\*/g) || []).length, 1);
    assert.strictEqual((composed.match(/\*\*Sizes:\*\*/g) || []).length, 1);
  });

  it("fills empty template keys (Quantity: / Colors:) without leaving dangling blanks or double spacing", () => {
    const raw = [
      "Item: Men's Pullover Hoodie (CVC)",
      "Brand: Gap",
      "",
      "Quantity: ",
      "Colors: ",
      "Sizes: S to XL",
      "Materials: 60% cotton 40% Polyester",
    ].join("\n");

    const composed = composePdpDescriptionText({
      rawDescription: raw,
      productName: "Men's Pullover Hoodie (CVC)",
      brandName: "Gap",
      designType: "ORIGINAL",
      material: "60% cotton 40% Polyester",
      stockLabel: "1,200 pcs",
      coloursLabel: "Mixed",
      sizesLabel: "S to XL",
      assortmentLabel: "All listed sizes and colours, subject to stock mix",
    });

    assert.ok(!composed.includes("Quantity: \n"));
    assert.ok(!composed.includes("Colors: \n"));
    assert.ok(!composed.includes("\n\n\n"));
    assert.ok(composed.includes("**Stock:** 1,200 pcs"));
    assert.ok(composed.includes("**Colours:** Mixed"));
    assert.ok(composed.includes("**Condition:** Original branded stock"));
    assert.ok(composed.includes("**Assortment:** All listed sizes and colours, subject to stock mix"));
    assert.strictEqual((composed.match(/Materials?:/gi) || []).length, 1);
  });

  it("removes separate top spec rows and View more/less toggle while rendering unified description card", () => {
    const product = normalizeToB2BProduct({
      id: 331,
      name: "Q/S by s.Oliver Women’s Graphic T-Shirts",
      slug: "qs-tshirt",
      brand: "Q/S by s.Oliver",
      brandLogo: "/brands/soliver.svg",
      designType: "ORIGINAL",
      material: "100% Cotton",
      material_configured: true,
      description: "Original tees.\n\n**Stock:** 2,000 pcs\n**Colours:** 4–5 colours\n**Sizes:** S–4XL\n**Minimum order:** 300 pcs\n**Full lot:** 2,000 pcs\n**Packing:** 120 pcs per carton.",
      moq: 300,
      availableStock: 2000,
    });

    const html = renderToStaticMarkup(
      React.createElement(ProductDescriptionSection, {
        product,
        fullStockQuantity: 2000,
        moqQuantity: 300,
        sizeDetailLabel: "S–4XL",
        colourDetailLabel: "4–5 colours",
        stockDetailLabel: "2,000 pcs",
        assortmentDetailLabel: "All listed sizes and colours, subject to stock mix",
        assortmentNote: "Each package includes a mixed assortment of all available colours and sizes.",
        wishlisted: false,
        wishlistProcessing: false,
        copiedLink: false,
        onToggleWishlist: () => {},
        onCopyLink: () => {},
        onShare: () => {},
      })
    );

    assert.ok(html.includes("pdp-desc-summary-row"));
    assert.ok(html.includes("2,000 pcs"));
    assert.ok(html.includes("300 pcs"));
    assert.ok(html.includes("pdp-desc-inline-brand"));
    assert.ok(html.includes(">ORIGINAL<"));
    assert.ok(html.includes("Copy Description"));
    assert.ok(html.includes("Save to wishlist"));
    assert.equal(html.includes("pdp-desc-brand-row"), false, "Separate top BRAND row must be removed");
    assert.equal(html.includes("pdp-desc-split-row"), false, "Separate SIZES/COLOURS row must be removed");
    assert.equal(html.includes("pdp-desc-specs-grid"), false, "Separate MATERIAL/CONDITION/STOCK/ASSORTMENT grid must be removed");
    assert.equal(html.includes("pdp-desc-toggle-btn"), false, "View more/less toggle must be removed");
    assert.equal(html.includes("View more"), false);
    assert.equal(html.includes("View less"), false);
  });

  it("ProductDescriptionContent always renders full body cleanly without collapse limits", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductDescriptionContent, {
        description: "Line 1\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6",
      })
    );
    assert.equal(html.includes("is-collapsed"), false);
    assert.equal(html.includes("max-height"), false);
    assert.equal(html.includes("View more"), false);
  });

  it("Admin template generator includes Condition and Assortment when passed and keeps legacy 7-line mode when omitted", () => {
    const withCondition = buildProductDescriptionTemplate({
      item: "Graphic Tee",
      brand: "Q/S by s.Oliver",
      quantity: 2000,
      colors: "Mixed",
      sizes: "S-4XL",
      materials: "100% Cotton",
      designType: "ORIGINAL",
      assortment: "All listed sizes and colours, subject to stock mix",
    });

    assert.ok(withCondition.includes("Condition: Original branded stock"));
    assert.ok(withCondition.includes("Assortment: All listed sizes and colours, subject to stock mix"));

    const synced = syncProductDescription(
      withCondition,
      {
        item: "Graphic Tee",
        brand: "Q/S by s.Oliver",
        designType: "MASTER COPY",
        assortment: "All listed sizes and colours, subject to stock mix",
      },
      false,
      {
        item: "Graphic Tee",
        brand: "Q/S by s.Oliver",
        designType: "ORIGINAL",
      }
    );
    assert.ok(synced.includes("Condition: Master copy export stock"));
  });
});
