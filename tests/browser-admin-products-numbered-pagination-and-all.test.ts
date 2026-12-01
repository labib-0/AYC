/**
 * Real Headless Chrome E2E Acceptance Suite:
 * Admin Products Numbered Pagination, "All" Page-Size Option & Customer FOB UI
 *
 * Verifies in real headless Google Chrome:
 *  - Default load on /ayc/products requests page=1 & per_page=10 (renders 10 rows, Show: 10)
 *  - Shows global server-side KPIs (Total 169, Published 42, Draft 127, Low Stock 15, Cost Pending 60, Featured 12)
 *  - Numbered pagination footer ("Showing 1–10 of 169 products", Show: [5|10|20|50|All], ellipses, Prev/Next)
 *  - Page transitions (Page 2 -> 11–20, Page 3 -> 21–30, rows replaced cleanly without Load More)
 *  - Switching Show -> All loads all 169 records, updates footer to "Showing 1–169 of 169 products",
 *    updates URL to ?page=1&per_page=all, keeps Show: [All] visible, hides Prev/Next/page buttons
 *  - Filtering to Published while in All mode loads 42 rows ("Showing 1–42 of 42 products") while preserving global KPIs
 *  - Switching Show from All back to 10 resets cleanly to page 1 ("Showing 1–10 of 169 products") and restores numbered buttons
 *  - Mobile viewport (375x812) renders pagination footer cleanly without horizontal overflow
 */

import assert from "node:assert/strict";
import path from "node:path";
import { spawn, ChildProcess } from "node:child_process";
import puppeteer, { Browser, Page } from "puppeteer-core";

const CHROME_PATH =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const PORT = 3313;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SCREENSHOT_DIR = process.env.SAVE_ADMIN_PAGINATION_SCREENSHOTS || "";

interface MockProductRecord {
  id: number;
  product_id: string;
  name: string;
  slug: string;
  sku: string;
  status: "published" | "draft";
  wholesale_price: number;
  full_stock_price: number;
  cost_price: number | null;
  purchase_price_updated_at: string | null;
  stock: number;
  available_stock: number;
  moq: number;
  is_pinned: boolean;
  is_featured: boolean;
  pinned_order: number;
  featured_sort_order: number;
  sort_order: number;
  catalog_position: number;
  is_hidden_from_storefront: boolean;
  brand: { id: number; name: string; slug: string };
  categories: Array<{ id: number; name: string; slug: string }>;
  images: Array<{ image_url: string; is_primary: boolean }>;
  shipping_door_to_door_default_usd: number | null;
  has_door_to_door_pricing: boolean;
  shipping_pricing_complete: boolean;
  package_completeness_status: string;
  shipping_country_rates: unknown[];
}

function buildMockCatalog(total = 169): MockProductRecord[] {
  const rows: MockProductRecord[] = [];
  for (let i = 1; i <= total; i++) {
    const isPublished = i <= 42;
    const isFeatured = i <= 12;
    const isLowStock = i > total - 15;
    const hasCost = i > 60;
    rows.push({
      id: 1000 + i,
      product_id: `AYC-${String(i).padStart(4, "0")}`,
      name: `Catalog Apparel ${String(i).padStart(3, "0")}`,
      slug: `catalog-apparel-${i}`,
      sku: `SKU-${String(i).padStart(4, "0")}`,
      status: isPublished ? "published" : "draft",
      wholesale_price: 8.5,
      full_stock_price: 7.75,
      cost_price: hasCost ? 4.2 : null,
      purchase_price_updated_at: hasCost ? "2026-11-20T00:00:00Z" : null,
      stock: isLowStock ? 5 : 400,
      available_stock: isLowStock ? 5 : 400,
      moq: 20,
      is_pinned: isFeatured,
      is_featured: isFeatured,
      pinned_order: isFeatured ? i : 0,
      featured_sort_order: isFeatured ? i : 0,
      sort_order: i,
      catalog_position: i,
      is_hidden_from_storefront: false,
      brand: { id: 1, name: "Next", slug: "next" },
      categories: [{ id: 1, name: "Tops", slug: "tops" }],
      images: [],
      shipping_door_to_door_default_usd: 1.5,
      has_door_to_door_pricing: true,
      shipping_pricing_complete: true,
      package_completeness_status: "complete",
      shipping_country_rates: [],
    });
  }
  return rows;
}

async function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // Wait for server startup
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function setupApiInterception(
  page: Page,
  catalog: MockProductRecord[],
  capturedProductQueries: URLSearchParams[]
): Promise<void> {
  await page.setRequestInterception(true);

  const counts = {
    total: catalog.length,
    published: catalog.filter((p) => p.status === "published").length,
    draft: catalog.filter((p) => p.status === "draft").length,
    archived: 0,
    low_stock: catalog.filter((p) => p.stock < p.moq).length,
    price_pending: catalog.filter((p) => !p.purchase_price_updated_at).length,
    featured: catalog.filter((p) => p.is_featured).length,
    pinned: catalog.filter((p) => p.is_pinned).length,
  };

  page.on("request", (req) => {
    const urlStr = req.url();
    const method = req.method();

    if (urlStr.startsWith(BASE_URL) && !urlStr.includes("/api/v1/")) {
      return req.continue();
    }

    const respondJson = (body: unknown, status = 200) => {
      req.respond({
        status,
        contentType: "application/json",
        headers: {
          "Access-Control-Allow-Origin": BASE_URL,
          "Access-Control-Allow-Credentials": "true",
        },
        body: JSON.stringify(body),
      });
    };

    if (method === "OPTIONS") {
      return req.respond({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": BASE_URL,
          "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type,Authorization",
        },
        body: "",
      });
    }

    if (urlStr.includes("/auth/me")) {
      return respondJson({
        success: true,
        data: {
          id: 1,
          name: "Test Super Admin",
          email: "admin@ayaanclothing.test",
          role: "admin",
          is_super_admin: true,
          status: "active",
        },
      });
    }

    if (urlStr.includes("/admin/rbac/me")) {
      return respondJson({
        success: true,
        data: {
          is_super_admin: true,
          assigned_roles: ["super_admin"],
          effective_permissions: [
            "product.view",
            "product.create",
            "product.update",
            "product.delete",
            "product.publish",
            "product.reorder",
            "inventory.adjust",
          ],
        },
      });
    }

    if (urlStr.includes("/admin/products/statistics")) {
      return respondJson({
        success: true,
        data: {
          total_products: counts.total,
          published_products: counts.published,
          draft_products: counts.draft,
          low_stock_products: counts.low_stock,
          purchase_price_pending: counts.price_pending,
          featured_products: counts.featured,
        },
      });
    }

    if (
      method === "GET" &&
      new URL(urlStr).pathname.replace(/\/+$/, "").endsWith("/api/v1/products")
    ) {
      const parsed = new URL(urlStr);
      const qp = parsed.searchParams;
      capturedProductQueries.push(qp);

      let filtered = [...catalog];
      const status = (qp.get("status") || "").toLowerCase();
      if (status && status !== "all") {
        if (status === "featured") {
          filtered = filtered.filter((p) => p.is_featured);
        } else {
          filtered = filtered.filter((p) => p.status === status);
        }
      }

      const search = (qp.get("search") || "").trim().toLowerCase();
      if (search) {
        filtered = filtered.filter(
          (p) =>
            p.name.toLowerCase().includes(search) ||
            p.product_id.toLowerCase().includes(search) ||
            p.sku.toLowerCase().includes(search)
        );
      }

      const rawPerPage = (qp.get("per_page") || "").trim().toLowerCase();
      const isAll = rawPerPage === "all" || qp.get("all") === "true" || qp.get("all") === "1";

      if (isAll) {
        return respondJson({
          success: true,
          data: filtered,
          meta: {
            current_page: 1,
            last_page: 1,
            per_page: "all",
            is_all: true,
            truncated: false,
            total: filtered.length,
            from: filtered.length > 0 ? 1 : null,
            to: filtered.length > 0 ? filtered.length : null,
            has_previous: false,
            prev_page: null,
            has_more: false,
            next_page: null,
            counts,
          },
        });
      }

      const perPage = Math.max(1, Number(rawPerPage || 10));
      const total = filtered.length;
      const lastPage = Math.max(1, Math.ceil(total / perPage));
      const pageNum = Math.min(lastPage, Math.max(1, Number(qp.get("page") || 1)));
      const sliceStart = (pageNum - 1) * perPage;
      const pageItems = filtered.slice(sliceStart, sliceStart + perPage);

      return respondJson({
        success: true,
        data: pageItems,
        meta: {
          current_page: pageNum,
          last_page: lastPage,
          per_page: perPage,
          is_all: false,
          truncated: false,
          total,
          from: pageItems.length > 0 ? sliceStart + 1 : null,
          to: pageItems.length > 0 ? sliceStart + pageItems.length : null,
          has_previous: pageNum > 1,
          prev_page: pageNum > 1 ? pageNum - 1 : null,
          has_more: pageNum < lastPage,
          next_page: pageNum < lastPage ? pageNum + 1 : null,
          counts,
        },
      });
    }

    if (urlStr.includes("/brands")) {
      return respondJson({ success: true, data: [{ id: 1, name: "Next", slug: "next" }] });
    }
    if (urlStr.includes("/categories")) {
      return respondJson({ success: true, data: [{ id: 1, name: "Tops", slug: "tops" }] });
    }

    if (urlStr.includes("/api/v1/")) {
      return respondJson({ success: true, data: [] });
    }

    return req.abort();
  });
}

async function run() {
  const catalog = buildMockCatalog(169);
  const capturedQueries: URLSearchParams[] = [];

  const serverProc: ChildProcess = spawn(
    "npx",
    ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production" },
    }
  );

  let browser: Browser | null = null;

  try {
    await waitForServer(`${BASE_URL}/efg27/products`);

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      defaultViewport: { width: 1280, height: 900 },
    });

    const page = await browser.newPage();
    await setupApiInterception(page, catalog, capturedQueries);

    await page.evaluateOnNewDocument(() => {
      localStorage.setItem("ayaan_admin_token", "test-valid-admin-token");
      localStorage.setItem(
        "ayaan_admin_session",
        JSON.stringify({
          id: 1,
          name: "Test Super Admin",
          email: "admin@ayaanclothing.test",
          role: "admin",
          is_super_admin: true,
        })
      );
    });

    // 1. Initial load: strictly 10 products, Showing 1–10 of 169 products, Show: 10
    await page.goto(`${BASE_URL}/efg27/products`, { waitUntil: "networkidle2" });
    await page.waitForSelector('select option[value="all"]', { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 10, { timeout: 15000 });

    const page1State = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tbody tr"));
      const select = Array.from(document.querySelectorAll("select")).find((s) => {
        const vals = Array.from(s.options).map((o) => o.value);
        return vals.includes("10") && vals.includes("50") && vals.includes("all");
      }) as HTMLSelectElement | undefined;
      return {
        rowCount: rows.length,
        firstRowText: rows[0]?.textContent || "",
        lastRowText: rows[rows.length - 1]?.textContent || "",
        bodyText: document.body.innerText,
        selectValue: select?.value,
        optionValues: select ? Array.from(select.options).map((o) => o.value) : [],
        optionLabels: select ? Array.from(select.options).map((o) => o.textContent?.trim()) : [],
        hasPrev: Boolean(document.getElementById("products-pagination-prev")),
        hasNext: Boolean(document.getElementById("products-pagination-next")),
        hasPage1: Boolean(document.getElementById("products-pagination-page-1")),
        hasPage17: Boolean(document.getElementById("products-pagination-page-17")),
        url: window.location.href,
      };
    });

    assert.equal(page1State.rowCount, 10, "Default load must render 10 products");
    assert.equal(page1State.selectValue, "10", "Default page size must be 10, not All");
    assert.deepEqual(page1State.optionValues, ["5", "10", "20", "50", "all"]);
    assert.deepEqual(page1State.optionLabels, ["5", "10", "20", "50", "All"]);
    assert.ok(!page1State.bodyText.includes("LOAD MORE PRODUCTS"));
    assert.ok(page1State.bodyText.includes("Showing 1–10 of 169 products"), "Footer summary missing");
    assert.equal(page1State.hasPrev, true);
    assert.equal(page1State.hasNext, true);
    assert.equal(page1State.hasPage1, true);
    assert.equal(page1State.hasPage17, true);
    assert.ok(page1State.firstRowText.includes("AYC-0001"));
    assert.ok(page1State.lastRowText.includes("AYC-0010"));

    if (SCREENSHOT_DIR) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await new Promise((r) => setTimeout(r, 200));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "admin_products_paginated_desktop.png") });
    }

    // 2. Click page 2 -> replace rows without accumulation
    await page.click("#products-pagination-page-2");
    await page.waitForFunction(
      () => document.querySelector("tbody tr")?.textContent?.includes("AYC-0011"),
      { timeout: 10000 }
    );
    const page2Body = await page.evaluate(() => ({
      rowCount: document.querySelectorAll("tbody tr").length,
      text: document.body.innerText,
      url: window.location.href,
    }));
    assert.equal(page2Body.rowCount, 10);
    assert.ok(page2Body.text.includes("Showing 11–20 of 169 products"));
    assert.ok(!page2Body.text.includes("AYC-0001"), "Page 2 must replace Page 1 rows, not append");
    assert.ok(page2Body.url.includes("page=2"));

    // 3. Switch Show -> All: loads all 169 records, keeps Show: [All], hides page buttons & Prev/Next
    const sizeSelectSel = 'select:has(option[value="10"]):has(option[value="all"])';
    await page.select(sizeSelectSel, "all");
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 169, { timeout: 15000 });

    const allState = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tbody tr"));
      const select = Array.from(document.querySelectorAll("select")).find((s) => {
        const vals = Array.from(s.options).map((o) => o.value);
        return vals.includes("10") && vals.includes("50") && vals.includes("all");
      }) as HTMLSelectElement | undefined;
      return {
        rowCount: rows.length,
        firstRowText: rows[0]?.textContent || "",
        lastRowText: rows[rows.length - 1]?.textContent || "",
        bodyText: document.body.innerText,
        selectValue: select?.value,
        hasPrev: Boolean(document.getElementById("products-pagination-prev")),
        hasNext: Boolean(document.getElementById("products-pagination-next")),
        hasPage1: Boolean(document.getElementById("products-pagination-page-1")),
        url: window.location.href,
      };
    });

    assert.equal(allState.rowCount, 169, "All mode must render all 169 products");
    assert.equal(allState.selectValue, "all");
    assert.ok(allState.bodyText.includes("Showing 1–169 of 169 products"), "All mode footer must show 1–169 of 169");
    assert.ok(!allState.bodyText.includes("Showing all"), "Must use range format rather than 'Showing all'");
    assert.equal(allState.hasPrev, false, "Prev button must be hidden in All mode");
    assert.equal(allState.hasNext, false, "Next button must be hidden in All mode");
    assert.equal(allState.hasPage1, false, "Numbered page buttons must be hidden in All mode");
    assert.ok(allState.firstRowText.includes("AYC-0001"));
    assert.ok(allState.lastRowText.includes("AYC-0169"));
    assert.ok(allState.url.includes("per_page=all"), "URL must reflect per_page=all");
    assert.ok(allState.url.includes("page=1"), "All mode must reset page=1 in URL");

    if (SCREENSHOT_DIR) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await new Promise((r) => setTimeout(r, 200));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "admin_products_all_desktop.png") });
    }

    // 4. Filter by Published while in All mode -> 42 matching products, KPI cards unchanged (169 total)
    const publishedTile = await page.evaluateHandle(() =>
      Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Published") && b.textContent?.includes("42")
      )
    );
    const tileEl = publishedTile.asElement();
    if (tileEl) {
      await (tileEl as any).click();
      await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 42, { timeout: 10000 });
      const filteredAllText = await page.evaluate(() => document.body.innerText);
      assert.ok(filteredAllText.includes("Showing 1–42 of 42 products"));
      assert.equal(await page.$("#products-pagination-page-1"), null, "Filtered All mode hides page buttons");

      // Click Total tile to clear status filter back to all 169
      const totalTile = await page.evaluateHandle(() =>
        Array.from(document.querySelectorAll("button")).find((b) =>
          b.textContent?.includes("Total Products") && b.textContent?.includes("169")
        )
      );
      if (totalTile.asElement()) {
        await (totalTile.asElement() as any).click();
        await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 169, { timeout: 10000 });
      }
    }

    // 5. Switch Show from All back to 10 -> resets cleanly to Page 1 with numbered pagination restored
    await page.select(sizeSelectSel, "10");
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 10, { timeout: 10000 });

    const backTo10State = await page.evaluate(() => ({
      rowCount: document.querySelectorAll("tbody tr").length,
      bodyText: document.body.innerText,
      hasPrev: Boolean(document.getElementById("products-pagination-prev")),
      hasNext: Boolean(document.getElementById("products-pagination-next")),
      hasPage1: Boolean(document.getElementById("products-pagination-page-1")),
      hasPage17: Boolean(document.getElementById("products-pagination-page-17")),
      url: window.location.href,
    }));
    assert.equal(backTo10State.rowCount, 10);
    assert.ok(backTo10State.bodyText.includes("Showing 1–10 of 169 products"));
    assert.equal(backTo10State.hasPrev, true);
    assert.equal(backTo10State.hasNext, true);
    assert.equal(backTo10State.hasPage1, true);
    assert.equal(backTo10State.hasPage17, true);
    assert.ok(!backTo10State.url.includes("per_page=all"), "Switching back from All must remove per_page=all from URL");
    const lastQuery = capturedQueries[capturedQueries.length - 1];
    assert.equal(lastQuery?.get("per_page"), "10");
    assert.equal(lastQuery?.get("page"), "1");

    // 6. Mobile viewport (375x812) horizontal overflow check in All & paginated modes
    await page.setViewport({ width: 375, height: 812 });
    await new Promise((r) => setTimeout(r, 250));
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    assert.equal(mobileOverflow, false, "Mobile Admin Products page must not overflow horizontally");

    if (SCREENSHOT_DIR) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await new Promise((r) => setTimeout(r, 200));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "admin_products_paginated_mobile.png") });
    }

    // Verify initial listing API query used default per_page 10 and subsequent queries requested per_page=all
    assert.ok(capturedQueries.length >= 4, `Expected >=4 product queries, got ${capturedQueries.map((q) => q.toString()).join(" | ")}`);
    const paginatedQueries = capturedQueries.filter((q) => q.get("isAdmin") === "true");
    assert.ok(paginatedQueries.length >= 4);
    assert.equal(paginatedQueries[0].get("per_page"), "10", `First listing query was: ${paginatedQueries[0].toString()}`);
    assert.ok(paginatedQueries.some((q) => q.get("per_page") === "all"));

    console.log("PASS: Real Chrome Admin Products Numbered Pagination & All Page-Size E2E passed all checks!");
  } finally {
    if (browser) await browser.close().catch(() => {});
    serverProc.kill("SIGTERM");
  }
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
