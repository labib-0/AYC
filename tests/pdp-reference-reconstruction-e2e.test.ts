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
const REF_HTML_PATH = process.env.PDP_REF_HTML_PATH || "";
const ARTIFACT_DIR = process.env.ARTIFACT_DIR || path.join(os.tmpdir(), "ayc-e2e-artifacts");

const API_PORT = 4195;
const NEXT_PORT = 3195;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;

const MOCK_PRODUCT = {
  id: 901,
  name: "Teen Age Girls S/Sleeve T-Shirt",
  slug: "teen-age-girls-s-sleeve-t-shirt",
  sku: "SIN-TSH-TEF-6601-02",
  brand: "Sinsay",
  category_name: "T-Shirts",
  audience: "GIRLS",
  design_type: "ORIGINAL",
  status: "published",
  moq: 500,
  stock: 7676,
  available_stock: 7676,
  standard_price: 1.3,
  wholesale_price: 1.3,
  bulk_pricing_enabled: true,
  bulk_threshold: 1000,
  bulk_price: 1.25,
  full_stock_price: 1.2,
  colors: ["White", "Blush", "Sage", "Navy"],
  sizes: ["134 cm", "140 cm", "146 cm", "152 cm", "158 cm"],
  size_description: "134–158 cm (approx. 9–12 years)",
  colour_description: "Mixed",
  material: "100% Organic Cotton Single Jersey",
  description: "Original branded surplus export lot checked to AQL 2.5 standards.",
  package_assortment_visible: true,
  shipping_door_to_door_default_usd: null,
  shipping_country_rates: [
    { country_code: "US", door_to_door_price_usd: 0.55 },
    { country_code: "GB", door_to_door_price_usd: 0.42 },
  ],
  shipping_package_profiles: [
    {
      is_active: true,
      package_quantity: 50,
      carton_count: 1,
      gross_weight: 8.5,
      weight_unit: "kg",
      carton_length: 60,
      carton_width: 40,
      carton_height: 30,
      dimension_unit: "cm",
    },
  ],
  images: [
    "/brands/zara.svg",
    "/brands/mango.svg",
    "/brands/hm.svg",
    "/brands/uniqlo.svg",
    "/brands/nike.svg",
    "/brands/puma.svg",
  ],
};

const MOCK_PRODUCT_2TIER = {
  ...MOCK_PRODUCT,
  id: 902,
  slug: "girls-2-tier-no-pkg",
  name: "2-Tier Cotton Polo",
  sku: "AYC-2TIER-902",
  bulk_pricing_enabled: false,
  bulk_threshold: null,
  bulk_price: null,
  shipping_package_profiles: [],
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

      if (urlPath.includes(`/products/${MOCK_PRODUCT_2TIER.slug}`) || urlPath.includes(`/products/${MOCK_PRODUCT_2TIER.id}`)) {
        res.end(JSON.stringify({ success: true, data: MOCK_PRODUCT_2TIER }));
        return;
      }

      if (urlPath.includes(`/products/${MOCK_PRODUCT.slug}`) || urlPath.includes(`/products/${MOCK_PRODUCT.id}`)) {
        res.end(JSON.stringify({ success: true, data: MOCK_PRODUCT }));
        return;
      }

      if (urlPath.includes("/products")) {
        res.end(JSON.stringify({ success: true, data: [MOCK_PRODUCT, MOCK_PRODUCT_2TIER] }));
        return;
      }

      if (urlPath.includes("/categories") || urlPath.includes("/brands") || urlPath.includes("/pages")) {
        res.end(JSON.stringify({ success: true, data: [] }));
        return;
      }

      if (urlPath.includes("/geolocation")) {
        res.end(
          JSON.stringify({
            success: true,
            detected: true,
            country_code: "US",
            country_name: "United States",
          })
        );
        return;
      }

      if (urlPath.includes("/cart") && req.method === "POST") {
        res.end(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: "cart-item-1",
                  product_id: MOCK_PRODUCT.id,
                  product: MOCK_PRODUCT,
                  quantity: 500,
                  size: "Standard",
                  unit_price: 1.3,
                  line_total: 650,
                },
              ],
              subtotal: 650,
              item_count: 1,
            },
          })
        );
        return;
      }

      if (urlPath.includes("/cart") || urlPath.includes("/wishlist")) {
        res.end(JSON.stringify({ success: true, data: { items: [], subtotal: 0, item_count: 0 } }));
        return;
      }

      res.end(JSON.stringify({ success: true, data: {} }));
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
    await waitForServer(`${BASE_URL}/products/${MOCK_PRODUCT.slug}`, 60000);

    browser = await puppeteer.launch({
      headless: true,
      executablePath: CHROME_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,960"],
    });

    const page = await browser.newPage();

    // 1. Capture Reference HTML metrics when reference file path is provided via PDP_REF_HTML_PATH
    let refMetricsDesktop = {
      wrapMaxWidth: "1240px",
      wrapWidth: 1240,
      layoutGap: "30px",
      layoutCols: 2,
      photoHeight: 650,
      photoRadius: "14px",
      thumbWidth: 58,
      titleFontSize: "29px",
    };
    if (REF_HTML_PATH && fs.existsSync(REF_HTML_PATH)) {
      const refUrl = `file://${encodeURI(REF_HTML_PATH)}`;
      await page.setViewport({ width: 1440, height: 960 });
      await page.goto(refUrl, { waitUntil: "load" });
      await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_ref_1440.png"), fullPage: true });

      refMetricsDesktop = await page.evaluate(() => {
        const wrap = document.querySelector(".wrap") as HTMLElement;
        const layout = document.querySelector(".layout") as HTMLElement;
        const photo = document.querySelector(".photo") as HTMLElement;
        const thumb = document.querySelector(".thumb") as HTMLElement;
        const title = document.querySelector(".product-title") as HTMLElement;
        return {
          wrapMaxWidth: getComputedStyle(wrap).maxWidth,
          wrapWidth: Math.round(wrap.getBoundingClientRect().width),
          layoutGap: getComputedStyle(layout).gap,
          layoutCols: getComputedStyle(layout).gridTemplateColumns.split(" ").length,
          photoHeight: Math.round(photo.getBoundingClientRect().height),
          photoRadius: getComputedStyle(photo).borderRadius,
          thumbWidth: Math.round(thumb.getBoundingClientRect().width),
          titleFontSize: getComputedStyle(title).fontSize,
        };
      });
      console.log("Reference HTML 1440px metrics:", refMetricsDesktop);

      await page.setViewport({ width: 850, height: 1024 });
      await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_ref_850.png"), fullPage: true });
      await page.setViewport({ width: 480, height: 844 });
      await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_ref_480.png"), fullPage: true });
    }

    // 2. Capture Reconstructed AYC PDP metrics & screenshots + run functional interactions
    const aycUrl = `${BASE_URL}/products/${MOCK_PRODUCT.slug}`;
    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(aycUrl, { waitUntil: "networkidle2" });
    await page.waitForSelector("#moqCard", { timeout: 25000 });
    await page.waitForSelector("#bulkCard", { timeout: 25000 });
    await page.waitForSelector("#fullCard", { timeout: 25000 });
    await page.waitForFunction(
      () =>
        (document.querySelector('[data-testid="pdp-shipping-country-select"]')?.textContent || "").includes("United States")
    );
    const bulkPillText = await page.$eval("#bulkCard .pill", (el) => el.textContent?.trim());
    assert.equal(bulkPillText, "Bulk pricing");
    await new Promise((r) => setTimeout(r, 350));

    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_ayc_1440.png"), fullPage: true });

    const aycMetricsDesktop = await page.evaluate(() => {
      const refRoot = document.querySelector(".pdp-ref") as HTMLElement;
      const wrap = refRoot.querySelector(".wrap") as HTMLElement;
      const layout = refRoot.querySelector(".layout") as HTMLElement;
      const photo = refRoot.querySelector(".photo") as HTMLElement;
      const thumbsContainer = refRoot.querySelector(".thumbs") as HTMLElement;
      const thumb = refRoot.querySelector(".thumb") as HTMLElement;
      const title = refRoot.querySelector(".product-title") as HTMLElement;
      const cards = Array.from(refRoot.querySelectorAll(".choice")).map((el) => el.id);
      const ships = Array.from(refRoot.querySelectorAll(".ship")).map((el) => el.id);
      const overflowPx = document.documentElement.scrollWidth - window.innerWidth;
      const courierLogoAlts = Array.from(refRoot.querySelectorAll(".courier-logos img")).map((img) =>
        img.getAttribute("alt")
      );
      const carrierCardMetrics = Array.from(refRoot.querySelectorAll(".courier-logo-card")).map((card) => {
        const r = card.getBoundingClientRect();
        const img = card.querySelector("img") as HTMLImageElement | null;
        const ir = img?.getBoundingClientRect();
        return {
          width: Math.round(r.width),
          height: Math.round(r.height),
          top: Math.round(r.top),
          alt: img?.getAttribute("alt") || "",
          complete: Boolean(img?.complete && img.naturalWidth > 0),
          natRatio: img ? Number((img.naturalWidth / img.naturalHeight).toFixed(2)) : 0,
          rendRatio: ir && ir.height > 0 ? Number((ir.width / ir.height).toFixed(2)) : 0,
          upsLabel: card.querySelector(".courier-ups-label")?.textContent?.trim() || null,
        };
      });
      const fobHasLogos = Boolean(refRoot.querySelector("#fobCard .courier-logos"));
      const thumbsText = Array.from(refRoot.querySelectorAll(".thumb")).map((el) =>
        el.textContent?.trim()
      );
      const thumbLabels = Array.from(refRoot.querySelectorAll(".thumb")).map((el) =>
        el.getAttribute("aria-label") || ""
      );
      return {
        wrapMaxWidth: getComputedStyle(wrap).maxWidth,
        wrapWidth: Math.round(wrap.getBoundingClientRect().width),
        layoutGap: getComputedStyle(layout).gap,
        layoutCols: getComputedStyle(layout).gridTemplateColumns.split(" ").length,
        photoWidth: Math.round(photo.getBoundingClientRect().width),
        photoHeight: Math.round(photo.getBoundingClientRect().height),
        photoBg: getComputedStyle(photo).backgroundColor,
        photoBorder: getComputedStyle(photo).borderTopWidth,
        photoRadius: getComputedStyle(photo).borderRadius,
        thumbWidth: Math.round(thumb.getBoundingClientRect().width),
        thumbHeight: Math.round(thumb.getBoundingClientRect().height),
        thumbsFlexWrap: getComputedStyle(thumbsContainer).flexWrap,
        thumbCount: thumbsText.length,
        thumbLabels,
        titleFontSize: getComputedStyle(title).fontSize,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        refBg: getComputedStyle(refRoot).backgroundColor,
        refFont: getComputedStyle(refRoot).fontFamily,
        orderCardsSequence: cards,
        shippingCardsSequence: ships,
        courierLogoAlts,
        carrierCardMetrics,
        fobHasLogos,
        thumbsText,
        overflowPx,
        askHref: (document.getElementById("ask-a-question-button") as HTMLAnchorElement)?.href || "",
      };
    });
    console.log("Reconstructed AYC 1440px metrics:", aycMetricsDesktop);

    // Assert structural parity & proportionate 4:5 gallery + complete thumbnail strip behavior
    assert.equal(aycMetricsDesktop.wrapMaxWidth, "1728px");
    assert.equal(aycMetricsDesktop.wrapWidth, 1440);
    assert.equal(aycMetricsDesktop.layoutCols, 2);
    assert.ok(
      aycMetricsDesktop.photoWidth >= 420 && aycMetricsDesktop.photoWidth <= 560,
      `Expected proportionate 4:5 gallery width 420–560px at 1440px, got ${aycMetricsDesktop.photoWidth}`
    );
    assert.ok(
      Math.abs(aycMetricsDesktop.photoWidth / aycMetricsDesktop.photoHeight - 0.8) <= 0.015,
      `Expected exact 4:5 gallery ratio (0.80) at 1440px, got ${aycMetricsDesktop.photoWidth}x${aycMetricsDesktop.photoHeight}`
    );
    assert.equal(aycMetricsDesktop.photoBg, "rgba(0, 0, 0, 0)");
    assert.equal(aycMetricsDesktop.photoBorder, "0px");
    assert.equal(aycMetricsDesktop.photoRadius, refMetricsDesktop.photoRadius);
    assert.equal(aycMetricsDesktop.thumbWidth, 68);
    assert.equal(aycMetricsDesktop.thumbHeight, 85);
    assert.equal(aycMetricsDesktop.thumbsFlexWrap, "nowrap");
    assert.equal(aycMetricsDesktop.thumbCount, MOCK_PRODUCT.images.length);
    assert.equal(aycMetricsDesktop.titleFontSize, refMetricsDesktop.titleFontSize);
    assert.deepEqual(aycMetricsDesktop.orderCardsSequence, ["moqCard", "bulkCard", "fullCard"]);
    assert.deepEqual(aycMetricsDesktop.shippingCardsSequence, ["courierCard", "seaCard", "fobCard"]);
    assert.deepEqual(aycMetricsDesktop.courierLogoAlts, ["Aramex", "UPS", "DHL"]);
    assert.equal(aycMetricsDesktop.carrierCardMetrics.length, 3);
    assert.ok(
      aycMetricsDesktop.carrierCardMetrics.every((c) => c.complete && Math.abs(c.natRatio - c.rendRatio) <= 0.15),
      `All carrier logos must load cleanly with preserved proportions: ${JSON.stringify(aycMetricsDesktop.carrierCardMetrics)}`
    );
    const cardHeights = aycMetricsDesktop.carrierCardMetrics.map((c) => c.height);
    const cardWidths = aycMetricsDesktop.carrierCardMetrics.map((c) => c.width);
    const cardTops = aycMetricsDesktop.carrierCardMetrics.map((c) => c.top);
    assert.ok(Math.max(...cardHeights) - Math.min(...cardHeights) <= 1, "All 3 carrier cards must share equal height");
    assert.ok(Math.max(...cardWidths) - Math.min(...cardWidths) <= 2, "All 3 carrier cards must share equal width");
    assert.ok(Math.max(...cardTops) - Math.min(...cardTops) <= 1, "All 3 carrier cards must sit in one horizontal row");
    assert.equal(aycMetricsDesktop.carrierCardMetrics[1].upsLabel, "UPS");
    assert.equal(aycMetricsDesktop.fobHasLogos, false);
    assert.equal(aycMetricsDesktop.overflowPx, 0);
    assert.equal(
      aycMetricsDesktop.thumbsText.some((t) => /^\+\s*\d+$/.test(t || "")),
      false,
      `Old +N overflow tile must not exist, got ${JSON.stringify(aycMetricsDesktop.thumbsText)}`
    );
    assert.ok(aycMetricsDesktop.askHref.startsWith("https://wa.me/"), `Ask a question should link to WhatsApp enquiry URL, got ${aycMetricsDesktop.askHref}`);

    // Gallery arrow navigation stays synchronized with thumbnails
    await page.click('.pdp-ref button[aria-label="Next photo"]');
    await page.waitForFunction(
      () => document.querySelector(".pdp-ref .thumb.active")?.getAttribute("aria-label") === "Show photo 2"
    );
    await page.click('.pdp-ref button[aria-label="Previous photo"]');
    await page.waitForFunction(
      () => document.querySelector(".pdp-ref .thumb.active")?.getAttribute("aria-label") === "Show photo 1"
    );

    // Test interactive state transitions:
    // A. Bulk order card click -> Unit price changes to $1.25 / pc, Qty = 1,000 pcs, Grand total updates
    await page.click("#bulkCard");
    const afterBulk = await page.evaluate(() => ({
      summaryTier: document.getElementById("summaryTier")?.textContent?.trim(),
      unitPrice: document.getElementById("unitPrice")?.textContent?.trim(),
      productTotal: document.getElementById("productTotal")?.textContent?.trim(),
      grandTotal: document.getElementById("grandTotal")?.textContent?.trim(),
    }));
    console.log("After selecting Bulk order:", afterBulk);
    assert.ok(afterBulk.summaryTier?.includes("Bulk order"));
    assert.equal(afterBulk.unitPrice, "$1.25 / pc");
    assert.equal(afterBulk.productTotal, "$1,250.00");

    // B. Full stock order card click -> Unit price $1.20 / pc, Qty = 7,676 pcs
    await page.click("#fullCard");
    const afterFull = await page.evaluate(() => ({
      summaryTier: document.getElementById("summaryTier")?.textContent?.trim(),
      unitPrice: document.getElementById("unitPrice")?.textContent?.trim(),
      productTotal: document.getElementById("productTotal")?.textContent?.trim(),
    }));
    console.log("After selecting Full stock order:", afterFull);
    assert.ok(afterFull.summaryTier?.includes("Full stock order"));
    assert.equal(afterFull.unitPrice, "$1.20 / pc");
    assert.equal(afterFull.productTotal, "$9,211.20");

    // C. Country change -> US -> GB ($0.42 / pc courier rate) -> FOB -> Courier
    await page.click("#moqCard");
    await page.click('[data-testid="pdp-shipping-country-select"]');
    await page.waitForSelector('[data-testid="pdp-shipping-country-search"]');
    await page.type('[data-testid="pdp-shipping-country-search"]', "United Kingdom");
    await page.click('[data-testid="pdp-shipping-country-option-GB"]');
    await page.waitForFunction(
      () => document.getElementById("courierPerPc")?.textContent?.trim() === "$0.42 / pc"
    );

    const gbCourierGrandTotal = await page.$eval("#grandTotal", (el) => el.textContent?.trim());
    // MOQ 500 pcs * ($1.30 + $0.42) = $860.00
    assert.equal(gbCourierGrandTotal, "$860.00");

    // Select FOB -> wait cleanly for React DOM update -> Total falls back to $650.00 + "Arranged by buyer"
    await page.click("#fobCard");
    await page.waitForFunction(
      () => document.getElementById("shippingPrice")?.textContent?.trim() === "Arranged by buyer"
    );
    const fobSummary = await page.evaluate(() => ({
      shippingPrice: document.getElementById("shippingPrice")?.textContent?.trim(),
      grandTotal: document.getElementById("grandTotal")?.textContent?.trim(),
    }));
    assert.equal(fobSummary.shippingPrice, "Arranged by buyer");
    assert.equal(fobSummary.grandTotal, "$650.00");

    // Stepper interaction with exact AYC MOQ step (+500 -> switches to Bulk 1000, +500 -> 1500, -500 -> 1000, -500 -> MOQ 500)
    await page.click("#moq-plus");
    await page.waitForFunction(() => document.getElementById("bulkCard")?.classList.contains("selected"));
    await page.click("#bulk-plus");
    await page.waitForFunction(() => (document.getElementById("bulkQty") as HTMLInputElement)?.value === "1500");
    assert.equal(await page.$eval("#bulkTotal", (el) => el.textContent?.trim()), "$1,875.00");
    await page.click("#bulk-minus");
    await page.waitForFunction(() => (document.getElementById("bulkQty") as HTMLInputElement)?.value === "1000");
    await page.click("#bulk-minus");
    await page.waitForFunction(() => document.getElementById("moqCard")?.classList.contains("selected"));
    await page.waitForFunction(() => (document.getElementById("qty") as HTMLInputElement)?.value === "500");

    // Country without D2D rate (Bahrain BH) -> Courier disabled & Unavailable, FOB auto-selected
    await page.click('[data-testid="pdp-shipping-country-select"]');
    await page.waitForSelector('[data-testid="pdp-shipping-country-search"]');
    await page.type('[data-testid="pdp-shipping-country-search"]', "Bahrain");
    await page.click('[data-testid="pdp-shipping-country-option-BH"]');
    await page.waitForFunction(
      () => document.getElementById("courierStatus")?.textContent?.trim() === "Unavailable"
    );
    const bhState = await page.evaluate(() => ({
      courierDisabled: document.getElementById("courierCard")?.classList.contains("disabled"),
      fobSelected: document.getElementById("fobCard")?.classList.contains("selected"),
      info: document.getElementById("deliveryInfo")?.textContent?.trim(),
    }));
    assert.equal(bhState.courierDisabled, true);
    assert.equal(bhState.fobSelected, true);
    assert.ok(bhState.info?.includes("Bahrain"));

    // Restore United States (US) for crisp 1440 comparison screenshot
    await page.click('[data-testid="pdp-shipping-country-select"]');
    await page.waitForSelector('[data-testid="pdp-shipping-country-search"]');
    await page.type('[data-testid="pdp-shipping-country-search"]', "United States");
    await page.click('[data-testid="pdp-shipping-country-option-US"]');
    await page.waitForFunction(
      () => document.getElementById("courierPerPc")?.textContent?.trim() === "$0.55 / pc"
    );
    await page.click("#courierCard");
    await page.waitForFunction(
      () => document.getElementById("shippingPrice")?.textContent?.trim() === "$275.00"
    );
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_ayc_1440.png"), fullPage: true });

    // Verify 1280px, 850px, 480px, 375px responsive layouts with zero overflow
    for (const vp of [
      { width: 1280, height: 900, name: "1280" },
      { width: 850, height: 1024, name: "850" },
      { width: 480, height: 844, name: "480" },
      { width: 375, height: 812, name: "375" },
    ]) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await new Promise((r) => setTimeout(r, 250));
      const metrics = await page.evaluate(() => {
        const refRoot = document.querySelector(".pdp-ref") as HTMLElement;
        const layout = refRoot.querySelector(".layout") as HTMLElement;
        const photo = refRoot.querySelector(".photo") as HTMLElement;
        const photoRect = photo.getBoundingClientRect();
        const logosContainer = refRoot.querySelector(".courier-logos") as HTMLElement | null;
        const logoCards = Array.from(refRoot.querySelectorAll(".courier-logo-card")).map((c) => {
          const r = c.getBoundingClientRect();
          const img = c.querySelector("img") as HTMLImageElement | null;
          const ir = img?.getBoundingClientRect();
          return {
            width: Math.round(r.width),
            height: Math.round(r.height),
            top: Math.round(r.top),
            alt: img?.getAttribute("alt") || "",
            complete: Boolean(img?.complete && img.naturalWidth > 0),
            natRatio: img ? Number((img.naturalWidth / img.naturalHeight).toFixed(2)) : 0,
            rendRatio: ir && ir.height > 0 ? Number((ir.width / ir.height).toFixed(2)) : 0,
            upsLabel: c.querySelector(".courier-ups-label")?.textContent?.trim() || null,
          };
        });
        return {
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          photoWidth: Math.round(photoRect.width),
          photoHeight: Math.round(photoRect.height),
          logosOverflowPx: logosContainer ? logosContainer.scrollWidth - logosContainer.clientWidth : 0,
          logoCards,
          layoutCols: getComputedStyle(layout).gridTemplateColumns.split(" ").length,
          skuDisplay: getComputedStyle(refRoot.querySelector(".sku") as HTMLElement).display,
          actionPos: getComputedStyle(refRoot.querySelector(".action") as HTMLElement).position,
        };
      });
      console.log(`Viewport ${vp.name}:`, metrics);
      assert.equal(metrics.overflowPx, 0, `Horizontal overflow detected at ${vp.width}px`);
      assert.ok(
        Math.abs(metrics.photoWidth / metrics.photoHeight - 0.8) <= 0.015,
        `Expected 4:5 gallery ratio at ${vp.width}px, got ${metrics.photoWidth}x${metrics.photoHeight}`
      );
      assert.ok(metrics.logosOverflowPx <= 1, `Carrier logo strip overflowed horizontally at ${vp.width}px`);
      assert.equal(metrics.logoCards.length, 3, `Expected 3 carrier logo cards at ${vp.width}px`);
      assert.ok(
        metrics.logoCards.every((c) => c.complete && Math.abs(c.natRatio - c.rendRatio) <= 0.15),
        `Carrier logos loaded/proportioned check failed at ${vp.width}px: ${JSON.stringify(metrics.logoCards)}`
      );
      assert.equal(metrics.logoCards[1].upsLabel, "UPS");
      const vpTops = metrics.logoCards.map((c) => c.top);
      const vpHeights = metrics.logoCards.map((c) => c.height);
      assert.ok(Math.max(...vpTops) - Math.min(...vpTops) <= 1, `Expected single horizontal row at ${vp.width}px`);
      assert.ok(Math.max(...vpHeights) - Math.min(...vpHeights) <= 1, `Expected uniform card heights at ${vp.width}px`);
      if (vp.width <= 850) {
        assert.equal(metrics.layoutCols, 1, `Expected 1-column stack at ${vp.width}px`);
        assert.equal(metrics.skuDisplay, "none", `Expected .sku hidden at ${vp.width}px`);
      }
      if (vp.width <= 480) {
        assert.equal(metrics.actionPos, "sticky", `Expected sticky .action at ${vp.width}px`);
      }
      if (vp.name === "1280" || vp.name === "850" || vp.name === "480" || vp.name === "375") {
        await page.screenshot({ path: path.join(ARTIFACT_DIR, `pdp_ayc_${vp.name}.png`), fullPage: true });
      }
    }

    // Click Add selected order to cart and confirm MiniCart / toast reaction
    await page.click("#add-to-cart-button");
    await page.waitForFunction(
      () => document.getElementById("toast")?.textContent?.includes("added to cart") || false,
      { timeout: 10000 }
    );

    // Check 2-tier product (Bulk disabled) + missing packaging configuration displays honest fallback (no fake 0.00 kg)
    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(`${BASE_URL}/products/${MOCK_PRODUCT_2TIER.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#moqCard", { timeout: 20000 });
    const twoTierMetrics = await page.evaluate(() => ({
      orderCardsSequence: Array.from(document.querySelectorAll(".pdp-ref .choice")).map((el) => el.id),
      packText: document.querySelector("#moqCard .pack-estimate")?.textContent?.trim() || "",
    }));
    assert.deepEqual(twoTierMetrics.orderCardsSequence, ["moqCard", "fullCard"]);
    assert.ok(twoTierMetrics.packText.includes("Not configured"), `Expected 'Not configured', got: ${twoTierMetrics.packText}`);

    console.log("\n✅ ALL REFERENCE VS AYC PDP PARITY & BROWSER E2E ASSERTIONS PASSED!");
  } finally {
    if (browser) await browser.close();
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("E2E visual verification failed:", err);
  process.exit(1);
});
