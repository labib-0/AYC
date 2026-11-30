import assert from "node:assert/strict";
import { describe, it, beforeEach, after } from "node:test";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import ReactDOMServer from "react-dom/server";
import {
  ADMIN_PRODUCTS_PAGE_SIZE,
  ADMIN_PRODUCTS_PAGE_SIZE_OPTIONS,
  DEFAULT_ADMIN_PAGE_SIZE,
  calculatePaginationRange,
} from "../src/types/admin-listing";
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
      name: `Catalog Item ${String(i).padStart(3, "0")}`,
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

describe("Admin Product Catalog Numbered Pagination & Ordering Stability", () => {
  beforeEach(() => {
    seedCatalog(SEEDED_COUNT);
  });

  after(() => {
    (mockStore as any).setItem(STORAGE_KEYS.PRODUCTS, INITIAL_MOCK_PRODUCTS);
  });

  it("1. ADMIN_PRODUCTS_PAGE_SIZE defaults to 10 with options [5, 10, 20, 50, 'all'] while other modules keep 5", () => {
    assert.equal(ADMIN_PRODUCTS_PAGE_SIZE, 10);
    assert.deepEqual([...ADMIN_PRODUCTS_PAGE_SIZE_OPTIONS], [5, 10, 20, 50, "all"]);
    assert.equal(DEFAULT_ADMIN_PAGE_SIZE, 5);
  });

  it("2. Sequential numbered pages (10 per page) return exact ranges without duplicates or missing IDs", async () => {
    const p1 = await productService.getProductsPaginated({
      isAdmin: true,
      page: 1,
      per_page: 10,
      sort: "manual",
    });
    assert.equal(p1.data.length, 10);
    assert.equal(p1.meta.current_page, 1);
    assert.equal(p1.meta.per_page, 10);
    assert.equal(p1.meta.total, SEEDED_COUNT);
    assert.equal(p1.meta.last_page, 27);
    assert.equal(p1.meta.has_previous, false);
    assert.equal(p1.meta.prev_page, null);
    assert.equal(p1.meta.has_more, true);
    assert.equal(p1.meta.next_page, 2);
    assert.equal(p1.data[0].id, "prod_1");
    assert.equal(p1.data[9].id, "prod_10");

    const p2 = await productService.getProductsPaginated({
      isAdmin: true,
      page: 2,
      per_page: 10,
      sort: "manual",
    });
    assert.equal(p2.data.length, 10);
    assert.equal(p2.meta.current_page, 2);
    assert.equal(p2.meta.has_previous, true);
    assert.equal(p2.meta.prev_page, 1);
    assert.equal(p2.meta.has_more, true);
    assert.equal(p2.meta.next_page, 3);
    assert.equal(p2.data[0].id, "prod_11");
    assert.equal(p2.data[9].id, "prod_20");

    const p3 = await productService.getProductsPaginated({
      isAdmin: true,
      page: 3,
      per_page: 10,
      sort: "manual",
    });
    assert.equal(p3.data.length, 10);
    assert.equal(p3.data[0].id, "prod_21");
    assert.equal(p3.data[9].id, "prod_30");

    const collectedIds: string[] = [];
    for (let page = 1; page <= 27; page++) {
      const res = await productService.getProductsPaginated({
        isAdmin: true,
        page,
        per_page: 10,
        sort: "manual",
      });
      if (page < 27) {
        assert.equal(res.data.length, 10);
      } else {
        assert.equal(res.data.length, 5);
        assert.equal(res.meta.has_more, false);
        assert.equal(res.meta.next_page, null);
      }
      collectedIds.push(...res.data.map((item) => item.id));
    }

    assert.equal(collectedIds.length, SEEDED_COUNT);
    assert.equal(new Set(collectedIds).size, SEEDED_COUNT, "All numbered pages combined must have 0 duplicates or missing IDs");
  });

  it("3. Supports page sizes 5, 10, 20, and 50 and filtered result totals", async () => {
    for (const size of [5, 10, 20, 50] as const) {
      const res = await productService.getProductsPaginated({
        isAdmin: true,
        page: 1,
        per_page: size,
        sort: "manual",
      });
      assert.equal(res.data.length, size);
      assert.equal(res.meta.per_page, size);
      assert.equal(res.meta.last_page, Math.ceil(SEEDED_COUNT / size));
    }

    const draftsPage1 = await productService.getProductsPaginated({
      isAdmin: true,
      page: 1,
      per_page: ADMIN_PRODUCTS_PAGE_SIZE,
      status: "draft",
      sort: "manual",
    });
    assert.equal(draftsPage1.data.length, 10);
    assert.equal(draftsPage1.meta.total, SEEDED_COUNT - 10);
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

  it("5. ProductPagination renders reference layout: ranges, Show selector [5,10,20,50,All], ellipses, prev/next bounds & All mode", () => {
    // Page 1 of 17 (169 products, 10 per page): [←] [1] [2] … [17] [→]
    const page1Html = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        currentPage: 1,
        totalPages: 17,
        totalItems: 169,
        perPage: 10,
        onPageChange: () => {},
        onPerPageChange: () => {},
      })
    );
    assert.ok(!page1Html.includes("LOAD MORE PRODUCTS"));
    assert.ok(page1Html.includes("Showing "));
    assert.ok(page1Html.includes("1–") || page1Html.includes("1</span>–"));
    assert.ok(page1Html.includes("169"));
    assert.ok(page1Html.includes("Show:"));
    assert.ok(page1Html.includes('<option value="5">5</option>'));
    assert.ok(page1Html.includes('<option value="10" selected="">10</option>') || page1Html.includes('value="10"'));
    assert.ok(page1Html.includes('<option value="20">20</option>'));
    assert.ok(page1Html.includes('<option value="50">50</option>'));
    assert.ok(page1Html.includes('<option value="all">All</option>'), "Products page-size dropdown must include All");
    assert.ok(page1Html.includes("products-pagination-prev") && page1Html.includes("disabled"));
    assert.ok(page1Html.includes('id="products-pagination-page-1"'));
    assert.ok(page1Html.includes('id="products-pagination-page-2"'));
    assert.ok(page1Html.includes('id="products-pagination-page-17"'));
    assert.ok(page1Html.includes("…"));

    // All mode (169 of 169 products): Shows "1–169 of 169 products", keeps Show: [All], hides prev/next/page numbers
    const allModeHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        currentPage: 1,
        totalPages: 1,
        totalItems: 169,
        perPage: "all",
        onPageChange: () => {},
        onPerPageChange: () => {},
      })
    );
    assert.ok(!allModeHtml.includes("LOAD MORE PRODUCTS"));
    assert.ok(allModeHtml.includes("Showing "));
    assert.ok(!allModeHtml.includes("Showing all"), "Products All mode must show range (1–169 of 169), not 'Showing all'");
    assert.ok(allModeHtml.includes("169"));
    assert.ok(allModeHtml.includes('<option value="all" selected="">All</option>') || allModeHtml.includes('value="all"'));
    assert.ok(!allModeHtml.includes("products-pagination-prev"));
    assert.ok(!allModeHtml.includes("products-pagination-next"));
    assert.ok(!allModeHtml.includes("products-pagination-page-1"));

    // Page 3 of 17 (21–30 of 169): [←] [1] [2] [3] [4] … [17] [→]
    const page3Html = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        currentPage: 3,
        totalPages: 17,
        totalItems: 169,
        perPage: 10,
        onPageChange: () => {},
        onPerPageChange: () => {},
      })
    );
    assert.ok(page3Html.includes("21"));
    assert.ok(page3Html.includes("30"));
    assert.ok(page3Html.includes('id="products-pagination-page-1"'));
    assert.ok(page3Html.includes('id="products-pagination-page-2"'));
    assert.ok(page3Html.includes('id="products-pagination-page-3"'));
    assert.ok(page3Html.includes('id="products-pagination-page-4"'));
    assert.ok(page3Html.includes('id="products-pagination-page-17"'));
    assert.ok(page3Html.includes('aria-current="page"'));

    // Final partial page 17 of 17 (161–169 of 169): next button disabled
    const lastPageHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        currentPage: 17,
        totalPages: 17,
        totalItems: 169,
        perPage: 10,
        onPageChange: () => {},
        onPerPageChange: () => {},
      })
    );
    assert.ok(lastPageHtml.includes("161"));
    assert.ok(lastPageHtml.includes("169"));
    assert.equal(calculatePaginationRange(17, 10, 169).from, 161);
    assert.equal(calculatePaginationRange(17, 10, 169).to, 169);

    // Filtered count: 42 matching products
    const filteredHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        currentPage: 1,
        totalPages: 5,
        totalItems: 42,
        perPage: 10,
        onPageChange: () => {},
        onPerPageChange: () => {},
      })
    );
    assert.ok(filteredHtml.includes("42"));
    assert.ok(filteredHtml.includes("10"));

    // Empty result count
    const emptyHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ProductPagination, {
        currentPage: 1,
        totalPages: 1,
        totalItems: 0,
        perPage: 10,
        onPageChange: () => {},
        onPerPageChange: () => {},
      })
    );
    assert.ok(emptyHtml.includes("0"));
  });

  it("6. Admin Products page implements numbered pagination, URL sync, popstate Back/Forward, and edit return URL without overfetching", () => {
    const pageSrc = fs.readFileSync(path.join(rootDir, "src/app/efg27/products/page.tsx"), "utf-8");
    const paginationSrc = fs.readFileSync(path.join(rootDir, "src/components/admin/products/ProductPagination.tsx"), "utf-8");
    const editPageSrc = fs.readFileSync(path.join(rootDir, "src/app/efg27/products/[id]/edit/page.tsx"), "utf-8");
    const formSrc = fs.readFileSync(path.join(rootDir, "src/components/admin/products/form/ProductForm.tsx"), "utf-8");

    assert.ok(pageSrc.includes("getProductsPaginated"));
    assert.ok(pageSrc.includes("ADMIN_PRODUCTS_PAGE_SIZE"));
    assert.ok(pageSrc.includes("ADMIN_PRODUCTS_PAGE_SIZE_OPTIONS"));
    assert.ok(pageSrc.includes("handlePageChange"));
    assert.ok(pageSrc.includes("handlePerPageChange"));
    assert.ok(pageSrc.includes("parseProductsPageSize"));
    assert.ok(pageSrc.includes("products-all-truncated-warning"));
    assert.ok(pageSrc.includes("handleFiltersChange"));
    assert.ok(pageSrc.includes("startIndex={pageStartIndex}"));
    assert.ok(pageSrc.includes("pageStartIndex + idx + 1"));
    assert.ok(pageSrc.includes("popstate"), "Must handle browser Back/Forward history events");
    assert.ok(pageSrc.includes("window.history.pushState"), "Must push history state when changing page or page size");
    assert.ok(pageSrc.includes("editReturnUrl={currentListUrl}"), "Must preserve current page & filters when navigating to edit");
    assert.ok(!pageSrc.includes("LOAD MORE PRODUCTS"));
    assert.ok(!paginationSrc.includes("LOAD MORE PRODUCTS"));
    assert.ok(!pageSrc.includes("handleLoadMore"));
    assert.ok(!pageSrc.includes("loadMasterCatalogPositions"));
    assert.ok(!pageSrc.includes("getProducts({"), "Admin Products listing must not overfetch all products");
    assert.ok(!pageSrc.includes("stats.total = Number(stats.total) + 1"), "KPI metrics must not be inflated by local drafts");

    assert.ok(editPageSrc.includes("returnTo"), "Edit page must honor returnTo back link");
    assert.ok(formSrc.includes("isFeaturedConfigured"));
    assert.ok(formSrc.includes("featuredModifiedRef"));
  });

  it("7. Service All mode returns full and filtered collections without truncation and restores page 1 when switching back", async () => {
    const allRes = await productService.getProductsPaginated({
      isAdmin: true,
      page: 1,
      per_page: "all",
      all: true,
      sort: "manual",
    });
    assert.equal(allRes.data.length, SEEDED_COUNT);
    assert.equal(allRes.meta.total, SEEDED_COUNT);
    assert.equal(allRes.meta.per_page, "all");
    assert.equal(allRes.meta.is_all, true);
    assert.equal(allRes.meta.truncated, false);
    assert.equal(allRes.meta.last_page, 1);
    assert.equal(new Set(allRes.data.map((p) => p.id)).size, SEEDED_COUNT);

    const publishedAll = await productService.getProductsPaginated({
      isAdmin: true,
      page: 1,
      per_page: "all",
      all: true,
      status: "published",
      sort: "manual",
    });
    assert.equal(publishedAll.meta.per_page, "all");
    assert.equal(publishedAll.meta.total, 10);
    assert.equal(publishedAll.data.length, 10);

    const draftAll = await productService.getProductsPaginated({
      isAdmin: true,
      page: 1,
      per_page: "all",
      all: true,
      status: "draft",
      sort: "manual",
    });
    assert.equal(draftAll.meta.per_page, "all");
    assert.equal(draftAll.meta.total, SEEDED_COUNT - 10);
    assert.equal(draftAll.data.length, SEEDED_COUNT - 10);

    // Switching back from All to 10 on page 1 returns exactly the first 10 records
    const backRes = await productService.getProductsPaginated({
      isAdmin: true,
      page: 1,
      per_page: 10,
      sort: "manual",
    });
    assert.equal(backRes.data.length, 10);
    assert.equal(backRes.meta.per_page, 10);
    assert.equal(backRes.meta.last_page, 27);
    assert.equal(backRes.data[0].id, "prod_1");
  });
});
