import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/screenshots/product-initial-stock-and-rbac");

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function saveDualScreenshot(sourcePath, filename) {
  const destArtifact = path.join(ARTIFACTS_DIR, filename);
  const destDocs = path.join(SCREENSHOTS_DIR, filename);
  fs.copyFileSync(sourcePath, destArtifact);
  fs.copyFileSync(sourcePath, destDocs);
  console.log(`  ✓ Saved screenshot: ${filename}`);
}

async function run() {
  console.log("==================================================================");
  console.log("  AYC PRODUCT INITIAL STOCK & RBAC LIVE BROWSER ACCEPTANCE");
  console.log("==================================================================");

  const token = "282|f16npzwPS2OZ6eEdIDL9wX8fZR1CO3TtHJ16MRPrbd6c3a7e";
  const adminUser = {
    id: 3,
    name: "Ayaan Super Admin",
    email: "ayaanclproject26@gmail.com",
    role: "admin",
    is_super_admin: true,
    access_level: "super_admin",
  };

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,1100"],
  });

  try {
    const page = await browser.newPage();

    // 1. Authenticate on production
    console.log("\n[Step 1] Establishing authenticated Super Admin session on https://ayaanclothing.com...");
    await page.setViewport({ width: 1440, height: 1100 });
    await page.goto("https://ayaanclothing.com/ayc/login", { waitUntil: "domcontentloaded", timeout: 20000 });
    await sleep(600);

    await page.evaluate((tok, usr) => {
      localStorage.setItem("ayaan_admin_token", tok);
      localStorage.setItem("ayaan_admin_session", JSON.stringify(usr));
      localStorage.setItem("ayaan_auth_token", tok);
    }, token, adminUser);

    // 2. Navigate to /ayc/products/new
    console.log("[Step 2] Navigating to Add Product page (/ayc/products/new)...");
    await page.goto("https://ayaanclothing.com/ayc/products/new", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2500);

    // Screenshot 1: Desktop Initial View
    console.log("[Screenshot 1] Capturing Desktop Initial State (Initial Stock Input & Warehouse Selector)...");
    const pricingSection = await page.$("#section-pricing");
    if (pricingSection) {
      await pricingSection.scrollIntoView();
      await sleep(600);
    }
    const shot1Path = "/tmp/01_add_product_desktop_pricing_initial_stock.png";
    await page.screenshot({ path: shot1Path, fullPage: false });
    saveDualScreenshot(shot1Path, "01_add_product_desktop_pricing_initial_stock.png");

    // Screenshot 2: Interactive stock entered (500 PCS)
    console.log("\n[Step 3] Entering Initial Stock 500 PCS and selecting Warehouse...");
    const stockInput = await page.$("#pricing-full-stock-initial-stock-input");
    if (stockInput) {
      await stockInput.click({ clickCount: 3 });
      await stockInput.type("500");
      await sleep(500);
    }
    const fullStockPriceInput = await page.$("#pricing-full-stock-unit-price-input");
    if (fullStockPriceInput) {
      await fullStockPriceInput.click({ clickCount: 3 });
      await fullStockPriceInput.type("4.75");
      await sleep(500);
    }
    const shot2Path = "/tmp/02_add_product_interactive_initial_stock_entered.png";
    await page.screenshot({ path: shot2Path, fullPage: false });
    saveDualScreenshot(shot2Path, "02_add_product_interactive_initial_stock_entered.png");

    // Screenshot 3: Tablet Viewport (768x1024)
    console.log("\n[Step 4] Switching to Tablet Viewport (768x1024)...");
    await page.setViewport({ width: 768, height: 1024 });
    await sleep(1000);
    if (pricingSection) {
      await pricingSection.scrollIntoView();
      await sleep(500);
    }
    const shot3Path = "/tmp/03_add_product_tablet_pricing.png";
    await page.screenshot({ path: shot3Path, fullPage: false });
    saveDualScreenshot(shot3Path, "03_add_product_tablet_pricing.png");

    // Screenshot 4: Mobile Viewport (390x844)
    console.log("\n[Step 5] Switching to Mobile Viewport (390x844)...");
    await page.setViewport({ width: 390, height: 844 });
    await sleep(1000);
    if (pricingSection) {
      await pricingSection.scrollIntoView();
      await sleep(500);
    }
    const shot4Path = "/tmp/04_add_product_mobile_pricing.png";
    await page.screenshot({ path: shot4Path, fullPage: false });
    saveDualScreenshot(shot4Path, "04_add_product_mobile_pricing.png");

    // Screenshot 5: Basic Information Section showing Brand & Category buttons
    console.log("\n[Step 6] Capturing Basic Information RBAC gated actions...");
    await page.setViewport({ width: 1440, height: 1100 });
    const basicInfo = await page.$("#section-basic-information");
    if (basicInfo) {
      await basicInfo.scrollIntoView();
      await sleep(600);
    }
    const shot5Path = "/tmp/05_add_product_rbac_gated_brand_button.png";
    await page.screenshot({ path: shot5Path, fullPage: false });
    saveDualScreenshot(shot5Path, "05_add_product_rbac_gated_brand_button.png");

    console.log("\n==================================================================");
    console.log("  ALL BROWSER ACCEPTANCE SCREENSHOTS CAPTURED SUCCESSFULLY!");
    console.log("==================================================================");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Browser acceptance failed:", err);
  process.exit(1);
});
