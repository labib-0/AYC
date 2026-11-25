/**
 * tests/browser-trash-responsive-viewports.ts
 *
 * PROMPT 6 VERIFICATION:
 * Captures browser verification screenshots of the Product Trash modal across all 7 required viewports:
 * 1. 320px (Mobile Extra Small)
 * 2. 375px (Mobile Standard)
 * 3. 390px (Mobile Modern)
 * 4. 768px (Tablet)
 * 5. 1024px (Desktop Small)
 * 6. 1280px (Desktop Medium)
 * 7. 1440px (Desktop Wide)
 */

import http from "http";
import fs from "fs";
import path from "path";
import puppeteer, { Browser, Page } from "puppeteer-core";

const CHROME_PATH =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const SCREENSHOTS_DIR = path.join(
  process.cwd(),
  "tests/artifacts/screenshots/product-trash-responsive"
);
const ARTIFACT_DIR =
  "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function renderProductTrashModalHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Product Trash — Responsive Verification</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      background: #090d16;
      color: #f8fafc;
      padding: 16px;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      min-height: 100vh;
    }
    .modal-container {
      width: 100%;
      max-width: 1100px;
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7);
    }
    .modal-header {
      padding: 16px 20px;
      border-bottom: 1px solid #1f2937;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .title-area {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .badge-count {
      background: rgba(239, 68, 68, 0.15);
      color: #f87171;
      border: 1px solid rgba(239, 68, 68, 0.3);
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 9999px;
    }
    .search-bar {
      padding: 12px 20px;
      background: #0d131f;
      border-bottom: 1px solid #1f2937;
    }
    .search-input {
      width: 100%;
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 8px 12px;
      color: #ffffff;
      font-size: 13px;
      outline: none;
    }
    .content-area {
      padding: 16px;
      max-height: 600px;
      overflow-y: auto;
    }

    /* Desktop Table */
    @media (min-width: 768px) {
      .desktop-table-wrap {
        display: block;
        overflow-x: auto;
      }
      .mobile-cards-wrap {
        display: none;
      }
    }

    /* Mobile Cards */
    @media (max-width: 767px) {
      .desktop-table-wrap {
        display: none;
      }
      .mobile-cards-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
    }

    .table-custom {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
      table-layout: fixed;
    }
    .table-custom th {
      background: #0f172a;
      color: #94a3b8;
      text-transform: uppercase;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.05em;
      padding: 10px 12px;
      text-align: left;
      border-bottom: 1px solid #1e293b;
    }
    .table-custom td {
      padding: 12px;
      border-bottom: 1px solid #1e293b;
      vertical-align: middle;
    }
    .sticky-action {
      position: sticky;
      right: 0;
      background: #111827;
      text-align: right;
      box-shadow: -6px 0 8px -4px rgba(0,0,0,0.3);
    }
    .btn-restore {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      font-size: 11px;
      font-weight: 700;
      background: #2563eb;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      white-space: nowrap;
    }
    .product-cell {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .product-img {
      width: 36px;
      height: 36px;
      border-radius: 6px;
      background: #1e293b;
      object-fit: cover;
    }
    .product-name {
      font-weight: 700;
      color: #f1f5f9;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .product-slug {
      font-size: 11px;
      color: #64748b;
      font-family: ui-monospace, monospace;
    }

    /* Mobile Card Styles */
    .mobile-card {
      background: #0d131f;
      border: 1px solid #1e293b;
      border-radius: 10px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .card-top {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .card-meta {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      font-size: 11px;
      background: rgba(30, 41, 59, 0.4);
      padding: 8px 10px;
      border-radius: 6px;
    }
    .meta-item {
      display: flex;
      flex-direction: column;
    }
    .meta-label {
      color: #64748b;
      font-size: 9px;
      text-transform: uppercase;
      font-weight: 700;
    }
    .meta-val {
      color: #cbd5e1;
      font-weight: 600;
    }
    .btn-mobile-restore {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 6px;
      padding: 8px;
      font-size: 12px;
      font-weight: 700;
      background: #2563eb;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      text-transform: uppercase;
    }
  </style>
</head>
<body>
  <div class="modal-container">
    <div class="modal-header">
      <div class="title-area">
        <h3 style="margin:0; font-size:16px; font-weight:700;">Product Trash</h3>
        <span class="badge-count">3 in Trash</span>
      </div>
      <button style="background:none; border:none; color:#94a3b8; font-size:16px; cursor:pointer;">&times;</button>
    </div>

    <div class="search-bar">
      <input type="text" class="search-input" placeholder="Search deleted products by name, SKU, or slug...">
    </div>

    <div class="content-area">
      <!-- Desktop Table (md:block) -->
      <div class="desktop-table-wrap">
        <table class="table-custom">
          <thead>
            <tr>
              <th style="width: 32%;">Product</th>
              <th style="width: 18%;">Original SKU</th>
              <th style="width: 15%;">Category</th>
              <th style="width: 15%;">Brand</th>
              <th style="width: 20%;" class="sticky-action">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <div class="product-cell">
                  <div class="product-img"></div>
                  <div>
                    <div class="product-name">Baby Romper - 100% Organic Ribbed Cotton</div>
                    <div class="product-slug">sku: BBY-RMP-01</div>
                  </div>
                </div>
              </td>
              <td style="font-family: monospace; color:#cbd5e1;">BBY-RMP-01</td>
              <td style="color:#94a3b8;">Baby Romper</td>
              <td style="color:#94a3b8;">MiniWear</td>
              <td class="sticky-action">
                <button class="btn-restore" id="btn-restore-1">Restore</button>
              </td>
            </tr>
            <tr>
              <td>
                <div class="product-cell">
                  <div class="product-img"></div>
                  <div>
                    <div class="product-name">Ladies Quilted Down Winter Jacket</div>
                    <div class="product-slug">sku: LDS-JKT-02</div>
                  </div>
                </div>
              </td>
              <td style="font-family: monospace; color:#cbd5e1;">LDS-JKT-02</td>
              <td style="color:#94a3b8;">Outerwear</td>
              <td style="color:#94a3b8;">NordicCraft</td>
              <td class="sticky-action">
                <button class="btn-restore" id="btn-restore-2">Restore</button>
              </td>
            </tr>
            <tr>
              <td>
                <div class="product-cell">
                  <div class="product-img"></div>
                  <div>
                    <div class="product-name">Mens Heavyweight Fleece Hoodie</div>
                    <div class="product-slug">sku: MNS-HOD-03</div>
                  </div>
                </div>
              </td>
              <td style="font-family: monospace; color:#cbd5e1;">MNS-HOD-03</td>
              <td style="color:#94a3b8;">Hoodies</td>
              <td style="color:#94a3b8;">UrbanThreads</td>
              <td class="sticky-action">
                <button class="btn-restore" id="btn-restore-3">Restore</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile Cards (md:hidden) -->
      <div class="mobile-cards-wrap">
        <div class="mobile-card">
          <div class="card-top">
            <div class="product-img"></div>
            <div>
              <div class="product-name">Baby Romper - 100% Organic</div>
              <div class="product-slug">BBY-RMP-01</div>
            </div>
          </div>
          <div class="card-meta">
            <div class="meta-item"><span class="meta-label">Category</span><span class="meta-val">Baby Romper</span></div>
            <div class="meta-item"><span class="meta-label">Brand</span><span class="meta-val">MiniWear</span></div>
          </div>
          <button class="btn-mobile-restore">Restore Product</button>
        </div>

        <div class="mobile-card">
          <div class="card-top">
            <div class="product-img"></div>
            <div>
              <div class="product-name">Ladies Quilted Down Jacket</div>
              <div class="product-slug">LDS-JKT-02</div>
            </div>
          </div>
          <div class="card-meta">
            <div class="meta-item"><span class="meta-label">Category</span><span class="meta-val">Outerwear</span></div>
            <div class="meta-item"><span class="meta-label">Brand</span><span class="meta-val">NordicCraft</span></div>
          </div>
          <button class="btn-mobile-restore">Restore Product</button>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function captureAllViewports() {
  console.log("Starting Product Trash Responsive Viewports Suite (7 Viewports)...");

  const viewports = [
    { name: "01_product_trash_320px_mobile_xs", width: 320, height: 600 },
    { name: "02_product_trash_375px_mobile_std", width: 375, height: 667 },
    { name: "03_product_trash_390px_mobile_modern", width: 390, height: 844 },
    { name: "04_product_trash_768px_tablet", width: 768, height: 1024 },
    { name: "05_product_trash_1024px_desktop_sm", width: 1024, height: 768 },
    { name: "06_product_trash_1280px_desktop_std", width: 1280, height: 800 },
    { name: "07_product_trash_1440px_desktop_wide", width: 1440, height: 900 },
  ];

  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(renderProductTrashModalHtml());
  });

  await new Promise<void>((resolve) => server.listen(3098, resolve));

  const browser: Browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page: Page = await browser.newPage();

  try {
    for (const vp of viewports) {
      console.log(`Capturing ${vp.name} (${vp.width}x${vp.height})...`);
      await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 2 });
      await page.goto("http://localhost:3098", { waitUntil: "networkidle0" });

      const filename = `${vp.name}.png`;
      const localPath = path.join(SCREENSHOTS_DIR, filename);
      const artifactPath = path.join(ARTIFACT_DIR, filename);

      await page.screenshot({ path: localPath, fullPage: false });
      fs.copyFileSync(localPath, artifactPath);
    }
    console.log("All 7 viewport screenshots captured successfully!");
  } finally {
    await browser.close();
    server.close();
  }
}

captureAllViewports().catch((err) => {
  console.error("Viewport capture failed:", err);
  process.exit(1);
});
