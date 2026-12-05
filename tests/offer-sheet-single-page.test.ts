import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildOfferSheetData, getOfferSheetSpecificationRows, selectOfferSheetImages } from "../src/lib/offer-sheet";
import { generateOfferSheetPDFDoc, generateProductOfferSheetDoc } from "../src/lib/pdf-generator";
import OfferSheetDocument from "../src/components/admin/documents/OfferSheetDocument";

// Small unique RGB images keep this test independent of browsers or image services.
function fixturePng(index: number): string {
  const chunk = (type: string, bytes: Buffer) => {
    const payload = Buffer.concat([Buffer.from(type), bytes]);
    let crc = 0xffffffff;
    for (const byte of payload) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    const head = Buffer.alloc(4);
    head.writeUInt32BE(bytes.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([head, payload, tail]);
  };
  const width = 64;
  const height = 80;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const pixels = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * (width * 3 + 1) + 1 + x * 3;
      const garment = y > 15 && y < 68 && ((x > 15 && x < 49) || (y < 32 && x > 5 && x < 59));
      pixels[start] = garment ? 25 + index * 13 : 241;
      pixels[start + 1] = garment ? 40 + index * 11 : 245;
      pixels[start + 2] = garment ? 80 + index * 7 : 249;
    }
  }
  return "data:image/png;base64," + Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(pixels)), chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}

const gallery = Array.from({ length: 12 }, (_, index) => fixturePng(index + 1));
const product = (count: number) => ({
  id: "single-page-fixture-" + count,
  name: "Premium Cotton Polo Shirt",
  sku: "ONE-PAGE-" + count,
  brand: "Ayaan Export Label",
  images: gallery.slice(0, count),
  moq: 50, price: 5.25, wholesalePrice: 5.25, availableStock: 1000,
  material: "100% combed cotton", designType: "Original Design",
  sizeDescription: "S, M, L, XL", colourDescription: "Navy, Ivory, Charcoal",
  pricingTiers: [
    { tierName: "Standard", quantityBasis: "50 pcs (Minimum Order)", unitPrice: 5.25, totalPrice: 262.50 },
    { tierName: "Bulk", quantityBasis: "250-999 pcs", unitPrice: 4.90, totalPrice: 1225 },
    { tierName: "Full Stock", quantityBasis: "1,000 pcs (Available Stock)", unitPrice: 4.40, totalPrice: 4400 },
  ],
});

function textStreams(binary: string): string {
  const streams: string[] = [];
  const pattern = /<<((?:(?!endobj)[\s\S])*?)>>\s*stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(binary)) !== null) {
    const length = match[1].match(/\/Length\s+(\d+)\b/);
    if (!length) continue;
    const end = pattern.lastIndex + Number(length[1]);
    const bytes = Buffer.from(binary.slice(pattern.lastIndex, end), "latin1");
    if (/\/FlateDecode\b/.test(match[1])) streams.push(inflateSync(bytes).toString("latin1"));
    else if (!/\/Filter\b/.test(match[1])) streams.push(bytes.toString("latin1"));
    pattern.lastIndex = end;
  }
  return streams.join("\n");
}

function saveFixture(name: string, buffer: ArrayBuffer) {
  const directory = path.resolve("tests/artifacts/product-changes");
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, name), Buffer.from(buffer));
}

describe("Offer sheets: one readable page per product", () => {
  for (const count of [0, 1, 8, 12]) {
    it("renders one real PDF page and embeds only the first eight of " + count + " images", () => {
      const input = product(count);
      const data = buildOfferSheetData(input);
      assert.deepEqual(data.products[0].images, gallery.slice(0, Math.min(count, 8)));
      const doc = generateProductOfferSheetDoc(input);
      const binary = doc.output();
      assert.equal(doc.getNumberOfPages(), 1);
      assert.equal((binary.match(/\/Subtype\s*\/Image\b/g) || []).length, Math.min(count, 8));
      const text = textStreams(binary);
      for (const token of ["Premium Cotton Polo Shirt", "PRODUCT SPECIFICATIONS", "Fabric / Composition", "PRICING", "262.50", "1,225.00", "4,400.00"]) {
        assert.ok(text.includes(token), "Expected complete product content: " + token);
      }
      saveFixture("client-gallery-" + count + ".pdf", doc.output("arraybuffer"));
    });
  }

  it("caps after canonical ordering and URL deduplication", () => {
    const urls = Array.from({ length: 12 }, (_, index) => "/storage/products/" + (index + 1) + ".jpg");
    assert.deepEqual(selectOfferSheetImages([urls[0], "https://ayaanclothing.com" + urls[0] + "?v=2", ...urls]), urls.slice(0, 8));
    const data = buildOfferSheetData({
      ...product(0),
      images: urls.map((image_url, index) => ({ image_url, sort_order: 12 - index, is_primary: index === 4 })),
    });
    assert.deepEqual(data.products[0].images, [urls[4], urls[11], urls[10], urls[9], urls[8], urls[7], urls[6], urls[5]]);
  });

  it("fits long Unicode names, detailed specifications and every configured price tier", () => {
    const input = {
      ...product(12),
      name: "𝗣𝗿𝗲𝗺𝗶𝘂𝗺 Café & Crème / Niño / Übergröße Cotton Collection with Coordinated Seasonal Colours and Extended Sizes",
      material: "100% combed cotton; mercerised jersey with reinforced seams, soft brushed finish, ribbed collar and enzyme wash for lasting comfort.",
      designType: "Original export design, private label embroidery placement on request; contrasting rib trim and coordinated buttons.",
      colourDescription: "Navy, charcoal, ivory, burgundy, forest green, taupe beige, light blue and natural ecru; mixed colour assortment.",
      sizeDescription: "XS, S, M, L, XL, 2XL, 3XL; mixed size ratio 1:2:2:2:1:1:1, available as individually labelled retail units.",
      packageAssortmentMessage: "Mixed colours and sizes in each export carton. Individually folded, sealed and labelled. Final packing list confirmed before dispatch.",
      specifications: { Care: "Machine wash at 30°C; reshape while damp; do not bleach.", Origin: "Bangladesh", Finish: "Soft touch with reinforced shoulder tape and double needle hems." },
      pricingTiers: [
        ...product(0).pricingTiers,
        { tierName: "Volume Tier A", quantityBasis: "500-749 pcs", unitPrice: 4.70, totalPrice: 2350 },
        { tierName: "Volume Tier B", quantityBasis: "750-999 pcs", unitPrice: 4.55, totalPrice: 3412.50 },
      ],
    };
    const doc = generateProductOfferSheetDoc(input);
    assert.equal(doc.getNumberOfPages(), 1);
    const text = textStreams(doc.output());
    for (const token of ["Premium", "Caf", "Care", "Origin", "Finish", "2,350.00", "3,412.50", "4,400.00"]) assert.ok(text.includes(token));
    saveFixture("client-dense-unicode.pdf", doc.output("arraybuffer"));
  });

  it("creates exactly two pages for two products, including append-to-existing exports", () => {
    const first = { ...product(12), sku: "FIRST-PRODUCT" };
    const second = { ...product(1), sku: "SECOND-PRODUCT" };
    const combined = generateOfferSheetPDFDoc(buildOfferSheetData({ products: [first, second] }));
    assert.equal(combined.getNumberOfPages(), 2);
    saveFixture("client-two-products.pdf", combined.output("arraybuffer"));
    const appended = generateProductOfferSheetDoc(first);
    generateProductOfferSheetDoc(second, undefined, undefined, appended, 2, 2);
    assert.equal(appended.getNumberOfPages(), 2);
  });

  it("shares complete specification rows with preview, including known zero stock and API snake case", () => {
    const source: any = {
      docType: "OFFER_SHEET", docNumber: "OS-PREVIEW", date: "2026-12-06",
      items: [{ product_id: "fixture", product_name: "Preview Shirt", sku: "PREVIEW-SHIRT", brand: "Test Label",
        full_stock_quantity: 0, size_description: "S to XL", colour_description: "Blue",
        material: "Cotton", product_images: gallery, unit_price: "5.25", quantity: "50",
        specifications: { Care: "Wash cold" }, pricing_tiers: product(0).pricingTiers }],
    };
    const data = buildOfferSheetData(source);
    const rows = getOfferSheetSpecificationRows(data.products[0]);
    assert.deepEqual(rows.find((row) => row.label === "Quantity"), { label: "Quantity", value: "0 pcs" });
    assert.ok(rows.some((row) => row.value === "S to XL"));
    const html = renderToStaticMarkup(React.createElement(OfferSheetDocument, { doc: source }));
    assert.equal((html.match(/<img /g) || []).length, 8);
    assert.ok(html.includes("Wash cold"));
    assert.ok(html.includes("262.50"));
    assert.ok(!html.includes("COMMERCIAL TERMS"));
  });

  it("reports pathological overflow without returning a clipped or multipage artifact", () => {
    const input = { ...product(0), material: "The complete material specification must remain visible. ".repeat(300) };
    assert.throws(() => generateProductOfferSheetDoc(input), /cannot fit on one readable page/);
  });
});

