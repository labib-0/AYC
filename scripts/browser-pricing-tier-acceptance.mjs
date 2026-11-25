import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/screenshots/pricing-tiers");

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runBrowserAcceptance() {
  console.log("==========================================================");
  console.log("  AYC BROWSER PRICING TIER ACCEPTANCE & SCREENSHOT CAPTURE");
  console.log("==========================================================");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,900"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // ------------------------------------------------------------------------
    // 1. HOMEPAGE PRODUCT CARD VERIFICATION ($1.92 / pc @ MOQ 200)
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 1: Navigating to Homepage (http://localhost:3000)...");
    await page.goto("http://localhost:3000", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2000);

    // Scroll to find the boxer product card
    const cardFound = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-product-card="true"]'));
      for (const card of cards) {
        const text = card.textContent || "";
        if (text.includes("Premium Men's Boxer") || text.includes("Boxer")) {
          card.scrollIntoView({ behavior: "instant", block: "center" });
          return true;
        }
      }
      return false;
    });
    console.log(`  Boxer card on homepage: ${cardFound ? "FOUND" : "NOT FOUND (will use direct search/listing)"}`);
    await sleep(1000);

    const shot1Local = path.join(SCREENSHOTS_DIR, "01_homepage_product_card_moq_price.png");
    const shot1Artifact = path.join(ARTIFACTS_DIR, "01_homepage_product_card_moq_price.png");
    await page.screenshot({ path: shot1Local });
    fs.copyFileSync(shot1Local, shot1Artifact);
    console.log(`  📸 Screenshot 1 saved: ${shot1Local}`);

    // ------------------------------------------------------------------------
    // 2. PRODUCT DETAIL PAGE (Pricing Table with Standard, Disabled Bulk, Full Stock)
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 2: Navigating to Product Detail Page (/products/calvin-klein-mens-3pack-boxer-set-wholesale)...");
    await page.goto("http://localhost:3000/products/calvin-klein-mens-3pack-boxer-set-wholesale", {
      waitUntil: "networkidle2",
      timeout: 30000,
    });
    await sleep(2000);

    // Scroll down slightly to center pricing block
    await page.evaluate(() => {
      window.scrollBy(0, 350);
    });
    await sleep(1000);

    const shot2Local = path.join(SCREENSHOTS_DIR, "02_product_detail_pricing_table.png");
    const shot2Artifact = path.join(ARTIFACTS_DIR, "02_product_detail_pricing_table.png");
    await page.screenshot({ path: shot2Local });
    fs.copyFileSync(shot2Local, shot2Artifact);
    console.log(`  📸 Screenshot 2 saved: ${shot2Local}`);

    // ------------------------------------------------------------------------
    // 3. QUICK ADD MODAL AT MOQ (200 PCS @ $1.92 -> $384.00)
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 3: Opening Quick Add Modal at MOQ (200 PCS)...");
    await page.goto("http://localhost:3000", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(1500);

    // Click Quick Add button on the Boxer card
    await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-product-card="true"]'));
      for (const card of cards) {
        if (card.textContent && (card.textContent.includes("Premium Men's Boxer") || card.textContent.includes("Boxer"))) {
          const btn = card.querySelector("button");
          if (btn) btn.click();
          break;
        }
      }
    });
    await sleep(1500);

    const shot3Local = path.join(SCREENSHOTS_DIR, "03_add_to_cart_modal_moq_tier.png");
    const shot3Artifact = path.join(ARTIFACTS_DIR, "03_add_to_cart_modal_moq_tier.png");
    await page.screenshot({ path: shot3Local });
    fs.copyFileSync(shot3Local, shot3Artifact);
    console.log(`  📸 Screenshot 3 saved: ${shot3Local}`);

    // ------------------------------------------------------------------------
    // 4. QUICK ADD MODAL AT FULL STOCK (1,000 PCS @ $1.90 -> $1,900.00)
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 4: Changing Quantity to 1,000 PCS (Full Stock Tier)...");
    await page.evaluate(() => {
      // Find modal quantity input or type 1000
      const input = document.querySelector('input[aria-label="Direct order quantity input"]') ||
                    document.querySelector('input[type="text"][value="200"]') ||
                    document.querySelector('.fixed input[type="text"]');
      if (input) {
        input.value = "1000";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.dispatchEvent(new Event("blur", { bubbles: true }));
      }
    });
    await sleep(1500);

    const shot4Local = path.join(SCREENSHOTS_DIR, "04_add_to_cart_modal_full_stock_tier.png");
    const shot4Artifact = path.join(ARTIFACTS_DIR, "04_add_to_cart_modal_full_stock_tier.png");
    await page.screenshot({ path: shot4Local });
    fs.copyFileSync(shot4Local, shot4Artifact);
    console.log(`  📸 Screenshot 4 saved: ${shot4Local}`);

    // Click Add to Cart
    await page.evaluate(() => {
      const submitBtn = document.querySelector('button[data-add-to-cart-submit="true"]') ||
                        Array.from(document.querySelectorAll(".fixed button")).find(b => b.textContent && b.textContent.includes("Add to Cart"));
      if (submitBtn) submitBtn.click();
    });
    await sleep(2000);

    // ------------------------------------------------------------------------
    // 5. CART PAGE RECALCULATED PRICING (/cart)
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 5: Navigating to Cart Page (/cart)...");
    await page.goto("http://localhost:3000/cart", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2000);

    const shot5Local = path.join(SCREENSHOTS_DIR, "05_cart_recalculated_pricing.png");
    const shot5Artifact = path.join(ARTIFACTS_DIR, "05_cart_recalculated_pricing.png");
    await page.screenshot({ path: shot5Local });
    fs.copyFileSync(shot5Local, shot5Artifact);
    console.log(`  📸 Screenshot 5 saved: ${shot5Local}`);

    // ------------------------------------------------------------------------
    // 6. CHECKOUT MODAL CONSISTENT TOTALS
    // ------------------------------------------------------------------------
    console.log("\n▶ Step 6: Logging in Demo Customer and Opening Checkout Modal...");
    // First log in with demo customer to ensure checkout opens smoothly
    await page.goto("http://localhost:3000/login", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(1000);

    await page.type('input[type="email"]', "customer@ayaan-local.test");
    await page.type('input[type="password"]', "CustomerLocal!12345");
    await page.click('button[type="submit"]');
    await sleep(3000);

    // Now go back to cart
    await page.goto("http://localhost:3000/cart", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2000);

    // If cart was cleared or separate session, add Boxer item again
    const hasItemsInCart = await page.evaluate(() => {
      return document.querySelectorAll('input[type="checkbox"][aria-label*="Select"]').length > 0;
    });

    if (!hasItemsInCart) {
      console.log("  Re-adding Boxer item to customer cart...");
      await page.goto("http://localhost:3000/products/calvin-klein-mens-3pack-boxer-set-wholesale", { waitUntil: "networkidle2" });
      await sleep(1500);
      await page.evaluate(() => {
        const addBtn = Array.from(document.querySelectorAll("button")).find(b => b.textContent && b.textContent.includes("Add to Cart"));
        if (addBtn) addBtn.click();
      });
      await sleep(2000);
      await page.goto("http://localhost:3000/cart", { waitUntil: "networkidle2" });
      await sleep(2000);
    }

    // Click Proceed to Checkout
    await page.evaluate(() => {
      const checkoutBtn = Array.from(document.querySelectorAll("button")).find(b => b.textContent && b.textContent.includes("Proceed to Checkout"));
      if (checkoutBtn) checkoutBtn.click();
    });
    await sleep(2500);

    const shot6Local = path.join(SCREENSHOTS_DIR, "06_checkout_consistent_totals.png");
    const shot6Artifact = path.join(ARTIFACTS_DIR, "06_checkout_consistent_totals.png");
    await page.screenshot({ path: shot6Local });
    fs.copyFileSync(shot6Local, shot6Artifact);
    console.log(`  📸 Screenshot 6 saved: ${shot6Local}`);

    console.log("\n==========================================================");
    console.log("  ALL 6 ACCEPTANCE SCREENSHOTS CAPTURED SUCCESSFULLY!");
    console.log("==========================================================");

  } finally {
    await browser.close();
  }
}

runBrowserAcceptance().catch((err) => {
  console.error("FATAL ERROR in browser acceptance:", err);
  process.exit(1);
});
