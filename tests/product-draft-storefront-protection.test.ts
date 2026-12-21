import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it, beforeEach } from "node:test";
import {
  getProductStorefrontBlockReason,
  isProductPubliclyAccessible,
} from "../src/lib/product-lifecycle";
import { productService } from "../src/services/product.service";
import { mockStore } from "../src/lib/mock-data/mock-store";

describe("Draft & Non-Public Product Storefront Protection", () => {
  beforeEach(() => {
    const storeMap = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => storeMap.set(k, String(v)),
      removeItem: (k: string) => storeMap.delete(k),
      clear: () => storeMap.clear(),
    };
    localStorage.setItem("ayaan_frontend_only_mode", "true");
    mockStore.resetAllMockData();
  });

  it("enforces isProductPubliclyAccessible and explains restriction reason for admin preview", () => {
    assert.equal(isProductPubliclyAccessible({ status: "published" }), true);
    assert.equal(isProductPubliclyAccessible({ status: "draft" }), false);
    assert.equal(isProductPubliclyAccessible({ status: "archived" }), false);
    assert.equal(
      isProductPubliclyAccessible({ status: "published", isHiddenFromStorefront: true }),
      false
    );
    assert.equal(
      isProductPubliclyAccessible({ status: "published", is_hidden_from_storefront: true }),
      false
    );
    assert.equal(
      isProductPubliclyAccessible({
        status: "published",
        scheduled_deletion_at: "2020-01-01T00:00:00Z",
      }),
      false
    );

    assert.equal(getProductStorefrontBlockReason({ status: "draft" }), "Draft");
    assert.equal(getProductStorefrontBlockReason({ status: "archived" }), "Archived");
    assert.equal(
      getProductStorefrontBlockReason({ status: "published", is_hidden_from_storefront: true }),
      "Hidden from Storefront"
    );
    assert.equal(
      getProductStorefrontBlockReason({
        status: "published",
        scheduled_deletion_at: "2020-01-01T00:00:00Z",
      }),
      "Scheduled Deletion Expired"
    );
  });

  it("blocks draft and hidden products from public getProductBySlugOrId while permitting adminPreviewToken", async () => {
    const draft = mockStore.saveProduct({
      name: "Unpublished Draft Jacket",
      slug: "unpublished-draft-jacket",
      sku: "DRF-JKT-001",
      status: "draft",
      wholesalePrice: 4.5,
      moq: 10,
      stock: 100,
    });

    const hidden = mockStore.saveProduct({
      name: "Hidden Storefront Polo",
      slug: "hidden-storefront-polo",
      sku: "HID-POL-001",
      status: "published",
      isHiddenFromStorefront: true,
      wholesalePrice: 5.0,
      moq: 10,
      stock: 100,
    });

    const published = mockStore.saveProduct({
      name: "Live Public Tee",
      slug: "live-public-tee",
      sku: "PUB-TEE-001",
      status: "published",
      isHiddenFromStorefront: false,
      wholesalePrice: 3.0,
      moq: 10,
      stock: 100,
    });

    assert.equal(await productService.getProductBySlugOrId(draft.slug), null);
    assert.equal(await productService.getProductBySlugOrId(hidden.slug), null);
    const liveResult = await productService.getProductBySlugOrId(published.slug);
    assert.ok(liveResult);
    assert.equal(liveResult?.slug, published.slug);

    const adminDraftResult = await productService.getProductBySlugOrId(draft.slug, {
      adminPreviewToken: "admin-preview-token",
    });
    assert.ok(adminDraftResult);
    assert.equal(adminDraftResult?.status, "draft");

    const adminHiddenResult = await productService.getProductBySlugOrId(hidden.slug, {
      adminPreviewToken: "admin-preview-token",
    });
    assert.ok(adminHiddenResult);
    assert.equal(adminHiddenResult?.isHiddenFromStorefront, true);
  });

  it("verifies page.tsx metadata delegates without duplicate status checks and ProductDetailView blocks non-public renders", () => {
    const pagePath = path.resolve(process.cwd(), "src/app/products/[slug]/page.tsx");
    const pdpPath = path.resolve(process.cwd(), "src/app/products/[slug]/ProductDetailView.tsx");
    const pageSrc = fs.readFileSync(pagePath, "utf8");
    const pdpSrc = fs.readFileSync(pdpPath, "utf8");

    // generateMetadata reads product and relies on API/service 404 enforcement
    const metadataBlock = pageSrc.slice(
      pageSrc.indexOf("export async function generateMetadata"),
      pageSrc.indexOf("export default async function ProductPage")
    );
    assert.ok(metadataBlock.includes("await getProductBySlugOrId(slug)"));
    assert.ok(!metadataBlock.includes('status === "draft"'));

    // PDP verifies public accessibility, checks adminPreviewToken only for admin preview, and disables cart in admin preview
    assert.ok(pdpSrc.includes("isProductPubliclyAccessible"));
    assert.ok(pdpSrc.includes("apiClient.getAdminToken()"));
    assert.ok(pdpSrc.includes('data-testid="admin-preview-banner"'));
    assert.ok(pdpSrc.includes("|| isAdminPreview"));
  });
});
