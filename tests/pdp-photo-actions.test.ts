import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildPhotoFilePrefix,
  inferPhotoExtension,
} from "@/components/product/ProductPhotoActions";

describe("PDP ProductPhotoActions (Minimal 2-Button & Sequential Download)", () => {
  it("builds clean slugified filename prefixes", () => {
    assert.strictEqual(buildPhotoFilePrefix("DKNY Men's Knit Polo Shirt"), "dkny-men-s-knit-polo-shirt");
    assert.strictEqual(buildPhotoFilePrefix("   "), "product");
  });

  it("infers photo file extension from MIME type first and falls back cleanly to URL or jpg", () => {
    assert.strictEqual(inferPhotoExtension("https://ayaanclothing.com/img/a.webp", "image/jpeg"), "jpg");
    assert.strictEqual(inferPhotoExtension("https://ayaanclothing.com/img/a.webp", "application/octet-stream"), "webp");
    assert.strictEqual(inferPhotoExtension("/storage/products/shirt.PNG?v=2", null), "png");
    assert.strictEqual(inferPhotoExtension("/storage/products/photo-without-ext", ""), "jpg");
  });

  it("renders strictly Download This and Download All buttons without crowded link lists", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/product/ProductPhotoActions.tsx"),
      "utf-8"
    );
    assert.match(src, /Download This/);
    assert.match(src, /Download All \(\$\{images\.length\}\)/);
    assert.doesNotMatch(src, /Download All as Files/);
    assert.doesNotMatch(src, /Download photo \{i \+ 1\}/);
    assert.doesNotMatch(src, /On iPhone, choose Save Images/);
    assert.doesNotMatch(src, /<ul\b/);
    assert.match(src, /SEQUENTIAL_DOWNLOAD_DELAY_MS/);
  });

  it("removes duplicate Download button from ProductReferenceGallery lightbox top bar", () => {
    const gallerySrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/product/ProductReferenceGallery.tsx"),
      "utf-8"
    );
    assert.doesNotMatch(gallerySrc, /<span>Download<\/span>/);
    assert.match(gallerySrc, /<ProductPhotoActions/);
  });

  it("lays out PDP download buttons as an equal-width centered full-row bar", () => {
    const cssSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/products/[slug]/pdp-reference.css"),
      "utf-8"
    );
    const componentSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/product/ProductPhotoActions.tsx"),
      "utf-8"
    );
    assert.match(componentSrc, /pdp-photo-actions-row/);
    assert.match(componentSrc, /pdp-photo-action-btn/);
    assert.match(cssSrc, /\.pdp-ref \.pdp-photo-actions-row\.has-two\s*\{[\s\S]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    assert.match(cssSrc, /\.pdp-ref \.layout \.pdp-photo-actions-row \.pdp-photo-action-btn\s*\{[\s\S]*justify-content:\s*center/);
  });
});
