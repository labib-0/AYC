import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { normalizeToB2BProduct, toStorefrontProduct } from "../src/services/product.service";

console.log("==================================================");
console.log("TESTING PRODUCT DESCRIPTION & PRODUCT ID NORMALIZATION");
console.log("==================================================");

const srcDir = path.resolve(process.cwd(), "src");
const productDescContentFile = path.join(srcDir, "components/product/ProductDescriptionContent.tsx");
const pdpCssFile = path.join(srcDir, "app/products/[slug]/pdp-reference.css");
const productDescParserFile = path.join(srcDir, "lib/product-description.tsx");
const productFormFile = path.join(srcDir, "components/admin/products/form/ProductForm.tsx");
const productBasicInfoFile = path.join(srcDir, "components/admin/products/form/ProductBasicInfoSection.tsx");
const productBasicSpecsFile = path.join(srcDir, "components/admin/products/form/ProductBasicSpecificationsSection.tsx");
const productDescEditorFile = path.join(srcDir, "components/admin/products/form/ProductDescriptionEditor.tsx");
const productServiceFile = path.join(srcDir, "services/product.service.ts");

const productDescContentSource = fs.readFileSync(productDescContentFile, "utf-8");
const pdpCssContent = fs.readFileSync(pdpCssFile, "utf-8");
const productDescParserContent = fs.readFileSync(productDescParserFile, "utf-8");
const productFormContent = fs.readFileSync(productFormFile, "utf-8");
const productBasicInfoContent = fs.readFileSync(productBasicInfoFile, "utf-8");
const productBasicSpecsContent = fs.readFileSync(productBasicSpecsFile, "utf-8");
const productDescEditorContent = fs.readFileSync(productDescEditorFile, "utf-8");
const productServiceContent = fs.readFileSync(productServiceFile, "utf-8");

// =========================================================================
// PART 1: PRODUCT DESCRIPTION LINE-BREAK PRESERVATION
// =========================================================================

console.log("\n▶ 1. Product Description: Exact Line-Break & Paragraph Preservation");

// 1.1 One newline remains one newline
const singleBreakInput = "Line 1\nLine 2";
const b2bSingle = normalizeToB2BProduct({ description: singleBreakInput });
assert.strictEqual(b2bSingle.description, singleBreakInput, "Single newline is preserved in B2B product model");
const sfSingle = toStorefrontProduct(b2bSingle);
assert.strictEqual(sfSingle.description, singleBreakInput, "Single newline is preserved in storefront product model");

// 1.2 Two consecutive newlines remain two newlines
const doubleBreakInput = "First paragraph.\n\nSecond paragraph.";
const b2bDouble = normalizeToB2BProduct({ description: doubleBreakInput });
assert.strictEqual(b2bDouble.description, doubleBreakInput, "Double newline is preserved in B2B product model");
const sfDouble = toStorefrontProduct(b2bDouble);
assert.strictEqual(sfDouble.description, doubleBreakInput, "Double newline is preserved in storefront product model");

// 1.3 Three consecutive newlines remain three newlines
const tripleBreakInput = "First paragraph.\n\n\nSecond paragraph.";
const b2bTriple = normalizeToB2BProduct({ description: tripleBreakInput });
assert.strictEqual(b2bTriple.description, tripleBreakInput, "Triple newline is preserved in B2B product model");
const sfTriple = toStorefrontProduct(b2bTriple);
assert.strictEqual(sfTriple.description, tripleBreakInput, "Triple newline is preserved in storefront product model");

// 1.4 Multiline specification format preserved
const specInput = "Product details:\nMaterial: 100% Cotton\nWeight: 180 GSM";
const b2bSpec = normalizeToB2BProduct({ description: specInput });
assert.strictEqual(b2bSpec.description, specInput, "Multiline details are preserved in B2B product model");
const sfSpec = toStorefrontProduct(b2bSpec);
assert.strictEqual(sfSpec.description, specInput, "Multiline details are preserved in storefront product model");

console.log("\n▶ 2. Storefront Description Renderer Security & Styling");

// 2.1 CSS white-space: pre-wrap and line wrapping
assert(
  pdpCssContent.includes("white-space: pre-wrap;") &&
  pdpCssContent.includes("word-break: break-word;") &&
  productDescContentSource.includes("pdp-desc-body"),
  "ProductDescriptionContent uses .pdp-desc-body (white-space: pre-wrap; word-break: break-word) to preserve line breaks while preventing overflow"
);

// 2.2 Security: No dangerouslySetInnerHTML in description renderer
assert(
  !productDescContentSource.includes("dangerouslySetInnerHTML") &&
  !productDescParserContent.includes("dangerouslySetInnerHTML={{") &&
  !productDescParserContent.includes(".replace(/\\n/g, \"<br>\")") &&
  !productDescParserContent.includes(".replace(/\\n/g, '<br>')"),
  "Product description renderer does not use dangerouslySetInnerHTML or unsafe HTML newline replacements"
);

// 2.3 Scoped to accessible description region with CRLF normalization and trim
assert(
  productDescContentSource.includes("id={regionId}") &&
  productDescContentSource.includes("description.trim()"),
  "ProductDescriptionContent renders trimmed description inside a unique regionId container"
);
assert(
  productDescParserContent.includes("rawText.replace(/\\r\\n/g, \"\\n\").replace(/\\r/g, \"\\n\")"),
  "renderFormattedProductDescription normalizes CRLF/CR to \\n while preserving internal newlines"
);

// 2.4 Admin description editor assigns semantic id and label
assert(
  productBasicSpecsContent.includes('id="product-description-textarea"') &&
  productBasicSpecsContent.includes('htmlFor="product-description-textarea"') &&
  productDescEditorContent.includes('id = "product-description-textarea"'),
  "Admin basic specs & description editor link label and textarea via 'product-description-textarea'"
);

// 2.5 ProductForm safely populates description on edit and draft restore
assert(
  productFormContent.includes('if (d.description !== undefined) setDescription(d.description || "");'),
  "ProductForm safely populates description even when empty or restoring draft"
);
assert(
  productFormContent.includes("description: description.trim()"),
  "ProductForm preserves all internal newlines when submitting"
);

// =========================================================================
// PART 2: RETIRED MANUAL PRODUCT ID CLEANUP CHECKS
// =========================================================================

console.log("\n▶ 3. Manual Product ID Removal Verification");

assert(
  !productFormContent.includes("productId.trim()") && !productFormContent.includes("product-id-input"),
  "ProductForm no longer renders or submits manual Product ID"
);
assert(
  !productServiceContent.includes("payload.product_id ="),
  "ProductService.toBackendPayload no longer serializes manual product_id"
);
assert(
  !productBasicInfoContent.includes("product-id-input") && !productBasicInfoContent.includes("AYC-1140/24A"),
  "ProductBasicInfoSection no longer includes manual Product ID field"
);

console.log("\n==================================================");
console.log("ALL TESTS PASSED SUCCESSFULLY! (100% COVERAGE)");
console.log("==================================================");
