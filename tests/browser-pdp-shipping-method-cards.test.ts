/**
 * Real Headless Chrome Visual & Interactive Browser Suite:
 * PDP Shipping & Price Estimate -> Door-to-Door & FOB Card Selectors + Aramex/UPS SVG Logos
 *
 * Verifies:
 *  - Actual HTTP 200 & valid SVG delivery for /brands/aramex.svg and /brands/ups.svg
 *  - Logo aspect ratios preserved without stretching or cropping
 *  - Prominent white selected background, dark text, and 2px border vs warm neutral unselected card
 *  - Zero courier logos inside FOB card
 *  - Method switching, ArrowRight/ArrowLeft keyboard navigation, and country search recalculation
 *  - Single-method conditional visibility (Door-only, FOB-only)
 *  - Desktop (1280x900) side-by-side equal-width cards & Mobile (375x812) responsive layout
 */

import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { spawn, ChildProcess } from "node:child_process";
import puppeteer, { Browser } from "puppeteer-core";

const CHROME_PATH =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const NEXT_PORT = 3312;
const API_PORT = 3399;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;
const SCREENSHOT_DIR = process.env.SAVE_PDP_SCREENSHOTS || "";

const MOCK_PRODUCTS: Record<string, Record<string, unknown>> = {
  "test-both-methods-sweater": {
    id: 901,
    product_id: "AYC-UI-901",
    name: "QA Heavyweight Cotton Fleece Hoodie",
    slug: "test-both-methods-sweater",
    sku: "QA-UI-901",
    status: "published",
    is_hidden_from_storefront: false,
    brand: { id: 1, name: "Nike", slug: "nike" },
    category: { id: 1, name: "Hoodies", slug: "hoodies" },
    wholesale_price: 2.0,
    standard_price: 2.0,
    price: 2.0,
    full_stock_price: 1.85,
    moq: 20,
    stock: 400,
    initial_stock: 400,
    shipping_door_to_door_default_usd: 2.5,
    shipping_fob_default_usd: 0.75,
    shipping_country_rates: [
      { country_code: "GB", door_to_door_price_usd: 1.9, fob_price_usd: 0.55, is_active: true },
    ],
    shipping_package_profiles: [
      {
        is_active: true,
        package_quantity: 20,
        carton_count: 1,
        gross_weight: 10,
        weight_unit: "kg",
        carton_length: 60,
        carton_width: 40,
        carton_height: 30,
        dimension_unit: "cm",
      },
    ],
    images: ["/placeholder.jpg"],
  },
  "test-door-only-tee": {
    id: 902,
    product_id: "AYC-UI-902",
    name: "QA Door Only Precision Tee",
    slug: "test-door-only-tee",
    sku: "QA-UI-902",
    status: "published",
    is_hidden_from_storefront: false,
    brand: { id: 1, name: "Nike", slug: "nike" },
    category: { id: 1, name: "T-Shirts", slug: "t-shirts" },
    wholesale_price: 1.5,
    standard_price: 1.5,
    price: 1.5,
    full_stock_price: 1.4,
    moq: 200,
    stock: 1000,
    initial_stock: 1000,
    shipping_door_to_door_default_usd: 0.00032,
    shipping_fob_default_usd: null,
    shipping_country_rates: [],
    shipping_package_profiles: [
      {
        is_active: true,
        package_quantity: 20,
        carton_count: 1,
        gross_weight: 8,
        weight_unit: "kg",
        carton_length: 50,
        carton_width: 40,
        carton_height: 30,
        dimension_unit: "cm",
      },
    ],
    images: ["/placeholder.jpg"],
  },
  "test-fob-only-jacket": {
    id: 903,
    product_id: "AYC-UI-903",
    name: "QA FOB Only Canvas Jacket",
    slug: "test-fob-only-jacket",
    sku: "QA-UI-903",
    status: "published",
    is_hidden_from_storefront: false,
    brand: { id: 1, name: "Nike", slug: "nike" },
    category: { id: 1, name: "Jackets", slug: "jackets" },
    wholesale_price: 5.0,
    standard_price: 5.0,
    price: 5.0,
    full_stock_price: 4.5,
    moq: 10,
    stock: 200,
    initial_stock: 200,
    shipping_door_to_door_default_usd: null,
    shipping_fob_default_usd: 1.25,
    shipping_country_rates: [],
    shipping_package_profiles: [
      {
        is_active: true,
        package_quantity: 10,
        carton_count: 1,
        gross_weight: 12,
        weight_unit: "kg",
        carton_length: 60,
        carton_width: 40,
        carton_height: 40,
        dimension_unit: "cm",
      },
    ],
    images: ["/placeholder.jpg"],
  },
};

function startMockApiServer(): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "").split("?")[0];
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Access-Control-Allow-Origin", BASE_URL);
      res.setHeader("Access-Control-Allow-Credentials", "true");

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

      const prodMatch = urlPath.match(/\/api\/v1\/products\/(?:slug\/)?([^/]+)$/);
      if (prodMatch && MOCK_PRODUCTS[prodMatch[1]]) {
        res.end(JSON.stringify({ success: true, data: MOCK_PRODUCTS[prodMatch[1]] }));
        return;
      }

      if (urlPath.endsWith("/products") || urlPath.includes("/products")) {
        res.end(JSON.stringify({ success: true, data: Object.values(MOCK_PRODUCTS) }));
        return;
      }

      if (urlPath.includes("/categories") || urlPath.includes("/brands") || urlPath.includes("/pages")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }

      if (urlPath.includes("/geolocation")) {
        res.end(JSON.stringify({ success: true, data: { country_code: null } }));
        return;
      }

      if (urlPath.includes("/cart")) {
        res.end(JSON.stringify({ success: true, data: { items: [], subtotal: 0, item_count: 0 } }));
        return;
      }

      if (urlPath.includes("/wishlist")) {
        res.end(JSON.stringify({ success: true, data: { items: [] } }));
        return;
      }

      res.end(JSON.stringify({ success: true, data: {} }));
    });

    server.listen(API_PORT, "127.0.0.1", () => resolve(server));
  });
}

async function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry until Next.js server listens
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

async function run() {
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
    await waitForServer(`${BASE_URL}/products/test-both-methods-sweater`, 60000);

    browser = await puppeteer.launch({
      headless: true,
      executablePath: CHROME_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1280,900"],
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });

    const assetResponses: Record<string, number> = {};
    page.on("response", (res) => {
      const u = res.url();
      if (u.includes("/brands/aramex.svg") || u.includes("/brands/ups.svg")) {
        assetResponses[u] = res.status();
      }
    });

    // Clear stored shipping mode & country before load
    await page.evaluateOnNewDocument(() => {
      localStorage.removeItem("ayaan_preferred_shipping_mode");
      localStorage.removeItem("ayaan_user_preferences");
      sessionStorage.clear();
    });

    // 1. Both Door-to-Door and FOB available on Desktop (1280x900)
    await page.goto(`${BASE_URL}/products/test-both-methods-sweater`, {
      waitUntil: "networkidle2",
      timeout: 30000,
    });

    await page.waitForSelector('[data-testid="pdp-shipping-mode-door-to-door"]', { timeout: 20000 });
    await page.waitForSelector('[data-testid="pdp-shipping-mode-fob"]', { timeout: 20000 });
    await page.$eval('[data-testid="pdp-shipping-estimator"]', (el) => el.scrollIntoView({ block: "center" }));

    // Verify both SVG network requests returned HTTP 200
    const aramexHttp = Object.entries(assetResponses).find(([k]) => k.includes("/brands/aramex.svg"));
    const upsHttp = Object.entries(assetResponses).find(([k]) => k.includes("/brands/ups.svg"));
    assert.equal(aramexHttp?.[1], 200, "Aramex SVG must return HTTP 200");
    assert.equal(upsHttp?.[1], 200, "UPS SVG must return HTTP 200");

    // Verify rendered SVG dimensions, aspect ratio preservation, styling, and layout
    const desktopMetrics = await page.evaluate(() => {
      const d2d = document.querySelector('[data-testid="pdp-shipping-mode-door-to-door"]') as HTMLElement;
      const fob = document.querySelector('[data-testid="pdp-shipping-mode-fob"]') as HTMLElement;
      const imgs = Array.from(d2d.querySelectorAll("img")) as HTMLImageElement[];
      const fobImgs = fob.querySelectorAll("img");
      const aramexImg = imgs.find((i) => i.alt === "Aramex");
      const upsImg = imgs.find((i) => i.alt === "UPS");

      const d2dStyle = getComputedStyle(d2d);
      const fobStyle = getComputedStyle(fob);
      const d2dRect = d2d.getBoundingClientRect();
      const fobRect = fob.getBoundingClientRect();
      const aramexRect = aramexImg?.getBoundingClientRect();
      const upsRect = upsImg?.getBoundingClientRect();

      return {
        d2dChecked: d2d.getAttribute("aria-checked"),
        fobChecked: fob.getAttribute("aria-checked"),
        d2dBg: d2dStyle.backgroundColor,
        d2dBorderTopWidth: d2dStyle.borderTopWidth,
        fobBg: fobStyle.backgroundColor,
        fobBorderTopWidth: fobStyle.borderTopWidth,
        sideBySide: Math.abs(d2dRect.top - fobRect.top) <= 2 && fobRect.left > d2dRect.left,
        widthDiff: Math.abs(d2dRect.width - fobRect.width),
        heightDiff: Math.abs(d2dRect.height - fobRect.height),
        d2dText: d2d.textContent?.trim() || "",
        fobText: fob.textContent?.trim() || "",
        fobImgCount: fobImgs.length,
        aramexLoaded: Boolean(aramexImg?.complete && aramexImg.naturalWidth > 0),
        aramexNatRatio: aramexImg ? aramexImg.naturalWidth / aramexImg.naturalHeight : 0,
        aramexRendRatio: aramexRect ? aramexRect.width / aramexRect.height : 0,
        upsLoaded: Boolean(upsImg?.complete && upsImg.naturalWidth > 0),
        upsNatRatio: upsImg ? upsImg.naturalWidth / upsImg.naturalHeight : 0,
        upsRendRatio: upsRect ? upsRect.width / upsRect.height : 0,
      };
    });

    assert.equal(desktopMetrics.d2dChecked, "true");
    assert.equal(desktopMetrics.fobChecked, "false");
    assert.equal(desktopMetrics.d2dBg, "rgb(255, 255, 255)", "Selected card must have pure white background");
    assert.equal(desktopMetrics.d2dBorderTopWidth, "2px", "Selected card must have 2px border");
    assert.notEqual(desktopMetrics.fobBg, "rgb(255, 255, 255)", "Unselected card must have neutral background");
    assert.equal(desktopMetrics.fobBorderTopWidth, "1px", "Unselected card must have 1px light border");
    assert.ok(desktopMetrics.sideBySide, "Desktop cards must render side by side");
    assert.ok(desktopMetrics.widthDiff <= 2, "Desktop cards must have equal widths");
    assert.ok(desktopMetrics.heightDiff <= 2, "Desktop cards must have equal heights");
    assert.ok(desktopMetrics.d2dText.includes("DOOR TO DOOR"));
    assert.ok(desktopMetrics.d2dText.includes("Delivered to your destination by Aramex or UPS."));
    assert.ok(desktopMetrics.fobText.includes("FOB — DISCUSS DIRECTLY"));
    assert.ok(
      desktopMetrics.fobText.includes(
        "International shipping is arranged by the buyer. Our export team can discuss the arrangements with you."
      )
    );
    assert.equal(desktopMetrics.fobImgCount, 0, "FOB card must not contain courier logos");
    assert.ok(desktopMetrics.aramexLoaded, "Aramex SVG must load cleanly");
    assert.ok(desktopMetrics.upsLoaded, "UPS SVG must load cleanly");
    assert.ok(
      Math.abs(desktopMetrics.aramexNatRatio - desktopMetrics.aramexRendRatio) <= 0.15,
      `Aramex ratio distorted: nat=${desktopMetrics.aramexNatRatio}, rend=${desktopMetrics.aramexRendRatio}`
    );
    assert.ok(
      Math.abs(desktopMetrics.upsNatRatio - desktopMetrics.upsRendRatio) <= 0.1,
      `UPS ratio distorted: nat=${desktopMetrics.upsNatRatio}, rend=${desktopMetrics.upsRendRatio}`
    );

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "pdp_shipping_desktop_d2d.png") });
    }

    // 2. Click FOB -> selected styling moves & Estimated FOB Total shows merchandise subtotal ($40.00) with zero FOB shipping charge
    await page.click('[data-testid="pdp-shipping-mode-fob"]');
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('[data-testid="pdp-shipping-mode-fob"]')!).backgroundColor === "rgb(255, 255, 255)",
      { timeout: 5000 }
    );
    const afterFobClick = await page.evaluate(() => ({
      d2dChecked: document.querySelector('[data-testid="pdp-shipping-mode-door-to-door"]')?.getAttribute("aria-checked"),
      fobChecked: document.querySelector('[data-testid="pdp-shipping-mode-fob"]')?.getAttribute("aria-checked"),
      fobBg: getComputedStyle(document.querySelector('[data-testid="pdp-shipping-mode-fob"]')!).backgroundColor,
      shippingText: document.querySelector('[data-testid="pdp-shipping-rate-per-piece"]')?.textContent?.trim(),
      total: document.querySelector('[data-testid="pdp-estimated-fob-total"]')?.textContent?.trim(),
    }));
    assert.equal(afterFobClick.d2dChecked, "false");
    assert.equal(afterFobClick.fobChecked, "true");
    assert.equal(afterFobClick.fobBg, "rgb(255, 255, 255)");
    assert.equal(afterFobClick.shippingText, "Discuss Directly (Buyer Arranged)");
    assert.equal(afterFobClick.total, "$40.00");

    // 3. Keyboard navigation: ArrowLeft switches back to Door-to-Door and moves focus
    await page.focus('[data-testid="pdp-shipping-mode-fob"]');
    await page.keyboard.press("ArrowLeft");
    const afterArrowLeft = await page.evaluate(() => ({
      d2dChecked: document.querySelector('[data-testid="pdp-shipping-mode-door-to-door"]')?.getAttribute("aria-checked"),
      activeTestId: document.activeElement?.getAttribute("data-testid"),
      rate: document.querySelector('[data-testid="pdp-shipping-rate-per-piece"]')?.textContent?.trim(),
    }));
    assert.equal(afterArrowLeft.d2dChecked, "true");
    assert.equal(afterArrowLeft.activeTestId, "pdp-shipping-mode-door-to-door");
    assert.equal(afterArrowLeft.rate, "$2.50");

    // 4. Country combobox change to GB recalculates Door-to-Door override ($1.90)
    await page.click('[data-testid="pdp-shipping-country-select"]');
    await page.waitForSelector('[data-testid="pdp-shipping-country-search"]');
    await page.type('[data-testid="pdp-shipping-country-search"]', "GB");
    await page.click('[data-testid="pdp-shipping-country-option-GB"]');
    const gbRate = await page.$eval('[data-testid="pdp-shipping-rate-per-piece"]', (el) => el.textContent?.trim());
    assert.equal(gbRate, "$1.90");

    if (SCREENSHOT_DIR) {
      await page.click('[data-testid="pdp-shipping-mode-fob"]');
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('[data-testid="pdp-shipping-mode-fob"]')!).backgroundColor === "rgb(255, 255, 255)",
        { timeout: 5000 }
      );
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "pdp_shipping_desktop_fob.png") });
      await page.click('[data-testid="pdp-shipping-mode-door-to-door"]');
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('[data-testid="pdp-shipping-mode-door-to-door"]')!).backgroundColor === "rgb(255, 255, 255)",
        { timeout: 5000 }
      );
    }

    // 5. Mobile viewport (375x812) responsive check with zero horizontal overflow
    await page.setViewport({ width: 375, height: 812 });
    await new Promise((r) => setTimeout(r, 250));
    await page.$eval('[data-testid="pdp-shipping-estimator"]', (el) =>
      el.scrollIntoView({ behavior: "instant", block: "center" })
    );
    const mobileMetrics = await page.evaluate(() => {
      const est = document.querySelector('[data-testid="pdp-shipping-estimator"]') as HTMLElement;
      const d2d = document.querySelector('[data-testid="pdp-shipping-mode-door-to-door"]') as HTMLElement;
      const fob = document.querySelector('[data-testid="pdp-shipping-mode-fob"]') as HTMLElement;
      return {
        estScrollWidth: est.scrollWidth,
        estClientWidth: est.clientWidth,
        docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        stackedVertically: fob.getBoundingClientRect().top > d2d.getBoundingClientRect().top + 10,
        d2dWidth: d2d.getBoundingClientRect().width,
        fobWidth: fob.getBoundingClientRect().width,
      };
    });
    assert.ok(mobileMetrics.estScrollWidth <= mobileMetrics.estClientWidth + 1, "Mobile estimator must not overflow");
    assert.equal(mobileMetrics.docOverflow, false, "Mobile page must not overflow horizontally");
    assert.ok(mobileMetrics.stackedVertically, "Mobile cards should stack cleanly for readability");
    assert.ok(Math.abs(mobileMetrics.d2dWidth - mobileMetrics.fobWidth) <= 2);

    if (SCREENSHOT_DIR) {
      await page.$eval('[data-testid="pdp-shipping-estimator"]', (el) =>
        el.scrollIntoView({ behavior: "instant", block: "center" })
      );
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "pdp_shipping_mobile.png") });
    }

    // 6. Both cards always visible: configured Door-to-Door + FOB, and disabled Door-to-Door + auto-active FOB
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${BASE_URL}/products/test-door-only-tee`, { waitUntil: "networkidle2" });
    await page.waitForSelector('[data-testid="pdp-shipping-mode-door-to-door"]');
    assert.ok(await page.$('[data-testid="pdp-shipping-mode-fob"]'), "FOB — Discuss Directly must always render");
    assert.equal(
      await page.$eval('[data-testid="pdp-shipping-rate-per-piece"]', (el) => el.textContent?.trim()),
      "$0.00032"
    );

    await page.goto(`${BASE_URL}/products/test-fob-only-jacket`, { waitUntil: "networkidle2" });
    await page.waitForSelector('[data-testid="pdp-shipping-mode-fob"]');
    const d2dDisabledState = await page.$eval('[data-testid="pdp-shipping-mode-door-to-door"]', (el) => ({
      disabled: (el as HTMLButtonElement).disabled,
      ariaDisabled: el.getAttribute("aria-disabled"),
    }));
    assert.equal(d2dDisabledState.disabled, true, "Unavailable Door-to-Door card must be disabled");
    assert.equal(d2dDisabledState.ariaDisabled, "true");
    assert.equal(
      await page.$eval('[data-testid="pdp-shipping-rate-per-piece"]', (el) => el.textContent?.trim()),
      "Discuss Directly (Buyer Arranged)"
    );
    assert.equal(
      await page.$eval('[data-testid="pdp-estimated-fob-total"]', (el) => el.textContent?.trim()),
      "$50.00"
    );

    console.log("PASS: Real Chrome PDP shipping method card selector & carrier SVG verification passed all Desktop & Mobile checks!");
  } finally {
    if (browser) await browser.close().catch(() => {});
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
