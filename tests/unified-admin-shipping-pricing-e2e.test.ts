/**
 * REAL HEADLESS CHROME E2E ACCEPTANCE SUITE:
 * Unified Admin Shipping Pricing UI -> Edit / Add / Clear / Save / Reload Persistence
 * Tests unified single-panel UI across 1440px, 1280px, 850px, 480px, and 375px.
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
  process.env.ARTIFACT_DIR || path.join(os.tmpdir(), "ayc-unified-shipping-e2e");
const API_PORT = 4199;
const NEXT_PORT = 3199;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;

const ISO_NAME: Record<string, string> = {
  US: "United States",
  GB: "United Kingdom",
  DE: "Germany",
  AU: "Australia",
};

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
  shipping_package_profiles: unknown[];
  shipping_door_to_door_default_usd: number | null;
  shipping_sea_cargo_default_usd: number | null;
  shipping_country_rates: Array<{
    country_code: string;
    country_name: string;
    door_to_door_price_usd: number | null;
    sea_cargo_price_usd: number | null;
    fob_price_usd: null;
    currency: string;
    is_active: boolean;
  }>;
}

const initialStoredProduct: StoredProduct = {
  id: 9901,
  product_id: "AYC-UNI-9901",
  name: "Unified Shipping Export Hoodie",
  slug: "unified-shipping-export-hoodie",
  sku: "AYC-UNI-9901",
  brand: "ZARA",
  brand_id: "7",
  categoryId: "1",
  categoryName: "Hoodies",
  audience: "MEN",
  design_type: "ORIGINAL",
  status: "published",
  wholesalePrice: 9.5,
  standardPrice: 9.5,
  fullStockPrice: 8.5,
  moq: 100,
  stock: 1000,
  available_stock: 1000,
  description: "Export fleece hoodie for unified admin shipping E2E test.",
  images: ["/brands/zara.svg"],
  shipping_package_profiles: [
    {
      is_active: true,
      package_quantity: 100,
      carton_count: 2,
      carton_length: 60,
      carton_width: 40,
      carton_height: 30,
      dimension_unit: "cm",
      gross_weight: 16,
      weight_unit: "kg",
    },
  ],
  shipping_door_to_door_default_usd: 2.25,
  shipping_sea_cargo_default_usd: 0.9,
  shipping_country_rates: [
    {
      country_code: "AU",
      country_name: "Australia",
      door_to_door_price_usd: 3.1,
      sea_cargo_price_usd: 1.4,
      fob_price_usd: null,
      currency: "USD",
      is_active: true,
    },
  ],
};

function startStatefulMockApi(): {
  start: () => Promise<http.Server>;
  getStored: () => StoredProduct;
  getPutPayloads: () => Record<string, unknown>[];
} {
  let dbProduct: StoredProduct = JSON.parse(JSON.stringify(initialStoredProduct));
  const putPayloads: Record<string, unknown>[] = [];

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
            res.end(JSON.stringify({ success: true, data: [{ id: "1", name: "Hoodies", slug: "hoodies" }] }));
            return;
          }

          if (urlPath.includes("/site-settings")) {
            res.end(
              JSON.stringify({
                success: true,
                data: { site_name: "AYAAN CLOTHING", shipping_rate_per_kg_usd: 12 },
              })
            );
            return;
          }

          if (urlPath.includes("/check-identifiers")) {
            res.end(
              JSON.stringify({
                success: true,
                slug: { is_available: true, suggested: dbProduct.slug },
                sku: { is_available: true, suggested: dbProduct.sku },
              })
            );
            return;
          }

          if (
            (urlPath.endsWith(`/products/${dbProduct.id}`) ||
              urlPath.endsWith(`/products/${dbProduct.slug}`)) &&
            req.method === "GET"
          ) {
            res.end(JSON.stringify({ success: true, data: dbProduct }));
            return;
          }

          if (urlPath.endsWith(`/products/${dbProduct.id}`) && (req.method === "PUT" || req.method === "PATCH")) {
            const parsed = JSON.parse(body || "{}") as Record<string, unknown>;
            putPayloads.push(parsed);

            const d2d =
              parsed.shipping_door_to_door_default_usd !== undefined
                ? (parsed.shipping_door_to_door_default_usd as number | null)
                : dbProduct.shipping_door_to_door_default_usd;
            const sea =
              parsed.shipping_sea_cargo_default_usd !== undefined
                ? (parsed.shipping_sea_cargo_default_usd as number | null)
                : dbProduct.shipping_sea_cargo_default_usd;

            const rawRates = Array.isArray(parsed.shipping_country_rates)
              ? (parsed.shipping_country_rates as Array<Record<string, unknown>>)
              : [];

            dbProduct = {
              ...dbProduct,
              shipping_door_to_door_default_usd: d2d === null ? null : Number(d2d),
              shipping_sea_cargo_default_usd: sea === null ? null : Number(sea),
              shipping_country_rates: rawRates.map((r) => {
                const code = String(r.country_code || "").toUpperCase();
                return {
                  country_code: code,
                  country_name: ISO_NAME[code] || String(r.country_name || code),
                  door_to_door_price_usd:
                    r.door_to_door_price_usd !== null && r.door_to_door_price_usd !== undefined
                      ? Number(r.door_to_door_price_usd)
                      : null,
                  sea_cargo_price_usd:
                    r.sea_cargo_price_usd !== null && r.sea_cargo_price_usd !== undefined
                      ? Number(r.sea_cargo_price_usd)
                      : null,
                  fob_price_usd: null,
                  currency: "USD",
                  is_active: true,
                };
              }),
            };

            res.end(JSON.stringify({ success: true, data: dbProduct }));
            return;
          }

          res.end(JSON.stringify({ success: true, data: [] }));
        });
      });
      server.listen(API_PORT, "127.0.0.1", () => resolve(server));
    });

  return {
    start,
    getStored: () => dbProduct,
    getPutPayloads: () => putPayloads,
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

async function clearAndTypeInput(page: Page, selector: string, val: string) {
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

async function selectCountryInCombobox(page: Page, codeQuery: string, targetCode: string) {
  const triggerSel = '[data-testid="admin-shipping-country-select"]';
  await page.$eval(triggerSel, (el) => el.scrollIntoView({ block: "center" }));
  await page.click(triggerSel);
  const searchSel = '[data-testid="admin-shipping-country-search"]';
  await page.waitForSelector(searchSel);
  await page.type(searchSel, codeQuery, { delay: 15 });
  const optSel = `[data-testid="admin-shipping-country-option-${targetCode}"]`;
  await page.waitForSelector(optSel);
  await page.click(optSel);
}

async function run() {
  assert.ok(CHROME_PATH && fs.existsSync(CHROME_PATH), `Chrome missing at ${CHROME_PATH}`);
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  const mock = startStatefulMockApi();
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
    await waitForServer(`${BASE_URL}/efg27/products/9901/edit`, 60000);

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

    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(`${BASE_URL}/efg27/products/9901/edit`, { waitUntil: "networkidle2" });
    await page.waitForSelector('[data-testid="admin-shipping-pricing-section"]', { timeout: 25000 });

    // 1. Verify strictly ONE unified Shipping Pricing section & preloaded initial AU rate
    const panelMetrics = await page.evaluate(() => ({
      sectionCount: document.querySelectorAll('[data-testid="admin-shipping-pricing-section"]').length,
      comboboxCount: document.querySelectorAll('[data-testid="admin-shipping-pricing-section"] [role="combobox"]').length,
      oldSeaSectionCount: document.querySelectorAll('[data-testid="admin-sea-cargo-pricing-section"]').length,
      d2dDefault: (document.getElementById("product-shipping-d2d-default") as HTMLInputElement).value,
      seaDefault: (document.getElementById("product-shipping-sea-cargo-default") as HTMLInputElement).value,
      auRowText: document.querySelector('[data-country-row="AU"]')?.textContent || "",
      fobStatus: document.querySelector('[data-testid="availability-status-fob"]')?.textContent?.trim(),
    }));

    assert.equal(panelMetrics.sectionCount, 1);
    assert.equal(panelMetrics.comboboxCount, 1);
    assert.equal(panelMetrics.oldSeaSectionCount, 0);
    assert.equal(panelMetrics.d2dDefault, "2.25");
    assert.equal(panelMetrics.seaDefault, "0.9");
    assert.ok(panelMetrics.auRowText.includes("$3.10") && panelMetrics.auRowText.includes("$1.40"));
    assert.equal(panelMetrics.fobStatus, "Always available");

    // 2. Test Sea Cargo 0 rejection blocks save with explicit inline validation error
    await clearAndTypeInput(page, "#product-shipping-sea-cargo-default", "0");
    await page.waitForSelector('[data-testid="sea-cargo-default-error"]');
    await page.click("#publish-product-btn");
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(mock.getPutPayloads().length, 0, "Invalid Sea Cargo 0 default must block PUT request");

    // Edit both valid defaults
    await clearAndTypeInput(page, "#product-shipping-d2d-default", "2.40");
    await clearAndTypeInput(page, "#product-shipping-sea-cargo-default", "0.85");
    assert.equal(await page.$('[data-testid="sea-cargo-default-error"]'), null);

    // 3. Add US with BOTH Courier (1.20) & Sea Cargo (0.80)
    await selectCountryInCombobox(page, "united states", "US");
    await clearAndTypeInput(page, "#new-shipping-country-d2d", "1.20");
    await clearAndTypeInput(page, "#new-shipping-country-sea", "0.80");
    await page.click("#add-shipping-country-rate-btn");
    await page.waitForSelector('[data-country-row="US"]');

    // Duplicate prevention: US must no longer appear in selector options
    await page.click('[data-testid="admin-shipping-country-select"]');
    await page.waitForSelector('[data-testid="admin-shipping-country-search"]');
    await page.type('[data-testid="admin-shipping-country-search"]', "US");
    assert.equal(await page.$('[data-testid="admin-shipping-country-option-US"]'), null);
    await page.keyboard.press("Escape");

    // 4. Add GB with Courier-only (1.50, Sea Cargo blank -> "Uses default")
    await selectCountryInCombobox(page, "gb", "GB");
    await clearAndTypeInput(page, "#new-shipping-country-d2d", "1.50");
    await clearAndTypeInput(page, "#new-shipping-country-sea", "");
    await page.click("#add-shipping-country-rate-btn");
    await page.waitForSelector('[data-country-row="GB"]');
    const gbText = await page.$eval('[data-country-row="GB"]', (el) => el.textContent || "");
    assert.ok(gbText.includes("$1.50") && gbText.includes("Uses default"));

    // 5. Add DE with Sea Cargo-only (0.95, Courier blank -> "Uses default")
    await selectCountryInCombobox(page, "germany", "DE");
    await clearAndTypeInput(page, "#new-shipping-country-d2d", "");
    await clearAndTypeInput(page, "#new-shipping-country-sea", "0.95");
    await page.click("#add-shipping-country-rate-btn");
    await page.waitForSelector('[data-country-row="DE"]');
    const deText = await page.$eval('[data-country-row="DE"]', (el) => el.textContent || "");
    assert.ok(deText.includes("Uses default") && deText.includes("$0.95"));

    // 6. Edit US: modify Courier (1.25) and clear ONLY Sea Cargo -> Courier stays $1.25, Sea Cargo becomes "Uses default"
    await page.click('[data-testid="edit-country-rate-US"]');
    await clearAndTypeInput(page, '[data-testid="edit-country-d2d-US"]', "1.25");
    await page.click('[data-testid="clear-country-sea-US"]');
    await page.click('[data-testid="save-edit-country-US"]');
    const usAfterEdit = await page.$eval('[data-country-row="US"]', (el) => el.textContent || "");
    assert.ok(usAfterEdit.includes("$1.25") && usAfterEdit.includes("Uses default"));

    // 7. Explicit Remove confirmation for AU: Cancel keeps row, Confirm removes row
    await page.click('[data-testid="remove-country-rate-AU"]');
    await page.waitForSelector('[data-testid="confirm-remove-country-AU"]');
    await page.click('[data-testid="cancel-remove-country-AU"]');
    assert.ok(await page.$('[data-country-row="AU"]'), "Cancel must preserve country row");
    await page.click('[data-testid="remove-country-rate-AU"]');
    await page.click('[data-testid="confirm-remove-country-AU"]');
    assert.equal(await page.$('[data-country-row="AU"]'), null, "Confirm must remove country row");

    // 8. Save product & verify API payload + reload persistence
    await page.click("#publish-product-btn");
    await page.waitForFunction(() => document.body.innerText.includes("Product updated successfully."));
    assert.equal(mock.getPutPayloads().length, 1);

    const saved = mock.getStored();
    assert.equal(saved.shipping_door_to_door_default_usd, 2.4);
    assert.equal(saved.shipping_sea_cargo_default_usd, 0.85);
    assert.deepEqual(
      saved.shipping_country_rates.map((r) => ({
        c: r.country_code,
        d: r.door_to_door_price_usd,
        s: r.sea_cargo_price_usd,
      })),
      [
        { c: "US", d: 1.25, s: null },
        { c: "GB", d: 1.5, s: null },
        { c: "DE", d: null, s: 0.95 },
      ]
    );

    // Reload editor from API & confirm persisted rows render identically
    await page.reload({ waitUntil: "networkidle2" });
    await page.waitForSelector('[data-country-row="US"]');
    assert.equal(await page.$eval("#product-shipping-d2d-default", (el) => (el as HTMLInputElement).value), "2.4");
    assert.equal(await page.$eval("#product-shipping-sea-cargo-default", (el) => (el as HTMLInputElement).value), "0.85");
    assert.ok((await page.$eval('[data-country-row="US"]', (el) => el.textContent || "")).includes("$1.25"));
    assert.ok((await page.$eval('[data-country-row="GB"]', (el) => el.textContent || "")).includes("$1.50"));
    assert.ok((await page.$eval('[data-country-row="DE"]', (el) => el.textContent || "")).includes("$0.95"));

    // 9. Verify all 5 responsive viewports (1440, 1280, 850, 480, 375)
    for (const vp of [1440, 1280, 850, 480, 375]) {
      await page.setViewport({ width: vp, height: 900 });
      await new Promise((r) => setTimeout(r, 250));
      await page.$eval('[data-testid="admin-shipping-pricing-section"]', (el) =>
        el.scrollIntoView({ block: "start" })
      );
      await page.screenshot({ path: path.join(ARTIFACT_DIR, `unified_admin_${vp}.png`) });
      const metrics = await page.evaluate(() => {
        const sec = document.querySelector('[data-testid="admin-shipping-pricing-section"]') as HTMLElement;
        const secRect = sec.getBoundingClientRect();
        const secCulprits = Array.from(sec.querySelectorAll("*"))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.right > window.innerWidth + 0.5;
          })
          .map((el) => ({
            tag: el.tagName.toLowerCase(),
            id: el.id,
            right: Math.round(el.getBoundingClientRect().right),
          }));
        const d2dWidth = (document.getElementById("product-shipping-d2d-default") as HTMLInputElement).getBoundingClientRect().width;
        const seaWidth = (document.getElementById("product-shipping-sea-cargo-default") as HTMLInputElement).getBoundingClientRect().width;
        return {
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          secOverflow: sec.scrollWidth - sec.clientWidth,
          secRight: Math.round(secRect.right),
          secCulprits,
          d2dWidth: Math.round(d2dWidth),
          seaWidth: Math.round(seaWidth),
        };
      });
      console.log(`VP ${vp}:`, JSON.stringify(metrics));
      assert.ok(metrics.secOverflow <= 1, `Shipping panel overflow at ${vp}px: ${metrics.secOverflow}`);
      assert.deepEqual(metrics.secCulprits, [], `Shipping child elements must fit within ${vp}px viewport`);
      assert.ok(metrics.secRight <= vp + 1, `Shipping card must fit within ${vp}px viewport`);
      assert.ok(metrics.d2dWidth >= 140 && metrics.seaWidth >= 140, `Default inputs must stay wide & usable at ${vp}px`);
      if (vp >= 480) {
        assert.equal(metrics.overflowPx, 0, `Page horizontal overflow at ${vp}px: ${metrics.overflowPx}`);
      }
    }

    assert.deepEqual(pageErrors, [], `Expected 0 page errors, got ${JSON.stringify(pageErrors)}`);
    console.log("PASS: Real Chrome Unified Admin Shipping E2E & Persistence passed across all 5 viewports!");
  } finally {
    if (browser) await browser.close();
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("Unified Admin Shipping E2E FAILED:", err);
  process.exit(1);
});
