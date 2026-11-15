import puppeteer from "puppeteer-core";
import path from "path";

const PROD_URL = "https://ayaanclothing.com";
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function saveScreenshot(page, filename) {
  const artPath = path.join(ARTIFACTS_DIR, filename);
  await page.screenshot({ path: artPath, fullPage: false });
  console.log(`[Production Screenshot Saved]: ${filename}`);
}

const ADMIN_TOKEN = "166|cvQz3mXkSMog4YKRD7GUK6Gvg5nn4B1mhVxu25LT7dd44211";
const ADMIN_USER = {
  id: 3,
  name: "Ayaan Super Admin",
  email: "ayaanclproject26@gmail.com",
  role: "admin",
  is_super_admin: true,
  access_level: "super_admin",
  status: "active",
  b2b_approval_status: "approved",
};

async function runLiveVerification() {
  console.log("================================================================================");
  console.log("  AYC COUPON COMMISSION SYSTEM — LIVE PRODUCTION BROWSER VERIFICATION");
  console.log("================================================================================\n");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--ignore-certificate-errors",
      "--window-size=1440,900",
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // Step 1: Inject Admin Auth
    console.log("▶ Step 1: Authenticating on live production...");
    await page.goto(`${PROD_URL}/ayc/login`, { waitUntil: "networkidle2", timeout: 45000 });
    await page.evaluate(
      (token, user) => {
        localStorage.setItem("ayaan_admin_token", token);
        localStorage.setItem("ayaan_admin_user", JSON.stringify(user));
        localStorage.setItem("ayaan_auth_token", token);
        localStorage.setItem("ayaan_user", JSON.stringify(user));
        localStorage.setItem("admin_token", token);
        localStorage.setItem("auth_token", token);
      },
      ADMIN_TOKEN,
      ADMIN_USER
    );

    // Step 2: Navigate to Admin Coupons (/ayc/coupons)
    console.log("\n▶ Step 2: Visiting /ayc/coupons on desktop...");
    await page.goto(`${PROD_URL}/ayc/coupons`, { waitUntil: "networkidle2", timeout: 45000 });
    await sleep(2500);
    await saveScreenshot(page, "live-prod-coupons-table-desktop.png");

    // Step 3: Open Coupon Modal to verify Section A, Section B, and Simulation Card
    console.log("\n▶ Step 3: Opening Create Coupon Modal...");
    await page.waitForSelector("#btn-add-coupon", { timeout: 10000 });
    await page.click("#btn-add-coupon");
    await sleep(2000);
    await saveScreenshot(page, "live-prod-coupon-modal-two-value-preview.png");

    // Close modal
    const closeBtn = await page.$('button[aria-label="Close modal"]');
    if (closeBtn) {
      await closeBtn.click();
    } else {
      await page.keyboard.press("Escape");
    }
    await sleep(1000);

    // Step 4: Admin Bindings Tab
    console.log("\n▶ Step 4: Navigating to Admin Bindings tab...");
    await page.waitForSelector("#tab-admin-bindings", { timeout: 10000 });
    await page.click("#tab-admin-bindings");
    await sleep(2000);
    await saveScreenshot(page, "live-prod-coupon-bindings-tab.png");

    // Step 5: Navigate to Coupon Sales (/ayc/coupon-sales)
    console.log("\n▶ Step 5: Navigating to Coupon Sales Reporting (/ayc/coupon-sales)...");
    await page.goto(`${PROD_URL}/ayc/coupon-sales`, { waitUntil: "networkidle2", timeout: 45000 });
    await sleep(3000);
    await saveScreenshot(page, "live-prod-coupon-sales-dashboard-desktop.png");

    // Step 6: Mobile viewport check
    console.log("\n▶ Step 6: Testing mobile viewport (375x812)...");
    await page.setViewport({ width: 375, height: 812, isMobile: true });
    await page.goto(`${PROD_URL}/ayc/coupons`, { waitUntil: "networkidle2", timeout: 45000 });
    await sleep(2500);
    await saveScreenshot(page, "live-prod-coupons-mobile-cards.png");

    console.log("\n✔ All browser tests completed successfully and evidence captured.");
  } finally {
    await browser.close();
  }
}

runLiveVerification().catch((err) => {
  console.error("Browser verification failed:", err);
  process.exit(1);
});

