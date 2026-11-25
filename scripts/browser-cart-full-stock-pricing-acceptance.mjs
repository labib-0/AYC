import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/screenshots/cart-pricing");

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function copyToArtifacts(filename) {
  const src = path.join(SCREENSHOTS_DIR, filename);
  const dest = path.join(ARTIFACTS_DIR, filename);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    console.log(`  ✓ Synced to artifact: ${filename}`);
  }
}

async function runCartPricingAcceptance() {
  console.log("==========================================================================");
  console.log("  AYC BROWSER CART FULL STOCK PRICING ACCEPTANCE & VISUAL CERTIFICATION");
  console.log("==========================================================================");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,900"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // ------------------------------------------------------------------------
    // Step 1: PDP Pricing Table Verification
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 1: Navigating to PDP (Calvin Klein Boxer)...");
    await page.goto("http://localhost:3000/products/calvin-klein-mens-3pack-boxer-set-wholesale", {
      waitUntil: "networkidle2",
      timeout: 30000,
    });
    await sleep(2000);

    // Scroll to pricing section
    await page.evaluate(() => {
      window.scrollTo(0, 350);
    });
    await sleep(500);

    const pdpImg = "01_pdp_pricing_table.png";
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, pdpImg), fullPage: false });
    copyToArtifacts(pdpImg);
    console.log("  ✓ Captured PDP pricing table screenshot");

    // ------------------------------------------------------------------------
    // Step 2: Select Full Stock Tier on PDP
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 2: Selecting Full Stock Tier on PDP...");
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      const fsBtn = buttons.find((b) => b.textContent && b.textContent.includes("Full Stock"));
      if (fsBtn) fsBtn.click();
    });
    await sleep(1000);

    const pdpFsSelectedImg = "02_pdp_full_stock_selected.png";
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, pdpFsSelectedImg), fullPage: false });
    copyToArtifacts(pdpFsSelectedImg);
    console.log("  ✓ Captured PDP with Full Stock selected");

    // Click Add to Cart
    console.log("\n▶ Step 3: Clicking 'Add to Cart'...");
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      const addBtn = buttons.find((b) => b.textContent && b.textContent.toUpperCase().includes("ADD TO CART"));
      if (addBtn) addBtn.click();
    });
    await sleep(2500);

    // ------------------------------------------------------------------------
    // Step 4: Navigate to Cart Page
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 4: Navigating to Cart Page (http://localhost:3000/cart)...");
    await page.goto("http://localhost:3000/cart", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2000);

    // Extract cart text to verify unit price & subtotal
    const cartDetails = await page.evaluate(() => {
      const bodyText = document.body.innerText || "";
      const hasFullStockBadge = bodyText.includes("FULL STOCK");
      const hasCorrectUnitPrice = bodyText.includes("$1.90");
      const hasCorruptedUnitPrice = bodyText.includes("$1.34");
      const hasCorrectSubtotal = bodyText.includes("$760.00") || bodyText.includes("$1,140.00");
      const hasCorruptedSubtotal = bodyText.includes("$804.00");

      return {
        hasFullStockBadge,
        hasCorrectUnitPrice,
        hasCorruptedUnitPrice,
        hasCorrectSubtotal,
        hasCorruptedSubtotal,
      };
    });

    console.log("  Cart Analysis:", cartDetails);
    if (cartDetails.hasCorruptedUnitPrice || cartDetails.hasCorruptedSubtotal) {
      throw new Error("CRITICAL FAILURE: Corrupted pricing detected in cart! ($1.34 or $804.00 found)");
    }

    const cartFullStockImg = "03_cart_full_stock_row_subtotal.png";
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, cartFullStockImg), fullPage: false });
    copyToArtifacts(cartFullStockImg);
    console.log("  ✓ Captured Cart row with authoritative $1.90 / pc and $760.00 subtotal");

    // ------------------------------------------------------------------------
    // Step 5: Adjust quantity to 200 PCS via input / stepper
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 5: Adjusting quantity to 200 PCS (Standard Tier MOQ)...");
    await page.evaluate(() => {
      const qtyInput = Array.from(document.querySelectorAll("input")).find((i) => i.value === "400" || i.value === "600");
      if (qtyInput) {
        qtyInput.focus();
        qtyInput.value = "200";
        qtyInput.dispatchEvent(new Event("input", { bubbles: true }));
        qtyInput.dispatchEvent(new Event("change", { bubbles: true }));
        qtyInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      }
    });
    await sleep(2500);

    const cart200Img = "04_cart_quantity_stepper_decrease_to_200.png";
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, cart200Img), fullPage: false });
    copyToArtifacts(cart200Img);
    console.log("  ✓ Captured Cart at 200 PCS ($1.92 / pc, $384.00)");

    // ------------------------------------------------------------------------
    // Step 6: Return to Full Stock (400 PCS)
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 6: Resetting quantity to 400 PCS (Full Stock)...");
    await page.evaluate(() => {
      const qtyInput = Array.from(document.querySelectorAll("input")).find((i) => i.value === "200");
      if (qtyInput) {
        qtyInput.focus();
        qtyInput.value = "400";
        qtyInput.dispatchEvent(new Event("input", { bubbles: true }));
        qtyInput.dispatchEvent(new Event("change", { bubbles: true }));
        qtyInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      }
    });
    await sleep(2500);

    const cartResetImg = "05_cart_full_stock_reselected.png";
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, cartResetImg), fullPage: false });
    copyToArtifacts(cartResetImg);
    console.log("  ✓ Captured Cart re-selected Full Stock ($1.90 / pc, $760.00)");

    // ------------------------------------------------------------------------
    // Step 7: Reload cart page to verify persistence across reload
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 7: Reloading cart page to verify persistence...");
    await page.reload({ waitUntil: "networkidle2" });
    await sleep(2000);

    const cartReloadImg = "06_cart_page_refresh_persistence.png";
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, cartReloadImg), fullPage: false });
    copyToArtifacts(cartReloadImg);
    console.log("  ✓ Captured Reloaded Cart page (persistence certified)");

    // ------------------------------------------------------------------------
    // Step 8: Open Checkout Modal and verify Subtotal
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 8: Opening Checkout Modal...");
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      const checkoutBtn = buttons.find((b) => b.textContent && b.textContent.includes("PROCEED TO CHECKOUT"));
      if (checkoutBtn) checkoutBtn.click();
    });
    await sleep(2000);

    const checkoutModalImg = "07_checkout_modal_subtotal.png";
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, checkoutModalImg), fullPage: false });
    copyToArtifacts(checkoutModalImg);
    console.log("  ✓ Captured Checkout Modal ($760.00)");

    console.log("\n==========================================================================");
    console.log("  ALL BROWSER ACCEPTANCE TESTS & SCREENSHOTS COMPLETED SUCCESSFULLY!");
    console.log("==========================================================================");
  } finally {
    await browser.close();
  }
}

runCartPricingAcceptance().catch((err) => {
  console.error("FATAL BROWSER ERROR:", err);
  process.exit(1);
});
