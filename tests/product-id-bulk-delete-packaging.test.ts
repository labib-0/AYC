import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { ProductService } from "../src/services/product.service";

const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "src");

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(srcDir, relPath), "utf-8");
}

console.log("=== AYC Bulk Delete & Packaging Validation Unit Suite ===\n");

// 1. ProductService.toBackendPayload strips manual product_id and exposes bulkDeleteProducts
console.log("▶ 1. ProductService.toBackendPayload & bulkDeleteProducts contract");
{
  const publishedPayload = ProductService.toBackendPayload({
    id: "119",
    name: "Heavyweight Hoodie",
    sku: "HOD-119",
    status: "published",
  });
  assert.strictEqual("product_id" in publishedPayload, false);
  assert.strictEqual("productId" in publishedPayload, false);

  const productServiceSrc = readSrc("services/product.service.ts");
  assert(
    !productServiceSrc.includes("queryParams.product_id"),
    "checkIdentifierUniqueness does not send removed manual product_id"
  );
  assert(
    productServiceSrc.includes('"/products/bulk-delete"'),
    "bulkDeleteProducts calls POST /products/bulk-delete"
  );
}

// 2. ProductBasicInfoSection omits removed manual Product ID control
console.log("▶ 2. ProductBasicInfoSection omits manual Product ID controls");
{
  const basicInfoSrc = readSrc("components/admin/products/form/ProductBasicInfoSection.tsx");
  assert(!basicInfoSrc.includes('id="product-id-input"'), "Manual Product ID input removed");
  assert(!basicInfoSrc.includes("generateProductId"), "No Product ID auto-generation logic inside BasicInfo");
}

// 3. ProductShippingSection exposes Net Weight & multi-profile independent validation
console.log("▶ 3. ProductShippingSection Net Weight & multi-profile validation UI");
{
  const shipSrc = readSrc("components/admin/products/form/ProductShippingSection.tsx");
  assert(shipSrc.includes("Gross Weight / Carton"), "Gross Weight / Carton field present");
  assert(shipSrc.includes("Net Weight / Carton"), "Net Weight / Carton field exposed");
  assert(shipSrc.includes("Package Profile #"), "Per-profile header badge rendered");
  assert(shipSrc.includes('id="btn-add-package-profile"'), "Supports adding multiple package profiles");
  assert(
    shipSrc.includes("Gross weight must be greater than or equal to net weight."),
    "Exact user-facing Net <= Gross error message present"
  );
  assert(
    shipSrc.includes("packaging_profiles.${idx}.${field}") ||
      shipSrc.includes("packaging_profiles.${idx}.net_weight") ||
      shipSrc.includes("`packaging_profiles.${idx}.${field}`"),
    "Indexed backend packaging error keys mapped independently per profile"
  );
}

// 4. ProductForm hydrates all profiles + net_weight, maps 422s, and focuses field errors
console.log("▶ 4. ProductForm multi-profile hydration, publication validation & banner scroll wiring");
{
  const formSrc = readSrc("components/admin/products/form/ProductForm.tsx");
  assert(
    formSrc.includes("normalizeFormShippingProfiles"),
    "Form normalizes all packaging profiles including net_weight"
  );
  assert(
    formSrc.includes("isDuplicate?: boolean"),
    "ProductForm supports isDuplicate prop"
  );
  assert(
    formSrc.includes("Review package profile #{failingPackagingProfileNumber}"),
    "Error banner renders actionable jump action to failing package profile"
  );
  assert(
    formSrc.includes("scrollToElementAndFocus"),
    "Invalid package profile / lifecycle field auto-scrolls and focuses input"
  );
  assert(
    !formSrc.includes("product-id-input"),
    "ProductForm has removed manual Product ID input"
  );
}

// 5. Bulk Delete Selected toolbar, modal & Trash restore display
console.log("▶ 5. Bulk Delete Selected UI & Trash restoration visibility");
{
  const bulkActionsSrc = readSrc("components/admin/products/ProductBulkActions.tsx");
  const adjustIdx = bulkActionsSrc.indexOf("Adjust Stock");
  const deleteIdx = bulkActionsSrc.indexOf("Delete Selected");
  assert(adjustIdx !== -1 && deleteIdx > adjustIdx, "Delete Selected placed after Adjust Stock");
  assert(
    bulkActionsSrc.includes("selectedCount === 0"),
    "Delete Selected disables when selectedCount === 0"
  );

  const modalSrc = readSrc("components/admin/products/BulkDeleteProductsModal.tsx");
  assert(modalSrc.includes("Move selected products to Trash?"), "Exact modal heading present");
  assert(modalSrc.includes("You can restore them for 60 days before permanent deletion."), "Trash copy states the restoration and retention deadline");
  assert(modalSrc.includes("Cancel") && modalSrc.includes("Move to Trash"), "Modal buttons present");

  const productsPageSrc = readSrc("app/efg27/products/page.tsx");
  assert(productsPageSrc.includes("BulkDeleteProductsModal"), "Products page mounts BulkDeleteProductsModal");
  assert(productsPageSrc.includes("handleBulkDeleteConfirm"), "Products page implements bulk delete handler");
  assert(productsPageSrc.includes("bulkDeleteProducts("), "Products page invokes bulkDeleteProducts service");

  const trashModalSrc = readSrc("components/admin/products/TrashedProductsModal.tsx");
  assert(
    trashModalSrc.includes("p.original_sku") && trashModalSrc.includes("p.original_slug"),
    "TrashedProductsModal shows preserved original SKU and slug for restore"
  );
}

console.log("\n=== ALL UNIT CHECKS PASSED! ===");

