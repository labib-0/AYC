/**
 * REAL HEADLESS CHROME E2E VERIFICATION SUITE:
 * AYC PDP Refinement — Full Landing-Page Content Width, Swipeable Main Gallery,
 * Single-Row All-Thumbnail Strip, Video-Last Sequencing, and 7-Viewport Responsiveness.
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

const ARTIFACT_DIR = process.env.ARTIFACT_DIR || path.join(os.tmpdir(), "ayc-pdp-swipe-e2e");
const API_PORT = 4205;
const NEXT_PORT = 3205;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;

const MULTI_MEDIA_IMAGES = [
  "/brands/zara.svg",
  "/brands/mango.svg",
  "/brands/hm.svg",
  "/brands/uniqlo.svg",
  "/brands/nike.svg",
  "/brands/adidas.svg",
  "/brands/puma.svg",
  "/brands/next.png",
];

const PRODUCT_WITH_VIDEO = {
  id: 9501,
  name: "ZARA Heavyweight Export Trench Coat",
  slug: "zara-heavyweight-export-trench-coat",
  sku: "ZARA-TC-9501",
  brand: "ZARA",
  brand_id: "7",
  brand_logo: "/brands/zara.svg",
  brand_data: { id: 7, name: "ZARA", slug: "zara", logo_url: "/brands/zara.svg" },
  category_name: "Coats",
  audience: "WOMEN",
  design_type: "ORIGINAL",
  status: "published",
  is_hidden_from_storefront: false,
  has_valid_price: true,
  moq: 100,
  stock: 800,
  available_stock: 800,
  full_stock_quantity: 800,
  standard_price: 22.0,
  wholesale_price: 22.0,
  bulk_pricing_enabled: true,
  bulk_threshold: 300,
  bulk_price: 19.5,
  full_stock_price: 17.5,
  colors: ["Sand", "Olive", "Black"],
  sizes: ["S", "M", "L", "XL"],
  material: "100% Combed Twill Cotton",
  material_configured: true,
  description: "Export woven cotton gabardine trench coat with full lining and storm flap.",
  video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  package_assortment_visible: true,
  shipping_door_to_door_default_usd: 2.8,
  shipping_sea_cargo_default_usd: 1.15,
  shipping_country_rates: [],
  shipping_package_profiles: [
    {
      is_active: true,
      package_quantity: 100,
      carton_count: 4,
      carton_length: 60,
      carton_width: 40,
      carton_height: 30,
      dimension_unit: "cm",
      gross_weight: 22,
      net_weight: 20,
      weight_unit: "kg",
    },
  ],
  images: MULTI_MEDIA_IMAGES,
};

const BRAND_SIBLINGS = [1, 2, 3, 4, 5].map((n) => ({
  id: 9510 + n,
  name: `ZARA Companion Knit #${n}`,
  slug: `zara-companion-knit-${n}`,
  sku: `ZARA-KN-${n}`,
  brand: "ZARA",
  brand_id: "7",
  status: "published",
  is_hidden_from_storefront: false,
  has_valid_price: true,
  moq: 50,
  stock: 400,
  available_stock: 400,
  standard_price: 11.0 + n,
  wholesale_price: 11.0 + n,
  images: ["/brands/zara.svg"],
}));

function startMockApi(): Promise<http.Server> {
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

      if (urlPath.endsWith(`/products/${PRODUCT_WITH_VIDEO.slug}`)) {
        res.end(JSON.stringify({ success: true, data: PRODUCT_WITH_VIDEO }));
        return;
      }

      if (urlPath.endsWith("/products")) {
        res.end(JSON.stringify({ success: true, data: [PRODUCT_WITH_VIDEO, ...BRAND_SIBLINGS] }));
        return;
      }

      if (urlPath.includes("/cart") || urlPath.includes("/wishlist")) {
        res.end(JSON.stringify({ success: true, data: { items: [], subtotal: 0, item_count: 0 } }));
        return;
      }

      if (urlPath.includes("/pricing/shipping")) {
        res.end(
          JSON.stringify({
            success: true,
            data: {
              country_code: "US",
              door_to_door_available: true,
              door_to_door_rate_usd: 2.8,
              sea_cargo_available: true,
              sea_cargo_rate_usd: 1.15,
              fob_available: true,
            },
          })
        );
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

async function swipeViewportHorizontally(page: Page, deltaX: number) {
  const rect = await page.$eval(".pdp-ref .photo-carousel-viewport", (el) => {
    const r = el.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  });
  await page.mouse.move(rect.cx, rect.cy);
  await page.mouse.down();
  await page.mouse.move(rect.cx + deltaX, rect.cy + 4, { steps: 10 });
  await page.mouse.up();
  await new Promise((r) => setTimeout(r, 320));
}

async function run() {
  assert.ok(CHROME_PATH && fs.existsSync(CHROME_PATH), `Chrome missing at ${CHROME_PATH}`);
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  const apiServer = await startMockApi();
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
    await waitForServer(`${BASE_URL}/products/${PRODUCT_WITH_VIDEO.slug}`, 60000);

    browser = await puppeteer.launch({
      headless: true,
      executablePath: CHROME_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e instanceof Error ? e.message : String(e)));

    // 1. Desktop 1600px: verify wide landing-page container parity, gallery enlargement & thumbnails
    await page.setViewport({ width: 1600, height: 1000 });
    await page.goto(`${BASE_URL}/products/${PRODUCT_WITH_VIDEO.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .thumbs .thumb", { timeout: 25000 });

    const desktop1600 = await page.evaluate(() => {
      const wrap = document.querySelector(".pdp-ref .wrap") as HTMLElement;
      const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
      const thumbs = Array.from(document.querySelectorAll(".pdp-ref .thumbs .thumb"));
      const thumbsRail = document.querySelector(".pdp-ref .thumbs") as HTMLElement;
      const thumbLabels = thumbs.map((el) => el.getAttribute("aria-label") || "");
      const thumbTexts = thumbs.map((el) => (el.textContent || "").trim());
      const photoStyle = getComputedStyle(photo);
      const railStyle = getComputedStyle(thumbsRail);
      return {
        wrapWidth: Math.round(wrap.getBoundingClientRect().width),
        photoWidth: Math.round(photo.getBoundingClientRect().width),
        photoBg: photoStyle.backgroundColor,
        photoBorder: photoStyle.borderTopWidth,
        thumbCount: thumbs.length,
        lastThumbLabel: thumbLabels[thumbLabels.length - 1],
        hasPlusOverflowTile: thumbTexts.some((t) => /^\+\s*\d+$/.test(t)),
        flexWrap: railStyle.flexWrap,
        overflowPx: document.documentElement.scrollWidth - window.innerWidth,
      };
    });

    assert.ok(
      desktop1600.wrapWidth >= 1580,
      `Expected wide PDP wrap matching landing page at 1600px, got ${desktop1600.wrapWidth}`
    );
    assert.ok(
      desktop1600.photoWidth >= 780,
      `Expected enlarged main gallery width >=780px at 1600px, got ${desktop1600.photoWidth}`
    );
    assert.equal(desktop1600.photoBg, "rgba(0, 0, 0, 0)", "Main photo container stays transparent");
    assert.equal(desktop1600.photoBorder, "0px", "Main photo container stays borderless");
    assert.equal(
      desktop1600.thumbCount,
      MULTI_MEDIA_IMAGES.length + 1,
      "Expected all 8 images + 1 final video thumbnail = 9 items"
    );
    assert.equal(desktop1600.lastThumbLabel, "Play product video", "Final thumbnail must be product video");
    assert.equal(desktop1600.hasPlusOverflowTile, false, "Old +N overflow tile must not exist");
    assert.equal(desktop1600.flexWrap, "nowrap", "Thumbnails must stay in a single horizontal row");
    assert.equal(desktop1600.overflowPx, 0);

    // 2. Main carousel swipe via drag (must advance slide WITHOUT opening lightbox)
    await swipeViewportHorizontally(page, -140);
    const afterSwipeLeft = await page.evaluate(() => ({
      activeLabel: document.querySelector(".pdp-ref .thumb.active")?.getAttribute("aria-label"),
      lightboxOpen: Boolean(document.querySelector('div[aria-label$="image lightbox"]')),
      counterText: document.querySelector(".pdp-ref .photo-counter")?.textContent?.trim(),
    }));
    assert.equal(afterSwipeLeft.activeLabel, "Show photo 2");
    assert.equal(afterSwipeLeft.lightboxOpen, false, "Dragging to swipe must not open zoom lightbox");
    assert.equal(afterSwipeLeft.counterText, "2 / 9");

    // Swipe right returns to photo 1
    await swipeViewportHorizontally(page, 140);
    assert.equal(
      await page.$eval(".pdp-ref .thumb.active", (el) => el.getAttribute("aria-label")),
      "Show photo 1"
    );

    // 3. Click thumbnail 8, then arrow next -> video slide opens WITHOUT autoplay audio
    await page.click('.pdp-ref .thumbs button[aria-label="Show photo 8"]');
    await new Promise((r) => setTimeout(r, 200));
    await page.click('.pdp-ref button[aria-label="Next photo"]');
    await page.waitForSelector(".pdp-ref .photo-video-wrap iframe");
    const videoIframeSrc = await page.$eval(".pdp-ref .photo-video-wrap iframe", (el) =>
      (el as HTMLIFrameElement).getAttribute("src") || ""
    );
    assert.ok(
      !videoIframeSrc.includes("autoplay=1") && !videoIframeSrc.includes("autoplay=true"),
      `Video iframe must not autoplay with sound, got src=${videoIframeSrc}`
    );

    // Navigate back to image from video
    await page.click('.pdp-ref .photo-back-btn');
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(
      await page.$eval(".pdp-ref .thumb.active", (el) => el.getAttribute("aria-label")),
      "Show photo 8"
    );

    // 4. Quick click (non-drag) opens lightbox cleanly
    await page.click('.pdp-ref .photo-slide[aria-hidden="false"] .photo-media-btn');
    await page.waitForSelector('div[aria-label$="image lightbox"]');
    await page.click('button[aria-label="Close lightbox"]');
    await page.waitForFunction(() => !document.querySelector('div[aria-label$="image lightbox"]'));

    // 5. All 7 viewports check (1600, 1440, 1280, 1024, 850, 480, 375) + screenshots
    for (const vp of [1600, 1440, 1280, 1024, 850, 480, 375]) {
      await page.setViewport({ width: vp, height: 900 });
      await new Promise((r) => setTimeout(r, 250));
      if (vp === 375) {
        await page.click('.pdp-ref .thumbs button[aria-label="Show photo 8"]');
        await new Promise((r) => setTimeout(r, 350));
        const thumbScrollLeft = await page.$eval(".pdp-ref .thumbs", (el) => el.scrollLeft);
        assert.ok(thumbScrollLeft > 0, `Expected thumbnail rail to scroll horizontally to active item at 375px, got ${thumbScrollLeft}`);
      }
      await page.screenshot({ path: path.join(ARTIFACT_DIR, `pdp_full_width_swipe_${vp}.png`), fullPage: false });
      const metrics = await page.evaluate(() => {
        const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
        const thumbs = document.querySelector(".pdp-ref .thumbs") as HTMLElement;
        const desc = document.querySelector(".pdp-ref .pdp-desc-section") as HTMLElement;
        const order = document.querySelector(".pdp-ref .order") as HTMLElement;
        const brand = document.querySelector(".pdp-ref .pdp-brand-carousel-section") as HTMLElement;
        return {
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          photoWidth: Math.round(photo.getBoundingClientRect().width),
          photoTop: Math.round(photo.getBoundingClientRect().top),
          thumbsTop: Math.round(thumbs.getBoundingClientRect().top),
          descTop: Math.round(desc.getBoundingClientRect().top),
          orderTop: Math.round(order.getBoundingClientRect().top),
          brandTop: Math.round(brand.getBoundingClientRect().top),
        };
      });
      console.log(`VP ${vp}:`, JSON.stringify(metrics));
      assert.equal(metrics.overflowPx, 0, `Horizontal overflow at ${vp}px: ${metrics.overflowPx}`);
      assert.ok(metrics.photoTop < metrics.thumbsTop, `${vp}px: photo above thumbs`);
      assert.ok(metrics.thumbsTop < metrics.descTop, `${vp}px: thumbs above description`);
      if (vp <= 850) {
        assert.ok(metrics.descTop < metrics.orderTop, `${vp}px mobile: description above purchase panel`);
        assert.ok(metrics.orderTop < metrics.brandTop, `${vp}px mobile: purchase panel above More from Brand`);
      }
    }

    assert.deepEqual(pageErrors, [], `Expected 0 page errors, got ${JSON.stringify(pageErrors)}`);
    console.log("PASS: Real Chrome PDP Full-Width, Swipe Carousel & All-Thumbnails+Video E2E passed!");
  } finally {
    if (browser) await browser.close();
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("PDP Swipe Gallery E2E FAILED:", err);
  process.exit(1);
});
