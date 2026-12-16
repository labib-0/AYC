/**
 * Real Headless Chrome E2E Acceptance Suite:
 * Admin Product Supplier Default ('AYC'), Selector/Custom Entry & Multi-Select Supplier Filter
 */

import assert from "node:assert/strict";
import path from "node:path";
import { spawn, ChildProcess } from "node:child_process";
import puppeteer, { Browser, Page } from "puppeteer-core";

const CHROME_PATH =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const PORT = 3319;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SCREENSHOT_DIR = process.env.SAVE_SUPPLIER_SCREENSHOTS || "";

interface MockProduct {
  id: number;
  name: string;
  slug: string;
  sku: string;
  status: "published" | "draft";
  supplier_name: string;
  wholesale_price: number;
  full_stock_price: number;
  cost_price: number;
  purchase_price_updated_at: string;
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
  shipping_door_to_door_default_usd: number;
  has_door_to_door_pricing: boolean;
  shipping_pricing_complete: boolean;
  package_completeness_status: string;
  shipping_country_rates: unknown[];
}

function buildCatalog(): MockProduct[] {
  const items: Array<{ name: string; supplier: string }> = [
    { name: "AYC Heavyweight Polo", supplier: "AYC" },
    { name: "AYC Essential Hoodie", supplier: "AYC" },
    { name: "Sohan Export Chino", supplier: "Sohan" },
    { name: "Nuru Pique Tee", supplier: "Nuru" },
    { name: "Nuru Cargo Jogger", supplier: "Nuru" },
  ];

  return items.map((item, idx) => ({
    id: 2001 + idx,
    name: item.name,
    slug: `prod-${idx + 1}`,
    sku: `SUP-TEST-${idx + 1}`,
    status: "published",
    supplier_name: item.supplier,
    wholesale_price: 9.5,
    full_stock_price: 8.5,
    cost_price: 5.0,
    purchase_price_updated_at: "2026-12-01T00:00:00Z",
    stock: 400,
    available_stock: 400,
    moq: 20,
    is_pinned: false,
    is_featured: false,
    pinned_order: 0,
    featured_sort_order: 0,
    sort_order: idx + 1,
    catalog_position: idx + 1,
    is_hidden_from_storefront: false,
    brand: { id: 1, name: "Nike", slug: "nike" },
    categories: [{ id: 1, name: "Tops", slug: "tops" }],
    images: [],
    shipping_door_to_door_default_usd: 1.5,
    has_door_to_door_pricing: true,
    shipping_pricing_complete: true,
    package_completeness_status: "complete",
    shipping_country_rates: [],
  }));
}

async function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // Wait for Next.js startup
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function setupApiInterception(
  page: Page,
  catalog: MockProduct[],
  capturedProductQueries: URLSearchParams[]
): Promise<void> {
  await page.setRequestInterception(true);
  const suppliers = ["AYC", "Ayaan Clothing", "Nuru", "Sohan"];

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
            "product.edit",
            "product.update",
            "product.delete",
            "product.publish",
            "inventory.adjust",
          ],
        },
      });
    }

    if (urlStr.includes("/products/suppliers")) {
      return respondJson({
        success: true,
        data: suppliers,
      });
    }

    if (urlStr.includes("/products/statistics")) {
      return respondJson({
        success: true,
        data: {
          total_products: catalog.length,
          published_products: catalog.length,
          draft_products: 0,
          low_stock_products: 0,
          purchase_price_pending: 0,
          featured_products: 0,
        },
      });
    }

    const pathname = new URL(urlStr).pathname.replace(/\/+$/, "");
    if (method === "GET" && pathname.endsWith("/api/v1/products")) {
      const qp = new URL(urlStr).searchParams;
      capturedProductQueries.push(qp);

      let filtered = [...catalog];
      const rawSupplier = (qp.get("supplier") || qp.get("supplier_name") || "").trim();
      if (rawSupplier && rawSupplier.toLowerCase() !== "all") {
        if (rawSupplier.toLowerCase() === "__only_suppliers__") {
          filtered = filtered.filter((p) => p.supplier_name.toLowerCase() !== "ayc");
        } else {
          const selected = rawSupplier
            .split(",")
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean);
          if (selected.length > 0) {
            filtered = filtered.filter((p) => selected.includes(p.supplier_name.toLowerCase()));
          }
        }
      }

      return respondJson({
        success: true,
        data: filtered,
        meta: {
          current_page: 1,
          last_page: 1,
          per_page: 10,
          is_all: false,
          truncated: false,
          total: filtered.length,
          from: filtered.length > 0 ? 1 : null,
          to: filtered.length > 0 ? filtered.length : null,
          has_previous: false,
          prev_page: null,
          has_more: false,
          next_page: null,
          suppliers,
          counts: {
            total: catalog.length,
            published: catalog.length,
            draft: 0,
            archived: 0,
            low_stock: 0,
            shipping_fee_pending: 0,
            price_pending: 0,
            featured: 0,
            pinned: 0,
          },
        },
      });
    }

    if (urlStr.includes("/brands")) {
      return respondJson({ success: true, data: [{ id: 1, name: "Nike", slug: "nike" }] });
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
  const catalog = buildCatalog();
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
  const pageErrors: string[] = [];

  try {
    await waitForServer(`${BASE_URL}/efg27/products`);

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      defaultViewport: { width: 1280, height: 900 },
    });

    const page = await browser.newPage();
    page.on("pageerror", (err) => pageErrors.push(err instanceof Error ? err.message : String(err)));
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

    // ── Part 1: New Product Form Supplier Selector (default AYC + custom supplier) ──
    await page.goto(`${BASE_URL}/efg27/products/new`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#product-supplier-input", { timeout: 15000 });

    const initialSupplierVal = await page.$eval(
      "#product-supplier-input",
      (el) => (el as HTMLInputElement).value
    );
    assert.strictEqual(initialSupplierVal, "AYC", "New product supplier input must default to AYC");

    // Focus input to open dropdown and verify all suppliers are immediately listed
    await page.click("#product-supplier-input");
    await page.waitForSelector("#product-supplier-listbox", { timeout: 5000 });
    const listboxText = await page.$eval("#product-supplier-listbox", (el) => el.textContent || "");
    assert.ok(listboxText.includes("AYC") && listboxText.includes("Default"), "Dropdown must list AYC Default");
    assert.ok(!listboxText.includes("Ayaan Clothing"), "Dropdown must collapse redundant Ayaan Clothing alias into AYC");
    assert.ok(listboxText.includes("Nuru") && listboxText.includes("Sohan"), "Dropdown must list catalog suppliers");

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "supplier-form-dropdown.png") });
    }

    // Select existing supplier Sohan
    const clickedSohan = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("#product-supplier-listbox button"));
      const btn = buttons.find((b) => (b.textContent || "").trim() === "Sohan") as HTMLButtonElement | undefined;
      if (!btn) return false;
      btn.click();
      return true;
    });
    assert.ok(clickedSohan, "Sohan option button must exist in form dropdown");

    const afterSohanVal = await page.$eval(
      "#product-supplier-input",
      (el) => (el as HTMLInputElement).value
    );
    assert.strictEqual(afterSohanVal, "Sohan", "Selecting Sohan must populate supplier input");

    // Type custom supplier and select custom option
    await page.click("#product-supplier-input", { clickCount: 3 });
    await page.type("#product-supplier-input", "Zaman Knitwear");
    await page.waitForFunction(
      () => (document.getElementById("product-supplier-listbox")?.textContent || "").includes("Use custom supplier"),
      { timeout: 5000 }
    );
    const clickedCustom = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("#product-supplier-listbox button"));
      const btn = buttons.find((b) => (b.textContent || "").includes("Use custom supplier")) as HTMLButtonElement | undefined;
      if (!btn) return false;
      btn.click();
      return true;
    });
    assert.ok(clickedCustom, "Custom supplier option button must render when typing new name");

    const afterCustomVal = await page.$eval(
      "#product-supplier-input",
      (el) => (el as HTMLInputElement).value
    );
    assert.strictEqual(afterCustomVal, "Zaman Knitwear", "Custom supplier name must be applied");

    // Type 'Ayaan Clothing' alias -> matches AYC without offering custom creation, then normalizes to AYC on blur
    await page.click("#product-supplier-input", { clickCount: 3 });
    await page.type("#product-supplier-input", "Ayaan Clothing");
    await page.waitForFunction(
      () => {
        const text = document.getElementById("product-supplier-listbox")?.textContent || "";
        return text.includes("AYC") && !text.includes("Use custom supplier");
      },
      { timeout: 5000 }
    );
    await page.click('input[placeholder*="Heavyweight Pullover"]');
    await page.waitForFunction(
      () => (document.getElementById("product-supplier-input") as HTMLInputElement | null)?.value === "AYC",
      { timeout: 5000 }
    );

    // Clear supplier input and blur -> resets back cleanly to AYC
    await page.click("#product-supplier-input", { clickCount: 3 });
    await page.keyboard.press("Backspace");
    await page.click('input[placeholder*="Heavyweight Pullover"]');
    await page.waitForFunction(
      () => (document.getElementById("product-supplier-input") as HTMLInputElement | null)?.value === "AYC",
      { timeout: 5000 }
    );

    // ── Part 2: Admin Products Multi-Select Supplier Filter Bar ──
    await page.goto(`${BASE_URL}/efg27/products`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#admin-supplier-filter-button", { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 5, { timeout: 15000 });

    const initialTriggerLabel = await page.$eval(
      "#admin-supplier-filter-button",
      (el) => el.textContent?.trim() || ""
    );
    assert.strictEqual(initialTriggerLabel, "All Suppliers", "Default filter button must show All Suppliers");

    // Open supplier filter dropdown and select AYC
    await page.click("#admin-supplier-filter-button");
    await page.waitForSelector('[aria-label="Supplier options"]', { timeout: 5000 });

    const toggleOptionByLabel = async (label: string) => {
      const clicked = await page.evaluate((target) => {
        const opts = Array.from(document.querySelectorAll('[aria-label="Supplier options"] [role="option"]'));
        const el = opts.find((node) => {
          const text = (node.textContent || "").replace(/Default/g, "").trim();
          return text === target;
        }) as HTMLElement | undefined;
        if (!el) return false;
        el.click();
        return true;
      }, label);
      assert.ok(clicked, `Filter option '${label}' must exist`);
    };

    await toggleOptionByLabel("AYC");
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 2, { timeout: 10000 });
    assert.strictEqual(
      await page.$eval("#admin-supplier-filter-button", (el) => el.textContent?.trim() || ""),
      "AYC"
    );

    // Dropdown remains open for multi-select; now also select Sohan
    await toggleOptionByLabel("Sohan");
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 3, { timeout: 10000 });
    assert.strictEqual(
      await page.$eval("#admin-supplier-filter-button", (el) => el.textContent?.trim() || ""),
      "Suppliers (2)"
    );

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "products-multi-supplier-filter.png") });
    }

    // Close dropdown via Escape & check removable chips + URL sync
    await page.keyboard.press("Escape");
    const stateAfterMulti = await page.evaluate(() => ({
      url: window.location.search,
      rowTexts: Array.from(document.querySelectorAll("tbody tr")).map((tr) => tr.textContent || ""),
      chipTexts: Array.from(document.querySelectorAll('[aria-label="Active filters"] button')).map(
        (b) => b.textContent?.trim() || ""
      ),
    }));
    assert.ok(stateAfterMulti.url.includes("supplier=AYC%2CSohan") || stateAfterMulti.url.includes("supplier=AYC,Sohan"));
    assert.ok(stateAfterMulti.chipTexts.includes("Supplier: AYC"));
    assert.ok(stateAfterMulti.chipTexts.includes("Supplier: Sohan"));
    assert.ok(stateAfterMulti.rowTexts.some((t) => t.includes("Sohan Export Chino")));
    assert.ok(stateAfterMulti.rowTexts.some((t) => t.includes("AYC Heavyweight Polo")));

    // Remove just AYC via chip click -> only Sohan (1 row) remains
    await page.click('button[aria-label="Remove filter: Supplier: AYC"]');
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1, { timeout: 10000 });
    assert.strictEqual(
      await page.$eval("#admin-supplier-filter-button", (el) => el.textContent?.trim() || ""),
      "Sohan"
    );

    // Reload URL with preselected multiple suppliers ?supplier=Nuru,Sohan
    await page.goto(`${BASE_URL}/efg27/products?supplier=Nuru,Sohan`, { waitUntil: "networkidle2" });
    await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 3, { timeout: 15000 });
    assert.strictEqual(
      await page.$eval("#admin-supplier-filter-button", (el) => el.textContent?.trim() || ""),
      "Suppliers (2)"
    );

    // Click Supplier dropdown and test the 3 top options: Only Suppliers (Excl. AYC) and AYC Only (Home)
    await page.click("#admin-supplier-filter-button");
    await page.waitForSelector('[aria-label="Supplier options"]', { timeout: 5000 });
    const clickPresetByText = async (prefix: string) => {
      const clicked = await page.evaluate((targetPrefix) => {
        const opts = Array.from(document.querySelectorAll('[aria-label="Supplier options"] [role="option"]'));
        const el = opts.find((node) => (node.textContent || "").trim().startsWith(targetPrefix)) as HTMLElement | undefined;
        if (!el) return false;
        el.click();
        return true;
      }, prefix);
      assert.ok(clicked, `Preset '${prefix}' must exist`);
    };

    await clickPresetByText("Only Suppliers");
    await page.waitForFunction(
      () => document.querySelectorAll("tbody tr").length === 3 &&
        (document.getElementById("admin-supplier-filter-button")?.textContent?.trim() || "") === "Only Suppliers",
      { timeout: 10000 }
    );
    const onlyExternalRowText = await page.evaluate(() =>
      Array.from(document.querySelectorAll("tbody tr")).map((tr) => tr.textContent || "").join(" | ")
    );
    assert.ok(!onlyExternalRowText.includes("AYC Heavyweight Polo"), "Only Suppliers must exclude AYC home supplier");
    assert.ok(onlyExternalRowText.includes("Sohan Export Chino") && onlyExternalRowText.includes("Nuru Pique Tee"));

    await clickPresetByText("AYC Only");
    await page.waitForFunction(
      () => document.querySelectorAll("tbody tr").length === 2 &&
        (document.getElementById("admin-supplier-filter-button")?.textContent?.trim() || "") === "AYC",
      { timeout: 10000 }
    );

    await clickPresetByText("All Suppliers");
    await page.waitForFunction(
      () => document.querySelectorAll("tbody tr").length === 5 &&
        (document.getElementById("admin-supplier-filter-button")?.textContent?.trim() || "") === "All Suppliers",
      { timeout: 10000 }
    );

    assert.strictEqual(pageErrors.length, 0, `Unexpected browser page errors: ${pageErrors.join("; ")}`);
    assert.ok(capturedQueries.some((q) => q.get("supplier") === "AYC,Sohan"), "API must receive comma-separated multi-supplier query");
    assert.ok(capturedQueries.some((q) => q.get("supplier") === "__only_suppliers__"), "API must receive __only_suppliers__ query when Only Suppliers is active");

    console.log("✅ Real Headless Chrome E2E Supplier Acceptance Suite PASSED!");
  } finally {
    if (browser) await browser.close();
    serverProc.kill("SIGTERM");
  }
}

run().catch((err) => {
  console.error("❌ Browser test failed:", err);
  process.exit(1);
});
