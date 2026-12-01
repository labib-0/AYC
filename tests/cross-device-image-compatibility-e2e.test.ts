/**
 * CROSS-DEVICE PRODUCT IMAGE COMPATIBILITY E2E & UNIT SUITE:
 * - Client HEIC/HEIF ISO-BMFF & AVIF header classification (`@/lib/media-upload`)
 * - Headless Chrome 7-viewport gallery parity, zero-crop 4:5 portrait, error isolation & retry recovery
 * - Real Apple WebKit (macOS WKWebView Safari engine) verification for multi-image PDP layout
 *   under iOS 18 Portrait (390x844), iOS 18 Landscape (844x390), and Desktop Safari (1440x900)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { isHeicOrHeifFile, prepareImageFileForUpload } from "../src/lib/media-upload";
import { normalizeImageUrl, deduplicateMediaUrls, resolveProductThumbnail } from "../src/lib/media";

const CHROME_PATH =
  process.env.CHROME_PATH ||
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((p) => fs.existsSync(p)) ||
  "";

const ARTIFACT_DIR = process.env.ARTIFACT_DIR || path.join(os.tmpdir(), "ayc-cross-device-e2e");
const API_PORT = 4215;
const NEXT_PORT = 3215;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;

const MULTI_29_IMAGES = Array.from({ length: 29 }, (_, idx) => {
  const ratio = idx % 4 === 0 ? "4x5" : idx % 4 === 1 ? "1x1" : idx % 4 === 2 ? "16x9" : "2x5";
  return `http://127.0.0.1:${API_PORT}/fixtures/slide-${idx + 1}-${ratio}.svg`;
});

const PRODUCT_29_POLO = {
  id: 9701,
  name: "Men's Branded Knit Polo Shirts Mixed Styles",
  slug: "multi-29-polo",
  sku: "AYC-POLO-29",
  brand: "ZARA",
  brand_id: "7",
  brand_logo: "/brands/zara.svg",
  brand_data: { id: 7, name: "ZARA", slug: "zara", logo_url: "/brands/zara.svg" },
  category_name: "Polo Shirts",
  audience: "MEN",
  design_type: "ORIGINAL",
  status: "published",
  is_hidden_from_storefront: false,
  has_valid_price: true,
  moq: 50,
  stock: 1200,
  available_stock: 1200,
  full_stock_quantity: 1200,
  standard_price: 8.5,
  wholesale_price: 8.5,
  bulk_pricing_enabled: false,
  colors: ["Navy", "White", "Cream"],
  sizes: ["S", "M", "L", "XL"],
  material: "100% Combed Pique Cotton",
  material_configured: true,
  description: "29-image multi-ratio knit polo lot for WebKit and Chromium cross-device validation.",
  video_url: null,
  package_assortment_visible: true,
  shipping_door_to_door_default_usd: 2.5,
  shipping_sea_cargo_default_usd: 1.1,
  shipping_country_rates: [],
  shipping_package_profiles: [],
  image_url: MULTI_29_IMAGES[0],
  images: MULTI_29_IMAGES,
};

const RESILIENT_IMAGES = [
  `http://127.0.0.1:${API_PORT}/fixtures/slide-1-4x5.svg`,
  `http://127.0.0.1:${API_PORT}/fixtures/recoverable.svg`,
  `http://127.0.0.1:${API_PORT}/fixtures/broken-perm.svg`,
  `http://127.0.0.1:${API_PORT}/fixtures/slide-4-1x1.svg`,
];

const PRODUCT_RESILIENT = {
  ...PRODUCT_29_POLO,
  id: 9702,
  name: "Resilient Error Recovery Denim Shirt",
  slug: "resilient-gallery",
  sku: "AYC-RES-4",
  image_url: RESILIENT_IMAGES[0],
  images: RESILIENT_IMAGES,
};

const PRODUCT_SINGLE = {
  ...PRODUCT_29_POLO,
  id: 9703,
  name: "Single Image Polo Sample",
  slug: "single-image-polo",
  sku: "AYC-SINGLE-1",
  image_url: MULTI_29_IMAGES[0],
  images: [MULTI_29_IMAGES[0]],
};

function makeFixtureSvg(label: string, w: number, h: number, color = "#1f4d3b"): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect width="${w}" height="${h}" fill="#f4f6f4"/>
    <rect x="6" y="6" width="${w - 12}" height="${h - 12}" fill="none" stroke="${color}" stroke-width="10"/>
    <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="700" fill="${color}">${label}</text>
  </svg>`;
}

let recoverableAttempts = 0;

function startMockApi(): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = req.url || "/";
      const urlPath = reqUrl.split("?")[0];
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "*");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      if (urlPath === "/fixtures/broken-perm.svg") {
        res.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
        res.end("Not Found");
        return;
      }

      if (urlPath === "/fixtures/recoverable.svg") {
        recoverableAttempts += 1;
        // First request fails (main slide #2 + thumb #2 may share/race — fail when query lacks retry=)
        if (!reqUrl.includes("retry=")) {
          res.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
          res.end("Transient 404 before retry");
          return;
        }
        res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
        res.end(makeFixtureSvg("RECOVERED SLIDE 2", 400, 500, "#0b6e4f"));
        return;
      }

      if (urlPath.startsWith("/fixtures/slide-")) {
        const dims = urlPath.includes("16x9")
          ? [800, 450]
          : urlPath.includes("2x5")
            ? [240, 600]
            : urlPath.includes("1x1")
              ? [500, 500]
              : [400, 500];
        res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" });
        res.end(makeFixtureSvg(path.basename(urlPath, ".svg"), dims[0], dims[1]));
        return;
      }

      res.setHeader("Content-Type", "application/json");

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
      if (urlPath.endsWith(`/products/${PRODUCT_29_POLO.slug}`)) {
        res.end(JSON.stringify({ success: true, data: PRODUCT_29_POLO }));
        return;
      }
      if (urlPath.endsWith(`/products/${PRODUCT_RESILIENT.slug}`)) {
        res.end(JSON.stringify({ success: true, data: PRODUCT_RESILIENT }));
        return;
      }
      if (urlPath.endsWith(`/products/${PRODUCT_SINGLE.slug}`)) {
        res.end(JSON.stringify({ success: true, data: PRODUCT_SINGLE }));
        return;
      }
      if (urlPath.endsWith("/products")) {
        res.end(JSON.stringify({ success: true, data: [PRODUCT_29_POLO, PRODUCT_RESILIENT, PRODUCT_SINGLE] }));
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
              door_to_door_rate_usd: 2.5,
              sea_cargo_available: true,
              sea_cargo_rate_usd: 1.1,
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

async function waitForServer(url: string, timeoutMs = 60000): Promise<void> {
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

async function runUnitMediaChecks(): Promise<void> {
  console.log("▶ 1. Running unit checks for media normalization & HEIC/AVIF header inspection...");
  assert.equal(normalizeImageUrl("/efg27/storage/products/demo.webp"), "/storage/products/demo.webp");
  assert.equal(normalizeImageUrl("/ayc/storage/products/demo.webp"), "/storage/products/demo.webp");
  assert.equal(normalizeImageUrl("https://ayaanclothing.com/storage/products/demo.webp"), "/storage/products/demo.webp");
  assert.deepEqual(
    deduplicateMediaUrls(["/storage/products/a.webp", "https://ayaanclothing.com/storage/products/a.webp", "/storage/products/b.webp"]),
    ["/storage/products/a.webp", "/storage/products/b.webp"]
  );
  assert.equal(
    resolveProductThumbnail({ images: ["/storage/products/a.webp"] }),
    "/storage/products/a.webp"
  );

  // HEIC ISO-BMFF ftyp container (even with .jpg filename) -> true
  const heicBytes = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from("ftypheic"),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from("mif1heic"),
  ]);
  const heicAsJpg = new File([heicBytes], "iphone-capture.jpg", { type: "image/jpeg" });
  assert.equal(await isHeicOrHeifFile(heicAsJpg), true, "Must detect HEIC ISO-BMFF signature even if renamed .jpg");

  // AVIF ISO-BMFF ftyp container listing `mif1` compatible brand -> false (must NOT be misclassified as HEIC)
  const avifBytes = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x1c]),
    Buffer.from("ftypavif"),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from("avifmif1miaf"),
  ]);
  const avifFile = new File([avifBytes], "modern.avif", { type: "image/avif" });
  assert.equal(await isHeicOrHeifFile(avifFile), false, "Must NEVER misclassify AVIF with mif1 brand as HEIC");

  // Standard JPEG passes untouched through prepareImageFileForUpload
  const jpgFile = new File([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])], "ok.jpg", { type: "image/jpeg" });
  const preparedJpg = await prepareImageFileForUpload(jpgFile);
  assert.equal(preparedJpg, jpgFile);

  // 0-byte file throws clear error
  const emptyFile = new File([], "empty.jpg", { type: "image/jpeg" });
  await assert.rejects(() => prepareImageFileForUpload(emptyFile), /empty \(0 bytes\)/);
  console.log("  ✔ Unit media normalization & HEIC/AVIF header checks passed");
}

async function runAppleWebKitVerification(url: string): Promise<void> {
  const swiftCheck = spawnSync("which", ["swiftc"], { encoding: "utf-8" });
  if (swiftCheck.status !== 0) {
    console.log("  ⚠ swiftc unavailable on this host; skipping native Apple WKWebView check.");
    return;
  }

  console.log("▶ 3. Running real Apple WebKit (macOS WKWebView Safari engine) E2E check...");
  const swiftPath = path.join(os.tmpdir(), "ayc_wk_verifier.swift");
  const binPath = path.join(os.tmpdir(), "ayc_wk_verifier_bin");

  const swiftCode = `
import AppKit
import WebKit
import Foundation

struct Scenario {
  let name: String
  let width: Int
  let height: Int
  let ua: String
  let url: String
  let screenshot: String
}

class Verifier: NSObject, WKNavigationDelegate {
  let scenarios: [Scenario]
  var idx = 0
  var window: NSWindow!
  var webView: WKWebView!
  var results: [[String: Any]] = []
  var done = false
  var lastNavError: String? = nil

  init(scenarios: [Scenario]) {
    self.scenarios = scenarios
    super.init()
    let cfg = WKWebViewConfiguration()
    cfg.websiteDataStore = WKWebsiteDataStore.nonPersistent()
    self.webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 390, height: 844), configuration: cfg)
    self.webView.navigationDelegate = self
    self.window = NSWindow(
      contentRect: NSRect(x: -5000, y: -5000, width: 390, height: 844),
      styleMask: [.borderless],
      backing: .buffered,
      defer: false
    )
    self.window.contentView = self.webView
  }

  func start() {
    runNext()
  }

  func runNext() {
    if idx >= scenarios.count {
      if let data = try? JSONSerialization.data(withJSONObject: results, options: .prettyPrinted),
         let json = String(data: data, encoding: .utf8) {
        print("WKWEBVIEW_JSON_START")
        print(json)
        print("WKWEBVIEW_JSON_END")
      }
      done = true
      CFRunLoopStop(CFRunLoopGetMain())
      return
    }
    let s = scenarios[idx]
    lastNavError = nil
    let size = NSSize(width: s.width, height: s.height)
    window.setContentSize(size)
    webView.frame = NSRect(origin: .zero, size: size)
    webView.customUserAgent = s.ua
    guard let u = URL(string: s.url) else { exit(2) }
    webView.load(URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    lastNavError = "provisional: " + error.localizedDescription
    pollUntilReady(attempts: 60)
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    lastNavError = "nav: " + error.localizedDescription
    pollUntilReady(attempts: 60)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    pollUntilReady(attempts: 0)
  }

  func pollUntilReady(attempts: Int) {
    let s = scenarios[idx]
    let js = """
    (() => {
      const photo = document.querySelector('.pdp-ref .photo');
      const img = document.querySelector('.pdp-ref .photo-slide img.photo-img');
      if (!photo || !img) {
        return {
          ready: false,
          diag: {
            readyState: document.readyState,
            hasPhoto: Boolean(photo),
            hasImg: Boolean(img),
            text: (document.body?.innerText || '').slice(0, 120)
          }
        };
      }
      const pr = photo.getBoundingClientRect();
      const vp = document.querySelector('.pdp-ref .photo-carousel-viewport')?.getBoundingClientRect();
      const tr = document.querySelector('.pdp-ref .photo-carousel-track')?.getBoundingClientRect();
      const s0 = document.querySelector('.pdp-ref .photo-slide')?.getBoundingClientRect();
      const c0 = img.parentElement?.getBoundingClientRect();
      const ir = img.getBoundingClientRect();
      const hasSpinner = Boolean(document.querySelector('.pdp-ref .photo-slide:first-child .photo-slide-loading'));
      if (!img.complete || img.naturalWidth === 0 || pr.width < 100 || hasSpinner) {
        return {
          ready: false,
          diag: {
            src: img.currentSrc || img.src,
            complete: img.complete,
            naturalW: img.naturalWidth,
            photoW: pr.width,
            hasSpinner
          }
        };
      }
      return {
        ready: true,
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        photoW: Math.round(pr.width * 10) / 10,
        photoH: Math.round(pr.height * 10) / 10,
        vpW: vp ? Math.round(vp.width * 10) / 10 : -1,
        trW: tr ? Math.round(tr.width * 10) / 10 : -1,
        s0W: s0 ? Math.round(s0.width * 10) / 10 : -1,
        c0W: c0 ? Math.round(c0.width * 10) / 10 : -1,
        imgW: Math.round(ir.width * 10) / 10,
        imgH: Math.round(ir.height * 10) / 10,
        naturalW: img.naturalWidth,
        naturalH: img.naturalHeight,
        slideCount: document.querySelectorAll('.pdp-ref .photo-slide').length
      };
    })()
    """
    webView.evaluateJavaScript(js) { val, jsErr in
      let dict = val as? [String: Any]
      if let dict = dict, (dict["ready"] as? Bool) == true {
        var entry = dict
        entry["scenario"] = s.name
        let interactiveBody = """
          const sleep = ms => new Promise(r => setTimeout(r, ms));
          const r = el => { if(!el) return null; const b = el.getBoundingClientRect(); return {x:Math.round(b.x), y:Math.round(b.y), w:Math.round(b.width), h:Math.round(b.height), right:Math.round(b.right), bottom:Math.round(b.bottom)}; };
          const spinners = document.querySelectorAll('.pdp-ref .photo-slide-loading').length;
          const thumbs = document.querySelectorAll('.pdp-ref .thumbs .thumb');
          if (thumbs.length > 1) thumbs[1].click();
          await sleep(120);
          const counterAfterThumb = document.querySelector('.pdp-ref .photo-counter')?.textContent?.trim() || '';
          const mediaBtn = document.querySelectorAll('.pdp-ref .photo-media-btn')[1] || document.querySelector('.pdp-ref .photo-media-btn');
          if (mediaBtn) mediaBtn.click();
          await sleep(150);
          const dlg = Array.from(document.querySelectorAll('[role="dialog"]')).find(d => (d.getAttribute('aria-label')||'').includes('lightbox'));
          const dlgImg = dlg?.querySelector('img');
          const prev = dlg?.querySelector('[aria-label="Previous image"]');
          const next = dlg?.querySelector('[aria-label="Next image"]');
          const close = dlg?.querySelector('[aria-label="Close lightbox"]');
          const lbMetrics = {
            open: Boolean(dlg),
            bodyOverflowOpen: document.body.style.overflow,
            dlgClientW: dlg ? dlg.clientWidth : -1,
            dlgScrollW: dlg ? dlg.scrollWidth : -1,
            dlgClientH: dlg ? dlg.clientHeight : -1,
            dlgScrollH: dlg ? dlg.scrollHeight : -1,
            imgRect: r(dlgImg),
            prevRect: r(prev),
            nextRect: r(next),
            closeRect: r(close)
          };
          if (next) next.click();
          await sleep(120);
          const counterAfterLbNext = document.querySelector('.pdp-ref .photo-counter')?.textContent?.trim() || '';
          if (close) close.click();
          await sleep(120);
          const dlgClosed = !Array.from(document.querySelectorAll('[role="dialog"]')).some(d => (d.getAttribute('aria-label')||'').includes('lightbox'));
          if (thumbs[0]) thumbs[0].click();
          await sleep(80);
          return { spinners, counterAfterThumb, lbMetrics, counterAfterLbNext, dlgClosed, bodyOverflowClosed: document.body.style.overflow };
        """
        self.webView.callAsyncJavaScript(interactiveBody, arguments: [:], in: nil, in: .page) { asyncRes in
          if case .success(let interVal) = asyncRes, let interDict = interVal as? [String: Any] {
            entry["interaction"] = interDict
          }
          let snapCfg = WKSnapshotConfiguration()
          snapCfg.rect = NSRect(x: 0, y: 0, width: s.width, height: s.height)
          self.webView.takeSnapshot(with: snapCfg) { image, _ in
            if let image = image,
               let tiff = image.tiffRepresentation,
               let rep = NSBitmapImageRep(data: tiff),
               let png = rep.representation(using: .png, properties: [:]) {
              try? png.write(to: URL(fileURLWithPath: s.screenshot))
            }
            self.results.append(entry)
            self.idx += 1
            self.runNext()
          }
        }
      } else if attempts < 60 && self.lastNavError == nil {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
          self.pollUntilReady(attempts: attempts + 1)
        }
      } else {
        var entry: [String: Any] = ["scenario": s.name, "ready": false, "timeout": true]
        if let err = self.lastNavError { entry["navError"] = err }
        if let diag = dict?["diag"] { entry["diag"] = diag }
        if let jsErr = jsErr { entry["jsErr"] = jsErr.localizedDescription }
        self.results.append(entry)
        self.idx += 1
        self.runNext()
      }
    }
  }
}

let args = CommandLine.arguments
let targetUrl = args[1]
let artifactDir = args[2]
let iosUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"
let macUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15"

let app = NSApplication.shared
app.setActivationPolicy(.accessory)

let scenarios = [
  Scenario(name: "ios-se-375", width: 375, height: 812, ua: iosUA, url: targetUrl, screenshot: artifactDir + "/wk_local_ios_375.png"),
  Scenario(name: "ios-portrait-390", width: 390, height: 844, ua: iosUA, url: targetUrl, screenshot: artifactDir + "/wk_local_ios_390.png"),
  Scenario(name: "ios-promax-430", width: 430, height: 932, ua: iosUA, url: targetUrl, screenshot: artifactDir + "/wk_local_ios_430.png"),
  Scenario(name: "ios-landscape-844", width: 844, height: 390, ua: iosUA, url: targetUrl, screenshot: artifactDir + "/wk_local_ios_844.png"),
  Scenario(name: "macos-safari-1440", width: 1440, height: 900, ua: macUA, url: targetUrl, screenshot: artifactDir + "/wk_local_desktop_1440.png"),
]

let v = Verifier(scenarios: scenarios)
DispatchQueue.main.async { v.start() }
CFRunLoopRunInMode(.defaultMode, 90, false)
if !v.done {
  CFRunLoopRun()
}
`;

  fs.writeFileSync(swiftPath, swiftCode, "utf-8");
  const compile = spawnSync("swiftc", [swiftPath, "-o", binPath, "-framework", "AppKit", "-framework", "WebKit"], {
    encoding: "utf-8",
  });
  assert.equal(compile.status, 0, `Swift WKWebView compilation failed: ${compile.stderr}`);

  const execRes = await new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(binPath, [url, ARTIFACT_DIR], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Swift WKWebView runner timed out after 90s"));
    }, 90000);
    child.stdout?.on("data", (d) => { stdout += String(d); });
    child.stderr?.on("data", (d) => { stderr += String(d); });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ status: code, stdout, stderr });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  assert.equal(execRes.status, 0, `Swift WKWebView verifier failed: ${execRes.stderr || execRes.stdout}`);

  const match = /WKWEBVIEW_JSON_START\s*([\s\S]*?)\s*WKWEBVIEW_JSON_END/.exec(execRes.stdout || "");
  assert.ok(match, `Expected WKWEBVIEW_JSON output, got:\n${execRes.stdout}`);
  const parsed = JSON.parse(match[1]) as Array<Record<string, unknown>>;
  assert.equal(parsed.length, 5, "Expected 5 WebKit viewport scenario outputs");

  for (const row of parsed) {
    console.log("  WebKit:", JSON.stringify(row));
    assert.equal(row.ready, true, `WebKit scenario ${String(row.scenario)} timed out or failed to render`);
    const photoW = Number(row.photoW);
    const photoH = Number(row.photoH);
    const ratio = photoW / photoH;
    assert.ok(Math.abs(ratio - 0.8) <= 0.02, `${String(row.scenario)}: expected 4:5 photo ratio, got ${ratio.toFixed(3)}`);
    assert.equal(Number(row.overflowPx), 0, `${String(row.scenario)}: expected 0 horizontal overflow, got ${String(row.overflowPx)}`);
    // CRITICAL REGRESSION GUARD against 9889px / 15660px WebKit expansion bug:
    for (const key of ["vpW", "trW", "s0W", "c0W", "imgW"]) {
      const val = Number(row[key]);
      assert.ok(
        val > 0 && val <= photoW + 2,
        `${String(row.scenario)}: WebKit intrinsic layout feedback regression — ${key}=${val} exceeds photoW=${photoW}`
      );
    }
    assert.ok(Number(row.naturalW) > 0 && Number(row.naturalH) > 0, `${String(row.scenario)}: natural dimensions must be > 0`);

    const inter = row.interaction as Record<string, unknown> | undefined;
    assert.ok(inter, `${String(row.scenario)}: expected interactive lightbox & thumbnail checks`);
    assert.equal(Number(inter.spinners), 0, `${String(row.scenario)}: expected 0 stuck slide loading spinners, got ${String(inter.spinners)}`);
    assert.equal(inter.counterAfterThumb, "2 / 29", `${String(row.scenario)}: thumbnail click should update counter to 2 / 29`);
    assert.equal(inter.counterAfterLbNext, "3 / 29", `${String(row.scenario)}: lightbox Next click should update counter to 3 / 29`);
    assert.equal(inter.dlgClosed, true, `${String(row.scenario)}: lightbox Close click should close dialog`);

    const lb = inter.lbMetrics as Record<string, unknown>;
    assert.equal(lb.open, true, `${String(row.scenario)}: lightbox must open on click`);
    assert.equal(lb.bodyOverflowOpen, "hidden", `${String(row.scenario)}: lightbox must lock background scroll`);
    assert.ok(
      Number(lb.dlgScrollW) <= Number(lb.dlgClientW) + 1,
      `${String(row.scenario)}: lightbox horizontal overflow detected (${String(lb.dlgScrollW)} > ${String(lb.dlgClientW)})`
    );
    const viewW = Number(row.innerWidth);
    for (const btnKey of ["prevRect", "nextRect", "closeRect"]) {
      const rect = lb[btnKey] as { x: number; right: number; y: number; w: number; h: number } | null;
      assert.ok(rect && rect.w >= 32 && rect.h >= 32, `${String(row.scenario)}: missing/collapsed ${btnKey}`);
      assert.ok(rect.x >= 0 && rect.right <= viewW, `${String(row.scenario)}: ${btnKey} clipped outside viewport (${rect.x}..${rect.right} vs ${viewW})`);
    }
  }
  console.log("  ✔ Real Apple WebKit WKWebView passed all 5 viewport & interactive lightbox scenarios!");
}

async function run() {
  assert.ok(CHROME_PATH && fs.existsSync(CHROME_PATH), `Chrome missing at ${CHROME_PATH}`);
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  await runUnitMediaChecks();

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
    await waitForServer(`${BASE_URL}/products/${PRODUCT_29_POLO.slug}`, 60000);

    console.log("▶ 2. Running Headless Chrome multi-viewport, /_next/image SVG, & error recovery E2E...");
    // 2A. Verify /_next/image handles SVGs without 400 Bad Request
    const svgOptRes = await fetch(`${BASE_URL}/_next/image?url=%2Fbrands%2Faramex.svg&w=256&q=75`);
    assert.equal(svgOptRes.status, 200, `Expected /_next/image SVG optimization to return 200, got ${svgOptRes.status}`);

    browser = await puppeteer.launch({
      headless: true,
      executablePath: CHROME_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const page: Page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e instanceof Error ? e.message : String(e)));

    // 2B. Verify 29-image multi-ratio gallery across all 7 viewports in Chrome
    await page.goto(`${BASE_URL}/products/${PRODUCT_29_POLO.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .photo-slide img.photo-img", { timeout: 30000 });

    for (const vp of [1600, 1440, 1280, 1024, 850, 480, 375]) {
      await page.setViewport({ width: vp, height: 900, hasTouch: vp <= 480, isMobile: vp <= 480 });
      await new Promise((r) => setTimeout(r, 200));
      const m = await page.evaluate(() => {
        const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
        const img = document.querySelector(".pdp-ref .photo-slide img.photo-img") as HTMLImageElement;
        const pr = photo.getBoundingClientRect();
        const ir = img.getBoundingClientRect();
        return {
          overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
          photoW: Math.round(pr.width * 10) / 10,
          photoH: Math.round(pr.height * 10) / 10,
          photoBg: getComputedStyle(photo).backgroundColor,
          imgW: Math.round(ir.width * 10) / 10,
          naturalW: img.naturalWidth,
        };
      });
      assert.equal(m.overflowPx, 0, `Chrome horizontal overflow at ${vp}px`);
      assert.ok(Math.abs(m.photoW / m.photoH - 0.8) <= 0.015, `Chrome ${vp}px ratio mismatch`);
      assert.equal(m.photoBg, "rgba(0, 0, 0, 0)");
      assert.ok(m.naturalW > 0 && m.imgW <= m.photoW + 2, `Chrome ${vp}px img width check failed`);
    }

    // 2C. Error isolation & retry recovery (resilient-gallery)
    await page.setViewport({ width: 1440, height: 900, hasTouch: false, isMobile: false });
    await page.goto(`${BASE_URL}/products/${PRODUCT_RESILIENT.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .photo-counter", { timeout: 25000 });
    assert.equal(await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()), "1 / 4");

    // Advance to Slide 2 (recoverable 404 on first fetch):
    await page.click('.pdp-ref button[aria-label="Next photo"]');
    await page.waitForSelector(".pdp-ref .photo-slide-error .photo-slide-retry-btn", { timeout: 10000 });
    assert.equal(
      await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()),
      "2 / 4",
      "Counter & slide index must NEVER shift when a single image fails!"
    );
    // Thumbnails 1 and 4 must stay healthy while thumb 3 shows isolated fallback
    const thumb3Fallback = await page.evaluate(() => {
      const thumbs = Array.from(document.querySelectorAll(".pdp-ref .thumbs .thumb"));
      return {
        count: thumbs.length,
        hasPermFallback: Boolean(thumbs[2]?.querySelector(".thumb-fallback")),
        firstHasImg: Boolean(thumbs[0]?.querySelector("img")),
      };
    });
    assert.equal(thumb3Fallback.count, 4, "Failing thumbnail must never be removed from strip");
    assert.equal(thumb3Fallback.hasPermFallback, true, "Broken thumb #3 must render .thumb-fallback");
    assert.equal(thumb3Fallback.firstHasImg, true, "Healthy thumb #1 must remain visible");

    // Retry Slide 2 -> server succeeds on retry=1 -> image recovers cleanly
    await page.click(".pdp-ref .photo-slide-error .photo-slide-retry-btn");
    await page.waitForFunction(
      () => {
        const slides = document.querySelectorAll(".pdp-ref .photo-slide");
        const s2Img = slides[1]?.querySelector("img.photo-img") as HTMLImageElement | null;
        return Boolean(s2Img && s2Img.complete && s2Img.naturalWidth > 0);
      },
      { timeout: 10000 }
    );
    assert.equal(await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()), "2 / 4");

    // 2D. Mobile touch swipe + single-image product verification at iPhone viewports
    await page.setViewport({ width: 375, height: 812, hasTouch: true, isMobile: true });
    await page.goto(`${BASE_URL}/products/${PRODUCT_29_POLO.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .photo-counter", { timeout: 25000 });
    const vpBox = await page.$eval(".pdp-ref .photo-carousel-viewport", (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width * 0.78, y: r.top + r.height * 0.5, endX: r.left + r.width * 0.18 };
    });
    await page.touchscreen.touchStart(vpBox.x, vpBox.y);
    await page.touchscreen.touchMove(vpBox.x - 45, vpBox.y);
    await page.touchscreen.touchMove(vpBox.endX, vpBox.y);
    await page.touchscreen.touchEnd();
    await new Promise((r) => setTimeout(r, 350));
    assert.equal(
      await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()),
      "2 / 29",
      "iPhone horizontal swipe gesture must advance slide to 2 / 29"
    );

    // Verify single-image product opens & closes lightbox cleanly at 430x932
    await page.setViewport({ width: 430, height: 932, hasTouch: true, isMobile: true });
    await page.goto(`${BASE_URL}/products/${PRODUCT_SINGLE.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .photo-media-btn", { timeout: 25000 });
    await page.click(".pdp-ref .photo-media-btn");
    await page.waitForSelector('[role="dialog"][aria-label*="lightbox"]', { timeout: 5000 });
    await page.click('[role="dialog"][aria-label*="lightbox"] button[aria-label="Close lightbox"]');
    await page.waitForFunction(
      () => !document.querySelector('[role="dialog"][aria-label*="lightbox"]'),
      { timeout: 5000 }
    );
    console.log("  ✔ Chrome 7-viewport parity, /_next/image SVG, error isolation, mobile touch swipe, & single-image lightbox passed!");

    // 3. Real Apple WebKit verification (WKWebView)
    await runAppleWebKitVerification(`${BASE_URL}/products/${PRODUCT_29_POLO.slug}`);

    assert.deepEqual(pageErrors, [], `Expected zero page errors, got ${JSON.stringify(pageErrors)}`);
    console.log("\nPASS: Cross-Device Product Image Compatibility E2E Suite PASSED!");
  } finally {
    if (browser) await browser.close();
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("CROSS-DEVICE IMAGE E2E FAILED:", err);
  process.exit(1);
});
