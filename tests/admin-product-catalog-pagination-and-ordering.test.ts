import assert from "node:assert/strict";
import { describe, it, beforeEach, after } from "node:test";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import ReactDOMServer from "react-dom/server";
import { ADMIN_PRODUCTS_PAGE_SIZE, DEFAULT_ADMIN_PAGE_SIZE } from "../src/types/admin-listing";
import { mockStore, STORAGE_KEYS } from "../src/lib/mock-data/mock-store";
import { INITIAL_MOCK_PRODUCTS } from "../src/lib/mock-data/mock-products";
import { productService, ProductService } from "../src/services/product.service";
import ProductPagination from "../src/components/admin/products/ProductPagination";
import { B2BProductInput } from "../src/types/b2b";

const rootDir = process.cwd();

function seedCatalog(count: number = 35): B2BProductInput[] {
  const list: B2BProductInput[] = [];
  for (let i = 1; i <= count; i++) {
    const isPinned = i <= 5;
    list.push({
      id: `prod_${i}`,
      productId: `AYC-${String(i).padStart(4, "0")}`,
      name: `Catalog Item ${String(i).padStart(2, "0")}`,
      slug: `catalog-item-${i}`,
      sku: `SKU-${String(i).padStart(4, "0")}`,
      brand: i % 2 === 0 ? "Gucci" : "Zara",
      categoryName: "Apparel",
      wholesalePrice: 12.5,
      stock: i % 4 === 0 ? 5 : 250,
      moq: 20,
      audience: "UNISEX",
      status: i <= 10 ? "published" : "draft",
      sort_order: i,
      sortOrder: i,
      catalogPosition: i,
      catalog_position: i,
      isPinned,
      is_pinned: isPinned,
      isFeatured: isPinned,
      is_featured: isPinned,
      isFeaturedConfigured: isPinned,
      isPinnedConfigured: isPinned,
      pinnedOrder: isPinned ? i : 0,
      pinned_order: isPinned ? i : 0,
      images: ["/placeholder.jpg"],
    });
  }
  (mockStore as any).setItem(STORAGE_KEYS.PRODUCTS, list);
  return list;
}

const SEEDED_COUNT = 265;

describe("Admin Product Catalog 10-Per-Page Load More & Ordering Stability", () => {
  beforeEach(() => {
    seedCatalog(SEEDED_COUNT);
  });

  after(() => {
    (mockStore as any).setItem(STORAGE_KEYS.PRODUCTS, INITIAL_MOCK_PRODUCTS);
  });

  it("1. ADMIN_PRODUCTS_PAGE_SIZE is 10 while DEFAULT_ADMIN_PAGE_SIZE stays 5 for other modules", () => {
    assert.equal(ADMIN_PRODUCTS_PAGE_SIZE, 10);
    assert.equal(DEFAULT_ADMIN_PAGE_SIZE, 5);
  });

  it("2. Initial load fetches first 10 products and Load More appends remaining batches without duplicates", async () => {
    const p1 = await productService.getProductsPaginated({
      isAdmin: true,
      page: 1,
      per_page: ADMIN_PRODUCTS_PAGE_SIZE,
      sort: "manual",
    });

    assert.equal(p1.data.length, 10);
    assert.equal(p1.meta.current_page, 1);
    assert.equal(p1.meta.per_page, 10);
    assert.equal(p1.meta.total, SEEDED_COUNT);
    assert.equal(p1.meta.has_more, true);
    assert.equal(p1.meta.next_page, 2);

    const collected = [...p1.data];
    let page = 2;
    let hasMore = Boolean(p1.meta.has_more);
    while (hasMore) {
      const next = await productService.getProductsPaginated({
        isAdmin: true,
        page,
        per_page: ADMIN_PRODUCTS_PAGE_SIZE,
        sort: "manual",
      });
      collected.push(...next.data);
      hasMore = Boolean(next.meta.has_more);
      if (hasMore) {
        assert.equal(next.data.length, 10);
        assert.equal(next.meta.next_page, page + 1);
      } else {
        assert.equal(next.data.length, 5);
        assert.equal(next.meta.next_page, null);
      }
      page++;
    }

    const allIds = collected.map((p) => p.id);
    assert.equal(allIds.length, SEEDED_COUNT);
    assert.equal(new Set(allIds).size, SEEDED_COUNT, "Merged Load More pages must contain zero duplicate IDs");
  });

  it("3. Filter reset returns page 1 with 10 items and respects filter subset totals", async () => {
    const draftsPage1 = await productService.getProductsPaginated({
      isAdmin: true,
      page: 1,
      per_page: ADMIN_PRODUCTS_PAGE_SIZE,
      status: "draft",
      sort: "manual",
    });

    assert.equal(draftsPage1.data.length, 10);
    assert.equal(draftsPage1.meta.total, SEEDED_COUNT - 10);
    assert.equal(draftsPage1.meta.has_more, true);
    assert.ok(draftsPage1.data.every((p) => p.status === "draft"));
  });

  it("4. ProductService.toBackendPayload does not overwrite is_pinned when ordinary updates include isFeatured alone", () => {
    const payload = ProductService.toBackendPayload({
      id: "242",
      name: "Edited Product",
      isFeatured: false,
    });
    assert.equal(payload.is_pinned, undefined, "isFeatured alone must never overwrite is_pinned");

    const explicitPinPayload = ProductService.toBackendPayload({
      id: "242",
      isFeatured: true,
      isPinned: true,
    });
    assert.equal(explicitPinPayload.is_pinned, true);
  });

  it("5. ProductPagination renders 'Showing 10 of 169 products', LOAD MORE PRODUCTS CTA, loading spinner, retry error, and end-of-list", () => {
    const initialHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        loadedCount: 10,
        totalItems: 169,
        hasMore: true,
        loadingMore: false,
        onLoadMore: () => {},
        pageSize: 10,
      })
    );
    assert.ok(initialHtml.includes("Showing "));
    assert.ok(initialHtml.includes("10"));
    assert.ok(initialHtml.includes("169"));
    assert.ok(initialHtml.includes("LOAD MORE PRODUCTS"));

    const loadingHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        loadedCount: 10,
        totalItems: 169,
        hasMore: true,
        loadingMore: true,
        onLoadMore: () => {},
        pageSize: 10,
      })
    );
    assert.ok(loadingHtml.includes("Loading More..."));
    assert.ok(loadingHtml.includes("disabled"));

    const errorHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        loadedCount: 20,
        totalItems: 169,
        hasMore: true,
        loadMoreError: "Network timeout",
        onLoadMore: () => {},
        onRetryLoadMore: () => {},
        pageSize: 10,
      })
    );
    assert.ok(errorHtml.includes("Network timeout"));
    assert.ok(errorHtml.includes("Retry"));

    const endHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        loadedCount: 169,
        totalItems: 169,
        hasMore: false,
        onLoadMore: () => {},
        pageSize: 10,
      })
    );
    assert.ok(endHtml.includes("All 169 products loaded"));
    assert.ok(!endHtml.includes("LOAD MORE PRODUCTS"));
  });

  it("6. Admin Products page uses progressive getProductsPaginated with ADMIN_PRODUCTS_PAGE_SIZE (no getProducts overfetch)", () => {
    const pageSrc = fs.readFileSync(path.join(rootDir, "src/app/ayc/products/page.tsx"), "utf-8");
    const formSrc = fs.readFileSync(path.join(rootDir, "src/components/admin/products/form/ProductForm.tsx"), "utf-8");

    assert.ok(pageSrc.includes("getProductsPaginated"));
    assert.ok(pageSrc.includes("ADMIN_PRODUCTS_PAGE_SIZE"));
    assert.ok(!pageSrc.includes("loadMasterCatalogPositions"));
    assert.ok(!pageSrc.includes("getProducts({"), "Admin Products listing must not overfetch all products on mount");
    assert.ok(!pageSrc.includes("stats.total = Number(stats.total) + 1"), "KPI metrics must not be inflated by local drafts");

    assert.ok(formSrc.includes("isFeaturedConfigured"));
    assert.ok(formSrc.includes("featuredModifiedRef"));
  });
});
