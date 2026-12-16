/**
 * Real Headless Chrome E2E Acceptance Suite:
 * Simplified PDP Photo Actions (Download This + Sequential Download All)
 */

import assert from "node:assert/strict";
import http from "node:http";
import { spawn, type ChildProcess } from "node:child_process";
import puppeteer, { type Browser } from "puppeteer-core";

const CHROME_PATH =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const PORT = 3323;
const API_PORT = 3399;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SCREENSHOT_PATH = process.env.SAVE_PDP_PHOTO_SCREENSHOT || "";
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

const MOCK_PRODUCT = {
  id: 999,
  name: "Test Multi Photo Polo",
  slug: "test-polo",
  sku: "TST-POLO-4",
  brand: "Nike",
  status: "published",
  wholesale_price: 5.5,
  full_stock_price: 4.5,
  has_valid_price: true,
  moq: 10,
  stock: 100,
  available_stock: 100,
  audience: "MEN",
  design_type: "ORIGINAL",
  images: [
    "/storage/products/polo-1.png",
    "/storage/products/polo-2.png",
    "/storage/products/polo-3.png",
    "/storage/products/polo-4.png",
  ],
  colors: ["Navy"],
  sizes: ["M", "L"],
  description: "100% Cotton export pique polo shirt.",
};

async function waitForServer(url: string, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // wait for startup
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function run() {
  const apiServer = http.createServer((req, res) => {
    const reqUrl = req.url || "";
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Access-Control-Allow-Origin", BASE_URL);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (reqUrl.includes("/internal/storefront/access-check")) {
      res.end(JSON.stringify({ success: true, allowed: true, blocked: false }));
      return;
    }
    if (reqUrl.includes("/site-settings/public")) {
      res.end(JSON.stringify({ success: true, data: { site_name: "AYAAN CLOTHING", logo_url: "/logo.png" } }));
      return;
    }
    if (reqUrl.includes(`/products/${MOCK_PRODUCT.slug}`)) {
      res.end(JSON.stringify({ success: true, data: MOCK_PRODUCT }));
      return;
    }
    if (reqUrl.includes("/cart") || reqUrl.includes("/wishlist")) {
      res.end(JSON.stringify({ success: true, data: { items: [], subtotal: 0, item_count: 0 } }));
      return;
    }
    res.end(JSON.stringify({ success: true, data: [] }));
  });
  await new Promise<void>((resolve) => apiServer.listen(API_PORT, "127.0.0.1", () => resolve()));

  const nextServer: ChildProcess = spawn(
    "./node_modules/.bin/next",
    ["dev", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NODE_ENV: "development",
        APP_ENV: "testing",
        NEXT_PUBLIC_APP_ENV: "testing",
        INTERNAL_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        INTERNAL_API_SECRET: "test-internal-secret",
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
      },
    }
  );

  let browser: Browser | null = null;
  try {
    await waitForServer(`${BASE_URL}/products/${MOCK_PRODUCT.slug}`);

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
      defaultViewport: { width: 1280, height: 900 },
    });

    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err instanceof Error ? err.message : String(err)));
    await page.setRequestInterception(true);

    page.on("request", (req) => {
      const u = req.url();
      if (u.includes("/storage/products/polo-")) {
        return req.respond({ status: 200, contentType: "image/png", body: PNG_1PX });
      }
      if (u.startsWith(BASE_URL) && !u.includes("/api/v1/")) {
        return req.continue();
      }
      if (u.startsWith(`http://127.0.0.1:${API_PORT}/`) || u.includes("/api/v1/")) {
        return req.continue();
      }
      return req.abort();
    });

    await page.evaluateOnNewDocument(() => {
      const w = window as unknown as { __downloadsTriggered?: Array<{ download: string | null; href: string | null }> };
      w.__downloadsTriggered = [];
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.hasAttribute("download")) {
          w.__downloadsTriggered?.push({
            download: this.getAttribute("download"),
            href: this.getAttribute("href"),
          });
        }
        return origClick.apply(this);
      };
    });

    await page.goto(`${BASE_URL}/products/${MOCK_PRODUCT.slug}`, { waitUntil: "domcontentloaded" });
    try {
      await page.waitForSelector('[data-testid="pdp-download-this"]', { timeout: 15000 });
    } catch (waitErr) {
      const diag = await page.evaluate(() => ({
        url: window.location.href,
        text: document.body.innerText.slice(0, 500),
      }));
      console.error("PDP_DIAGNOSTIC:", JSON.stringify(diag));
      throw waitErr;
    }

    const beforeClick = await page.evaluate(() => {
      const btnThis = document.querySelector('[data-testid="pdp-download-this"]') as HTMLElement | null;
      const btnAll = document.querySelector('[data-testid="pdp-download-all"]') as HTMLElement | null;
      const rowEl = btnThis?.closest(".pdp-photo-actions-row") as HTMLElement | null;
      const thumbsShell = document.querySelector(".thumbs-shell") as HTMLElement | null;
      const csThis = btnThis ? getComputedStyle(btnThis) : null;
      const csAll = btnAll ? getComputedStyle(btnAll) : null;

      return {
        dlThis: btnThis?.textContent?.trim(),
        dlAll: btnAll?.textContent?.trim(),
        thisRect: btnThis ? btnThis.getBoundingClientRect().toJSON() : null,
        allRect: btnAll ? btnAll.getBoundingClientRect().toJSON() : null,
        rowRect: rowEl ? rowEl.getBoundingClientRect().toJSON() : null,
        thumbsRect: thumbsShell ? thumbsShell.getBoundingClientRect().toJSON() : null,
        thisStyle: csThis
          ? {
              justifyContent: csThis.justifyContent,
              fontSize: csThis.fontSize,
              fontWeight: csThis.fontWeight,
              textAlign: csThis.textAlign,
            }
          : null,
        allStyle: csAll
          ? {
              justifyContent: csAll.justifyContent,
              fontSize: csAll.fontSize,
              fontWeight: csAll.fontWeight,
              textAlign: csAll.textAlign,
            }
          : null,
        hasFallbackUl: Boolean(
          btnAll?.closest("div")?.parentElement?.querySelector("ul")
        ),
        pageText: document.body.innerText,
      };
    });

    assert.strictEqual(beforeClick.dlThis, "Download This");
    assert.strictEqual(beforeClick.dlAll, "Download All (4)");
    assert.strictEqual(beforeClick.hasFallbackUl, false, "Must NOT render crowded photo link list");
    assert.ok(!beforeClick.pageText.includes("Download All as Files"));
    assert.ok(!beforeClick.pageText.includes("Save All Photos"));
    assert.ok(!beforeClick.pageText.includes("On iPhone, choose Save Images"));

    assert.ok(beforeClick.thisRect && beforeClick.allRect && beforeClick.rowRect && beforeClick.thumbsRect);
    assert.ok(
      Math.abs(beforeClick.rowRect.width - beforeClick.thumbsRect.width) <= 2,
      `Photo actions row width (${beforeClick.rowRect.width}) must match full gallery row width (${beforeClick.thumbsRect.width})`
    );
    assert.ok(
      Math.abs(beforeClick.thisRect.width - beforeClick.allRect.width) <= 2,
      `Both buttons must share equal width (${beforeClick.thisRect.width} vs ${beforeClick.allRect.width})`
    );
    assert.strictEqual(beforeClick.thisStyle?.justifyContent, "center");
    assert.strictEqual(beforeClick.allStyle?.justifyContent, "center");
    assert.strictEqual(beforeClick.thisStyle?.fontSize, beforeClick.allStyle?.fontSize);
    assert.strictEqual(beforeClick.thisStyle?.fontWeight, beforeClick.allStyle?.fontWeight);

    await page.click('[data-testid="pdp-download-all"]');
    await page.waitForFunction(
      () => ((window as unknown as { __downloadsTriggered?: unknown[] }).__downloadsTriggered || []).length === 4,
      { timeout: 10000 }
    );

    if (SCREENSHOT_PATH) {
      await page.evaluate(() => {
        document.querySelector('[data-testid="pdp-download-this"]')?.scrollIntoView({ block: "center" });
      });
      await new Promise((r) => setTimeout(r, 250));
      await page.screenshot({ path: SCREENSHOT_PATH });
    }

    // Also verify narrow mobile viewport (375px) fits full-width without overflow
    await page.setViewport({ width: 375, height: 812 });
    await new Promise((r) => setTimeout(r, 200));
    const mobileCheck = await page.evaluate(() => {
      const btnThis = document.querySelector('[data-testid="pdp-download-this"]') as HTMLElement | null;
      const btnAll = document.querySelector('[data-testid="pdp-download-all"]') as HTMLElement | null;
      const r1 = btnThis?.getBoundingClientRect();
      const r2 = btnAll?.getBoundingClientRect();
      return {
        sameRow: Boolean(r1 && r2 && Math.abs(r1.top - r2.top) <= 2),
        noClip: Boolean(btnThis && btnAll && btnThis.scrollWidth <= btnThis.clientWidth + 1 && btnAll.scrollWidth <= btnAll.clientWidth + 1),
        noPageOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      };
    });
    assert.strictEqual(mobileCheck.sameRow, true, "Buttons stay cleanly side-by-side on 375px mobile");
    assert.strictEqual(mobileCheck.noClip, true, "Button labels must not truncate on 375px mobile");
    assert.strictEqual(mobileCheck.noPageOverflow, true, "No horizontal overflow on 375px mobile");

    const afterClick = await page.evaluate(() => {
      const w = window as unknown as { __downloadsTriggered?: Array<{ download: string | null }> };
      return {
        downloads: w.__downloadsTriggered || [],
        hasFallbackUl: Boolean(
          document.querySelector('[data-testid="pdp-download-all"]')?.closest("div")?.parentElement?.querySelector("ul")
        ),
        statusText: Array.from(document.querySelectorAll('[role="status"]'))
          .map((n) => n.textContent?.trim())
          .filter(Boolean),
      };
    });

    assert.deepStrictEqual(
      afterClick.downloads.map((d) => d.download),
      [
        "test-multi-photo-polo-1.png",
        "test-multi-photo-polo-2.png",
        "test-multi-photo-polo-3.png",
        "test-multi-photo-polo-4.png",
      ],
      "Download All must trigger all 4 images sequentially with numbered filenames"
    );
    assert.strictEqual(afterClick.hasFallbackUl, false, "Fallback list must NOT render after clicking Download All");
    assert.strictEqual(errors.length, 0, `Unexpected browser errors: ${errors.join("; ")}`);

    console.log("✅ Real Headless Chrome PDP Option-A Download Suite PASSED!", afterClick.downloads.map((d) => d.download), "status:", afterClick.statusText);
  } finally {
    if (browser) await browser.close();
    nextServer.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("❌ Browser PDP test failed:", err);
  process.exit(1);
});
