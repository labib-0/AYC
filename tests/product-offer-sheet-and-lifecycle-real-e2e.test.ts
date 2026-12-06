/**
 * ==============================================================================
 * REAL APPLICATION E2E BROWSER SUITE:
 * Offer Sheet Preview CSP, Product ID Lifecycle, Deletion Timer & Trash Restore
 * ==============================================================================
 *
 * Runs against the real AYC full-stack application:
 *   - Next.js Storefront (:3000) and Admin Gateway (:3001)
 *   - Laravel 13 API (:8000) backed by PostgreSQL 16 & Redis 7
 *   - Real Chromium / Google Chrome via Puppeteer
 *
 * Pre-flight checks:
 *   - When daemons or credentials are unavailable and REQUIRE_SERVERS !== 'true',
 *     exits cleanly with 0 after printing a transparent notice.
 *   - When REQUIRE_SERVERS === 'true' (CI e2e-browser-suite), fails closed on any
 *     missing daemon, missing credential, CSP violation, or failed assertion.
 * ==============================================================================
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import puppeteer, { Browser, CDPSession, HTTPResponse, Page } from "puppeteer-core";

const STOREFRONT_PORT = parseInt(process.env.AYC_STOREFRONT_PORT || "3000", 10);
const BACKEND_PORT = parseInt(process.env.AYC_BACKEND_PORT || "8000", 10);
const ADMIN_PORT = parseInt(process.env.AYC_ADMIN_PORT || "3001", 10);

const TEST_ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL;
const TEST_ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD;
const TEST_CUSTOMER_EMAIL = process.env.TEST_CUSTOMER_EMAIL;
const TEST_CUSTOMER_PASSWORD = process.env.TEST_CUSTOMER_PASSWORD;

function getChromePath(): string {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return "/usr/bin/google-chrome";
}

async function isPortOpen(port: number, host = "127.0.0.1"): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1200);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

function getDhakaDateOffset(daysAhead: number): string {
  const target = new Date(Date.now() + daysAhead * 86_400_000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(target);
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function computeExpectedDhakaCutoffIso(dateYmd: string): string {
  const [y, m, d] = dateYmd.split("-").map(Number);
  // 24:00 at end of dateYmd in UTC+6 == (y-m-d + 1)T00:00:00+06:00 == y-m-dT18:00:00Z
  const utcMs = Date.UTC(y, m - 1, d, 18, 0, 0);
  return new Date(utcMs).toISOString();
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function createSolidPng(width = 80, height = 80, r = 24, g = 48, b = 96): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function parseCspDirectives(headerValue: string): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const part of headerValue.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    map[tokens[0].toLowerCase()] = tokens.slice(1);
  }
  return map;
}

function startReverseProxy(
  storefrontPort: number,
  backendPort: number,
  adminPort: number
): Promise<{ port: number; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = req.url || "/";
      let targetPort = storefrontPort;
      if (url.startsWith("/api") || url.startsWith("/sanctum") || url.startsWith("/storage")) {
        targetPort = backendPort;
      } else if (url === "/efg27" || url.startsWith("/efg27/")) {
        targetPort = adminPort;
      }

      const headers: Record<string, string | string[] | undefined> = {
        ...req.headers,
        host: `127.0.0.1:${targetPort}`,
        "x-real-ip": "8.8.8.8",
        "x-forwarded-for": "8.8.8.8",
        "x-forwarded-proto": "http",
      };
      if (targetPort === storefrontPort) {
        delete headers["x-admin-app"];
        delete headers["x-is-admin-host"];
      }

      const proxyReq = http.request(
        { hostname: "127.0.0.1", port: targetPort, path: url, method: req.method, headers },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
          proxyRes.pipe(res, { end: true });
        }
      );

      proxyReq.on("error", (err) => {
        res.writeHead(502, { "Content-Type": "text/plain" });
        res.end(`Proxy failure: ${err.message}`);
      });

      if (
        req.readableEnded ||
        (!req.headers["content-length"] &&
          !req.headers["transfer-encoding"] &&
          ["GET", "HEAD", "DELETE", "OPTIONS"].includes(req.method || ""))
      ) {
        proxyReq.end();
      } else {
        req.pipe(proxyReq, { end: true });
      }
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        port: addr.port,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

async function apiJson<T = any>(
  baseUrl: string,
  pathName: string,
  init: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; json: T }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.token) headers["Authorization"] = `Bearer ${init.token}`;
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const res = await fetch(`${baseUrl}${pathName}`, {
    method: init.method || "GET",
    headers,
    body,
  });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  return { status: res.status, json: parsed as T };
}

async function waitForPdfChildFrame(client: CDPSession, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const tree = (await client.send("Page.getFrameTree")) as {
      frameTree: { frame: any; childFrames?: Array<{ frame: any; childFrames?: any[] }> };
    };
    const stack = [...(tree.frameTree.childFrames || [])];
    while (stack.length > 0) {
      const node = stack.shift()!;
      if (node.childFrames) stack.push(...node.childFrames);
      const url = String(node.frame?.url || "");
      const mime = String(node.frame?.mimeType || "");
      if (url.startsWith("blob:") && mime === "application/pdf") {
        return node.frame;
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

async function attachSecurityMonitor(page: Page) {
  const cspViolations: any[] = [];
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  await page.exposeFunction("__aycRecordCspViolation", (evt: any) => {
    cspViolations.push(evt);
  }).catch(() => {});

  await page.evaluateOnNewDocument(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      const fn = (window as any).__aycRecordCspViolation;
      if (typeof fn === "function") {
        fn({
          blockedURI: e.blockedURI,
          effectiveDirective: e.effectiveDirective,
          violatedDirective: e.violatedDirective,
          documentURI: e.documentURI,
        });
      }
    });
  });

  page.on("pageerror", (err) => pageErrors.push(err instanceof Error ? err.message : String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  return {
    getCspViolations: () => [...cspViolations],
    clearCspViolations: () => {
      cspViolations.length = 0;
    },
    getPageErrors: () => [...pageErrors],
    getConsoleErrors: () => [...consoleErrors],
  };
}

async function clickByText(page: Page, selector: string, textNeedle: string, exact = false) {
  const clicked = await page.evaluate(
    (sel, needle, isExact) => {
      const els = Array.from(document.querySelectorAll(sel));
      const match = els.find((el) => {
        const text = (el.textContent || "").trim().toLowerCase();
        const target = needle.toLowerCase();
        return isExact ? text === target : text.includes(target);
      });
      if (!match) return false;
      (match as HTMLElement).click();
      return true;
    },
    selector,
    textNeedle,
    exact
  );
  if (!clicked) {
    throw new Error(`Could not find ${selector} matching "${textNeedle}"`);
  }
}

async function dismissToasts(page: Page) {
  await page.evaluate(() => {
    try {
      sessionStorage.removeItem("ayaan_auth_flash_toast");
    } catch {
      // ignore
    }
    const btns = document.querySelectorAll(
      'button[aria-label="Dismiss notification"], button[aria-label="Dismiss"]'
    );
    btns.forEach((btn) => (btn as HTMLElement).click());
  });
  await new Promise((r) => setTimeout(r, 300));
}

async function run() {
  console.log("================================================================================");
  console.log("  REAL APPLICATION E2E: OFFER SHEET CSP, PRODUCT ID, DELETION TIMER & TRASH");
  console.log("================================================================================");

  if (!TEST_ADMIN_EMAIL || !TEST_ADMIN_PASSWORD) {
    console.log("[PRE-FLIGHT] TEST_ADMIN_EMAIL / TEST_ADMIN_PASSWORD missing — skipping cleanly.");
    if (process.env.REQUIRE_SERVERS === "true") process.exit(1);
    return;
  }

  const [storefrontUp, backendUp, adminUp] = await Promise.all([
    isPortOpen(STOREFRONT_PORT),
    isPortOpen(BACKEND_PORT),
    isPortOpen(ADMIN_PORT),
  ]);

  if (!storefrontUp || !backendUp || !adminUp) {
    console.log(
      `[PRE-FLIGHT] Daemons offline (storefront=${storefrontUp}, backend=${backendUp}, admin=${adminUp}) — skipping cleanly.`
    );
    if (process.env.REQUIRE_SERVERS === "true") process.exit(1);
    return;
  }

  const proxy = await startReverseProxy(STOREFRONT_PORT, BACKEND_PORT, ADMIN_PORT);
  const baseUrl = `http://127.0.0.1:${proxy.port}`;
  const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), "ayc-e2e-offer-sheet-"));
  const createdProductIds: number[] = [];
  let browser: Browser | null = null;
  let adminToken = "";

  try {
    // ── 1. Verify route-scoped CSP headers on real HTTP responses ────────────────
    const homeRes = await fetch(`${baseUrl}/`);
    const homeCsp = parseCspDirectives(homeRes.headers.get("content-security-policy") || "");
    assert.ok(homeCsp["object-src"]?.includes("'none'"), "/ must enforce object-src 'none'");
    assert.ok(homeCsp["frame-ancestors"]?.includes("'self'"), "/ must enforce frame-ancestors 'self'");
    assert.ok(!(homeCsp["frame-src"] || []).includes("blob:"), "/ must NOT allow blob: in frame-src");

    const adminRes = await fetch(`${baseUrl}/efg27/products`);
    const adminCsp = parseCspDirectives(adminRes.headers.get("content-security-policy") || "");
    assert.ok((adminCsp["frame-src"] || []).includes("blob:"), "/efg27/products must allow blob: in frame-src");
    assert.ok(adminCsp["object-src"]?.includes("'none'"), "/efg27/products must keep object-src 'none'");

    const gatewayRes = await fetch(`http://127.0.0.1:${ADMIN_PORT}/products`);
    const gatewayCsp = parseCspDirectives(gatewayRes.headers.get("content-security-policy") || "");
    assert.ok((gatewayCsp["frame-src"] || []).includes("blob:"), "admin gateway :3001/products must allow blob:");
    assert.ok(gatewayCsp["object-src"]?.includes("'none'"), "admin gateway :3001/products must keep object-src 'none'");

    const customerDocsRes = await fetch(`${baseUrl}/dashboard/documents`);
    const customerDocsCsp = parseCspDirectives(customerDocsRes.headers.get("content-security-policy") || "");
    assert.ok((customerDocsCsp["frame-src"] || []).includes("blob:"), "/dashboard/documents must allow blob:");
    assert.ok(customerDocsCsp["object-src"]?.includes("'none'"), "/dashboard/documents must keep object-src 'none'");
    console.log("  ✔ CSP headers verified on /, /efg27/products, :3001/products, and /dashboard/documents");

    // ── 2. Launch Chrome & sign into real Admin Gateway UI ───────────────────────
    browser = await puppeteer.launch({
      executablePath: getChromePath(),
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      defaultViewport: { width: 1440, height: 960 },
    });

    const page = await browser.newPage();
    const monitor = await attachSecurityMonitor(page);
    const cdp = await page.createCDPSession();
    await cdp.send("Page.enable");
    await cdp.send("Browser.setDownloadBehavior", {
      behavior: "allow",
      downloadPath: downloadDir,
      eventsEnabled: true,
    });

    await page.goto(`${baseUrl}/efg27`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="email"]');
    await new Promise((r) => setTimeout(r, 1250));
    await page.type('input[type="email"]', TEST_ADMIN_EMAIL);
    await page.type('input[type="password"]', TEST_ADMIN_PASSWORD);
    await Promise.all([
      page.click('button[type="submit"]'),
      page.waitForFunction(() => Boolean(localStorage.getItem("ayaan_admin_token")), { timeout: 15000 }),
    ]);

    adminToken = await page.evaluate(() => localStorage.getItem("ayaan_admin_token") || "");
    assert.ok(adminToken.length > 10, "Admin token should be present in localStorage");
    console.log("  ✔ Signed into Admin Portal UI");

    // ── 3. Ensure a Brand, Category & uploaded PNG-backed WebP image exist ──────
    const suffix = Date.now().toString(36).toUpperCase();
    const brandList = await apiJson(baseUrl, "/api/v1/brands", { token: adminToken });
    let brandId = brandList.json?.data?.[0]?.id;
    let brandName = brandList.json?.data?.[0]?.name;
    if (!brandId) {
      const createdBrand = await apiJson(baseUrl, "/api/v1/brands", {
        method: "POST",
        token: adminToken,
        body: { name: `E2E Brand ${suffix}` },
      });
      assert.ok(createdBrand.status === 200 || createdBrand.status === 201, "Create QA brand failed");
      brandId = createdBrand.json?.data?.id;
      brandName = createdBrand.json?.data?.name;
    }

    const catList = await apiJson(baseUrl, "/api/v1/categories", { token: adminToken });
    let categoryId = catList.json?.data?.[0]?.id;
    if (!categoryId) {
      const createdCat = await apiJson(baseUrl, "/api/v1/categories", {
        method: "POST",
        token: adminToken,
        body: { name: `E2E Category ${suffix}` },
      });
      assert.ok(createdCat.status === 200 || createdCat.status === 201, "Create QA category failed");
      categoryId = createdCat.json?.data?.id;
    }

    const pngBlob = new Blob([new Uint8Array(createSolidPng(96, 96, 20, 60, 120))], { type: "image/png" });
    const formData = new FormData();
    formData.append("file", pngBlob, `qa-swatch-${suffix}.png`);
    formData.append("folder", "products");
    const uploadRes = await fetch(`${baseUrl}/api/v1/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}`, Accept: "application/json" },
      body: formData,
    });
    const uploadJson = (await uploadRes.json()) as any;
    assert.equal(uploadRes.status, 201, `Image upload failed: ${JSON.stringify(uploadJson)}`);
    const uploadedImageUrl: string = uploadJson?.data?.url;
    assert.ok(uploadedImageUrl, "Uploaded image URL missing");

    async function createReadyDraft(label: string, manualId: string) {
      const sku = `E2E-${label}-${suffix}`;
      const res = await apiJson(baseUrl, "/api/v1/products", {
        method: "POST",
        token: adminToken,
        body: {
          product_id: manualId,
          name: `E2E QA ${label} ${suffix}`,
          sku,
          status: "draft",
          brand_id: Number(brandId),
          brand: brandName,
          category_id: Number(categoryId),
          categories: [Number(categoryId)],
          audience: "MEN",
          design_type: "ORIGINAL",
          wholesale_price: 14.5,
          full_stock_price: 11.25,
          moq: 10,
          initial_stock: 100,
          bulk_pricing_enabled: false,
          is_hidden_from_storefront: false,
          images: [uploadedImageUrl],
          shipping_package_profiles: [
            {
              package_quantity: 10,
              carton_count: 1,
              carton_length: 45,
              carton_width: 35,
              carton_height: 25,
              dimension_unit: "cm",
              gross_weight: 4.5,
              net_weight: 4.0,
              weight_unit: "kg",
              is_active: true,
            },
          ],
        },
      });
      assert.equal(res.status, 201, `Draft create failed for ${label}: ${JSON.stringify(res.json)}`);
      const id = Number(res.json?.data?.id);
      createdProductIds.push(id);
      return { id, sku, productId: manualId, name: res.json.data.name as string };
    }

    const sharedManualId = `E2E-PID-${suffix}`;
    const draftAlpha = await createReadyDraft("ALPHA", sharedManualId);
    const draftBeta = await createReadyDraft("BETA", sharedManualId);
    console.log(`  ✔ Created publish-ready shared-ID drafts (#${draftAlpha.id}, #${draftBeta.id})`);

    // ── 4. Offer Sheet inline PDF preview (authorized Draft), Refresh & Download ──
    await page.goto(`${baseUrl}/efg27/products?search=${encodeURIComponent(draftAlpha.sku)}`, {
      waitUntil: "networkidle2",
    });
    await page.waitForSelector(`#btn-product-actions-${draftAlpha.id}`, { timeout: 15000 });
    await page.click(`#btn-product-actions-${draftAlpha.id}`);
    await page.waitForSelector(`#btn-offer-sheet-${draftAlpha.id}`, { timeout: 5000 });
    await page.click(`#btn-offer-sheet-${draftAlpha.id}`);
    await page.waitForSelector('[aria-labelledby="offer-sheet-modal-title"]', { timeout: 10000 });

    const pdfFrame = await waitForPdfChildFrame(cdp, 20000);
    assert.ok(pdfFrame, "Offer Sheet modal must load a real blob: application/pdf child frame for authorized draft");
    assert.equal(monitor.getCspViolations().length, 0, "Offer Sheet preview produced unexpected CSP violations");

    const modalText = await page.evaluate(
      () => document.querySelector('[aria-labelledby="offer-sheet-modal-title"]')?.textContent || ""
    );
    assert.ok(!modalText.includes("Inline PDF Preview Blocked"), "Blocked fallback should not be displayed");

    // Download PDF and verify SHA-256 parity with backend status_only artifact checksum
    const expectedStatus = await apiJson(baseUrl, `/api/v1/products/${draftAlpha.id}/offer-sheet?status_only=1`, {
      token: adminToken,
    });
    assert.equal(expectedStatus.status, 200);
    const expectedSha256 = String(expectedStatus.json?.data?.checksum_sha256 || "");
    assert.equal(expectedSha256.length, 64, "Backend offer-sheet status_only must return 64-char checksum_sha256");

    await page.click('button[title="Download Offer Sheet PDF"]');
    const downloadedFile = await (async () => {
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        const files = fs.readdirSync(downloadDir).filter((f) => f.endsWith(".pdf"));
        if (files.length > 0) return path.join(downloadDir, files[0]);
        await new Promise((r) => setTimeout(r, 200));
      }
      return null;
    })();
    assert.ok(downloadedFile, "Offer Sheet download did not save a PDF file");
    const pdfBytes = fs.readFileSync(downloadedFile);
    assert.equal(pdfBytes.subarray(0, 5).toString("ascii"), "%PDF-", "Downloaded Offer Sheet must start with %PDF-");
    const downloadedSha256 = crypto.createHash("sha256").update(pdfBytes).digest("hex");
    assert.equal(downloadedSha256, expectedSha256, "Downloaded Offer Sheet SHA-256 must match backend artifact");

    // Narrow viewport usability + single visible close button check
    await page.setViewport({ width: 390, height: 844 });
    await new Promise((r) => setTimeout(r, 250));
    const closeBtnCount = await page.evaluate(
      () => document.querySelectorAll('button[aria-label="Close modal"]').length
    );
    assert.equal(closeBtnCount, 1, "Offer Sheet modal should render exactly one Close modal button");

    await page.setViewport({ width: 1440, height: 960 });
    const refreshRespPromise = page.waitForResponse(
      (res: HTTPResponse) => res.url().includes("/offer-sheet") && res.url().includes("force=1"),
      { timeout: 15000 }
    );
    await page.click('button[title="Regenerate latest Offer Sheet from saved product data"]');
    const refreshResp = await refreshRespPromise;
    assert.equal(refreshResp.status(), 200, "Offer Sheet refresh must return HTTP 200");
    await new Promise((r) => setTimeout(r, 200));
    const refreshedPdfFrame = await waitForPdfChildFrame(cdp, 20000);
    assert.ok(refreshedPdfFrame, "Offer Sheet refresh must render a real blob: application/pdf frame");
    assert.equal(monitor.getCspViolations().length, 0, "Offer Sheet refresh produced unexpected CSP violations");
    await page.click('button[aria-label="Close modal"]');
    console.log("  ✔ Authorized Draft Offer Sheet rendered application/pdf frame + Refresh + SHA-256 download verified");

    // ── 5. Customer /dashboard/documents CSP & session check (separate context) ─
    if (TEST_CUSTOMER_EMAIL && TEST_CUSTOMER_PASSWORD) {
      const custContext = await browser.createBrowserContext();
      try {
        const custPage = await custContext.newPage();
        const custMonitor = await attachSecurityMonitor(custPage);
        await custPage.goto(`${baseUrl}/dashboard/documents`, { waitUntil: "domcontentloaded" });
        await new Promise((r) => setTimeout(r, 500));
        assert.equal(custMonitor.getCspViolations().length, 0, "/dashboard/documents triggered unexpected CSP violations");
      } finally {
        await custContext.close();
      }
      console.log("  ✔ Customer /dashboard/documents mounted cleanly with blob: CSP and zero violations");
    }

    // ── 6. Product ID UI Rules: Publish A, conflict on B preserves Draft, Save Draft OK ─
    console.log("  • Step 6a: Publishing Draft Alpha via UI...");
    await page.goto(`${baseUrl}/efg27/products/${draftAlpha.id}/edit`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#publish-product-btn", { timeout: 15000 });
    await dismissToasts(page);
    const publishAlphaRespPromise = page.waitForResponse(
      (res: HTTPResponse) => res.url().includes(`/api/v1/products/${draftAlpha.id}`) && res.request().method() === "PUT",
      { timeout: 15000 }
    );
    await page.click("#publish-product-btn");
    const publishAlphaResp = await publishAlphaRespPromise;
    assert.equal(publishAlphaResp.status(), 200, "Publishing Draft Alpha must succeed");
    const alphaCheck = await apiJson(baseUrl, `/api/v1/products/${draftAlpha.id}`, { token: adminToken });
    assert.equal(alphaCheck.json?.data?.status, "published", "Draft Alpha should transition to published");

    console.log("  • Step 6b: Verifying Draft Beta duplicate ID conflict on Publish...");
    await page.goto(`${baseUrl}/efg27/products/${draftBeta.id}/edit`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#product-id-input", { timeout: 15000 });
    await dismissToasts(page);
    const retainedBetaName = `E2E BETA RETAINED ${suffix}`;
    const renamedInUi = await page.evaluate((nextName) => {
      const inputs = Array.from(document.querySelectorAll('#section-basic-information input[type="text"]'));
      const nameInput = inputs.find(
        (el) => el.id !== "product-id-input" && (el as HTMLInputElement).placeholder.includes("Hoodie")
      ) as HTMLInputElement | undefined;
      if (!nameInput) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      setter?.call(nameInput, nextName);
      nameInput.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }, retainedBetaName);
    assert.ok(renamedInUi, "Could not locate Product Name input in Basic Information section");

    const conflictCheckPromise = page.waitForResponse(
      (res: HTTPResponse) =>
        (res.url().includes("/api/v1/products/check-uniqueness") && res.request().method() === "GET") ||
        (res.url().includes(`/api/v1/products/${draftBeta.id}`) && res.request().method() === "PUT"),
      { timeout: 15000 }
    );
    await page.click("#publish-product-btn");
    const conflictCheckResp = await conflictCheckPromise;
    if (conflictCheckResp.url().includes("check-uniqueness")) {
      const checkJson = await conflictCheckResp.json();
      assert.equal(checkJson?.data?.product_id?.is_available, false, "Duplicate published ID must be reported unavailable");
    } else {
      assert.equal(conflictCheckResp.status(), 422, "Publishing Beta with duplicate published ID must return HTTP 422");
    }
    await page.waitForSelector("#product-id-error, #product-form-error-banner", { timeout: 5000 });

    // Confirm atomic server-side 422 enforcement directly as well without overwriting draft fields
    const directConflict = await apiJson(baseUrl, `/api/v1/products/${draftBeta.id}`, {
      method: "PUT",
      token: adminToken,
      body: { status: "published", product_id: sharedManualId },
    });
    assert.equal(directConflict.status, 422, "Direct API publish with duplicate published ID must return 422");

    // Dismiss top-right error toast before clicking top-right Save Draft button
    console.log("  • Step 6c: Resaving conflicted Draft Beta from UI...");
    await dismissToasts(page);
    await page.waitForFunction(
      () => {
        const btn = document.getElementById("save-draft-btn") as HTMLButtonElement | null;
        return Boolean(btn && !btn.disabled);
      },
      { timeout: 10000 }
    );
    const saveDraftRespPromise = page.waitForResponse(
      (res: HTTPResponse) => res.url().includes(`/api/v1/products/${draftBeta.id}`) && res.request().method() === "PUT",
      { timeout: 15000 }
    );
    await page.click("#save-draft-btn");
    const saveDraftResp = await saveDraftRespPromise;
    assert.equal(saveDraftResp.status(), 200, "Resaving conflicted Beta as draft must succeed");

    const betaCheck = await apiJson(baseUrl, `/api/v1/products/${draftBeta.id}`, { token: adminToken });
    assert.equal(betaCheck.json?.data?.status, "draft");
    assert.equal(betaCheck.json?.data?.product_id, sharedManualId);
    assert.equal(betaCheck.json?.data?.name, retainedBetaName, "Draft name must remain preserved after conflict + draft save");
    console.log("  ✔ Duplicate Product ID conflict rejected on publish & preserved Draft cleanly");

    // ── 7. Bulk Publish two Drafts sharing a Product ID via Admin Table UI ───────
    const bulkSharedId = `E2E-BULK-${suffix}`;
    const bulkOne = await createReadyDraft("BULK1", bulkSharedId);
    const bulkTwo = await createReadyDraft("BULK2", bulkSharedId);

    await page.goto(`${baseUrl}/efg27/products?search=${encodeURIComponent(`E2E-BULK`)}`, {
      waitUntil: "networkidle2",
    });
    await page.waitForSelector(`input[aria-label="Select ${bulkOne.name}"]`, { timeout: 15000 });
    await page.click(`input[aria-label="Select ${bulkOne.name}"]`);
    await page.click(`input[aria-label="Select ${bulkTwo.name}"]`);

    const bulkRespPromise = page.waitForResponse(
      (res: HTTPResponse) => res.url().includes("/api/v1/products/bulk-publish") && res.request().method() === "POST",
      { timeout: 15000 }
    );
    await clickByText(page, "button", "Publish", true);
    const bulkResp = await bulkRespPromise;
    assert.equal(bulkResp.status(), 200);
    const bulkBody = await bulkResp.json();
    assert.equal(bulkBody?.data?.published_count, 1, "Bulk publish of two shared-ID drafts must publish exactly 1");
    assert.equal(bulkBody?.data?.failed_count, 1, "Bulk publish of two shared-ID drafts must keep 1 in draft");
    console.log("  ✔ Bulk Publish published 1 item and reported 1 shared-ID conflict");

    // ── 8. Date-Only Asia/Dhaka Deletion Timer via UI (incl. TZ override) ───────
    console.log("  • Step 8: Verifying date-only Asia/Dhaka deletion timer via UI...");
    const futureDate = getDhakaDateOffset(3);
    await page.goto(`${baseUrl}/efg27/products/${draftBeta.id}/edit`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#product-deletion-toggle", { timeout: 15000 });
    await dismissToasts(page);
    await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "America/New_York" });

    await page.click("#product-deletion-toggle");
    await page.waitForSelector("#product-deletion-date", { timeout: 5000 });
    await page.evaluate((ymd) => {
      const input = document.getElementById("product-deletion-date") as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, ymd);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, futureDate);

    const timerSavePromise = page.waitForResponse(
      (res: HTTPResponse) => res.url().includes(`/api/v1/products/${draftBeta.id}`) && res.request().method() === "PUT",
      { timeout: 15000 }
    );
    await dismissToasts(page);
    await page.click("#save-draft-btn");
    const timerSaveResp = await timerSavePromise;
    assert.equal(timerSaveResp.status(), 200);
    const timerJson = await timerSaveResp.json();
    assert.equal(timerJson?.data?.scheduled_deletion_date, futureDate);
    assert.equal(
      new Date(timerJson?.data?.scheduled_deletion_at).toISOString(),
      computeExpectedDhakaCutoffIso(futureDate),
      "scheduled_deletion_at must resolve to exact end-of-day Asia/Dhaka regardless of client timezone"
    );

    // Clear timer via toggle OFF and verify null persistence
    await page.goto(`${baseUrl}/efg27/products/${draftBeta.id}/edit`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#product-deletion-toggle[aria-checked='true']", { timeout: 15000 });
    await dismissToasts(page);
    await page.click("#product-deletion-toggle");
    const timerClearPromise = page.waitForResponse(
      (res: HTTPResponse) => res.url().includes(`/api/v1/products/${draftBeta.id}`) && res.request().method() === "PUT",
      { timeout: 15000 }
    );
    await page.click("#save-draft-btn");
    const timerClearResp = await timerClearPromise;
    assert.equal(timerClearResp.status(), 200);
    const timerCleared = await timerClearResp.json();
    assert.equal(timerCleared?.data?.scheduled_deletion_date, null);
    assert.equal(timerCleared?.data?.scheduled_deletion_at, null);
    await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "" });
    console.log("  ✔ Date-only Asia/Dhaka deletion timer persisted and cleared under America/New_York TZ override");

    // ── 9. Single Delete -> Trash Modal -> Conflict Restore as Draft ────────────
    console.log("  • Step 9: Deleting Draft Beta into Trash and testing conflict restore...");
    await page.goto(`${baseUrl}/efg27/products?search=${encodeURIComponent(draftBeta.sku)}`, {
      waitUntil: "networkidle2",
    });
    await page.waitForSelector(`#btn-product-actions-${draftBeta.id}`, { timeout: 15000 });
    await dismissToasts(page);
    await page.click(`#btn-product-actions-${draftBeta.id}`);
    await clickByText(page, `#menu-product-actions-${draftBeta.id} button`, "Delete", true);
    await clickByText(page, "button", "Move to Trash", true);
    await page.waitForFunction(
      (id) => !document.querySelector(`#btn-product-actions-${id}`),
      { timeout: 15000 },
      draftBeta.id
    );

    // Open Trash modal & search for soft-deleted Draft Beta (paste atomically + settle debounce)
    await dismissToasts(page);
    const initialTrashRespPromise = page.waitForResponse(
      (res: HTTPResponse) => res.url().includes("/api/v1/products/trashed") && res.request().method() === "GET",
      { timeout: 15000 }
    );
    await page.click("#btn-view-trashed-products");
    await initialTrashRespPromise;
    await page.waitForSelector("#input-search-trashed-products", { timeout: 10000 });

    const filteredTrashRespPromise = page.waitForResponse(
      (res: HTTPResponse) =>
        res.url().includes("/api/v1/products/trashed") &&
        res.url().includes(encodeURIComponent(draftBeta.sku)) &&
        res.request().method() === "GET",
      { timeout: 15000 }
    );
    await page.evaluate((skuVal) => {
      const input = document.getElementById("input-search-trashed-products") as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, skuVal);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, draftBeta.sku);
    await filteredTrashRespPromise;
    await new Promise((r) => setTimeout(r, 450));
    await page.waitForFunction(
      (id) => {
        const btn = document.querySelector(`#btn-restore-product-${id}`);
        return Boolean(btn && btn.isConnected && !btn.closest("table")?.closest("div")?.parentElement?.querySelector(".animate-spin"));
      },
      { timeout: 15000 },
      draftBeta.id
    );

    const trashRowText = await page.evaluate(
      (id) => document.querySelector(`#btn-restore-product-${id}`)?.closest("tr")?.textContent || "",
      draftBeta.id
    );
    assert.ok(trashRowText.includes("Permanent deletion:"), "Trash row must display 60-day permanent deletion timestamp");

    await page.click(`#btn-restore-product-${draftBeta.id}`);
    await clickByText(page, "button", "Confirm Restore", true);
    await page.waitForFunction(
      (id) => !document.querySelector(`#btn-restore-product-${id}`),
      { timeout: 15000 },
      draftBeta.id
    );

    const restoredBeta = await apiJson(baseUrl, `/api/v1/products/${draftBeta.id}`, { token: adminToken });
    assert.equal(restoredBeta.status, 200);
    assert.equal(restoredBeta.json?.data?.status, "draft", "Conflicted restore must restore as draft");
    console.log("  ✔ Trash modal inspection and conflict-safe restore verified via real UI");

    assert.equal(monitor.getPageErrors().length, 0, `Uncaught page errors: ${monitor.getPageErrors().join("; ")}`);
    console.log("================================================================================");
    console.log("  ALL REAL E2E OFFER SHEET & PRODUCT LIFECYCLE SCENARIOS PASSED");
    console.log("================================================================================");
  } finally {
    if (adminToken && createdProductIds.length > 0) {
      for (const id of createdProductIds) {
        await apiJson(baseUrl, `/api/v1/products/${id}`, {
          method: "DELETE",
          token: adminToken,
        }).catch(() => {});
      }
    }
    if (browser) await browser.close().catch(() => {});
    await proxy.close().catch(() => {});
    fs.rmSync(downloadDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error("❌ E2E test failed:", err);
  process.exit(1);
});
