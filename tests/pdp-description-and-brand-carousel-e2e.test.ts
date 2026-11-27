/**
 * REAL BROWSER E2E QA SUITE:
 * Verifies left-column Product Description, View more / View less toggle,
 * borderless main gallery with preserved thumbnails/lightbox/video,
 * horizontally swipeable "More from [Brand]" carousel, and responsive layout across 5 viewports.
 */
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
const API_PORT = 4197;
const NEXT_PORT = 3197;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;

const LONG_DESCRIPTION = [
  "**Heavyweight Export Brushed Fleece Hoodie** tailored for European winter retail distribution.",
  "",
  "Manufactured cleanly in Dhaka export lines under strict *AQL 2.5* quality inspection across stitching density, colorfastness, and shrinkage tolerance.",
  "",
  "Line 1: 3-thread compact combed fleece with double-lined hood construction and rib-knit cuffs.",
  "Line 2: Pre-shrunk enzyme bio-wash finish with reinforced kangaroo pocket bar-tacks.",
  "Line 3: Individual barcode polybag packing sorted by official export carton ratios.",
  "Line 4: Immediate port dispatch readiness from Chattogram with full commercial offer sheet support.",
].join("\n");

const PRODUCT_LONG = {
  id: 9201,
  name: "ZARA Heavyweight Brushed Hoodie",
  slug: "zara-heavyweight-brushed-hoodie",
  sku: "ZARA-HD-9201",
  brand: "ZARA",
  brand_id: "7",
  brand_logo: "/brands/zara.svg",
  brand_data: { id: 7, name: "ZARA", slug: "zara", logo_url: "/brands/zara.svg" },
  category_name: "Hoodies",
  audience: "MEN",
  design_type: "ORIGINAL",
  status: "published",
  is_hidden_from_storefront: false,
  has_valid_price: true,
  moq: 200,
  stock: 1600,
  available_stock: 1600,
  full_stock_quantity: 1600,
  standard_price: 8.5,
  wholesale_price: 8.5,
  bulk_pricing_enabled: true,
  bulk_threshold: 600,
  bulk_price: 8.0,
  full_stock_price: 7.5,
  colors: ["Obsidian Black", "Heather Grey"],
  sizes: ["S", "M", "L", "XL"],
  size_description: "S, M, L, XL",
  colour_description: "Obsidian Black, Heather Grey",
  material: "80% Combed Cotton, 20% Polyester Fleece",
  material_configured: true,
  description: LONG_DESCRIPTION + "\n<script>window.__aycXssTriggered = true;</script>",
  video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  package_assortment_visible: true,
  shipping_door_to_door_default_usd: 2.2,
  shipping_sea_cargo_default_usd: 1.05,
  shipping_country_rates: [],
  shipping_package_profiles: [],
  images: [
    "/brands/zara.svg",
    "/brands/mango.svg",
    "/brands/hm.svg",
    "/brands/uniqlo.svg",
    "/brands/nike.svg",
  ],
};

const PRODUCT_SHORT_MASTER = {
  id: 9202,
  name: "NEXT Master Copy Poplin Shirt",
  slug: "next-master-copy-poplin-shirt",
  sku: "NEXT-SH-9202",
  brand: "NEXT",
  brand_id: "8",
  brand_logo: "/brands/next.png",
  category_name: "Shirts",
  audience: "MEN",
  design_type: "MASTER COPY",
  status: "published",
  is_hidden_from_storefront: false,
  has_valid_price: true,
  moq: 150,
  stock: 450,
  available_stock: 450,
  full_stock_quantity: 450,
  standard_price: 5.25,
  wholesale_price: 5.25,
  full_stock_price: 4.9,
  colors: [],
  sizes: [],
  material: "100% Cotton",
  material_configured: false,
  description: "Short crisp two-word lot summary.",
  images: ["/brands/next.png", "/brands/zara.svg"],
};

const ZARA_SIBLINGS = [1, 2, 3, 4, 5].map((n) => ({
  id: 9300 + n,
  name: `ZARA Export Style #${n}`,
  slug: `zara-export-style-${n}`,
  sku: `ZARA-EX-930${n}`,
  brand: "ZARA",
  brand_id: "7",
  brand_logo: "/brands/zara.svg",
  category_name: "Outerwear",
  audience: "MEN",
  design_type: "ORIGINAL",
  status: "published",
  is_hidden_from_storefront: false,
  has_valid_price: true,
  moq: 100,
  stock: 600,
  available_stock: 600,
  standard_price: 6 + n,
  wholesale_price: 6 + n,
  images: ["/brands/zara.svg"],
}));

const INELIGIBLE_ITEMS = [
  {
    id: 9390,
    name: "ZARA Draft Excluded",
    slug: "zara-draft-excluded",
    brand: "ZARA",
    brand_id: "7",
    status: "draft",
    has_valid_price: true,
    wholesale_price: 7.0,
    images: ["/brands/zara.svg"],
  },
  {
    id: 9391,
    name: "ZARA Hidden Excluded",
    slug: "zara-hidden-excluded",
    brand: "ZARA",
    brand_id: "7",
    status: "published",
    is_hidden_from_storefront: true,
    has_valid_price: true,
    wholesale_price: 7.0,
    images: ["/brands/zara.svg"],
  },
  {
    id: 9392,
    name: "NIKE Unrelated Brand Excluded",
    slug: "nike-unrelated-brand",
    brand: "NIKE",
    brand_id: "99",
    status: "published",
    has_valid_price: true,
    wholesale_price: 11.0,
    images: ["/brands/nike.svg"],
  },
];

function startMockApiServer(): Promise<http.Server> {
  const allProducts = [PRODUCT_LONG, PRODUCT_SHORT_MASTER, ...ZARA_SIBLINGS, ...INELIGIBLE_ITEMS];

  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const fullUrl = new URL(req.url || "/", `http://127.0.0.1:${API_PORT}`);
      const urlPath = fullUrl.pathname;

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

      const matchedBySlug = allProducts.find(
        (p) => urlPath.endsWith(`/products/${p.slug}`) || urlPath.endsWith(`/products/${p.id}`)
      );
      if (matchedBySlug) {
        res.end(JSON.stringify({ success: true, data: matchedBySlug }));
        return;
      }

      if (urlPath.endsWith("/products")) {
        const brandParam = (fullUrl.searchParams.get("brand") || "").toLowerCase();
        const filtered = brandParam
          ? allProducts.filter((p) => p.brand.toLowerCase() === brandParam)
          : allProducts;
        res.end(JSON.stringify({ success: true, data: filtered }));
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
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run() {
  assert.ok(CHROME_PATH && fs.existsSync(CHROME_PATH), `Chrome binary missing (CHROME_PATH=${CHROME_PATH})`);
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
    await waitForServer(`${BASE_URL}/brands/zara.svg`, 60000);
    await waitForServer(`${BASE_URL}/products/${PRODUCT_LONG.slug}`, 60000);

    browser = await puppeteer.launch({
      headless: true,
      executablePath: CHROME_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,960"],
    });

    const page = await browser.newPage();
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" || msg.type() === "warn") {
        consoleErrors.push(`[console.${msg.type()}] ${msg.text()}`);
      }
    });
    page.on("pageerror", (err) => {
      consoleErrors.push(`[pageerror] ${err instanceof Error ? err.message : String(err)}`);
    });

    // 1. Desktop 1440px: verify Product Description in left col, borderless .photo, View more/less, Carousel
    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(`${BASE_URL}/products/${PRODUCT_LONG.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-desc-section", { timeout: 25000 });
    await page.waitForSelector(".pdp-brand-carousel-section", { timeout: 25000 });
    await new Promise((r) => setTimeout(r, 400));

    const desktopState = await page.evaluate(() => {
      const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
      const thumb = document.querySelector(".pdp-ref .thumb:not(.active)") as HTMLElement;
      const activeThumb = document.querySelector(".pdp-ref .thumb.active") as HTMLElement;
      const descSection = document.querySelector(".pdp-ref .pdp-desc-section") as HTMLElement;
      const orderSection = document.querySelector(".pdp-ref .order") as HTMLElement;
      const gallerySection = document.querySelector(".pdp-ref .gallery") as HTMLElement;
      const toggleBtn = document.querySelector(".pdp-ref .pdp-desc-toggle-btn") as HTMLButtonElement | null;
      const descBody = document.querySelector(".pdp-ref .pdp-desc-body") as HTMLElement | null;
      const brandHeading = document.getElementById("more-from-brand-heading")?.textContent?.trim();
      const slideSlugs = Array.from(document.querySelectorAll(".pdp-ref .pdp-brand-slide a[href^='/products/']")).map(
        (a) => (a as HTMLAnchorElement).getAttribute("href")
      );
      const uniqueSlugs = Array.from(new Set(slideSlugs));
      const track = document.querySelector(".pdp-ref .pdp-brand-track") as HTMLElement | null;

      return {
        xssTriggered: Boolean((window as unknown as { __aycXssTriggered?: boolean }).__aycXssTriggered),
        descCount: document.querySelectorAll(".pdp-ref .pdp-desc-section").length,
        hasLegacyDetailsUnderOrder: Boolean(orderSection?.querySelector(".details")),
        hasLegacyOverview: document.body.innerText.includes("Product overview & specifications"),
        photoBorderWidth: photo ? getComputedStyle(photo).borderTopWidth : null,
        thumbBorderWidth: thumb ? getComputedStyle(thumb).borderTopWidth : null,
        activeThumbBorderWidth: activeThumb ? getComputedStyle(activeThumb).borderTopWidth : null,
        galleryBottom: gallerySection.getBoundingClientRect().bottom,
        descTop: descSection.getBoundingClientRect().top,
        descRight: descSection.getBoundingClientRect().right,
        orderLeft: orderSection.getBoundingClientRect().left,
        descTitle: document.getElementById("details-title")?.textContent?.trim(),
        summaryText: document.querySelector(".pdp-desc-summary-row")?.textContent?.replace(/\s+/g, " ").trim(),
        originalBadge: document.querySelector(".pdp-desc-original-badge")?.textContent?.trim(),
        hasToggleBtn: Boolean(toggleBtn),
        toggleLabel: toggleBtn?.textContent?.trim(),
        ariaExpanded: toggleBtn?.getAttribute("aria-expanded"),
        collapsedHeight: descBody?.getBoundingClientRect().height || 0,
        brandHeading,
        uniqueSlugs,
        carouselScrollableWidth: track ? track.scrollWidth - track.clientWidth : 0,
        overflowPx: document.documentElement.scrollWidth - window.innerWidth,
      };
    });

    assert.equal(desktopState.xssTriggered, false, "Malicious script must never execute");
    assert.equal(desktopState.descCount, 1, "Product Description must render once");
    assert.equal(desktopState.hasLegacyDetailsUnderOrder, false, "Order column must not hold Product Details");
    assert.equal(desktopState.hasLegacyOverview, false, "Legacy overview block must not exist");
    assert.equal(desktopState.photoBorderWidth, "0px", "Main gallery image must have no outer border");
    assert.equal(desktopState.thumbBorderWidth, "1px", "Thumbnails must preserve 1px border");
    assert.equal(desktopState.activeThumbBorderWidth, "2px", "Active thumbnail must preserve 2px border");
    assert.ok(desktopState.descTop >= desktopState.galleryBottom, "Product Description must sit below gallery");
    assert.ok(desktopState.descRight <= desktopState.orderLeft, "Product Description must sit inside left column left of .order");
    assert.equal(desktopState.descTitle, "PRODUCT DESCRIPTION");
    assert.ok(desktopState.summaryText?.includes("1,600 pcs") && desktopState.summaryText?.includes("200 pcs"));
    assert.equal(desktopState.originalBadge, "ORIGINAL");
    assert.equal(desktopState.hasToggleBtn, true, "Long description must show View more toggle");
    assert.equal(desktopState.toggleLabel, "View more");
    assert.equal(desktopState.ariaExpanded, "false");
    assert.equal(desktopState.brandHeading, "More from ZARA");
    assert.equal(desktopState.uniqueSlugs.length, 5, `Expected 5 ZARA siblings, got ${JSON.stringify(desktopState.uniqueSlugs)}`);
    assert.ok(
      !desktopState.uniqueSlugs.some((href) => href?.includes(PRODUCT_LONG.slug)),
      "Carousel must exclude current product"
    );
    assert.equal(desktopState.overflowPx, 0, "Zero page-level horizontal overflow allowed");

    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_v2_1440_collapsed.png"), fullPage: true });

    // 2. Interactive View more -> View less toggle + gallery thumbnails + carousel controls
    await page.click(".pdp-ref .pdp-desc-toggle-btn");
    const expandedState = await page.evaluate(() => ({
      label: document.querySelector(".pdp-ref .pdp-desc-toggle-btn")?.textContent?.trim(),
      ariaExpanded: document.querySelector(".pdp-ref .pdp-desc-toggle-btn")?.getAttribute("aria-expanded"),
      height: document.querySelector(".pdp-ref .pdp-desc-body")?.getBoundingClientRect().height || 0,
    }));
    assert.equal(expandedState.label, "View less");
    assert.equal(expandedState.ariaExpanded, "true");
    assert.ok(expandedState.height > desktopState.collapsedHeight + 40, "Expanded height must exceed collapsed height");

    await page.click(".pdp-ref .pdp-desc-toggle-btn");
    const recollapsedState = await page.evaluate(() => ({
      label: document.querySelector(".pdp-ref .pdp-desc-toggle-btn")?.textContent?.trim(),
      ariaExpanded: document.querySelector(".pdp-ref .pdp-desc-toggle-btn")?.getAttribute("aria-expanded"),
      height: document.querySelector(".pdp-ref .pdp-desc-body")?.getBoundingClientRect().height || 0,
    }));
    assert.equal(recollapsedState.label, "View more");
    assert.equal(recollapsedState.ariaExpanded, "false");
    assert.ok(recollapsedState.height <= desktopState.collapsedHeight + 4);

    // Thumbnail click -> updates active index + zoom lightbox open & Escape close + Video toggle
    await page.click('.thumbs button[aria-label="Show photo 2"]');
    const photo2Active = await page.$eval('.thumbs button[aria-label="Show photo 2"]', (el) =>
      el.classList.contains("active")
    );
    assert.equal(photo2Active, true);
    await page.click('button[aria-label="Open full-screen photo zoom"]');
    await page.waitForSelector('div[aria-label$="image lightbox"]');
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector('div[aria-label$="image lightbox"]'));

    // Video thumbnail -> switches to video wrap -> Back to Photos restores image
    await page.click('button[aria-label="Play product video"]');
    await page.waitForSelector(".pdp-ref .photo-video-wrap");
    await page.click(".pdp-ref .photo-back-btn");
    await page.waitForSelector(".pdp-ref .photo-img");

    // Carousel next/prev scrolling & keyboard ArrowRight/ArrowLeft navigation
    if (desktopState.carouselScrollableWidth > 10) {
      await page.click('button[aria-label="Next brand products"]');
      await new Promise((r) => setTimeout(r, 450));
      const scrolledRight = await page.$eval(".pdp-ref .pdp-brand-track", (el) => el.scrollLeft);
      assert.ok(scrolledRight > 0, `Expected carousel scrollLeft > 0 after Next click, got ${scrolledRight}`);

      await page.click('button[aria-label="Previous brand products"]');
      await new Promise((r) => setTimeout(r, 450));

      await page.focus(".pdp-ref .pdp-brand-track");
      await page.keyboard.press("ArrowRight");
      await new Promise((r) => setTimeout(r, 450));
      const keyScrolledRight = await page.$eval(".pdp-ref .pdp-brand-track", (el) => el.scrollLeft);
      assert.ok(keyScrolledRight > 0, `Expected carousel scrollLeft > 0 after ArrowRight key, got ${keyScrolledRight}`);
      await page.keyboard.press("ArrowLeft");
      await new Promise((r) => setTimeout(r, 450));
    }

    // 3. Responsive Viewports (1280, 850, 480, 375): order & zero overflow
    for (const vp of [
      { width: 1280, height: 900, name: "1280" },
      { width: 850, height: 1024, name: "850" },
      { width: 480, height: 844, name: "480" },
      { width: 375, height: 812, name: "375" },
    ]) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await new Promise((r) => setTimeout(r, 300));
      const metrics = await page.evaluate(() => {
        const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
        const thumbs = document.querySelector(".pdp-ref .thumbs") as HTMLElement;
        const desc = document.querySelector(".pdp-ref .pdp-desc-section") as HTMLElement;
        const summaryName = document.querySelector(".pdp-ref .pdp-desc-summary-name") as HTMLElement;
        const order = document.querySelector(".pdp-ref .order") as HTMLElement;
        const carousel = document.querySelector(".pdp-ref .pdp-brand-carousel-section") as HTMLElement;
        return {
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          photoTop: photo.getBoundingClientRect().top,
          thumbsTop: thumbs.getBoundingClientRect().top,
          descTop: desc.getBoundingClientRect().top,
          summaryNameHeight: summaryName ? summaryName.getBoundingClientRect().height : 0,
          orderTop: order.getBoundingClientRect().top,
          carouselTop: carousel.getBoundingClientRect().top,
        };
      });

      assert.equal(metrics.overflowPx, 0, `Horizontal overflow at ${vp.width}px: ${metrics.overflowPx}`);
      if (vp.width <= 480) {
        assert.ok(metrics.summaryNameHeight > 0 && metrics.summaryNameHeight < 90, `${vp.name}: summary name should hug content without vertical flex inflation, got ${metrics.summaryNameHeight}`);
      }
      if (vp.width <= 850) {
        assert.ok(metrics.photoTop < metrics.thumbsTop, `${vp.name}: photo must precede thumbs`);
        assert.ok(metrics.thumbsTop < metrics.descTop, `${vp.name}: thumbs must precede Product Description`);
        assert.ok(metrics.descTop < metrics.orderTop, `${vp.name}: Product Description must precede Purchase panel`);
        assert.ok(metrics.orderTop < metrics.carouselTop, `${vp.name}: Purchase panel must precede Brand Carousel`);
      }

      await page.screenshot({ path: path.join(ARTIFACT_DIR, `pdp_v2_${vp.name}.png`), fullPage: true });
    }

    // 4. Short-description Master Copy with zero brand siblings & unconfigured Material
    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(`${BASE_URL}/products/${PRODUCT_SHORT_MASTER.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-desc-section", { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 300));

    const shortState = await page.evaluate(() => ({
      hasToggleBtn: Boolean(document.querySelector(".pdp-ref .pdp-desc-toggle-btn")),
      hasOriginalBadge: Boolean(document.querySelector(".pdp-ref .pdp-desc-original-badge")),
      hasCarousel: Boolean(document.querySelector(".pdp-ref .pdp-brand-carousel-section")),
      descText: document.querySelector(".pdp-ref .pdp-desc-section")?.textContent || "",
    }));

    assert.equal(shortState.hasToggleBtn, false, "Short 1-line description must not render View more button");
    assert.equal(shortState.hasOriginalBadge, false, "MASTER COPY must not show ORIGINAL badge");
    assert.equal(shortState.hasCarousel, false, "Brand with zero siblings must completely hide carousel section");
    assert.equal(shortState.descText.includes("100% Cotton"), false, "Unconfigured legacy Material must be omitted");

    const pageErrors = consoleErrors.filter((entry) => entry.startsWith("[pageerror]"));
    assert.deepEqual(pageErrors, [], `Expected zero page errors, got: ${JSON.stringify(pageErrors)}`);

    console.log("Captured console warnings/errors:", consoleErrors);
    console.log("ALL REAL-BROWSER PDP DESCRIPTION, CAROUSEL & BORDERLESS GALLERY E2E CHECKS PASSED!");
  } finally {
    if (browser) await browser.close();
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("PDP Description & Brand Carousel E2E failed:", err);
  process.exit(1);
});
