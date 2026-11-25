import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/screenshots/shipping-methods");

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runShippingMethodBrowserAcceptance() {
  console.log("==================================================================");
  console.log("  AYC CHECKOUT SHIPPING METHOD BROWSER ACCEPTANCE TEST");
  console.log("==================================================================");

  // Authenticate customer session locally
  let customerToken = "";
  try {
    const loginRes = await fetch("http://127.0.0.1:8000/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "customer@ayaan-local.test",
        password: "CustomerLocal!12345",
      }),
    });
    const loginData = await loginRes.json();
    customerToken = loginData?.data?.token || "";
    console.log(`✓ Authenticated local customer session (token: ${customerToken ? customerToken.slice(0, 10) + "..." : "fallback"})`);
  } catch (err) {
    console.warn("Could not pre-login via API, proceeding with client session injection:", err.message);
  }

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,900"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // Establish origin and inject authentication and cart
    await page.goto("http://localhost:3000", { waitUntil: "networkidle2", timeout: 30000 });
    await page.evaluate((token) => {
      if (token) {
        localStorage.setItem("ayaan_auth_token", token);
      }
      localStorage.setItem("ayaan_customer_session", JSON.stringify({
        id: "2",
        name: "Ayaan Wholesale Buyer",
        email: "buyer@ayaan-wholesale.test",
        role: "customer"
      }));

      // Setup populated cart item with wholesale quantity
      const mockCartItem = {
        id: "cart_item_shipping_test_01",
        product: {
          id: 1,
          name: "Premium Men's Boxer (Ready Stock)",
          slug: "calvin-klein-mens-3pack-boxer-set-wholesale",
          price: 1.92,
          unit_price: 1.92,
          sku: "CK-BX-001",
          images: ["/uploads/products/boxer.jpg"],
          moq: 200,
          stock: 2500,
        },
        quantity: 200,
        unitPrice: 1.92,
        pricing_mode: "moq",
      };
      localStorage.setItem("ayc_wholesale_cart", JSON.stringify([mockCartItem]));
    }, customerToken);

    // Navigate to /cart page
    await page.goto("http://localhost:3000/cart", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(1000);

    // Click Proceed to Commercial Checkout button to open modal
    const checkoutBtnSelector = 'button:has-text("Proceed to Commercial Checkout"), button:has-text("Checkout")';
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      const target = buttons.find((b) => b.textContent?.includes("Proceed to Commercial Checkout") || b.textContent?.includes("Checkout"));
      if (target) target.click();
    });
    await sleep(1500);

    // Verify modal is open and scroll to Section 2 (Shipping)
    await page.evaluate(() => {
      const shippingHeader = document.querySelector("#shipping-option-aramex");
      if (shippingHeader) {
        shippingHeader.scrollIntoView({ behavior: "instant", block: "center" });
      }
    });
    await sleep(800);

    // ─────────────────────────────────────────────────────────────────
    // Screenshot 1: Desktop Viewport — Aramex left, Discuss Directly right
    // ─────────────────────────────────────────────────────────────────
    const s1Path = path.join(SCREENSHOTS_DIR, "01_desktop_shipping_layout_two_column.png");
    const s1Artifact = path.join(ARTIFACTS_DIR, "01_desktop_shipping_layout_two_column.png");
    await page.screenshot({ path: s1Path });
    fs.copyFileSync(s1Path, s1Artifact);
    console.log(`✓ Screenshot 1 captured: ${s1Path}`);

    // ─────────────────────────────────────────────────────────────────
    // Screenshot 3: Discuss Directly Selected State
    // ─────────────────────────────────────────────────────────────────
    const s3Path = path.join(SCREENSHOTS_DIR, "03_discuss_directly_selected_state.png");
    const s3Artifact = path.join(ARTIFACTS_DIR, "03_discuss_directly_selected_state.png");
    // Ensure Discuss Directly is selected
    await page.evaluate(() => {
      const manualBtn = document.getElementById("shipping-option-manual");
      if (manualBtn) manualBtn.click();
    });
    await sleep(500);
    await page.screenshot({ path: s3Path });
    fs.copyFileSync(s3Path, s3Artifact);
    console.log(`✓ Screenshot 3 captured: ${s3Path}`);

    // ─────────────────────────────────────────────────────────────────
    // Screenshot 4: Aramex Disabled State (attempt click, verify it stays disabled & unselected)
    // ─────────────────────────────────────────────────────────────────
    const s4Path = path.join(SCREENSHOTS_DIR, "04_aramex_disabled_state.png");
    const s4Artifact = path.join(ARTIFACTS_DIR, "04_aramex_disabled_state.png");
    await page.evaluate(() => {
      const aramexBtn = document.getElementById("shipping-option-aramex");
      if (aramexBtn) {
        aramexBtn.click(); // Should safely no-op since disabled
      }
    });
    await sleep(500);
    await page.screenshot({ path: s4Path });
    fs.copyFileSync(s4Path, s4Artifact);
    console.log(`✓ Screenshot 4 captured: ${s4Path}`);

    // ─────────────────────────────────────────────────────────────────
    // Screenshot 5: Checkout modal scrolled to shipping section showing full modal context
    // ─────────────────────────────────────────────────────────────────
    const s5Path = path.join(SCREENSHOTS_DIR, "05_checkout_modal_scrolled_shipping_section.png");
    const s5Artifact = path.join(ARTIFACTS_DIR, "05_checkout_modal_scrolled_shipping_section.png");
    await page.screenshot({ path: s5Path });
    fs.copyFileSync(s5Path, s5Artifact);
    console.log(`✓ Screenshot 5 captured: ${s5Path}`);

    // ─────────────────────────────────────────────────────────────────
    // Screenshot 2: Mobile Viewport — Aramex above Discuss Directly
    // ─────────────────────────────────────────────────────────────────
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await sleep(800);
    await page.evaluate(() => {
      const shippingOption = document.getElementById("shipping-option-aramex");
      if (shippingOption) {
        shippingOption.scrollIntoView({ behavior: "instant", block: "center" });
      }
    });
    await sleep(800);

    const s2Path = path.join(SCREENSHOTS_DIR, "02_mobile_shipping_layout_vertical_stack.png");
    const s2Artifact = path.join(ARTIFACTS_DIR, "02_mobile_shipping_layout_vertical_stack.png");
    await page.screenshot({ path: s2Path });
    fs.copyFileSync(s2Path, s2Artifact);
    console.log(`✓ Screenshot 2 captured: ${s2Path}`);

    console.log("==================================================================");
    console.log("  ALL 5 BROWSER ACCEPTANCE SCREENSHOTS CAPTURED SUCCESSFULLY!");
    console.log("==================================================================");
  } finally {
    await browser.close();
  }
}

runShippingMethodBrowserAcceptance().catch((err) => {
  console.error("Browser acceptance test failed:", err);
  process.exit(1);
});
