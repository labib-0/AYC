import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { generateOfferSheetPDFDoc } from "../src/lib/pdf-generator";
import { buildOfferSheetData, getOfferSheetSpecificationRows } from "../src/lib/offer-sheet";

const repoRoot = process.cwd();
const bladeContent = fs.readFileSync(path.join(repoRoot, "backend/resources/views/pdf/offer-sheet.blade.php"), "utf-8");
const offerServiceContent = fs.readFileSync(path.join(repoRoot, "backend/app/Services/Documents/OfferSheetService.php"), "utf-8");
const productServiceContent = fs.readFileSync(path.join(repoRoot, "backend/app/Services/Documents/ProductOfferSheetService.php"), "utf-8");
const rendererContent = fs.readFileSync(path.join(repoRoot, "backend/app/Services/Documents/DocumentPdfService.php"), "utf-8");

function makeProduct(imageCount: number, moq = 200, fullStock = 660) {
  return {
    id: 999,
    name: "Test Garment with " + imageCount + " Images",
    brand: "TEST BRAND",
    sku: "TST-SKU-" + imageCount,
    price: 1.50,
    wholesalePrice: 1.50,
    moq,
    availableStock: fullStock,
    fullStockPrice: 1.20,
    isFullStockEligible: true,
    images: Array.from({ length: imageCount }, (_, index) => "/images/img_" + (index + 1) + ".jpg"),
    pricingTiers: [
      { tierName: "Standard", quantityBasis: moq + " pcs (Minimum Order)", unitPrice: 1.50, totalPrice: 1.50 * moq },
      { tierName: "Full Stock", quantityBasis: fullStock.toLocaleString("en-US") + " pcs (Available Stock)", unitPrice: 1.20, totalPrice: 1.20 * fullStock },
    ],
    colourDescription: "Blue, White",
    sizeDescription: "S, M, L, XL",
    material: "100% Cotton",
  };
}

function pdfText(doc: ReturnType<typeof generateOfferSheetPDFDoc>): string {
  const binary = Buffer.from(doc.output("arraybuffer")).toString("latin1");
  const streams: string[] = [];
  // Read the declared length: compressed data can itself end in a CR byte.
  const streamRegex = /<<((?:(?!endobj)[\s\S])*?)>>\s*stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(binary)) !== null) {
    const length = match[1].match(/\/Length\s+(\d+)\b/);
    if (!length) continue;
    const end = streamRegex.lastIndex + Number(length[1]);
    const bytes = Buffer.from(binary.slice(streamRegex.lastIndex, end), "latin1");
    if (/\/FlateDecode\b/.test(match[1])) streams.push(inflateSync(bytes).toString("latin1"));
    else if (!/\/Filter\b/.test(match[1])) streams.push(bytes.toString("latin1"));
    streamRegex.lastIndex = end;
  }
  return streams.join("\n");
}

describe("AYC Offer Sheet — Single-Page Layout and Full-Stock Quantity", () => {
  it("1. Backend caps product galleries at eight and verifies actual one-page output", () => {
    assert.match(offerServiceContent, /MAX_PRODUCT_IMAGES\s*=\s*8\b/);
    assert.ok(
      bladeContent.includes("array_slice(array_values($rawImages), 0, \\App\\Services\\Documents\\OfferSheetService::MAX_PRODUCT_IMAGES)"),
      "The Blade renderer must use the shared first-eight gallery limit"
    );
    assert.ok(rendererContent.includes("get_page_count() === 1"), "The backend must verify the actual rendered page count");
    assert.ok(!bladeContent.includes("gallery-table-continuation"), "Offer sheets must not add image continuation pages");
  });

  it("2. Gallery selection keeps only the first eight images in their saved order", () => {
    const source = makeProduct(29);
    const data = buildOfferSheetData(source);
    assert.deepEqual(data.products[0].images, source.images.slice(0, 8));
    assert.ok(!data.products[0].images.includes(source.images[8]), "The ninth image must not enter the offer sheet");
    assert.ok(!data.products[0].images.includes(source.images[28]), "Later images must not enter the offer sheet");
  });

  it("3. Quantity remains exactly 'Quantity' and uses authoritative full stock instead of MOQ", () => {
    assert.ok(
      bladeContent.includes("$validSpecs['Quantity'] = number_format($fullStockQty) . ' pcs';"),
      "Blade must populate Quantity with full-stock quantity"
    );
    assert.ok(!bladeContent.includes("$validSpecs['Quantity'] = $moqDisplay"));
    assert.ok(offerServiceContent.includes("resolveFullStockQuantity($product)"));
    assert.ok(offerServiceContent.includes("'full_stock_quantity' => $eligibleFsQty"));

    const product = buildOfferSheetData(makeProduct(8, 200, 660)).products[0];
    const quantity = getOfferSheetSpecificationRows(product).find((row) => row.label === "Quantity");
    assert.deepEqual(quantity, { label: "Quantity", value: "660 pcs" });

    // If explicit stock is absent, a genuine Full Stock tier may provide the same quantity.
    const tierOnly = { ...product, rawProduct: { moq: 200 } };
    assert.deepEqual(
      getOfferSheetSpecificationRows(tierOnly).find((row) => row.label === "Quantity"),
      { label: "Quantity", value: "660 pcs" }
    );
  });

  it("4. Layout cache version invalidates legacy multipage artifacts and retains stock fingerprinting", () => {
    const layoutVersion = productServiceContent.match(/LAYOUT_VERSION\s*=\s*['"]v(\d+)\.(\d+)[^'"]*['"]/);
    assert.ok(layoutVersion, "A numeric layout cache version must be declared");
    assert.ok(Number(layoutVersion[1]) >= 19, "The single-page layout requires cache version 19 or newer");
    assert.ok(
      productServiceContent.includes("stock:{$product->full_stock_price}:{$fsQty}"),
      "Stock quantity changes must invalidate the cached offer sheet"
    );
  });

  it("5. Every product remains one PDF page for zero through twenty-nine source images", () => {
    for (const imageCount of [0, 1, 6, 8, 9, 12, 16, 29]) {
      const source = makeProduct(imageCount);
      const data = buildOfferSheetData(source);
      const doc = generateOfferSheetPDFDoc(data);
      assert.equal(data.products[0].images.length, Math.min(imageCount, 8));
      assert.equal(doc.getNumberOfPages(), 1, imageCount + " source images must produce exactly one product page");
      const text = pdfText(doc);
      for (const token of ["PRODUCT SPECIFICATIONS", "Fabric / Composition", "100% Cotton", "PRICING", "300.00", "792.00"]) {
        assert.ok(text.includes(token), "The single page must retain the specification or price: " + token);
      }
    }
  });

  it("6. Rendered Quantity shows 660 pcs while the Standard pricing tier retains MOQ 200", () => {
    const source = {
      ...makeProduct(8, 200, 660),
      price: 2.00,
      wholesalePrice: 2.00,
      fullStockPrice: 1.80,
      pricingTiers: [
        { tierName: "Standard", quantityBasis: "200 pcs (Minimum Order)", unitPrice: 2.00, totalPrice: 400 },
        { tierName: "Full Stock", quantityBasis: "660 pcs (Available Stock)", unitPrice: 1.80, totalPrice: 1188 },
      ],
    };
    const data = buildOfferSheetData(source);
    assert.deepEqual(
      getOfferSheetSpecificationRows(data.products[0]).find((row) => row.label === "Quantity"),
      { label: "Quantity", value: "660 pcs" }
    );
    const doc = generateOfferSheetPDFDoc(data);
    const text = pdfText(doc);
    assert.equal(doc.getNumberOfPages(), 1);
    for (const token of ["660 pcs", "200 pcs", "400.00", "1,188.00"]) {
      assert.ok(text.includes(token), "Both stock and MOQ commercial details must survive: " + token);
    }
  });

  it("7. Known zero stock and unknown stock never substitute MOQ for Quantity", () => {
    for (const availableStock of [0, undefined]) {
      const source = {
        ...makeProduct(0),
        availableStock,
        fullStockPrice: undefined,
        isFullStockEligible: false,
        pricingTiers: [{ tierName: "Standard", quantityBasis: "200 pcs (Minimum Order)", unitPrice: 1.50, totalPrice: 300 }],
      };
      const data = buildOfferSheetData(source);
      const quantity = getOfferSheetSpecificationRows(data.products[0]).find((row) => row.label === "Quantity");
      assert.deepEqual(quantity, availableStock === 0 ? { label: "Quantity", value: "0 pcs" } : undefined);
      const doc = generateOfferSheetPDFDoc(data);
      const text = pdfText(doc);
      assert.equal(doc.getNumberOfPages(), 1);
      if (availableStock === 0) assert.ok(text.includes("(0 pcs)"), "Known zero stock must be printed as zero");
      assert.ok(!text.includes("(200 pcs)"), "MOQ must not be printed as the Quantity specification");
      assert.ok(!text.includes("Full Stock"), "Unstocked products must not include a Full Stock pricing tier");
      assert.ok(!text.includes("Available Stock"), "Unstocked products must not include an Available Stock pricing tier");
    }
  });
});
