import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3000";
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/qa/prompt1-certification/screenshots");
fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

async function runBrowserCertification() {
  console.log("================================================================================");
  console.log("AYAAN CLOTHING — PROMPT 1 BROWSER CERTIFICATION SUITE");
  console.log("1. Search query remains visible in header & URL sync");
  console.log("2. Customer & Admin Forgot Password links and recovery pages");
  console.log("3. Centered Admin Logout Confirmation Modal in viewport");
  console.log("================================================================================\n");

  let totalChecks = 0;
  let passedChecks = 0;

  function recordCheck(condition, description) {
    totalChecks++;
    if (condition) {
      passedChecks++;
      console.log(`  ✅ [PASS] ${description}`);
    } else {
      console.error(`  ❌ [FAIL] ${description}`);
    }
  }

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1280,800"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.setExtraHTTPHeaders({
      "x-real-ip": "8.8.8.8",
      "x-forwarded-for": "8.8.8.8",
    });

    // ──────────────────────────────────────────────────────────────────────────
    // TEST 1: Search Query in Header & URL Sync
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [TEST 1] Testing Search Query in Header on /search?query=...");
    const sampleQuery = "Premium Men's Boxer (Ready Stock) sdaf";
    await page.goto(`${BASE_URL}/search?query=${encodeURIComponent(sampleQuery)}`, {
      waitUntil: "networkidle2",
      timeout: 30000,
    });

    await page.waitForSelector("#header-desktop-search", { timeout: 10000 });
    const headerSearchVal = await page.$eval("#header-desktop-search", (el) => el.value);
    recordCheck(
      headerSearchVal === sampleQuery,
      `Header desktop search input displays query: '${headerSearchVal}'`
    );

    // Verify clear button is present
    const clearBtnExists = await page.$eval("#header-desktop-search-clear", (el) => Boolean(el)).catch(() => false);
    recordCheck(clearBtnExists, "Header search clear button (X) is rendered when query has value");

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "01_search_query_populated_in_header.png"),
    });

    // Test clearing search
    console.log("  Testing clearing search...");
    await page.click("#header-desktop-search-clear");
    await new Promise((r) => setTimeout(r, 600));

    const clearedVal = await page.$eval("#header-desktop-search", (el) => el.value);
    const clearedUrl = page.url();
    recordCheck(clearedVal === "", "Header search input is cleared after clicking (X)");
    recordCheck(!clearedUrl.includes("query="), `Active query parameter removed from URL: ${clearedUrl}`);

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "02_search_query_cleared.png"),
    });

    // ──────────────────────────────────────────────────────────────────────────
    // TEST 2: Customer Login Forgot Password Link & Pages
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [TEST 2] Testing Customer Login & Forgot Password Pages...");
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#link-customer-forgot-password", { timeout: 10000 });

    const customerForgotHref = await page.$eval("#link-customer-forgot-password", (el) => el.getAttribute("href"));
    recordCheck(
      customerForgotHref === "/forgot-password",
      `Customer login has 'Forgot Password?' link pointing to: ${customerForgotHref}`
    );

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "03_customer_login_forgot_password_link.png"),
    });

    // Navigate to /forgot-password
    console.log("  Navigating to /forgot-password...");
    await page.goto(`${BASE_URL}/forgot-password`, { waitUntil: "networkidle2" });
    await page.waitForSelector("form", { timeout: 10000 });

    const forgotTitle = await page.$eval("h1", (el) => el.textContent?.trim());
    recordCheck(forgotTitle === "Forgot Password?", `Customer forgot password page loaded with heading: '${forgotTitle}'`);

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "04_customer_forgot_password_page.png"),
    });

    // Navigate to /reset-password
    console.log("  Navigating to /reset-password with token & email...");
    await page.goto(`${BASE_URL}/reset-password?token=sample_token_123&email=buyer%40ayaanclothing.com`, {
      waitUntil: "networkidle2",
    });
    await page.waitForSelector("input[name='q'], form", { timeout: 10000 });

    const resetTitle = await page.$eval("h1", (el) => el.textContent?.trim());
    recordCheck(resetTitle === "Reset Password", `Customer reset password page loaded with heading: '${resetTitle}'`);

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "05_customer_reset_password_page.png"),
    });

    // ──────────────────────────────────────────────────────────────────────────
    // TEST 3: Admin Login Forgot Password Link & Pages
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [TEST 3] Testing Admin Login & Recovery Pages...");
    await page.goto(`${BASE_URL}/ayc`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#link-admin-forgot-password", { timeout: 10000 });

    const adminForgotHref = await page.$eval("#link-admin-forgot-password", (el) => el.getAttribute("href"));
    recordCheck(
      adminForgotHref === "/ayc/forgot-password",
      `Admin login has 'Forgot Password?' link pointing to: ${adminForgotHref}`
    );

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "06_admin_login_forgot_password_link.png"),
    });

    // Navigate to /ayc/forgot-password
    console.log("  Navigating to /ayc/forgot-password...");
    await page.goto(`${BASE_URL}/ayc/forgot-password`, { waitUntil: "networkidle2" });
    await page.waitForSelector("form", { timeout: 10000 });

    const adminForgotTitle = await page.$eval("h1", (el) => el.textContent?.trim());
    recordCheck(
      adminForgotTitle === "Admin Password Recovery",
      `Admin recovery page loaded with heading: '${adminForgotTitle}'`
    );

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "07_admin_forgot_password_page.png"),
    });

    // Navigate to /ayc/reset-password
    console.log("  Navigating to /ayc/reset-password with token & email...");
    await page.goto(`${BASE_URL}/ayc/reset-password?token=admin_sample_token&email=admin%40ayaanclothing.com`, {
      waitUntil: "networkidle2",
    });
    await page.waitForSelector("h1", { timeout: 10000 });

    const adminResetTitle = await page.$eval("h1", (el) => el.textContent?.trim());
    recordCheck(
      adminResetTitle === "Reset Admin Password",
      `Admin reset password page loaded with heading: '${adminResetTitle}'`
    );

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "08_admin_reset_password_page.png"),
    });

    // ──────────────────────────────────────────────────────────────────────────
    // TEST 4: Admin Logout Modal Centering in Viewport
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n▶ [TEST 4] Testing Admin Logout Confirmation Modal Centering...");
    
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("/auth/me") || url.includes("/admin/auth/me")) {
        req.respond({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({
            data: {
              id: "1",
              name: "Super Admin",
              email: "admin@ayaanclothing.com",
              role: "admin",
              is_super_admin: true,
              status: "active",
              permissions: ["all"],
            },
          }),
        });
      } else if (url.includes("/admin/rbac/me")) {
        req.respond({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({
            data: {
              is_super_admin: true,
              assigned_roles: ["super_admin"],
              effective_permissions: ["all"],
            },
          }),
        });
      } else if (url.includes("/admin/dashboard/metrics")) {
        req.respond({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({
            data: {
              total_orders: 120,
              pending_orders: 5,
              total_revenue: 45000,
              total_rfqs: 18,
            },
          }),
        });
      } else {
        req.continue();
      }
    });

    // Inject admin authentication in localStorage before navigation
    await page.evaluateOnNewDocument(() => {
      const mockAdmin = {
        id: "1",
        name: "Super Admin",
        email: "admin@ayaanclothing.com",
        role: "admin",
        is_super_admin: true,
        permissions: ["all"],
      };
      localStorage.setItem("ayaan_admin_session", JSON.stringify(mockAdmin));
      localStorage.setItem("ayaan_admin_token", "mock-token-for-ui-verification");
      localStorage.setItem("ayc_admin_user", JSON.stringify(mockAdmin));
      localStorage.setItem("ayc_admin_token", "mock-token-for-ui-verification");
    });

    await page.goto(`${BASE_URL}/ayc/dashboard`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#btn-admin-sign-out, button[aria-label='Sign Out'], button[title*='Sign Out']", { timeout: 10000 });

    // Click Sign Out
    console.log("  Opening Admin Sign Out Confirmation Modal...");
    await page.click("#btn-admin-sign-out, button[aria-label='Sign Out'], button[title*='Sign Out']");
    await page.waitForSelector("#logout-dialog-title", { timeout: 5000 });

    // Verify modal is portaled directly into body (not trapped inside header)
    const isPortaledToBody = await page.evaluate(() => {
      const modalBackdrop = document.querySelector('[role="dialog"][aria-modal="true"]');
      return modalBackdrop && modalBackdrop.parentElement === document.body;
    });
    recordCheck(isPortaledToBody, "Modal backdrop is rendered via portal directly into document.body");

    // Check dialog bounding rect for vertical & horizontal centering in 1280x800 viewport
    const dialogRect = await page.evaluate(() => {
      const dialogCard = document.querySelector('[role="dialog"] > div');
      if (!dialogCard) return null;
      const rect = dialogCard.getBoundingClientRect();
      return {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      };
    });

    if (dialogRect) {
      const horizontalCenter = dialogRect.left + dialogRect.width / 2;
      const verticalCenter = dialogRect.top + dialogRect.height / 2;
      const viewportHorizCenter = dialogRect.viewportWidth / 2;
      const viewportVertCenter = dialogRect.viewportHeight / 2;

      const horizDiff = Math.abs(horizontalCenter - viewportHorizCenter);
      const vertDiff = Math.abs(verticalCenter - viewportVertCenter);

      recordCheck(horizDiff < 5, `Dialog is horizontally centered (offset: ${horizDiff.toFixed(1)}px)`);
      recordCheck(vertDiff < 50, `Dialog is vertically centered in viewport (offset: ${vertDiff.toFixed(1)}px)`);
    }

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "09_admin_logout_modal_desktop_centered.png"),
    });

    // Test mobile layout
    console.log("  Testing Admin Logout Modal on mobile viewport (375x812)...");
    await page.setViewport({ width: 375, height: 812 });
    await new Promise((r) => setTimeout(r, 300));

    const mobileRect = await page.evaluate(() => {
      const dialogCard = document.querySelector('[role="dialog"] > div');
      if (!dialogCard) return null;
      const rect = dialogCard.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        width: rect.width,
        viewportWidth: window.innerWidth,
      };
    });

    if (mobileRect) {
      recordCheck(mobileRect.left > 8 && mobileRect.right < mobileRect.viewportWidth, "Modal has responsive safe side margins on mobile viewport");
    }

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "10_admin_logout_modal_mobile_viewport.png"),
    });

    // Reset viewport and test Cancel button dismissal
    await page.setViewport({ width: 1280, height: 800 });
    console.log("  Testing Cancel button dismissal...");
    await page.click("#btn-cancel-admin-logout");
    await new Promise((r) => setTimeout(r, 500));

    const modalDismissed = await page.evaluate(() => {
      return document.querySelector("#logout-dialog-title") === null;
    });
    recordCheck(modalDismissed, "Modal dismissed cleanly on Cancel without triggering sign out");

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "11_admin_logout_modal_cancel_dismissal.png"),
    });

  } finally {
    await browser.close();
  }

  console.log("\n================================================================================");
  console.log(`CERTIFICATION RESULTS: ${passedChecks}/${totalChecks} CHECKS PASSED`);
  console.log(`SCREENSHOTS SAVED: ${SCREENSHOTS_DIR}`);
  console.log("================================================================================");

  if (passedChecks < totalChecks) {
    process.exit(1);
  }
}

runBrowserCertification().catch((err) => {
  console.error("Browser certification failed:", err);
  process.exit(1);
});
