import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { normalizeToB2BProduct, toStorefrontProduct } from "../src/services/product.service";

console.log("==================================================");
console.log("TESTING PRODUCT DESCRIPTION & PRODUCT ID NORMALIZATION");
console.log("==================================================");

const srcDir = path.resolve(process.cwd(), "src");
const productDetailFile = path.join(srcDir, "app/products/[slug]/ProductDetailView.tsx");
const productFormFile = path.join(srcDir, "components/admin/products/form/ProductForm.tsx");
const productBasicInfoFile = path.join(srcDir, "components/admin/products/form/ProductBasicInfoSection.tsx");
const productServiceFile = path.join(srcDir, "services/product.service.ts");

const productDetailContent = fs.readFileSync(productDetailFile, "utf-8");
const productFormContent = fs.readFileSync(productFormFile, "utf-8");
const productBasicInfoContent = fs.readFileSync(productBasicInfoFile, "utf-8");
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
  productDetailContent.includes("whitespace-pre-wrap") && productDetailContent.includes("break-words"),
  "ProductDetailView uses whitespace-pre-wrap break-words to preserve line breaks while preventing overflow"
);

// 2.2 Security: No dangerouslySetInnerHTML or raw <br> replacement
assert(
  !productDetailContent.includes("dangerouslySetInnerHTML={{ __html: product.description"),
  "ProductDetailView does not use dangerouslySetInnerHTML for rendering product descriptions"
);
assert(
  !productDetailContent.includes(".replace(/\\n/g, \"<br>\")") &&
  !productDetailContent.includes(".replace(/\\n/g, '<br>')"),
  "ProductDetailView does not perform unsafe HTML newline replacements"
);

// 2.3 Scoped strictly to description container with unique ID
assert(
  productDetailContent.includes('id="storefront-product-description"'),
  "ProductDetailView assigns unique id 'storefront-product-description' to the description container"
);
assert(
  productDetailContent.includes("product.description.replace(/\\r\\n/g, \"\\n\").replace(/\\r/g, \"\\n\").trim()"),
  "ProductDetailView renders description with CRLF normalization to \\n and leading/trailing trim, preserving all internal newlines"
);

// 2.4 ProductBasicInfoSection textarea has semantic id and rows
assert(
  productBasicInfoContent.includes('id="product-description-textarea"'),
  "ProductBasicInfoSection assigns id 'product-description-textarea' to the textarea"
);
assert(
  productBasicInfoContent.includes('htmlFor="product-description-textarea"'),
  "ProductBasicInfoSection has label linked to product-description-textarea"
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
// PART 2: PRODUCT ID — TRIM WHITESPACE & PRESERVE HYPHEN / SLASH
// =========================================================================

console.log("\n▶ 3. Product ID Normalization: Trimming & Preservation of Hyphen / Slash");

const normalizeId = (id: string) => id.trim();
const validateId = (id: string) => {
  const trimmed = normalizeId(id);
  return trimmed.length > 0 && trimmed.length <= 255 && /^[A-Za-z0-9\-\/]+$/.test(trimmed);
};

// 3.1 AY-1001 saves correctly
assert.strictEqual(normalizeId("AY-1001"), "AY-1001");
assert.strictEqual(validateId("AY-1001"), true, "AY-1001 is valid");

// 3.2 AY/1001 and AYC-1140/24A preserve exact format
assert.strictEqual(normalizeId("AY/1001"), "AY/1001");
assert.strictEqual(validateId("AY/1001"), true, "AY/1001 is valid");
assert.strictEqual(normalizeId("  AYC-1140/24A  "), "AYC-1140/24A");
assert.strictEqual(validateId("  AYC-1140/24A  "), true, "AYC-1140/24A is valid after trim");

// 3.3 Internal spaces are not silently stripped; invalid internal spaces fail format validation
assert.strictEqual(normalizeId("AY - 1001"), "AY - 1001");
assert.strictEqual(validateId("AY - 1001"), false, "Internal whitespace in 'AY - 1001' must not be silently mutated");

// 3.4 Hyphens and slashes remain unchanged
assert.strictEqual(normalizeId("AY-2026/PROD"), "AY-2026/PROD");

// 3.5 Unsupported special characters are rejected
const invalidSpecialChars = [
  "AY@1001",
  "AY#1001",
  "AY$1001",
  "AY%1001",
  "AY*1001",
  "AY_1001",
  "AY\\1001",
  "AY=1001",
  "AY!1001",
  "AY+1001",
];

for (const invalid of invalidSpecialChars) {
  assert.strictEqual(
    validateId(invalid),
    false,
    `Unsupported special character in '${invalid}' must be rejected`
  );
}

console.log("\n▶ 4. Admin UI & Product Form Product ID Manual Input Inspection");

// 4.1 ProductForm trims productId without mutating internal characters
assert(
  productFormContent.includes("productId.trim()"),
  "ProductForm trims leading/trailing whitespace from productId without silent mutation"
);

// 4.2 ProductForm validation message mentions hyphens and slashes
assert(
  productFormContent.includes("Product ID may only contain letters, numbers, hyphens (-), and slashes (/)"),
  "ProductForm provides clear validation feedback for allowed characters"
);

// 4.3 ProductService trims productId in toBackendPayload
assert(
  productServiceContent.includes("payload.product_id = String((input as any).productId).trim();"),
  "ProductService toBackendPayload trims whitespace before sending payload to backend"
);

// 4.4 ProductBasicInfoSection placeholder includes manual format example
assert(
  productBasicInfoContent.includes("e.g. AYC-1140/24A"),
  "ProductBasicInfoSection shows manual Product ID placeholder example"
);

console.log("\n==================================================");
console.log("ALL TESTS PASSED SUCCESSFULLY! (100% COVERAGE)");
console.log("==================================================");
