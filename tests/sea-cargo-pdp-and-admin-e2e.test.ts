import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import puppeteer, { type Browser } from "puppeteer-core";

const CHROME_PATH =
  process.env.CHROME_PATH ||
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((p) => fs.existsSync(p)) ||
  "";
const ARTIFACT_DIR = process.env.ARTIFACT_DIR || path.join(os.tmpdir(), "ayc-e2e-artifacts");

const API_PORT = 4196;
const NEXT_PORT = 3196;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;

// Product A: Default Sea Cargo $0.80, US Sea Cargo Override $1.10, Courier $2.50 default + $1.90 US override
const PRODUCT_A = {
  id: 9101,
  name: "Sea Cargo Cotton Pique Polo",
  slug: "sea-cargo-cotton-pique-polo",
  sku: "AYC-SEA-A101",
  brand: "Ayaan",
  category_name: "Polo Shirts",
  audience: "MEN",
  design_type: "ORIGINAL",
  status: "published",
  moq: 200,
  stock: 2000,
  available_stock: 2000,
  standard_price: 5.0,
  wholesale_price: 5.0,
  bulk_pricing_enabled: true,
  bulk_threshold: 500,
  bulk_price: 4.5,
  full_stock_price: 4.0,
  colors: ["Navy", "White"],
  sizes: ["M", "L", "XL"],
  size_description: "M–XL",
  colour_description: "Navy, White",
  material: "100% Combed Pique Cotton",
  description: "Commercial export polo shirt with Sea Cargo and Courier options.",
  package_assortment_visible: true,
  shipping_door_to_door_default_usd: 2.5,
  shipping_sea_cargo_default_usd: 0.8,
  shipping_country_rates: [
    {
      country_code: "US",
      door_to_door_price_usd: 1.9,
      sea_cargo_price_usd: 1.1,
      is_active: true,
    },
  ],
  shipping_package_profiles: [
    {
      is_active: true,
      package_quantity: 200,
      carton_count: 4,
      gross_weight: 20.0,
      weight_unit: "kg",
      carton_length: 60,
      carton_width: 40,
      carton_height: 30,
      dimension_unit: "cm",
    },
  ],
  images: ["/brands/zara.svg", "/brands/mango.svg"],
};

// Product B: Override-only Sea Cargo (US $1.20), NULL defaults everywhere else
const PRODUCT_B = {
  ...PRODUCT_A,
  id: 9102,
  name: "Sea Cargo Override-Only Tee",
  slug: "sea-cargo-override-only-tee",
  sku: "AYC-SEA-B102",
  shipping_door_to_door_default_usd: null,
  shipping_sea_cargo_default_usd: null,
  shipping_country_rates: [
    {
      country_code: "US",
      door_to_door_price_usd: null,
      sea_cargo_price_usd: 1.2,
      is_active: true,
    },
  ],
};

// Product C: Unconfigured Sea Cargo & Courier
const PRODUCT_C = {
  ...PRODUCT_A,
  id: 9103,
  name: "Unconfigured Freight Chino",
  slug: "unconfigured-freight-chino",
  sku: "AYC-SEA-C103",
  shipping_door_to_door_default_usd: null,
  shipping_sea_cargo_default_usd: null,
  shipping_country_rates: [],
};

const capturedCartPayloads: any[] = [];

function startMockApiServer(): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "").split("?")[0];
      let body = "";
      req.on("data", (chunk) => {
        body += chunk.toString();
      });
      req.on("end", () => {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Access-Control-Allow-Origin", BASE_URL);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Session-Id");

        if (req.method === "OPTIONS") {
          res.writeHead(204);
          res.end();
          return;
        }

        if (urlPath.includes("/internal/storefront/access-check")) {
          res.end(JSON.stringify({ success: true, allowed: true, blocked: false }));
          return;
        }

        if (urlPath.includes("/site-settings/public") || urlPath.includes("/settings/public")) {
          res.end(JSON.stringify({ success: true, data: { site_name: "AYAAN CLOTHING", logo_url: "/logo.png" } }));
          return;
        }

        if (urlPath.includes("/geolocation")) {
          res.end(JSON.stringify({ success: true, detected: true, country_code: "US", country_name: "United States" }));
          return;
        }

        for (const prod of [PRODUCT_A, PRODUCT_B, PRODUCT_C]) {
          if (urlPath.includes(`/products/${prod.slug}`) || urlPath.endsWith(`/products/${prod.id}`)) {
            res.end(JSON.stringify({ success: true, data: prod }));
            return;
          }
        }

        if (urlPath.includes("/products")) {
          res.end(JSON.stringify({ success: true, data: [PRODUCT_A, PRODUCT_B, PRODUCT_C] }));
          return;
        }

        if (urlPath.includes("/cart") && req.method === "POST") {
          try {
            const parsed = JSON.parse(body || "{}");
            capturedCartPayloads.push(parsed);
          } catch {
            // ignore
          }
          res.end(
            JSON.stringify({
              success: true,
              data: {
                items: [
                  {
                    id: "cart-sea-1",
                    product_id: PRODUCT_A.id,
                    product: PRODUCT_A,
                    quantity: 200,
                    size: "Assorted",
                    unit_price: 5.0,
                    line_total: 1000,
                    shipping_method: "sea_cargo",
                    shipping_country_code: "DE",
                    applied_shipping_rate_usd: 0.8,
                  },
                ],
                subtotal: 1000,
                item_count: 1,
                shipping_reconciliation: {
                  status: "auto_derived",
                  requires_consolidated_selection: false,
                  derived_method: "sea_cargo",
                  derived_country_code: "DE",
                  methods: ["sea_cargo"],
                  countries: ["DE"],
                  missing_count: 0,
                },
              },
            })
          );
          return;
        }

        if (urlPath.endsWith("/cart") && req.method === "GET") {
          const items =
            capturedCartPayloads.length > 0
              ? [
                  {
                    id: "cart-sea-1",
                    product_id: PRODUCT_A.id,
                    product: PRODUCT_A,
                    quantity: 200,
                    size: "Assorted",
                    unit_price: 5.0,
                    line_total: 1000,
                    shipping_method: "sea_cargo",
                    shipping_country_code: "DE",
                    applied_shipping_rate_usd: 0.8,
                  },
                ]
              : [];
          res.end(
            JSON.stringify({
              success: true,
              data: {
                items,
                subtotal: items.length > 0 ? 1000 : 0,
                item_count: items.length,
              },
            })
          );
          return;
        }

        if (urlPath.includes("/cart") || urlPath.includes("/wishlist")) {
          res.end(JSON.stringify({ success: true, data: { items: [], subtotal: 0, item_count: 0 } }));
          return;
        }

        if (urlPath.includes("/categories") || urlPath.includes("/brands") || urlPath.includes("/pages")) {
          res.end(JSON.stringify({ success: true, data: [] }));
          return;
        }

        res.end(JSON.stringify({ success: true, data: {} }));
      });
    });

    server.listen(API_PORT, "127.0.0.1", () => resolve(server));
  });
}

async function waitForServer(url: string, timeoutMs = 45000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function run() {
  assert.ok(CHROME_PATH && fs.existsSync(CHROME_PATH), `Missing Chrome binary (checked CHROME_PATH=${CHROME_PATH})`);
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  const apiServer = await startMockApiServer();
  const nextProc: ChildProcess = spawn(
    "npx",
    ["next", "dev", "-p", String(NEXT_PORT), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "development",
        INTERNAL_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        INTERNAL_API_SECRET: "test-internal-secret",
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        PORT: String(NEXT_PORT),
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let browser: Browser | null = null;
  try {
    await waitForServer(`${BASE_URL}/brands/aramex.svg`, 60000);
    await waitForServer(`${BASE_URL}/products/${PRODUCT_A.slug}`, 60000);

    browser = await puppeteer.launch({
      headless: true,
      executablePath: CHROME_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,960"],
    });

    const page = await browser.newPage();

    // ── SCENARIO A: Product A (Default $0.80 + US override $1.10) ───────────
    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(`${BASE_URL}/products/${PRODUCT_A.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#seaCard", { timeout: 25000 });

    // Select United States (US)
    await page.click('[data-testid="pdp-shipping-country-select"]');
    await page.waitForSelector('[data-testid="pdp-shipping-country-search"]');
    await page.type('[data-testid="pdp-shipping-country-search"]', "United States");
    await page.click('[data-testid="pdp-shipping-country-option-US"]');

    await page.waitForFunction(
      () => document.getElementById("seaPerPc")?.textContent?.trim() === "$1.10 / pc"
    );

    // Click Sea Cargo card -> verify selected class, MOQ (200 pcs) total: 200 * $5 = $1,000 + 200 * $1.10 = $220 -> $1,220.00
    await page.click("#seaCard");
    await page.waitForFunction(
      () =>
        document.getElementById("seaCard")?.classList.contains("selected") &&
        document.getElementById("shippingLabel")?.textContent?.trim() === "Door-to-door sea cargo cost"
    );

    const usMoqState = await page.evaluate(() => ({
      seaPerPc: document.getElementById("seaPerPc")?.textContent?.trim(),
      seaShipTotal: document.getElementById("seaShippingTotal")?.textContent?.trim(),
      seaGrand: document.getElementById("seaGrandTotal")?.textContent?.trim(),
      sumShipLabel: document.getElementById("shippingLabel")?.textContent?.trim(),
      sumShipPrice: document.getElementById("shippingPrice")?.textContent?.trim(),
      sumGrand: document.getElementById("grandTotal")?.textContent?.trim(),
      courierPerPc: document.getElementById("courierPerPc")?.textContent?.trim(),
      seaStatus: document.getElementById("seaStatus")?.textContent?.trim(),
      pendingSetupFound: document.body.innerText.includes("Pending setup"),
    }));
    assert.equal(usMoqState.pendingSetupFound, false, "Pending setup text must be completely removed");
    assert.equal(usMoqState.seaStatus, "Available");
    assert.equal(usMoqState.seaPerPc, "$1.10 / pc");
    assert.equal(usMoqState.seaShipTotal, "$220.00");
    assert.equal(usMoqState.seaGrand, "$1,220.00");
    assert.equal(usMoqState.sumShipPrice, "$220.00");
    assert.equal(usMoqState.sumGrand, "$1,220.00");
    assert.equal(usMoqState.courierPerPc, "$1.90 / pc");

    // Scroll to top before fullPage screenshot so sticky site header sits at page top
    await page.evaluate(() => window.scrollTo(0, 0));
    await new Promise((r) => setTimeout(r, 150));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "sea_cargo_pdp_1440.png"), fullPage: true });

    // Switch order card to Bulk (MOQ=200 & bulk_threshold=500 -> 600 pcs @ $4.50 = $2,700 + 600 * $1.10 = $660 -> $3,360.00)
    await page.evaluate(() => {
      const el = document.getElementById("bulkCard");
      el?.scrollIntoView({ block: "center" });
      el?.click();
    });
    await page.waitForFunction(
      () => document.getElementById("grandTotal")?.textContent?.trim() === "$3,360.00"
    );
    const bulkShip = await page.evaluate(() => document.getElementById("shippingPrice")?.textContent?.trim());
    assert.equal(bulkShip, "$660.00");

    // Switch order card to Full Stock (2000 pcs @ $4.00 = $8,000 + 2000 * $1.10 = $2,200 -> $10,200.00)
    await page.evaluate(() => {
      const el = document.getElementById("fullCard");
      el?.scrollIntoView({ block: "center" });
      el?.click();
    });
    await page.waitForFunction(
      () => document.getElementById("grandTotal")?.textContent?.trim() === "$10,200.00"
    );
    const fullShip = await page.evaluate(() => document.getElementById("shippingPrice")?.textContent?.trim());
    assert.equal(fullShip, "$2,200.00");

    // Return to MOQ & switch country to Germany (DE) -> falls back to default $0.80 / pc ($160 + $1,000 = $1,160.00)
    await page.evaluate(() => {
      const el = document.getElementById("moqCard");
      el?.scrollIntoView({ block: "center" });
      el?.click();
    });
    await page.click('[data-testid="pdp-shipping-country-select"]');
    await page.waitForSelector('[data-testid="pdp-shipping-country-search"]');
    await page.type('[data-testid="pdp-shipping-country-search"]', "Germany");
    await page.click('[data-testid="pdp-shipping-country-option-DE"]');
    await page.waitForFunction(
      () =>
        document.getElementById("seaPerPc")?.textContent?.trim() === "$0.80 / pc" &&
        document.getElementById("grandTotal")?.textContent?.trim() === "$1,160.00"
    );

    // Verify Courier <-> Sea Cargo <-> FOB switching and re-select Sea Cargo
    await page.click("#courierCard");
    await page.waitForFunction(() => document.getElementById("shippingPrice")?.textContent?.trim() === "$500.00");
    await page.click("#fobCard");
    await page.waitForFunction(() => document.getElementById("shippingPrice")?.textContent?.trim() === "Arranged by buyer");
    await page.click("#seaCard");
    await page.waitForFunction(() => document.getElementById("shippingPrice")?.textContent?.trim() === "$160.00");

    // ── Responsive Screenshots & Overflow Check at 1280, 850, 480, 375 ──────
    // Capture clean unobstructed PDP views before clicking Add to Cart opens MiniCart.
    for (const vp of [
      { width: 1280, height: 900, name: "1280" },
      { width: 850, height: 1024, name: "850" },
      { width: 480, height: 844, name: "480" },
      { width: 375, height: 812, name: "375" },
    ]) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await new Promise((r) => setTimeout(r, 250));
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert.equal(overflowPx, 0, `Horizontal overflow at ${vp.width}px`);
      await page.screenshot({ path: path.join(ARTIFACT_DIR, `sea_cargo_pdp_${vp.name}.png`), fullPage: true });
    }

    // Restore 1440px viewport and click Add to Cart with DE Sea Cargo active
    await page.setViewport({ width: 1440, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click("#add-to-cart-button");
    await page.waitForFunction(
      () => document.getElementById("toast")?.textContent?.includes("added to cart") || false,
      { timeout: 10000 }
    );
    assert.ok(capturedCartPayloads.length >= 1, "Add-to-Cart API must be invoked");
    const lastPayload = capturedCartPayloads[capturedCartPayloads.length - 1];
    assert.equal(lastPayload.shipping_method, "sea_cargo");
    assert.equal(lastPayload.shipping_country_code, "DE");

    // ── SCENARIO B: Override-Only Product B (US $1.20 -> DE disabled fallback) ─
    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(`${BASE_URL}/products/${PRODUCT_B.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#seaCard", { timeout: 25000 });

    await page.click('[data-testid="pdp-shipping-country-select"]');
    await page.waitForSelector('[data-testid="pdp-shipping-country-search"]');
    await page.type('[data-testid="pdp-shipping-country-search"]', "United States");
    await page.click('[data-testid="pdp-shipping-country-option-US"]');

    await page.waitForFunction(
      () => document.getElementById("seaPerPc")?.textContent?.trim() === "$1.20 / pc"
    );
    await page.click("#seaCard");
    await page.waitForFunction(
      () => document.getElementById("shippingPrice")?.textContent?.trim() === "$240.00"
    );

    // Switch to DE where Product B has neither default nor override -> Sea Cargo disables and falls back to FOB
    await page.click('[data-testid="pdp-shipping-country-select"]');
    await page.waitForSelector('[data-testid="pdp-shipping-country-search"]');
    await page.type('[data-testid="pdp-shipping-country-search"]', "Germany");
    await page.click('[data-testid="pdp-shipping-country-option-DE"]');

    await page.waitForFunction(
      () =>
        document.getElementById("seaCard")?.getAttribute("aria-disabled") === "true" &&
        document.getElementById("fobCard")?.getAttribute("aria-checked") === "true" &&
        document.getElementById("seaPerPc")?.textContent?.trim() === "Unavailable"
    );

    // ── SCENARIO C: Unconfigured Product C ──────────────────────────────────
    await page.goto(`${BASE_URL}/products/${PRODUCT_C.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#seaCard", { timeout: 25000 });
    const unconfState = await page.evaluate(() => ({
      seaDisabled: document.getElementById("seaCard")?.getAttribute("aria-disabled"),
      seaStatus: document.getElementById("seaStatus")?.textContent?.trim(),
      seaPerPc: document.getElementById("seaPerPc")?.textContent?.trim(),
      fobChecked: document.getElementById("fobCard")?.getAttribute("aria-checked"),
    }));
    assert.equal(unconfState.seaDisabled, "true");
    assert.equal(unconfState.seaStatus, "Unavailable");
    assert.equal(unconfState.seaPerPc, "Unavailable");
    assert.equal(unconfState.fobChecked, "true");

    // ── SCENARIO D: Cart Page & Checkout Modal Sea Cargo Verification ────────
    await page.goto(`${BASE_URL}/cart`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#proceed-to-checkout-btn", { timeout: 25000 });
    const cartText = await page.evaluate(() => document.body.innerText);
    assert.ok(cartText.includes("SEA CARGO"), "Cart page must display SEA CARGO shipping selector");
    assert.ok(cartText.includes("$160.00"), "Cart summary must show $160.00 Sea Cargo estimate for 200 pcs * $0.80");

    await page.click("#proceed-to-checkout-btn");
    await page.waitForSelector("#shipping-option-sea-cargo", { timeout: 15000 });
    const checkoutState = await page.evaluate(() => ({
      hasSeaCard: Boolean(document.getElementById("shipping-option-sea-cargo")),
      hasDoorCard: Boolean(document.getElementById("shipping-option-door-to-door")),
      hasFobCard: Boolean(document.getElementById("shipping-option-fob")),
      seaCardText: document.getElementById("shipping-option-sea-cargo")?.textContent?.trim(),
      modalText: document.body.innerText,
    }));
    assert.equal(checkoutState.hasSeaCard, true);
    assert.equal(checkoutState.hasDoorCard, true);
    assert.equal(checkoutState.hasFobCard, true);
    assert.ok(checkoutState.seaCardText?.includes("SEA CARGO"));
    assert.ok(checkoutState.seaCardText?.includes("$160.00 USD"));
    assert.ok(checkoutState.modalText.includes("Door-to-Door by Sea Cargo"));

    console.log("\n✅ ALL SEA CARGO REAL-BROWSER E2E & RESPONSIVE CHECKS PASSED!");
  } finally {
    if (browser) await browser.close();
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("Sea Cargo E2E failed:", err);
  process.exit(1);
});
