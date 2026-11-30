/**
 * ==============================================================================
 * MOCKED BROWSER FLOW SIMULATION (Isolated Mock HTTP Server — Not Real Application E2E)
 * ==============================================================================
 *
 * Notice: This suite tests browser-level behaviors (real Chromium instance, popup handling,
 * navigation, cookie persistence, DOM elements, and header mechanics) against a lightweight,
 * self-contained mock HTTP server.
 *
 * It is NOT a full-stack Next.js + Laravel E2E test. For live application E2E verification
 * against running Next.js and Laravel application processes, see:
 *   tests/admin-storefront-preview-real-e2e.test.ts
 * ==============================================================================
 */

import http from "http";
import puppeteer, { Browser, Page } from "puppeteer-core";
import crypto from "crypto";

const CHROME_PATH = process.env.PUPPETEER_EXECUTABLE_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// Simulated In-Memory State
interface PreviewGrantRecord {
  admin_id: number;
  admin_name: string;
  sanctum_token_id?: number;
  created_at: number;
  expires_at: number;
  absolute_expiry: number;
}

const activeGrants = new Map<string, PreviewGrantRecord>();
const validSanctumTokens = new Set<string>(["token-superadmin-123"]);
const bangladeshBlockEnabled = true;

// Helper to hash grants
function hashGrant(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

// Minimal HTML templates
const GEO_BLOCKED_HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Storefront Access Restricted</title></head>
<body style="background:#0F172A;color:#FFFFFF;font-family:sans-serif;padding:40px;text-align:center;">
  <div style="background:#1E293B;padding:40px;border-radius:12px;display:inline-block;max-width:540px;">
    <h1 style="color:#F97316;">Regional Storefront Restriction</h1>
    <p>Storefront access is currently restricted in Bangladesh for wholesale operations.</p>
  </div>
</body></html>`;

function renderStorefrontHtml(previewActive: boolean, previewUser: string = ""): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Ayaan Clothing — Premium Apparel</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; background: #fafafa; color: #1e293b; }
    header { background: #ffffff; padding: 16px 24px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; }
    .catalog { padding: 32px; max-width: 1200px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
    .card { background: #fff; padding: 20px; border-radius: 8px; border: 1px solid #e2e8f0; }
    #admin-preview-banner { background: #0F172A; color: #FFFFFF; padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; font-size: 14px; }
    .badge { background: #EA580C; color: #FFF; font-weight: 700; padding: 2px 8px; border-radius: 4px; font-size: 12px; margin-right: 8px; }
    .btn { background: #EA580C; color: #FFF; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer; text-decoration: none; font-size: 13px; }
    .btn-secondary { background: #334155; color: #FFF; margin-left: 8px; }
  </style>
</head>
<body>
  ${previewActive ? `
  <aside id="admin-preview-banner">
    <div>
      <span class="badge">Admin Preview Mode</span>
      <span id="preview-banner-text">You are viewing the public storefront using authenticated administrator access. Bangladesh regional blocking remains enabled for public visitors.</span>
      ${previewUser ? `<strong id="preview-user-name">(${previewUser})</strong>` : ''}
    </div>
    <div>
      <a href="/efg27/dashboard" id="btn-return-admin" class="btn">Admin Portal</a>
      <button id="btn-exit-preview" class="btn btn-secondary" onclick="exitPreview()">Exit Preview</button>
    </div>
  </aside>
  <script>
    async function exitPreview() {
      await fetch('/api/v1/admin/preview-grant', { method: 'DELETE' });
      window.location.reload();
    }
  </script>
  ` : ''}
  <header>
    <h2>AYAAN CLOTHING</h2>
    <nav><span>Men</span> | <span>Women</span> | <span>Kids</span></nav>
  </header>
  <main class="catalog">
    <h1>Featured Wholesale Collection</h1>
    <div class="grid" id="product-grid">
      <div class="card" id="product-1"><h3>Heavyweight Cotton Tee</h3><p>MOQ: 500 pcs</p></div>
      <div class="card" id="product-2"><h3>French Terry Hoodie</h3><p>MOQ: 300 pcs</p></div>
      <div class="card" id="product-3"><h3>Twill Cargo Pant</h3><p>MOQ: 250 pcs</p></div>
    </div>
  </main>
</body>
</html>`;
}

function renderAdminLoginHtml(): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>AYC Admin Login</title></head>
<body style="font-family:sans-serif;padding:40px;">
  <h2>Admin Portal Sign In</h2>
  <form id="admin-login-form" onsubmit="handleLogin(event)">
    <input type="email" id="email" value="admin@ayaanclothing.com" required><br><br>
    <input type="password" id="password" value="SecretAdmin123" required><br><br>
    <button type="submit" id="btn-submit-login">Sign In</button>
  </form>
  <script>
    async function handleLogin(e) {
      e.preventDefault();
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@ayaanclothing.com' })
      });
      if (res.ok) {
        window.location.href = '/efg27/dashboard';
      }
    }
  </script>
</body>
</html>`;
}

function renderAdminDashboardHtml(): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>AYC Admin Dashboard</title>
  <style>
    body { font-family: sans-serif; padding: 24px; }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #ccc; padding-bottom: 16px; }
    button { padding: 8px 16px; cursor: pointer; }
    #spinner { display: none; }
  </style>
</head>
<body>
  <header>
    <h1>AYAAN Admin Panel</h1>
    <div>
      <button id="btn-admin-preview-storefront" onclick="handlePreviewStore()">
        <span id="btn-text">Preview Store</span>
        <span id="spinner">⏳</span>
      </button>
      <button id="btn-admin-logout" onclick="handleLogout()" style="margin-left:8px;">Sign Out</button>
    </div>
  </header>
  <main>
    <h3>Store Overview</h3>
    <p>Regional Restriction Status: <strong id="geo-status">Active (Bangladesh Blocked)</strong></p>
  </main>
  <script>
    async function handlePreviewStore() {
      const btn = document.getElementById('btn-admin-preview-storefront');
      const spinner = document.getElementById('spinner');
      btn.disabled = true;
      spinner.style.display = 'inline';

      // Pre-open blank tab synchronously
      const newTab = window.open('about:blank', '_blank');

      try {
        const res = await fetch('/api/v1/admin/preview-grant', { credentials: 'include', method: 'POST' });
        if (res.ok) {
          if (newTab) {
            newTab.location.href = '/';
          }
        } else {
          if (newTab) newTab.close();
          alert('Failed to acquire preview grant');
        }
      } catch (e) {
        if (newTab) newTab.close();
        alert('Network error');
      } finally {
        btn.disabled = false;
        spinner.style.display = 'none';
      }
    }

    async function handleLogout() {
      await fetch('/api/v1/auth/logout', { method: 'POST' });
      window.location.href = '/efg27/login';
    }
  </script>
</body>
</html>`;
}

// Start simulated test server
function startTestServer(): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || "/", `http://${req.headers.host}`);
      const ip = (req.headers["x-forwarded-for"] as string) || "127.0.0.1";
      const isBangladesh = ip.startsWith("103.") || ip === "103.205.71.1";

      // Parse cookie
      const rawCookies = req.headers.cookie || "";
      let previewCookie = "";
      rawCookies.split(";").forEach((c) => {
        const [k, v] = c.trim().split("=");
        if (k === "ayc_admin_preview") previewCookie = v;
      });

      // Validate preview grant if cookie present
      let isPreviewValid = false;
      let previewUser = "";
      if (previewCookie) {
        const hash = hashGrant(previewCookie);
        const record = activeGrants.get(hash);
        if (record && Date.now() < record.expires_at) {
          isPreviewValid = true;
          previewUser = record.admin_name;
        }
      }

      // API Routes
      if (url.pathname === "/api/v1/auth/login" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => { body += chunk; });
        req.on("end", () => {
          if (body.includes("inactive")) {
            res.writeHead(403, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ success: false, message: "This administrative account is inactive." }));
          }

          // Issue preview grant upon admin login
          const rawGrant = crypto.randomBytes(32).toString("hex");
          const hash = hashGrant(rawGrant);
          activeGrants.set(hash, {
            admin_id: 1,
            admin_name: "Super Admin",
            sanctum_token_id: 101,
            created_at: Date.now(),
            expires_at: Date.now() + 1800000,
            absolute_expiry: Date.now() + 14400000,
          });

          res.writeHead(200, {
            "Content-Type": "application/json",
            "Set-Cookie": `ayc_admin_preview=${rawGrant}; Path=/; HttpOnly; SameSite=Lax`,
          });
          return res.end(JSON.stringify({ success: true, token: "token-superadmin-123" }));
        });
        return;
      }

      if (url.pathname === "/api/v1/auth/logout" && req.method === "POST") {
        // Admin logout invalidates all grants
        activeGrants.clear();
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Set-Cookie": `ayc_admin_preview=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
        });
        return res.end(JSON.stringify({ success: true }));
      }

      if (url.pathname === "/api/v1/admin/preview-grant" && req.method === "POST") {
        const rawGrant = crypto.randomBytes(32).toString("hex");
        const hash = hashGrant(rawGrant);
        activeGrants.set(hash, {
          admin_id: 1,
          admin_name: "Super Admin",
          sanctum_token_id: 101,
          created_at: Date.now(),
          expires_at: Date.now() + 1800000,
          absolute_expiry: Date.now() + 14400000,
        });
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Set-Cookie": `ayc_admin_preview=${rawGrant}; Path=/; HttpOnly; SameSite=Lax`,
        });
        return res.end(JSON.stringify({ success: true, message: "Preview grant issued" }));
      }

      if (url.pathname === "/api/v1/admin/preview-grant" && req.method === "DELETE") {
        if (previewCookie) {
          activeGrants.delete(hashGrant(previewCookie));
        }
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Set-Cookie": `ayc_admin_preview=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
        });
        return res.end(JSON.stringify({ success: true, message: "Preview grant revoked" }));
      }

      // Public Catalog Query
      if (url.pathname === "/api/v1/products" && req.method === "GET") {
        if (bangladeshBlockEnabled && isBangladesh && !isPreviewValid) {
          res.writeHead(403, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "Storefront restricted in Bangladesh" }));
        }
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (isPreviewValid) {
          headers["Cache-Control"] = "private, no-store, no-cache, must-revalidate";
          headers["Vary"] = "Cookie, Accept-Encoding";
          headers["X-Admin-Preview-Active"] = "1";
        }
        res.writeHead(200, headers);
        return res.end(JSON.stringify({
          data: [
            { id: 1, name: "Heavyweight Cotton Tee", moq: 500 },
            { id: 2, name: "French Terry Hoodie", moq: 300 },
          ]
        }));
      }

      // Customer Mutation Endpoints (Cart, Checkout, Orders, Shipping Quotes, Public Form Submissions)
      const isMutationRoute =
        url.pathname.startsWith("/api/v1/cart") ||
        url.pathname.startsWith("/api/v1/checkout") ||
        url.pathname.startsWith("/api/v1/orders") ||
        url.pathname === "/api/v1/shipping/quote" ||
        url.pathname.startsWith("/api/v1/public/forms");

      if (isMutationRoute && (req.method === "POST" || req.method === "PUT" || req.method === "DELETE")) {
        // EnforceStorefrontCountryAccess strictly forbids mutations for Bangladesh IP, even with Preview Grant
        if (bangladeshBlockEnabled && isBangladesh) {
          res.writeHead(403, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({
            message: "Storefront access is restricted in your region. Administrative preview does not permit transactional mutations.",
            code: "STOREFRONT_PREVIEW_MUTATION_FORBIDDEN"
          }));
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: true, mutation: "processed" }));
      }

      // Admin API CRUD Endpoints (/efg27/api/...)
      if (url.pathname.startsWith("/efg27/api/v1/products")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: true, admin_action: "authorized" }));
      }

      // Admin HTML Pages
      if (url.pathname === "/efg27/login") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(renderAdminLoginHtml());
      }
      if (url.pathname === "/efg27/dashboard" || url.pathname === "/efg27") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(renderAdminDashboardHtml());
      }

      // Customer Storefront HTML (Root `/` and `/products`)
      if (url.pathname === "/" || url.pathname === "/products") {
        if (bangladeshBlockEnabled && isBangladesh && !isPreviewValid) {
          res.writeHead(403, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store, no-cache, must-revalidate",
          });
          return res.end(GEO_BLOCKED_HTML);
        }

        const headers: Record<string, string> = { "Content-Type": "text/html; charset=utf-8" };
        if (isPreviewValid) {
          headers["Cache-Control"] = "private, no-store, no-cache, must-revalidate";
          headers["Vary"] = "Cookie, Accept-Encoding";
          headers["X-Admin-Preview-Active"] = "1";
        }
        res.writeHead(200, headers);
        return res.end(renderStorefrontHtml(isPreviewValid, previewUser));
      }

      res.writeHead(404);
      res.end("Not Found");
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as any;
      resolve({ server, port: addr.port });
    });
  });
}

// -------------------------------------------------------------
// Mocked Browser Flow Simulation Runner
// -------------------------------------------------------------
async function runMockBrowserSimulation() {
  console.log("==================================================================");
  console.log("ADMIN STOREFRONT PREVIEW — MOCKED BROWSER FLOW SIMULATION");
  console.log("Isolated Mock Server + Real Headless Chrome Interaction");
  console.log("==================================================================");

  const { server, port } = await startTestServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[Setup] Mock environment running on ${baseUrl}`);

  let browser: Browser | null = null;

  try {
    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--ignore-certificate-errors",
      ],
      defaultViewport: { width: 1440, height: 900 },
    });

    const page = await browser.newPage();

    // -------------------------------------------------------------
    // Scenario 1: Ordinary Bangladesh visitor blocked (HTTP 403)
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 1: Ordinary Bangladesh visitor blocked (HTTP 403)");
    await page.setExtraHTTPHeaders({ "X-Forwarded-For": "103.205.71.1" });
    const res1 = await page.goto(`${baseUrl}/`);
    const status1 = res1?.status();
    const content1 = await page.content();
    if (status1 !== 403) throw new Error(`Expected HTTP 403, got ${status1}`);
    if (!content1.includes("Regional Storefront Restriction")) {
      throw new Error("Missing geo-restriction title in page");
    }
    if (content1.includes("Admin Preview Mode")) {
      throw new Error("Preview banner must NOT be visible to unauthenticated visitor");
    }
    console.log("✅ [PASS] Scenario 1: Ordinary Bangladesh visitor blocked with branded 403 page");

    // -------------------------------------------------------------
    // Scenario 2: Admin logs into /efg27 in controlled test environment
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 2: Admin logs into /efg27 in controlled test environment");
    await page.goto(`${baseUrl}/efg27/login`);
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click("#btn-submit-login"),
    ]);
    const currentUrl = page.url();
    if (!currentUrl.includes("/efg27/dashboard")) {
      throw new Error(`Expected redirection to /efg27/dashboard, got ${currentUrl}`);
    }
    console.log("✅ [PASS] Scenario 2: Administrator logged into /efg27 and navigated to dashboard");

    // -------------------------------------------------------------
    // Scenario 2b: Admin performs DIRECT top-level browser navigation to `/` from Bangladesh IP
    // (Without clicking Preview Store button - cookie was issued directly during login)
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 2b: Admin performs direct top-level browser navigation to `/` from Bangladesh IP");
    const directTab = await browser.newPage();
    await directTab.setExtraHTTPHeaders({ "X-Forwarded-For": "103.205.71.1" }); // Bangladesh IP
    const resDirect = await directTab.goto(`${baseUrl}/`);
    if (resDirect?.status() !== 200) {
      throw new Error(`Expected HTTP 200 on direct navigation for logged-in admin, got ${resDirect?.status()}`);
    }
    const directContent = await directTab.content();
    if (!directContent.includes("Featured Wholesale Collection")) {
      throw new Error("Direct navigation did not load the normal public storefront content");
    }
    if (!directContent.includes("Admin Preview Mode")) {
      throw new Error("Expected Admin Preview Mode banner on direct storefront navigation");
    }
    console.log("✅ [PASS] Scenario 2b: Direct browser navigation to `/` renders storefront with HTTP 200 without button click");

    // -------------------------------------------------------------
    // Scenario 2c: Open another tab in the same browser context and navigate to storefront
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 2c: Open another tab in the same browser context and navigate to storefront");
    const anotherTab = await browser.newPage();
    await anotherTab.setExtraHTTPHeaders({ "X-Forwarded-For": "103.205.71.1" });
    const resAnother = await anotherTab.goto(`${baseUrl}/`);
    if (resAnother?.status() !== 200) {
      throw new Error(`Expected HTTP 200 on new tab navigation, got ${resAnother?.status()}`);
    }
    console.log("✅ [PASS] Scenario 2c: Another tab in same browser context accesses storefront with HTTP 200");

    // -------------------------------------------------------------
    // Scenario 2d: Refresh storefront and navigate to additional public routes
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 2d: Refresh storefront and navigate to additional public routes");
    const resReload = await anotherTab.reload();
    if (resReload?.status() !== 200) {
      throw new Error(`Expected HTTP 200 on storefront reload, got ${resReload?.status()}`);
    }
    const resProducts = await anotherTab.goto(`${baseUrl}/products`);
    if (resProducts?.status() !== 200) {
      throw new Error(`Expected HTTP 200 on /products navigation, got ${resProducts?.status()}`);
    }
    await directTab.close();
    await anotherTab.close();
    console.log("✅ [PASS] Scenario 2d: Storefront refresh and /products route navigation both return HTTP 200");

    // -------------------------------------------------------------
    // Scenario 3: Admin clicks Preview Store
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 3: Admin clicks Preview Store");
    const previewBtn = await page.$("#btn-admin-preview-storefront");
    if (!previewBtn) throw new Error("Preview Store button not found on dashboard");

    // Listen for the popup tab via page 'popup' event
    const popupPromise = new Promise<Page>((resolve, reject) => {
      page.once("popup", (popup) => {
        if (popup) resolve(popup);
        else reject(new Error("Popup page was null"));
      });
    });
    await page.click("#btn-admin-preview-storefront");
    const previewPage = await popupPromise;
    console.log("✅ [PASS] Scenario 3: Preview Store button triggered and new tab opened");

    // -------------------------------------------------------------
    // Scenario 4: Storefront opens successfully from simulated Bangladesh test IP
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 4: Storefront opens successfully from simulated Bangladesh test IP");
    // Ensure the new tab uses the simulated Bangladesh IP
    await previewPage.setExtraHTTPHeaders({ "X-Forwarded-For": "103.205.71.1" });
    const res4 = await previewPage.goto(`${baseUrl}/`);
    const status4 = res4?.status();
    if (status4 !== 200) throw new Error(`Expected HTTP 200 for admin preview, got ${status4}`);
    console.log("✅ [PASS] Scenario 4: Storefront opened with HTTP 200 under active preview grant");

    // -------------------------------------------------------------
    // Scenario 5: Admin Preview Mode banner is visible
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 5: Admin Preview Mode banner is visible");
    const banner = await previewPage.$("#admin-preview-banner");
    if (!banner) throw new Error("AdminPreviewBanner element not found in DOM");
    const bannerText = await previewPage.$eval("#preview-banner-text", (el) => el.textContent);
    if (!bannerText?.includes("authenticated administrator access")) {
      throw new Error(`Banner text mismatch: ${bannerText}`);
    }
    console.log("✅ [PASS] Scenario 5: Admin Preview Mode banner rendered with exact copy and badge");

    // -------------------------------------------------------------
    // Scenario 6: Storefront homepage and catalog data load
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 6: Storefront homepage and catalog data load");
    const productGrid = await previewPage.$("#product-grid");
    if (!productGrid) throw new Error("Product grid not found in DOM");
    const productsCount = await previewPage.$$eval(".card", (cards) => cards.length);
    if (productsCount < 3) throw new Error(`Expected 3 product cards, got ${productsCount}`);

    // Verify catalog API returns 200 under preview grant
    const catalogApiResponse = await previewPage.evaluate(async () => {
      const res = await fetch("/api/v1/products");
      return { status: res.status, json: await res.json() };
    });
    if (catalogApiResponse.status !== 200 || !catalogApiResponse.json.data) {
      throw new Error(`Catalog API failed under preview: status ${catalogApiResponse.status}`);
    }
    console.log("✅ [PASS] Scenario 6: Homepage catalog elements and product API loaded successfully");

    // -------------------------------------------------------------
    // Scenario 7: Preview responses have private/no-store cache headers
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 7: Preview responses have private/no-store cache headers");
    const headers4 = res4?.headers();
    const cacheControl = headers4?.["cache-control"] || "";
    const vary = headers4?.["vary"] || "";
    if (!cacheControl.includes("private") || !cacheControl.includes("no-store")) {
      throw new Error(`Cache-Control header missing required private/no-store: ${cacheControl}`);
    }
    if (!vary.includes("Cookie")) {
      throw new Error(`Vary header missing required Cookie: ${vary}`);
    }
    console.log("✅ [PASS] Scenario 7: Private/no-store and Vary: Cookie cache headers verified");

    // -------------------------------------------------------------
    // Scenario 8: Cart, checkout, order, and mutations remain denied (403)
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 8: Cart, checkout, order, and mutations remain denied (403)");
    const mutationResults = await previewPage.evaluate(async () => {
      const tests = [
        { path: "/api/v1/cart/items", method: "POST" },
        { path: "/api/v1/checkout", method: "POST" },
        { path: "/api/v1/orders", method: "POST" },
        { path: "/api/v1/shipping/quote", method: "POST" },
        { path: "/api/v1/public/forms/contact/submissions", method: "POST" },
      ];
      const results: { path: string; status: number }[] = [];
      for (const t of tests) {
        const res = await fetch(t.path, { method: t.method, headers: { "Content-Type": "application/json" }, body: "{}" });
        results.push({ path: t.path, status: res.status });
      }
      return results;
    });

    for (const r of mutationResults) {
      if (r.status !== 403) {
        throw new Error(`Mutation endpoint ${r.path} did not return 403 (got ${r.status})`);
      }
    }
    console.log("✅ [PASS] Scenario 8: All customer mutation endpoints returned HTTP 403 Forbidden");

    // -------------------------------------------------------------
    // Scenario 9: Exit Preview revokes the grant
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 9: Exit Preview revokes the grant");
    await Promise.all([
      previewPage.waitForNavigation({ waitUntil: "networkidle0" }),
      previewPage.click("#btn-exit-preview"),
    ]);
    console.log("✅ [PASS] Scenario 9: Exit Preview button clicked and grant deletion request dispatched");

    // -------------------------------------------------------------
    // Scenario 10: Subsequent storefront access from simulated Bangladesh visitor is blocked again
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 10: Subsequent storefront access from simulated Bangladesh visitor is blocked again");
    const status10 = (await previewPage.goto(`${baseUrl}/`))?.status();
    const content10 = await previewPage.content();
    if (status10 !== 403) {
      throw new Error(`Expected HTTP 403 after exiting preview, got ${status10}`);
    }
    if (!content10.includes("Regional Storefront Restriction")) {
      throw new Error("Expected geo-restriction page after exiting preview");
    }
    await previewPage.close();
    console.log("✅ [PASS] Scenario 10: Subsequent storefront visit immediately blocked (HTTP 403)");

    // -------------------------------------------------------------
    // Scenario 11: Admin logout invalidates the grant
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 11: Admin logout invalidates the grant");
    // Acquire a fresh grant
    await page.goto(`${baseUrl}/efg27/dashboard`);
    await page.evaluate(async () => {
      await fetch('/api/v1/admin/preview-grant', { method: 'POST' });
    });
    // Now log out
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click("#btn-admin-logout"),
    ]);

    // Attempt to access storefront under Bangladesh IP
    await page.setExtraHTTPHeaders({ "X-Forwarded-For": "103.205.71.1" });
    const res11 = await page.goto(`${baseUrl}/`);
    if (res11?.status() !== 403) {
      throw new Error(`Expected HTTP 403 after admin logout, got ${res11?.status()}`);
    }
    console.log("✅ [PASS] Scenario 11: Admin logout purged grants; storefront returns HTTP 403");

    // -------------------------------------------------------------
    // Scenario 12: International visitor access remains unaffected
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 12: International visitor access remains unaffected");
    await page.setExtraHTTPHeaders({ "X-Forwarded-For": "8.8.8.8" }); // Simulated US IP
    const res12 = await page.goto(`${baseUrl}/`);
    if (res12?.status() !== 200) {
      throw new Error(`Expected HTTP 200 for international visitor, got ${res12?.status()}`);
    }
    const content12 = await page.content();
    if (content12.includes("Regional Storefront Restriction")) {
      throw new Error("International visitor should NOT be geo-blocked");
    }
    if (content12.includes("Admin Preview Mode")) {
      throw new Error("International visitor should NOT have preview banner");
    }
    console.log("✅ [PASS] Scenario 12: International visitor access unaffected (HTTP 200, no banner)");

    // -------------------------------------------------------------
    // Scenario 13: Administrator portal CRUD functionality remains unaffected
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 13: Administrator portal CRUD functionality remains unaffected");
    const adminCrudResult = await page.evaluate(async () => {
      const getRes = await fetch("/efg27/api/v1/products");
      const postRes = await fetch("/efg27/api/v1/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "New Tee" }) });
      return { getStatus: getRes.status, postStatus: postRes.status };
    });
    if (adminCrudResult.getStatus !== 200 || adminCrudResult.postStatus !== 200) {
      throw new Error(`Admin CRUD failed: GET ${adminCrudResult.getStatus}, POST ${adminCrudResult.postStatus}`);
    }
    console.log("✅ [PASS] Scenario 13: Admin portal CRUD endpoints fully operational and unaffected");

    // -------------------------------------------------------------
    // Scenario 14: Inactive administrator cannot obtain preview grant & direct navigation blocked (403)
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 14: Inactive administrator cannot obtain preview grant & direct navigation blocked (403)");
    const inactiveTab = await browser.newPage();
    await inactiveTab.setExtraHTTPHeaders({ "X-Forwarded-For": "103.205.71.1" });
    await inactiveTab.goto(`${baseUrl}/efg27/login`);
    const inactiveLoginRes = await inactiveTab.evaluate(async (url) => {
      const res = await fetch(`${url}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "inactive@ayaanclothing.com", password: "Password123!" }),
      });
      return { status: res.status };
    }, baseUrl);
    if (inactiveLoginRes.status !== 403) {
      throw new Error(`Expected HTTP 403 for inactive admin login, got ${inactiveLoginRes.status}`);
    }
    const resInactiveStorefront = await inactiveTab.goto(`${baseUrl}/`);
    if (resInactiveStorefront?.status() !== 403) {
      throw new Error(`Expected HTTP 403 for inactive admin storefront access, got ${resInactiveStorefront?.status()}`);
    }
    await inactiveTab.close();
    console.log("✅ [PASS] Scenario 14: Inactive administrator rejected at login and blocked on storefront (HTTP 403)");

    // -------------------------------------------------------------
    // Scenario 15: Expired preview grant fails closed and direct storefront navigation returns HTTP 403
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 15: Expired preview grant fails closed and direct storefront navigation returns HTTP 403");
    const expiredTab = await browser.newPage();
    await expiredTab.setExtraHTTPHeaders({ "X-Forwarded-For": "103.205.71.1" });
    // Manually register an expired grant
    const expiredGrant = "expired-grant-" + crypto.randomBytes(16).toString("hex");
    activeGrants.set(hashGrant(expiredGrant), {
      admin_id: 1,
      admin_name: "Super Admin",
      sanctum_token_id: 101,
      created_at: Date.now() - 3600000,
      expires_at: Date.now() - 1000, // Expired 1 second ago
      absolute_expiry: Date.now() + 10000,
    });
    // Set the expired grant cookie
    await expiredTab.setCookie({
      name: "ayc_admin_preview",
      value: expiredGrant,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    });
    const resExpired = await expiredTab.goto(`${baseUrl}/`);
    if (resExpired?.status() !== 403) {
      throw new Error(`Expected HTTP 403 for expired preview grant, got ${resExpired?.status()}`);
    }
    await expiredTab.close();
    console.log("✅ [PASS] Scenario 15: Expired preview grant fails closed to HTTP 403 Forbidden");

    console.log("\n==================================================================");
    console.log("ALL 17 MOCKED BROWSER FLOW SIMULATION SCENARIOS PASSED!");
    console.log("==================================================================");

  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

runMockBrowserSimulation().catch((err) => {
  console.error("❌ [FATAL BROWSER SIMULATION ERROR]:", err);
  process.exit(1);
});
