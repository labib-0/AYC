import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import puppeteer from "puppeteer-core";
import { isBlobFrameCspViolation } from "../src/lib/use-blob-iframe-csp-guard";

const REPO_ROOT = process.cwd();
const NEXT_BIN = path.join(REPO_ROOT, "node_modules", ".bin", "next");

function getBrowserExecutablePath(): string | null {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates = [
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => (port ? resolve(port) : reject(new Error("No free port"))));
    });
    srv.on("error", reject);
  });
}

function buildMinimalValidPdfBuffer(label: string): Buffer {
  const safe = label.replace(/[()\\]/g, "");
  const stream = `BT /F1 14 Tf 50 760 Td (${safe}) Tj ET`;
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

async function waitForServer(url: string, timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

test("isBlobFrameCspViolation filters frame/object blob blocks cleanly", () => {
  assert.equal(
    isBlobFrameCspViolation({
      effectiveDirective: "frame-src",
      violatedDirective: "frame-src",
      blockedURI: "blob",
    }),
    "frame-src"
  );
  assert.equal(
    isBlobFrameCspViolation({
      effectiveDirective: "",
      violatedDirective: "frame-src",
      blockedURI: "blob:https://ayaanclothing.com/1234",
    }),
    "frame-src"
  );
  assert.equal(
    isBlobFrameCspViolation({
      effectiveDirective: "object-src",
      violatedDirective: "object-src",
      blockedURI: "blob",
    }),
    "object-src"
  );
  assert.equal(
    isBlobFrameCspViolation({
      effectiveDirective: "script-src",
      violatedDirective: "script-src",
      blockedURI: "https://example.test/x.js",
    }),
    null
  );
});

test("compiled Next.js enforces scoped CSP and renders ProductOfferSheetModal in real browser without CSP/race bugs", async (t) => {
  const buildIdPath = path.join(REPO_ROOT, ".next", "BUILD_ID");
  if (!fs.existsSync(buildIdPath)) {
    throw new Error("Missing .next/BUILD_ID. Run npm run build before CSP/modal browser verification.");
  }

  const port = await getFreePort();
  const nextProc: ChildProcess = spawn(NEXT_BIN, ["start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: REPO_ROOT,
    env: { ...process.env, NODE_ENV: "production" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  t.after(() => {
    if (!nextProc.killed) {
      nextProc.kill("SIGTERM");
    }
  });

  await waitForServer(`http://127.0.0.1:${port}/efg27`);

  // 1. Verify exact HTTP CSP scoping on compiled server
  for (const pubPath of ["/", "/search", "/products"]) {
    const res = await fetch(`http://127.0.0.1:${port}${pubPath}`, {
      headers: { "X-Real-IP": "8.8.8.8" },
      redirect: "manual",
    });
    const csp = res.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("object-src 'none'"), `${pubPath} must retain object-src 'none'`);
    assert.ok(csp.includes("frame-ancestors 'self'"), `${pubPath} must retain frame-ancestors 'self'`);
    assert.ok(
      csp.includes("frame-src 'self' https://accounts.google.com"),
      `${pubPath} must keep strict frame-src without blob:`
    );
    assert.ok(!csp.includes("frame-src 'self' blob:"), `${pubPath} must NOT expose frame-src blob: publicly`);
  }

  for (const authPath of ["/efg27", "/efg27/products", "/efg27/documents/OFFER_SHEET/1", "/dashboard/documents"]) {
    const res = await fetch(`http://127.0.0.1:${port}${authPath}`, {
      headers: { "X-Real-IP": "8.8.8.8" },
    });
    const csp = res.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("object-src 'none'"), `${authPath} must retain object-src 'none'`);
    assert.ok(
      csp.includes("frame-src 'self' blob: https://accounts.google.com https://js.stripe.com https://www.googletagmanager.com"),
      `${authPath} must allow frame-src blob: while preserving existing provider origins`
    );
  }

  const proxyRes = await fetch(`http://127.0.0.1:${port}/products`, {
    headers: { "x-admin-app": "true", "x-is-admin-host": "1" },
  });
  const proxyCsp = proxyRes.headers.get("content-security-policy") || "";
  assert.ok(
    proxyCsp.includes("frame-src 'self' blob:"),
    "Admin proxy requests with x-admin-app: true must receive frame-src blob: CSP"
  );

  // 2. Real browser verification against compiled /efg27/products
  const execPath = getBrowserExecutablePath();
  if (!execPath) {
    if (process.env.REQUIRE_BROWSER_TESTS === "true") {
      throw new Error("No Chromium/Brave browser found while REQUIRE_BROWSER_TESTS=true");
    }
    return;
  }

  const pdfFast = buildMinimalValidPdfBuffer("AYC QA FAST OFFER SHEET 99102");
  const pdfSlow = buildMinimalValidPdfBuffer("AYC QA SLOW OFFER SHEET 99101");
  const hashFast = crypto.createHash("sha256").update(pdfFast).digest("hex");
  const hashSlow = crypto.createHash("sha256").update(pdfSlow).digest("hex");

  const productsFixture = [
    {
      id: 99101,
      name: "CSP QA Slow Trouser",
      slug: "csp-qa-slow-trouser",
      sku: "QA-SLOW-99101",
      product_id: "QA-SLOW-99101",
      status: "published",
      brand: { id: 1, name: "ZARA" },
      categories: [{ id: 1, name: "Trousers" }],
      moq: 100,
      wholesale_price: 4.5,
      stock: 500,
      images: [],
      sort_order: 1,
    },
    {
      id: 99102,
      name: "CSP QA Fast Tee",
      slug: "csp-qa-fast-tee",
      sku: "QA-FAST-99102",
      product_id: "QA-FAST-99102",
      status: "draft",
      brand: { id: 1, name: "M&S" },
      categories: [{ id: 2, name: "T-Shirts" }],
      moq: 150,
      wholesale_price: 2.3,
      stock: 200,
      images: [],
      sort_order: 2,
    },
  ];

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "ayc-csp-browser-profile-"));
  const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), "ayc-csp-browser-dl-"));
  const browser = await puppeteer.launch({
    executablePath: execPath,
    headless: true,
    userDataDir: profileDir,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--no-first-run"],
  });

  t.after(async () => {
    await browser.close().catch(() => {});
    fs.rmSync(profileDir, { recursive: true, force: true });
    fs.rmSync(dlDir, { recursive: true, force: true });
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const cdp = await page.createCDPSession();
  await cdp.send("Log.enable");
  await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: dlDir });

  const securityErrors: string[] = [];
  cdp.on("Log.entryAdded", (ev) => {
    if (ev.entry?.source === "security" || /Content Security Policy/i.test(ev.entry?.text || "")) {
      securityErrors.push(ev.entry.text);
    }
  });

  let slowDelayMs = 20;
  let forceProcessingFor99102 = false;
  let statusCallsFor99102 = 0;
  await page.setRequestInterception(true);
  page.on("request", async (req) => {
    const url = req.url();
    if (!url.includes("/api/v1/")) {
      return req.continue();
    }
    const respondJson = (body: unknown, status = 200) =>
      req.respond({ status, contentType: "application/json", body: JSON.stringify(body) });

    if (url.includes("/auth/me")) {
      return respondJson({
        success: true,
        data: { id: 1, name: "QA Admin", email: "qa@example.test", role: "admin", is_super_admin: true, permissions: ["*"] },
      });
    }
    if (url.includes("/settings")) {
      return respondJson({ success: true, data: {} });
    }
    if (url.includes("/brands")) {
      return respondJson({ success: true, data: [{ id: 1, name: "ZARA" }] });
    }
    if (url.includes("/categories")) {
      return respondJson({ success: true, data: [{ id: 1, name: "Trousers" }] });
    }
    if (url.includes("/products/metrics")) {
      return respondJson({ success: true, data: { total: 2, published: 1, draft: 1, trashed: 0 } });
    }
    if (url.includes("/offer-sheet?status_only=1")) {
      const id = url.includes("/99101/") ? 99101 : 99102;
      const hash = id === 99101 ? hashSlow : hashFast;
      const buf = id === 99101 ? pdfSlow : pdfFast;
      if (id === 99101 && slowDelayMs > 0) {
        await new Promise((r) => setTimeout(r, slowDelayMs));
      }
      if (id === 99102 && forceProcessingFor99102) {
        statusCallsFor99102 += 1;
        return respondJson({
          success: true,
          data: {
            product_id: id,
            sku: "QA-FAST-99102",
            status: "processing",
            is_stale: true,
            is_processing: true,
            has_artifact: false,
            filename: `Offer-Sheet-${id}.pdf`,
            filesize_bytes: 0,
            checksum_sha256: null,
            generated_at: null,
          },
        });
      }
      return respondJson({
        success: true,
        data: {
          product_id: id,
          sku: id === 99101 ? "QA-SLOW-99101" : "QA-FAST-99102",
          status: "ready",
          is_stale: false,
          is_processing: false,
          has_artifact: true,
          filename: `Offer-Sheet-${id}.pdf`,
          filesize_bytes: buf.length,
          checksum_sha256: hash,
          generated_at: "2026-12-06T12:00:00Z",
        },
      });
    }
    if (url.includes("/offer-sheet?format=pdf")) {
      const id = url.includes("/99101/") ? 99101 : 99102;
      const buf = id === 99101 ? pdfSlow : pdfFast;
      const hash = id === 99101 ? hashSlow : hashFast;
      if (id === 99101 && slowDelayMs > 0) {
        await new Promise((r) => setTimeout(r, slowDelayMs));
      }
      return req.respond({
        status: 200,
        contentType: "application/pdf",
        headers: {
          "Content-Disposition": `inline; filename="Offer-Sheet-${id}.pdf"`,
          "X-PDF-Cache": "HIT",
          "X-PDF-Hash": hash,
          "X-PDF-Size": String(buf.length),
        },
        body: buf,
      });
    }
    if (/\/api\/v1\/products(\?|$)/.test(url)) {
      return respondJson({
        success: true,
        data: productsFixture,
        meta: { current_page: 1, last_page: 1, total: 2, per_page: 25 },
      });
    }
    return respondJson({ success: true, data: [] });
  });

  await page.evaluateOnNewDocument(() => {
    localStorage.setItem("ayaan_admin_token", "qa-test-token");
    localStorage.setItem(
      "ayaan_admin_user",
      JSON.stringify({ id: 1, name: "QA Admin", email: "qa@example.test", role: "admin", is_super_admin: true })
    );
  });

  await page.goto(`http://127.0.0.1:${port}/efg27/products`, { waitUntil: "networkidle0" });
  await page.waitForSelector("#btn-product-actions-99101", { timeout: 15000 });

  // Open Offer Sheet for 99101
  await page.click("#btn-product-actions-99101");
  await page.waitForSelector("#btn-offer-sheet-99101");
  await page.click("#btn-offer-sheet-99101");
  await page.waitForSelector('[aria-labelledby="offer-sheet-modal-title"] iframe', { timeout: 15000 });
  await page.waitForFunction(
    () => document.querySelector('[aria-labelledby="offer-sheet-modal-title"]')?.textContent?.includes("Fast Persisted View"),
    { timeout: 10000 }
  );

  // Confirm iframe PDF child frame loaded cleanly with zero CSP errors
  const frameTree = await cdp.send("Page.getFrameTree");
  const childFrames = frameTree.frameTree.childFrames || [];
  assert.ok(
    childFrames.some((c) => c.frame.url.startsWith("blob:") && c.frame.mimeType === "application/pdf"),
    `Expected loaded application/pdf blob frame; got ${JSON.stringify(childFrames.map((c) => c.frame))}`
  );
  assert.equal(securityErrors.length, 0, `Unexpected CSP errors: ${securityErrors.join("; ")}`);

  // Download PDF & verify exact SHA-256 parity
  await page.click('button[title="Download Offer Sheet PDF"]');
  const dlStart = Date.now();
  let downloadedBuf: Buffer | null = null;
  while (Date.now() - dlStart < 5000) {
    const files = fs.readdirSync(dlDir).filter((f) => f.endsWith(".pdf"));
    if (files.length > 0) {
      downloadedBuf = fs.readFileSync(path.join(dlDir, files[0]));
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(downloadedBuf, "Expected Download PDF button to write .pdf file");
  assert.equal(crypto.createHash("sha256").update(downloadedBuf).digest("hex"), hashSlow);

  // Narrow viewport usability (390x844)
  await page.setViewport({ width: 390, height: 844 });
  await new Promise((r) => setTimeout(r, 200));
  const controlBoxes = await page.evaluate(() =>
    ["Refresh", "Print", "New Tab", "Download PDF"].map((label) => {
      const btn = Array.from(document.querySelectorAll('[aria-labelledby="offer-sheet-modal-title"] button')).find((b) =>
        b.textContent?.includes(label)
      );
      if (!btn) return { label, found: false };
      const r = btn.getBoundingClientRect();
      return { label, found: true, width: r.width, height: r.height, left: r.left, right: r.right };
    })
  );
  for (const box of controlBoxes) {
    assert.ok(box.found && (box.width || 0) > 0 && (box.height || 0) > 0, `Button missing on narrow viewport: ${JSON.stringify(box)}`);
    assert.ok((box.left || 0) >= 0 && (box.right || 999) <= 390, `Button clipped on 390px viewport: ${JSON.stringify(box)}`);
  }
  const closeCountMobile = await page.evaluate(
    () => document.querySelectorAll('button[aria-label="Close modal"]').length
  );
  assert.equal(closeCountMobile, 1, "Modal must render a single Close button across mobile and desktop viewports");

  // Test simulated CSP violation fallback UI (must hide Fast Persisted View and render fallback alert)
  await page.evaluate(() => {
    const ev = new Event("securitypolicyviolation");
    Object.defineProperties(ev, {
      effectiveDirective: { value: "frame-src" },
      violatedDirective: { value: "frame-src" },
      blockedURI: { value: "blob" },
    });
    window.dispatchEvent(ev);
  });
  await page.waitForFunction(
    () => document.body.innerText.includes("Inline PDF Preview Blocked"),
    { timeout: 5000 }
  );
  const dialogTextAfterBlock = await page.evaluate(
    () => document.querySelector('[aria-labelledby="offer-sheet-modal-title"]')?.textContent || ""
  );
  assert.ok(!dialogTextAfterBlock.includes("Fast Persisted View"), "Must hide Fast Persisted View badge when preview fails");

  // Rapid product switch race test: slow 99101 (450ms) aborted cleanly by fast 99102 (0ms)
  await page.setViewport({ width: 1280, height: 900 });
  await page.click('button[aria-label="Close modal"]');
  slowDelayMs = 450;
  await page.click("#btn-product-actions-99101");
  await page.waitForSelector("#btn-offer-sheet-99101");
  await page.click("#btn-offer-sheet-99101");
  await new Promise((r) => setTimeout(r, 80));
  await page.click('button[aria-label="Close modal"]');
  await page.click("#btn-product-actions-99102");
  await page.waitForSelector("#btn-offer-sheet-99102");
  await page.click("#btn-offer-sheet-99102");
  await page.waitForSelector('[aria-labelledby="offer-sheet-modal-title"] iframe', { timeout: 10000 });
  await new Promise((r) => setTimeout(r, 600));

  const finalDialogText = await page.evaluate(
    () => document.querySelector('[aria-labelledby="offer-sheet-modal-title"]')?.textContent || ""
  );
  assert.ok(finalDialogText.includes("CSP QA Fast Tee"), `Expected fast product to remain active, got: ${finalDialogText}`);
  assert.ok(!finalDialogText.includes("CSP QA Slow Trouser"), "Stale slow response overwrote newly selected product");

  // Stalled background queue fallback test: bounded status_only polling falls back to direct ?format=pdf fetch
  await page.click('button[aria-label="Close modal"]');
  forceProcessingFor99102 = true;
  statusCallsFor99102 = 0;
  await page.click("#btn-product-actions-99102");
  await page.waitForSelector("#btn-offer-sheet-99102");
  await page.click("#btn-offer-sheet-99102");
  await page.waitForSelector('[aria-labelledby="offer-sheet-modal-title"] iframe', { timeout: 10000 });
  const fallbackFrames = (await cdp.send("Page.getFrameTree")).frameTree.childFrames || [];
  assert.ok(
    fallbackFrames.some((c) => c.frame.url.startsWith("blob:") && c.frame.mimeType === "application/pdf"),
    "Expected direct ?format=pdf fallback to render real PDF frame when background processing stalls"
  );
  assert.ok(
    statusCallsFor99102 === 3,
    `Expected exactly 3 status_only checks (initial + 2 bounded polls) before direct fallback, got ${statusCallsFor99102}`
  );
});
