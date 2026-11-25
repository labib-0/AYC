import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const STOREFRONT_URL = process.env.BASE_URL || "http://localhost:3000";
const ADMIN_URL = process.env.ADMIN_URL || "http://localhost:3001/ayc";
const ARTIFACT_DIR = process.env.ARTIFACT_DIR || "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOT_DIR = path.resolve(process.cwd(), "tests/artifacts/screenshots/audit-acceptance");

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function copyToArtifact(sourceFile, destFileName) {
  const target = path.join(ARTIFACT_DIR, destFileName);
  fs.copyFileSync(sourceFile, target);
  console.log(`Copied screenshot to artifact: ${destFileName}`);
}

async function run() {
  console.log("==================================================================");
  console.log("AYC MASTER AUDIT & INVENTORY RESTORATION BROWSER ACCEPTANCE SUITE");
  console.log(`Storefront: ${STOREFRONT_URL}`);
  console.log(`Admin Portal: ${ADMIN_URL}`);
  console.log("==================================================================");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });

    // -------------------------------------------------------------------------
    // TEST 1: Storefront Homepage and Featured Products Catalog
    // -------------------------------------------------------------------------
    console.log("\n▶ Test 1: Storefront Homepage & Catalog Availability...");
    await page.goto(`${STOREFRONT_URL}/`, { waitUntil: "networkidle2", timeout: 30000 });
    await new Promise((r) => setTimeout(r, 1000));

    const shot1 = path.join(SCREENSHOT_DIR, "01_storefront_homepage_desktop.png");
    await page.screenshot({ path: shot1, fullPage: false });
    copyToArtifact(shot1, "01_storefront_homepage_desktop.png");
    console.log("  ✔ Saved Storefront Homepage Screenshot");

    // -------------------------------------------------------------------------
    // TEST 2: Customer Minimal Login UI
    // -------------------------------------------------------------------------
    console.log("\n▶ Test 2: Customer Minimal Login Page...");
    await page.goto(`${STOREFRONT_URL}/login`, { waitUntil: "networkidle2", timeout: 30000 });
    await new Promise((r) => setTimeout(r, 800));

    const shot2 = path.join(SCREENSHOT_DIR, "02_customer_login_minimal_ui.png");
    await page.screenshot({ path: shot2, fullPage: false });
    copyToArtifact(shot2, "02_customer_login_minimal_ui.png");
    console.log("  ✔ Saved Customer Login Minimal UI Screenshot");

    // -------------------------------------------------------------------------
    // TEST 3: Customer Create Account Page
    // -------------------------------------------------------------------------
    console.log("\n▶ Test 3: Customer Create Account Minimal UI...");
    await page.goto(`${STOREFRONT_URL}/signup`, { waitUntil: "networkidle2", timeout: 30000 });
    await new Promise((r) => setTimeout(r, 800));

    const shot3 = path.join(SCREENSHOT_DIR, "03_customer_signup_minimal_ui.png");
    await page.screenshot({ path: shot3, fullPage: false });
    copyToArtifact(shot3, "03_customer_signup_minimal_ui.png");
    console.log("  ✔ Saved Customer Signup Minimal UI Screenshot");

    // -------------------------------------------------------------------------
    // TEST 4: Guest-First Checkout Cart / Products Entry
    // -------------------------------------------------------------------------
    console.log("\n▶ Test 4: Storefront Products & Stock View...");
    await page.goto(`${STOREFRONT_URL}/products`, { waitUntil: "networkidle2", timeout: 30000 });
    await new Promise((r) => setTimeout(r, 1000));

    const shot4 = path.join(SCREENSHOT_DIR, "04_storefront_products_catalog.png");
    await page.screenshot({ path: shot4, fullPage: false });
    copyToArtifact(shot4, "04_storefront_products_catalog.png");
    console.log("  ✔ Saved Storefront Products Catalog Screenshot");

    // -------------------------------------------------------------------------
    // TEST 5: Admin Portal Authentication Gate
    // -------------------------------------------------------------------------
    console.log("\n▶ Test 5: Admin Dedicated Origin Portal Gateway (Port 3001)...");
    await page.goto(`${ADMIN_URL}/login`, { waitUntil: "networkidle2", timeout: 30000 });
    await new Promise((r) => setTimeout(r, 1000));

    const shot5 = path.join(SCREENSHOT_DIR, "05_admin_portal_login_gateway.png");
    await page.screenshot({ path: shot5, fullPage: false });
    copyToArtifact(shot5, "05_admin_portal_login_gateway.png");
    console.log("  ✔ Saved Admin Portal Login Gateway Screenshot");

    console.log("\n==================================================================");
    console.log("🎉 ALL BROWSER ACCEPTANCE SCENARIOS COMPLETED SUCCESSFULLY!");
    console.log("==================================================================");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Browser Acceptance Failure:", err);
  process.exit(1);
});
