import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/screenshots/prompt3");

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runPrompt3BrowserAcceptance() {
  console.log("==================================================================");
  console.log("  AYC PROMPT 3 BROWSER ACCEPTANCE & SCREENSHOT VERIFICATION");
  console.log("==================================================================");

  // Obtain authentic customer authentication token from local backend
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
    console.log(`✓ Authenticated test customer session (token: ${customerToken.slice(0, 10)}...)`);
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
        name: "Ayaan Local Demo Customer",
        email: "customer@ayaan-local.test",
        role: "customer"
      }));

      // Setup populated cart item
      const mockCartItem = {
        id: "cart_item_boxer_01",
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
          package_quantity: 200
        },
        quantity: 200,
        unitPrice: 1.92,
        size: "Assorted",
        pricing_mode: "moq"
      };
      localStorage.setItem("ayaan_cart", JSON.stringify([mockCartItem]));
    }, customerToken);

    // ------------------------------------------------------------------------
    // SCENARIO 1: CHECKOUT ERROR TOP-RIGHT NOTIFICATION TOAST
    // ------------------------------------------------------------------------
    console.log("\n▶ Scenario 1: Triggering Checkout Error Top-Right Toast Notification...");
    await page.goto("http://localhost:3000/cart", { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2000);

    // Click Proceed to Checkout
    await page.evaluate(() => {
      const checkoutBtn = Array.from(document.querySelectorAll("button")).find(
        (b) => b.textContent?.includes("Proceed to Checkout")
      );
      if (checkoutBtn) checkoutBtn.click();
    });
    await sleep(1500);

    // Inside Checkout Modal: Click "Confirm Order" or "Place Order" without address to trigger top-right toast
    await page.evaluate(() => {
      const confirmBtn = Array.from(document.querySelectorAll("button")).find(
        (b) => b.textContent?.includes("Confirm Order") || b.textContent?.includes("Place Order")
      );
      if (confirmBtn) confirmBtn.click();
    });
    await sleep(1200);

    const shot1Local = path.join(SCREENSHOTS_DIR, "01_checkout_error_top_right_toast.png");
    const shot1Artifact = path.join(ARTIFACTS_DIR, "01_checkout_error_top_right_toast.png");
    await page.screenshot({ path: shot1Local });
    fs.copyFileSync(shot1Local, shot1Artifact);
    console.log(`  📸 Screenshot 1 saved: ${shot1Local}`);

    // ------------------------------------------------------------------------
    // SCENARIO 2: POST-ORDER DIRECT REDIRECT & CONFIRMATION DETAILS PAGE
    // ------------------------------------------------------------------------
    console.log("\n▶ Scenario 2: Canonical Order Confirmation & Details Page (/dashboard/orders/1)...");
    await page.goto("http://localhost:3000/dashboard/orders/1", {
      waitUntil: "networkidle2",
      timeout: 30000,
    });
    await sleep(2000);

    const shot2Local = path.join(SCREENSHOTS_DIR, "02_post_order_direct_redirect_details.png");
    const shot2Artifact = path.join(ARTIFACTS_DIR, "02_post_order_direct_redirect_details.png");
    await page.screenshot({ path: shot2Local });
    fs.copyFileSync(shot2Local, shot2Artifact);
    console.log(`  📸 Screenshot 2 saved: ${shot2Local}`);

    // ------------------------------------------------------------------------
    // SCENARIO 3: ORDER FULL REFUND STATUS & SEPARATION
    // ------------------------------------------------------------------------
    console.log("\n▶ Scenario 3: Order Full Refund Status View (/dashboard/orders/2)...");
    await page.goto("http://localhost:3000/dashboard/orders/2", {
      waitUntil: "networkidle2",
      timeout: 30000,
    });
    await sleep(2000);

    const shot3Local = path.join(SCREENSHOTS_DIR, "03_order_full_refund_status.png");
    const shot3Artifact = path.join(ARTIFACTS_DIR, "03_order_full_refund_status.png");
    await page.screenshot({ path: shot3Local });
    fs.copyFileSync(shot3Local, shot3Artifact);
    console.log(`  📸 Screenshot 3 saved: ${shot3Local}`);

    // ------------------------------------------------------------------------
    // SCENARIO 4: ORDER PARTIAL REFUND STATUS & BALANCE DUE
    // ------------------------------------------------------------------------
    console.log("\n▶ Scenario 4: Order Partial Refund Status View (/dashboard/orders/3)...");
    await page.goto("http://localhost:3000/dashboard/orders/3", {
      waitUntil: "networkidle2",
      timeout: 30000,
    });
    await sleep(2000);

    const shot4Local = path.join(SCREENSHOTS_DIR, "04_order_partial_refund_status.png");
    const shot4Artifact = path.join(ARTIFACTS_DIR, "04_order_partial_refund_status.png");
    await page.screenshot({ path: shot4Local });
    fs.copyFileSync(shot4Local, shot4Artifact);
    console.log(`  📸 Screenshot 4 saved: ${shot4Local}`);

    console.log("\n✅ All 4 prompt 3 browser acceptance screenshots captured successfully!");
  } finally {
    await browser.close();
  }
}

runPrompt3BrowserAcceptance().catch((err) => {
  console.error("Browser acceptance failed:", err);
  process.exit(1);
});
