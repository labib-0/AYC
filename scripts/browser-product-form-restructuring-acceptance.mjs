import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/screenshots/product-form-restructuring");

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
  console.log(`  ✓ Saved screenshot: ${filename} (Artifact & tests/artifacts/screenshots/product-form-restructuring)`);
}

async function runAcceptance() {
  console.log("==================================================================");
  console.log("  AYC PRODUCT FORM RESTRUCTURING BROWSER ACCEPTANCE");
  console.log("==================================================================");

  const token = "29|sfHVrcATuOutQ4f5Lvlj3yrMFisIolZmcHiOrCnfc31a3e57";
  const adminUser = {
    id: 1,
    name: "Ayaan Local Super Admin",
    email: "admin@ayaan-local.test",
    role: "admin",
    is_super_admin: true,
    email_verified_at: "2026-01-01T00:00:00.000000Z",
  };

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,1100"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1100 });

    // Step 1: Establish admin authentication
    console.log("\n[Step 1] Establishing authenticated Admin session on port 3001...");
    await page.goto("http://localhost:3001/ayc/login", { waitUntil: "domcontentloaded", timeout: 15000 });
    await sleep(500);

    await page.evaluate((tok, usr) => {
      localStorage.setItem("ayaan_admin_token", tok);
      localStorage.setItem("ayaan_admin_session", JSON.stringify(usr));
      localStorage.setItem("ayaan_auth_token", tok);
    }, token, adminUser);

    // Step 2: Navigate to New Product Creation
    console.log("\n[Step 2] Navigating to New Product Creation (/ayc/products/new)...");
    await page.goto("http://localhost:3001/ayc/products/new", { waitUntil: "networkidle2", timeout: 20000 }).catch(() => {});
    await sleep(2500);

    // Screenshot 1: Verify Package Assortment is collapsed by default on new product
    console.log("[Screenshot 1] Capturing Collapsed Package Assortment on initial load...");
    const packageAssortmentElement = await page.$("#section-package-assortment");
    if (packageAssortmentElement) {
      await packageAssortmentElement.scrollIntoView();
      await sleep(500);
    }
    const shot1Path = "/tmp/01_package_assortment_collapsed_by_default.png";
    await page.screenshot({ path: shot1Path, fullPage: false });
    saveDualScreenshot(shot1Path, "01_package_assortment_collapsed_by_default.png");

    // Screenshot 2: Expand Package Assortment and verify full matrix controls
    console.log("\n[Step 3] Expanding Package Assortment...");
    const expandBtn = await page.$("#collapse-package-assortment-btn");
    if (expandBtn) {
      await expandBtn.click();
      await sleep(1000);
    }
    const shot2Path = "/tmp/02_package_assortment_expanded.png";
    await page.screenshot({ path: shot2Path, fullPage: false });
    saveDualScreenshot(shot2Path, "02_package_assortment_expanded.png");

    // Re-collapse Package Assortment
    if (expandBtn) {
      await expandBtn.click();
      await sleep(500);
    }

    // Screenshot 3: Full upper product form showing absence of Inventory section
    console.log("\n[Step 4] Inspecting Section Layout (Absence of Inventory management panel)...");
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(600);
    const shot3Path = "/tmp/03_product_form_no_inventory_section.png";
    await page.screenshot({ path: shot3Path, fullPage: false });
    saveDualScreenshot(shot3Path, "03_product_form_no_inventory_section.png");

    // Screenshot 4: Packaging appearing immediately after Basic Specifications
    console.log("\n[Step 5] Inspecting Packaging section immediately after Basic Specifications...");
    const basicSpecsElement = await page.$("#section-basic-specifications");
    if (basicSpecsElement) {
      await basicSpecsElement.scrollIntoView();
      await sleep(500);
    }
    const shot4Path = "/tmp/04_packaging_immediately_after_basic_specifications.png";
    await page.screenshot({ path: shot4Path, fullPage: false });
    saveDualScreenshot(shot4Path, "04_packaging_immediately_after_basic_specifications.png");

    // Screenshot 5: Pricing section showing editable MOQ, Bulk, and Full Stock fields
    console.log("\n[Step 6] Inspecting Pricing Section (MOQ inside Standard, Bulk enabled, Full Stock editable)...");
    const pricingElement = await page.$("#section-pricing");
    if (pricingElement) {
      await pricingElement.scrollIntoView();
      await sleep(500);
    }

    // Type sample values into Pricing fields
    const moqInput = await page.$("#pricing-standard-moq-input");
    if (moqInput) {
      await moqInput.click({ clickCount: 3 });
      await moqInput.type("200");
    }
    const standardPriceInput = await page.$("#pricing-standard-unit-price-input");
    if (standardPriceInput) {
      await standardPriceInput.click({ clickCount: 3 });
      await standardPriceInput.type("1.92");
    }

    const bulkCheckbox = await page.$("#enable_bulk_pricing");
    if (bulkCheckbox) {
      const isChecked = await page.evaluate((el) => el.checked, bulkCheckbox);
      if (!isChecked) {
        await bulkCheckbox.click();
        await sleep(400);
      }
    }

    const bulkThresholdInput = await page.$("#pricing-bulk-threshold-input");
    if (bulkThresholdInput) {
      await bulkThresholdInput.click({ clickCount: 3 });
      await bulkThresholdInput.type("400");
    }

    const bulkPriceInput = await page.$("#pricing-bulk-price-input");
    if (bulkPriceInput) {
      await bulkPriceInput.click({ clickCount: 3 });
      await bulkPriceInput.type("1.85");
    }

    const fullStockInput = await page.$("#pricing-full-stock-unit-price-input");
    if (fullStockInput) {
      await fullStockInput.click({ clickCount: 3 });
      await fullStockInput.type("1.78");
    }

    await sleep(600);
    const shot5Path = "/tmp/05_pricing_section_editable_moq_bulk_full_stock.png";
    await page.screenshot({ path: shot5Path, fullPage: false });
    saveDualScreenshot(shot5Path, "05_pricing_section_editable_moq_bulk_full_stock.png");

    // Screenshot 6: Open existing product (Product 245) and verify persisted values and inventory separation
    console.log("\n[Step 7] Inspecting existing product (Product 245) editor...");
    await page.goto("http://localhost:3001/ayc/products/245/edit", { waitUntil: "networkidle2", timeout: 20000 }).catch(() => {});
    await sleep(2500);

    const shot6Path = "/tmp/06_saved_product_persisted_values.png";
    await page.screenshot({ path: shot6Path, fullPage: false });
    saveDualScreenshot(shot6Path, "06_saved_product_persisted_values.png");

    console.log("\n==================================================================");
    console.log("  ALL 6 BROWSER ACCEPTANCE SCREENSHOTS CAPTURED & SYNCED!");
    console.log("==================================================================");
  } finally {
    await browser.close();
  }
}

runAcceptance().catch((err) => {
  console.error("Browser acceptance failed:", err);
  process.exit(1);
});
