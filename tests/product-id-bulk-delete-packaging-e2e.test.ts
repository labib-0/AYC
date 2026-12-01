/**
 * REAL HEADLESS CHROME E2E ACCEPTANCE SUITE:
 * 1. Product Packaging Net Weight <= Gross Weight + Multi-profile independent validation
 * 2. Products List Bulk Delete Selected Toolbar + Move to Trash Modal + Restore visibility
 * 3. Manual Globally Unique Product ID Control (never auto-generated, live check, trim only, / preserved)
 * Tests responsive layout across 1440px, 1280px, 850px, 480px, and 375px.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import puppeteer, { type Browser, type Page } from "puppeteer-core";

const CHROME_PATH =
  process.env.CHROME_PATH ||
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((p) => fs.existsSync(p)) ||
  "";

const ARTIFACT_DIR =
  process.env.ARTIFACT_DIR || path.join(os.tmpdir(), "ayc-product-id-bulk-delete-packaging-e2e");
const API_PORT = 4201;
const NEXT_PORT = 3201;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;

interface StoredProduct {
  id: number;
  product_id: string;
  name: string;
  slug: string;
  sku: string;
  brand: string;
  brand_id: string;
  categoryId: string;
  categoryName: string;
  audience: string;
  design_type: string;
  status: string;
  wholesalePrice: number;
  standardPrice: number;
  fullStockPrice: number;
  moq: number;
  stock: number;
  available_stock: number;
  description: string;
  images: string[];
  deleted_at: string | null;
  shipping_package_profiles: Array<Record<string, unknown>>;
  shipping_door_to_door_default_usd: number | null;
  shipping_sea_cargo_default_usd: number | null;
  shipping_country_rates: unknown[];
}

function createMockBackend() {
  const products: StoredProduct[] = [
    {
      id: 119,
      product_id: "AY-1274",
      name: "LADIES SEXY SHORT PANT",
      slug: "ladies-sexy-short-pant",
      sku: "AY-SHORT-119",
      brand: "ZARA",
      brand_id: "7",
      categoryId: "1",
      categoryName: "Shorts",
      audience: "WOMEN",
      design_type: "ORIGINAL",
      status: "published",
      wholesalePrice: 4.5,
      standardPrice: 4.5,
      fullStockPrice: 3.9,
      moq: 100,
      stock: 500,
      available_stock: 500,
      description: "Ladies export cotton short pant.",
      images: ["/brands/zara.svg"],
      deleted_at: null,
      shipping_package_profiles: [
        {
          id: 3420,
          is_active: true,
          package_quantity: 100,
          carton_count: 2,
          carton_length: 60,
          carton_width: 40,
          carton_height: 30,
          dimension_unit: "cm",
          gross_weight: 13.5,
          net_weight: 13.5,
          weight_unit: "kg",
        },
      ],
      shipping_door_to_door_default_usd: 1.5,
      shipping_sea_cargo_default_usd: 0.65,
      shipping_country_rates: [],
    },
    {
      id: 120,
      product_id: "AYC-2201/24B",
      name: "MENS EXPORT DENIM JACKET",
      slug: "mens-export-denim-jacket",
      sku: "AY-JKT-120",
      brand: "ZARA",
      brand_id: "7",
      categoryId: "1",
      categoryName: "Jackets",
      audience: "MEN",
      design_type: "ORIGINAL",
      status: "published",
      wholesalePrice: 14.0,
      standardPrice: 14.0,
      fullStockPrice: 12.0,
      moq: 50,
      stock: 300,
      available_stock: 300,
      description: "Export washed denim jacket.",
      images: ["/brands/zara.svg"],
      deleted_at: null,
      shipping_package_profiles: [
        {
          id: 3421,
          is_active: true,
          package_quantity: 50,
          carton_count: 2,
          carton_length: 55,
          carton_width: 40,
          carton_height: 35,
          dimension_unit: "cm",
          gross_weight: 12,
          net_weight: 10.5,
          weight_unit: "kg",
        },
      ],
      shipping_door_to_door_default_usd: 2.2,
      shipping_sea_cargo_default_usd: 0.9,
      shipping_country_rates: [],
    },
  ];

  const bulkDeletePayloads: unknown[] = [];
  const createPayloads: Array<Record<string, unknown>> = [];

  const start = (): Promise<http.Server> =>
    new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        const fullUrl = new URL(req.url || "/", `http://127.0.0.1:${API_PORT}`);
        const urlPath = fullUrl.pathname;
        let body = "";
        req.on("data", (c) => {
          body += c.toString();
        });
        req.on("end", () => {
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Access-Control-Allow-Origin", BASE_URL);
          res.setHeader("Access-Control-Allow-Credentials", "true");
          res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
          res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

          if (req.method === "OPTIONS") {
            res.writeHead(204);
            res.end();
            return;
          }

          if (urlPath.includes("/auth/me")) {
            res.end(
              JSON.stringify({
                success: true,
                data: {
                  id: 1,
                  name: "Super Admin",
                  email: "admin@ayaanclothing.test",
                  role: "admin",
                  is_super_admin: true,
                },
              })
            );
            return;
          }

          if (urlPath.includes("/admin/rbac/me")) {
            res.end(
              JSON.stringify({
                success: true,
                data: {
                  is_super_admin: true,
                  assigned_roles: ["super_admin"],
                  effective_permissions: [
                    "product.view",
                    "product.create",
                    "product.edit",
                    "product.update",
                    "product.publish",
                    "product.save_draft",
                    "product.delete",
                    "product.restore",
                    "product.pricing.manage",
                    "product.shipping_profile.manage",
                    "inventory.adjust",
                  ],
                },
              })
            );
            return;
          }

          if (urlPath.includes("/brands")) {
            res.end(JSON.stringify({ success: true, data: [{ id: "7", name: "ZARA", slug: "zara" }] }));
            return;
          }

          if (urlPath.includes("/categories")) {
            res.end(JSON.stringify({ success: true, data: [{ id: "1", name: "Apparel", slug: "apparel" }] }));
            return;
          }

          if (urlPath.includes("/warehouses")) {
            res.end(JSON.stringify({ success: true, data: [{ id: 1, name: "Dhaka Hub", code: "DH-1" }] }));
            return;
          }

          if (urlPath.includes("/admin/inventory")) {
            res.end(JSON.stringify({ success: true, data: [] }));
            return;
          }

          if (urlPath.includes("/site-settings")) {
            res.end(JSON.stringify({ success: true, data: {} }));
            return;
          }

          if (urlPath.includes("/products/statistics")) {
            const active = products.filter((p) => !p.deleted_at);
            res.end(
              JSON.stringify({
                success: true,
                data: {
                  total: active.length,
                  published: active.filter((p) => p.status === "published").length,
                  draft: active.filter((p) => p.status === "draft").length,
                  low_stock: 0,
                  shipping_fee_pending: 0,
                  purchase_price_pending: 0,
                  featured: 0,
                },
              })
            );
            return;
          }

          if (urlPath.includes("/products/check-uniqueness")) {
            const pid = (fullUrl.searchParams.get("product_id") || "").trim();
            const slugParam = (fullUrl.searchParams.get("slug") || "").trim().toLowerCase();
            const skuParam = (fullUrl.searchParams.get("sku") || "").trim();
            const excludeId = Number(fullUrl.searchParams.get("exclude_id") || "0");
            const data: Record<string, unknown> = {};

            if (pid) {
              const conflict = products.find(
                (p) => p.id !== excludeId && p.product_id.trim().toLowerCase() === pid.toLowerCase()
              );
              data.product_id = {
                requested: pid,
                normalized: pid,
                is_available: !conflict,
                valid_format: true,
                conflict_scope: conflict ? (conflict.deleted_at ? "trashed" : "active") : null,
                message: conflict ? "This Product ID is already assigned to another product." : null,
              };
            }
            if (slugParam) {
              const conflict = products.find((p) => p.id !== excludeId && !p.deleted_at && p.slug === slugParam);
              data.slug = {
                requested: slugParam,
                is_available: !conflict,
                suggested: conflict ? `${slugParam}-01` : slugParam,
                adjusted: Boolean(conflict),
              };
            }
            if (skuParam) {
              const conflict = products.find((p) => p.id !== excludeId && !p.deleted_at && p.sku === skuParam);
              data.sku = {
                requested: skuParam,
                is_available: !conflict,
                suggested: conflict ? `${skuParam}-01` : skuParam,
                adjusted: Boolean(conflict),
              };
            }
            res.end(JSON.stringify({ success: true, data }));
            return;
          }

          if (urlPath.includes("/products/trashed")) {
            const trashed = products.filter((p) => p.deleted_at !== null);
            res.end(
              JSON.stringify({
                success: true,
                data: {
                  data: trashed.map((p) => ({
                    id: String(p.id),
                    name: p.name,
                    sku: p.sku,
                    original_sku: p.sku,
                    slug: p.slug,
                    original_slug: p.slug,
                    product_id: p.product_id,
                    original_product_id: p.product_id,
                    brand: { id: p.brand_id, name: p.brand },
                    categories: [{ id: p.categoryId, name: p.categoryName }],
                    image_url: p.images[0] || "/brands/zara.svg",
                    status: p.status,
                    deleted_at: p.deleted_at,
                    has_conflict: false,
                  })),
                  meta: { total: trashed.length, current_page: 1, last_page: 1, per_page: 15 },
                },
              })
            );
            return;
          }

          if (urlPath.endsWith("/products/bulk-delete") && req.method === "POST") {
            const parsed = JSON.parse(body || "{}");
            bulkDeletePayloads.push(parsed);
            const ids: number[] = Array.isArray(parsed.product_ids) ? parsed.product_ids.map(Number) : [];
            const deletedIds: string[] = [];
            const failed: Array<Record<string, unknown>> = [];
            for (const id of ids) {
              const target = products.find((p) => p.id === id && !p.deleted_at);
              if (!target) {
                failed.push({ id: String(id), message: "Product not found." });
                continue;
              }
              target.deleted_at = new Date().toISOString();
              deletedIds.push(String(target.id));
            }
            res.end(
              JSON.stringify({
                success: true,
                message: `${deletedIds.length} moved to Trash`,
                data: {
                  deleted_ids: deletedIds,
                  deleted_count: deletedIds.length,
                  failed_count: failed.length,
                  failed,
                },
              })
            );
            return;
          }

          if (urlPath.endsWith("/products") && req.method === "GET") {
            const search = (fullUrl.searchParams.get("search") || "").trim().toLowerCase();
            let active = products.filter((p) => !p.deleted_at);
            if (search) {
              active = active.filter(
                (p) =>
                  p.name.toLowerCase().includes(search) ||
                  p.product_id.toLowerCase().includes(search) ||
                  p.sku.toLowerCase().includes(search)
              );
            }
            res.end(
              JSON.stringify({
                success: true,
                data: active,
                meta: { total: active.length, current_page: 1, last_page: 1, per_page: 10 },
              })
            );
            return;
          }

          if (urlPath.endsWith("/products") && req.method === "POST") {
            const parsed = JSON.parse(body || "{}") as Record<string, unknown>;
            createPayloads.push(parsed);
            const pid = String(parsed.product_id || "").trim();
            if (!pid) {
              res.writeHead(422);
              res.end(
                JSON.stringify({
                  success: false,
                  message: "Product ID is required.",
                  errors: { product_id: ["Product ID is required."] },
                })
              );
              return;
            }
            if (products.some((p) => p.product_id.trim().toLowerCase() === pid.toLowerCase())) {
              res.writeHead(422);
              res.end(
                JSON.stringify({
                  success: false,
                  message: "This Product ID is already assigned to another product.",
                  errors: { product_id: ["This Product ID is already assigned to another product."] },
                })
              );
              return;
            }
            const nextId = 1000 + products.length;
            const created: StoredProduct = {
              id: nextId,
              product_id: pid,
              name: String(parsed.name || "Untitled"),
              slug: String(parsed.slug || `prod-${nextId}`),
              sku: String(parsed.sku || `SKU-${nextId}`),
              brand: String(parsed.brand || "ZARA"),
              brand_id: String(parsed.brand_id || "7"),
              categoryId: String(parsed.categoryId || "1"),
              categoryName: String(parsed.categoryName || "Apparel"),
              audience: String(parsed.audience || "UNISEX"),
              design_type: String(parsed.designType || "ORIGINAL"),
              status: String(parsed.status || "draft"),
              wholesalePrice: Number(parsed.wholesalePrice || 10),
              standardPrice: Number(parsed.wholesalePrice || 10),
              fullStockPrice: Number(parsed.fullStockPrice || 9),
              moq: Number(parsed.moq || 50),
              stock: Number(parsed.stock || 500),
              available_stock: Number(parsed.stock || 500),
              description: String(parsed.description || ""),
              images: ["/brands/zara.svg"],
              deleted_at: null,
              shipping_package_profiles: Array.isArray(parsed.shipping_package_profiles)
                ? (parsed.shipping_package_profiles as Array<Record<string, unknown>>)
                : [],
              shipping_door_to_door_default_usd: null,
              shipping_sea_cargo_default_usd: null,
              shipping_country_rates: [],
            };
            products.push(created);
            res.writeHead(201);
            res.end(JSON.stringify({ success: true, data: created }));
            return;
          }

          const singleMatch = urlPath.match(/\/products\/(\d+)$/);
          if (singleMatch && req.method === "GET") {
            const id = Number(singleMatch[1]);
            const found = products.find((p) => p.id === id);
            if (!found) {
              res.writeHead(404);
              res.end(JSON.stringify({ success: false, message: "Not found" }));
              return;
            }
            res.end(JSON.stringify({ success: true, data: found }));
            return;
          }

          if (singleMatch && req.method === "PUT") {
            const id = Number(singleMatch[1]);
            const idx = products.findIndex((p) => p.id === id);
            if (idx === -1) {
              res.writeHead(404);
              res.end(JSON.stringify({ success: false, message: "Not found" }));
              return;
            }
            const parsed = JSON.parse(body || "{}") as Record<string, unknown>;
            const incomingProfiles = Array.isArray(parsed.shipping_package_profiles)
              ? (parsed.shipping_package_profiles as Array<Record<string, unknown>>)
              : products[idx].shipping_package_profiles;

            for (let i = 0; i < incomingProfiles.length; i++) {
              const prof = incomingProfiles[i];
              const g = Number(prof.gross_weight ?? 0);
              const n = prof.net_weight !== null && prof.net_weight !== undefined ? Number(prof.net_weight) : null;
              if (n !== null && n > g) {
                res.writeHead(422);
                res.end(
                  JSON.stringify({
                    success: false,
                    message: `Package profile #${i + 1}: Net weight (${n}) cannot exceed gross weight (${g}).`,
                    errors: {
                      [`packaging_profiles.${i}.net_weight`]: [
                        `Gross weight must be greater than or equal to net weight.`,
                      ],
                      [`packaging_profiles.${i}.gross_weight`]: [
                        `Gross weight must be greater than or equal to net weight.`,
                      ],
                    },
                  })
                );
                return;
              }
            }

            products[idx] = {
              ...products[idx],
              product_id: parsed.product_id ? String(parsed.product_id).trim() : products[idx].product_id,
              shipping_package_profiles: incomingProfiles,
            };
            res.end(JSON.stringify({ success: true, data: products[idx] }));
            return;
          }

          res.end(JSON.stringify({ success: true, data: [] }));
        });
      });
      server.listen(API_PORT, "127.0.0.1", () => resolve(server));
    });

  return {
    start,
    getProducts: () => products,
    getBulkDeletePayloads: () => bulkDeletePayloads,
    getCreatePayloads: () => createPayloads,
  };
}

async function waitForServer(url: string, timeoutMs = 45000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function clearAndType(page: Page, selector: string, val: string) {
  await page.$eval(selector, (el) => {
    const input = el as HTMLInputElement;
    input.focus();
    input.select();
  });
  await page.keyboard.press("Backspace");
  if (val !== "") {
    await page.type(selector, val, { delay: 10 });
  }
}

async function run() {
  assert.ok(CHROME_PATH && fs.existsSync(CHROME_PATH), `Chrome missing at ${CHROME_PATH}`);
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  const mock = createMockBackend();
  const apiServer = await mock.start();
  const nextProc: ChildProcess = spawn(
    "npx",
    ["next", "dev", "-p", String(NEXT_PORT), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "development",
        INTERNAL_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        INTERNAL_API_SECRET: "test-internal-secret",
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        PORT: String(NEXT_PORT),
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let browser: Browser | null = null;
  try {
    await waitForServer(`${BASE_URL}/brands/zara.svg`, 60000);
    await waitForServer(`${BASE_URL}/efg27/products/119/edit`, 60000);

    browser = await puppeteer.launch({
      headless: true,
      executablePath: CHROME_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e instanceof Error ? e.message : String(e)));

    await page.evaluateOnNewDocument(() => {
      localStorage.setItem("ayaan_admin_token", "test-valid-admin-token");
      localStorage.setItem(
        "ayaan_admin_session",
        JSON.stringify({
          id: 1,
          name: "Super Admin",
          email: "admin@ayaanclothing.test",
          role: "admin",
          is_super_admin: true,
        })
      );
    });

    // =========================================================================
    // SCENARIO 1: Packaging Net Weight <= Gross Weight + Multi-profile (#119)
    // =========================================================================
    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(`${BASE_URL}/efg27/products/119/edit`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#packaging-profile-1-gross-weight", { timeout: 25000 });
    await page.waitForSelector("#packaging-profile-1-net-weight", { timeout: 10000 });

    const initialWeights = await page.evaluate(() => ({
      gross: (document.getElementById("packaging-profile-1-gross-weight") as HTMLInputElement).value,
      net: (document.getElementById("packaging-profile-1-net-weight") as HTMLInputElement).value,
    }));
    assert.equal(initialWeights.gross, "13.5");
    assert.equal(initialWeights.net, "13.5");

    // Repro: lower Gross Weight to 9 while Net Weight remains 13.5 -> immediate inline error + banner review action
    await clearAndType(page, "#packaging-profile-1-gross-weight", "9");
    await page.waitForSelector("#packaging-profile-1-error");
    const errText1 = await page.$eval("#packaging-profile-1-error", (el) => el.textContent || "");
    assert.ok(
      errText1.includes("Gross weight must be greater than or equal to net weight"),
      `Unexpected inline packaging error: ${errText1}`
    );

    await page.click("#publish-product-btn");
    await page.waitForSelector("#btn-review-failing-package-profile");
    await page.click("#btn-review-failing-package-profile");
    await new Promise((r) => setTimeout(r, 150));
    const focusedIdAfterJump = await page.evaluate(() => document.activeElement?.id || "");
    assert.equal(focusedIdAfterJump, "packaging-profile-1-net-weight");

    // Add Profile #2, fix Profile #1 (net 8.5 <= gross 9), fail Profile #2 (net 14 > gross 10)
    await clearAndType(page, "#packaging-profile-1-net-weight", "8.5");
    await page.click("#btn-add-package-profile");
    await page.waitForSelector("#packaging-profile-2");
    await clearAndType(page, "#packaging-profile-2-gross-weight", "10");
    await clearAndType(page, "#packaging-profile-2-net-weight", "14");
    await clearAndType(page, "#packaging-profile-2-carton-count", "3");
    await page.waitForSelector("#packaging-profile-2-error");
    assert.equal(await page.$("#packaging-profile-1-error"), null, "Profile #1 must stay error-free");

    // Fix Profile #2 (net 9.5 <= gross 10) and set carton dimensions, save & verify persistence
    await clearAndType(page, "#packaging-profile-2-length", "60");
    await clearAndType(page, "#packaging-profile-2-width", "40");
    await clearAndType(page, "#packaging-profile-2-height", "30");
    await clearAndType(page, "#packaging-profile-2-net-weight", "9.5");
    assert.equal(await page.$("#packaging-profile-2-error"), null);
    await page.click("#publish-product-btn");
    await new Promise((r) => setTimeout(r, 400));
    const bannerErr = await page.$("#product-form-error-banner");
    if (bannerErr) {
      const txt = await page.evaluate((el) => el.textContent || "", bannerErr);
      throw new Error(`Unexpected publish validation banner on product #119: ${txt}`);
    }
    await page.waitForFunction(() => document.body.innerText.includes("Product updated successfully."), {
      timeout: 15000,
    });

    // =========================================================================
    // SCENARIO 2: Manual Unique Product ID on /efg27/products/new
    // =========================================================================
    await page.goto(`${BASE_URL}/efg27/products/new`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#product-id-input", { timeout: 25000 });

    const newPidInitial = await page.$eval("#product-id-input", (el) => (el as HTMLInputElement).value);
    assert.equal(newPidInitial, "", "New Product ID input must start empty (never auto-generated)");

    // Type duplicate case-insensitive Product ID of existing product #119 ("ay-1274")
    await clearAndType(page, "#product-id-input", "ay-1274");
    await page.waitForSelector("#product-id-error", { timeout: 10000 });
    const dupErr = await page.$eval("#product-id-error", (el) => el.textContent || "");
    assert.ok(dupErr.includes("already assigned"), `Expected duplicate error, got: ${dupErr}`);

    // Type valid manual Product ID with whitespace around slashes ("  AYC-1140/24A  ") and verify non-auto-replaced
    await clearAndType(page, "#product-id-input", "  AYC-1140/24A  ");
    await page.waitForFunction(
      () => document.body.innerText.includes("Unique ID available"),
      { timeout: 10000 }
    );
    const untouchedVal = await page.$eval("#product-id-input", (el) => (el as HTMLInputElement).value);
    assert.equal(untouchedVal.trim(), "AYC-1140/24A");

    // Save draft with manual ID -> trimmed to "AYC-1140/24A" cleanly
    await page.click("#save-draft-btn");
    await page.waitForFunction(
      () => document.body.innerText.includes("Product draft saved successfully."),
      { timeout: 10000 }
    );
    assert.equal(mock.getCreatePayloads().length, 1);
    assert.equal(mock.getCreatePayloads()[0].product_id, "AYC-1140/24A");

    // =========================================================================
    // SCENARIO 3: Bulk Delete Selected -> Cancel + Confirm Move to Trash -> Trash View
    // =========================================================================
    await page.goto(`${BASE_URL}/efg27/products`, { waitUntil: "networkidle2" });
    await page.waitForFunction(() => document.body.innerText.includes("LADIES SEXY SHORT PANT"), {
      timeout: 25000,
    });
    assert.equal(await page.$("#btn-bulk-delete-selected"), null, "Bulk toolbar hidden when 0 rows selected");

    // Select first two active products via table row checkboxes
    const rowCheckboxes = await page.$$('tbody input[type="checkbox"]');
    assert.ok(rowCheckboxes.length >= 2, `Expected >=2 product row checkboxes, found ${rowCheckboxes.length}`);
    await rowCheckboxes[0].click();
    await rowCheckboxes[1].click();

    await page.waitForSelector("#btn-bulk-delete-selected");
    await page.click("#btn-bulk-delete-selected");
    await page.waitForSelector("#bulk-delete-products-title");

    // Cancel keeps selection & rows
    await page.click("#btn-bulk-delete-cancel");
    assert.equal(await page.$("#bulk-delete-products-title"), null);
    assert.ok(await page.$("#btn-bulk-delete-selected"));

    // Confirm Move to Trash across viewports test (screenshot at 1440 first)
    await page.click("#btn-bulk-delete-selected");
    await page.waitForSelector("#btn-bulk-delete-confirm");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "bulk_delete_modal_1440.png") });
    await page.click("#btn-bulk-delete-confirm");
    await page.waitForFunction(() => document.body.innerText.includes("moved to Trash"), {
      timeout: 10000,
    });
    assert.equal(mock.getBulkDeletePayloads().length, 1);

    // Verify Trash modal displays preserved original_product_id values
    await page.waitForSelector("#btn-view-trashed-products", { timeout: 10000 });
    await page.click("#btn-view-trashed-products");
    await page.waitForFunction(() => document.body.innerText.includes("AY-1274"), { timeout: 10000 });

    // =========================================================================
    // SCENARIO 4: Responsive checks across 1440, 1280, 850, 480, 375 on Packaging form
    // =========================================================================
    await page.goto(`${BASE_URL}/efg27/products/new`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#section-packaging");
    for (const vp of [1440, 1280, 850, 480, 375]) {
      await page.setViewport({ width: vp, height: 900 });
      await new Promise((r) => setTimeout(r, 200));
      const metrics = await page.evaluate(() => {
        const sec = document.getElementById("section-packaging") as HTMLElement;
        const secRect = sec.getBoundingClientRect();
        return {
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          secOverflow: sec.scrollWidth - sec.clientWidth,
          secRight: Math.round(secRect.right),
        };
      });
      console.log(`VP ${vp}:`, JSON.stringify(metrics));
      assert.ok(metrics.secOverflow <= 1, `Packaging overflow at ${vp}px: ${metrics.secOverflow}`);
      assert.ok(metrics.secRight <= vp + 1, `Packaging section exceeds ${vp}px viewport`);
      if (vp >= 480) {
        assert.equal(metrics.overflowPx, 0, `Page horizontal overflow at ${vp}px: ${metrics.overflowPx}`);
      }
    }

    assert.deepEqual(pageErrors, [], `Expected 0 page errors, got ${JSON.stringify(pageErrors)}`);
    console.log("PASS: Real Chrome Packaging, Bulk Delete & Manual Product ID E2E passed cleanly!");
  } finally {
    if (browser) await browser.close();
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("E2E Suite FAILED:", err);
  process.exit(1);
});
