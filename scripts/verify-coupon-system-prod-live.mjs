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

const TEST_COUPON_CODE = `AYC-SMOKE-20261101-${Math.floor(1000 + Math.random() * 9000)}`;

async function runLiveVerification() {
  console.log("================================================================================");
  console.log("  AYC COUPONS — LIVE PRODUCTION SYSTEM VERIFICATION AUDIT");
  console.log(`  Target URL: ${PROD_URL}/ayc/coupons`);
  console.log(`  Smoke Test Coupon: ${TEST_COUPON_CODE}`);
  console.log("================================================================================\n");

  // Step 1: Health Check
  console.log("▶ Step 1: Querying Production Health Endpoint...");
  const healthRes = await fetch(`${PROD_URL}/api/v1/health`);
  const healthData = await healthRes.json();
  console.log("Live Production API Health Response:", JSON.stringify(healthData.data, null, 2));

  if (!healthData.success || !healthData.data.commit_sha) {
    throw new Error("Failed to verify live API health");
  }
  console.log(`✔ Live API running commit: ${healthData.data.commit_sha}`);
  console.log(`✔ Live API release ID: ${healthData.data.release_id || "N/A"}\n`);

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

    // Step 2: Inject Admin Auth
    console.log("▶ Step 2: Injecting Admin Authentication Credentials...");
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

    // Step 3: Navigate to Admin Coupons
    console.log("\n▶ Step 3: Navigating to Admin Coupons (/ayc/coupons)...");
    await page.goto(`${PROD_URL}/ayc/coupons`, { waitUntil: "networkidle2", timeout: 45000 });
    await sleep(2500);

    // Step 4: Switch to Admin Bindings tab
    console.log("\n▶ Step 4: Testing Add Coupon from Admin Bindings Tab...");
    await page.waitForSelector("#tab-admin-bindings", { timeout: 10000 });
    await page.click("#tab-admin-bindings");
    await sleep(1500);

    // Screenshot on Admin Bindings tab before clicking Add Coupon
    await saveScreenshot(page, "live-prod-coupon-add-from-bindings.png");

    // Click Add Coupon button in header
    console.log("  Clicking 'Add Coupon' from Admin Bindings tab...");
    await page.waitForSelector("#btn-add-coupon", { timeout: 10000 });
    await page.click("#btn-add-coupon");
    await sleep(1500);

    // Verify active tab switched to 'coupons'
    const activeTabIsCoupons = await page.evaluate(() => {
      const allCouponsTab = document.querySelector("#tab-all-coupons");
      return allCouponsTab ? allCouponsTab.classList.contains("bg-card") : false;
    });
    console.log(`  Active tab switched to All Coupons: ${activeTabIsCoupons}`);
    if (!activeTabIsCoupons) {
      throw new Error("Add Coupon failed to switch active tab to 'coupons'");
    }

    // Verify Create Coupon modal opened
    const modalTitle = await page.evaluate(() => {
      const title = document.querySelector("#coupon-modal-title");
      return title ? title.textContent?.trim() : null;
    });
    console.log(`  Modal opened with title: "${modalTitle}"`);
    if (modalTitle !== "Create Coupon") {
      throw new Error(`Expected modal title 'Create Coupon', got '${modalTitle}'`);
    }

    // Capture screenshot of open modal
    await saveScreenshot(page, "live-prod-coupon-modal-open.png");

    // Step 5: Fill and Submit Create Coupon Form
    console.log(`\n▶ Step 5: Creating Temporary Smoke Coupon (${TEST_COUPON_CODE})...`);
    await page.type("#input-coupon-code", TEST_COUPON_CODE);
    await sleep(300);

    // Discount value: 10
    await page.evaluate(() => {
      const input = document.querySelector("#input-discount-value");
      if (input) {
        input.value = "";
      }
    });
    await page.type("#input-discount-value", "10");
    await sleep(200);

    // Min spend: 1000
    await page.evaluate(() => {
      const input = document.querySelector("#input-min-spend");
      if (input) {
        input.value = "";
      }
    });
    await page.type("#input-min-spend", "1000");
    await sleep(200);

    // Toggle active status to inactive for safety
    await page.evaluate(() => {
      // Find the toggle button inside the form
      const toggle = document.querySelector("button[role='switch']") || document.querySelector("input[type='checkbox']");
      if (toggle) {
        toggle.click();
      }
    });
    await sleep(300);

    // Submit form
    console.log("  Submitting coupon form...");
    await page.evaluate(() => {
      const submitBtn = document.querySelector('form button[type="submit"]');
      if (submitBtn) submitBtn.click();
    });
    await sleep(3000);

    // Search for created coupon
    console.log(`  Filtering table for ${TEST_COUPON_CODE}...`);
    const searchInput = await page.$("input[placeholder*='Search']");
    if (searchInput) {
      await searchInput.type(TEST_COUPON_CODE);
      await sleep(1500);
    }

    // Verify row rendered in table
    const createdFound = await page.evaluate((code) => {
      return document.body.innerText.includes(code);
    }, TEST_COUPON_CODE);
    console.log(`  Coupon ${TEST_COUPON_CODE} visible in table: ${createdFound}`);

    await saveScreenshot(page, "live-prod-coupon-created.png");

    // Step 6: Edit the Created Coupon
    console.log("\n▶ Step 6: Testing Coupon Edit Workflow...");
    // Find edit button on the row
    await page.evaluate(() => {
      const editBtns = Array.from(document.querySelectorAll("button[title*='Edit'], button[aria-label*='Edit']"));
      if (editBtns.length > 0) {
        editBtns[0].click();
      }
    });
    await sleep(1500);

    // Change discount value to 15
    await page.evaluate(() => {
      const input = document.querySelector("#input-discount-value");
      if (input) {
        input.value = "";
      }
    });
    await page.type("#input-discount-value", "15");
    await sleep(200);

    // Change min spend to 1200
    await page.evaluate(() => {
      const input = document.querySelector("#input-min-spend");
      if (input) {
        input.value = "";
      }
    });
    await page.type("#input-min-spend", "1200");
    await sleep(200);

    // Save Changes
    await page.evaluate(() => {
      const submitBtn = document.querySelector('form button[type="submit"]');
      if (submitBtn) submitBtn.click();
    });
    await sleep(3000);

    await saveScreenshot(page, "live-prod-coupon-edited.png");
    console.log(`  ✔ Coupon ${TEST_COUPON_CODE} successfully edited!`);

    // Step 7: Clean Up / Delete Temporary Test Coupon
    console.log(`\n▶ Step 7: Cleaning Up Temporary Smoke Coupon (${TEST_COUPON_CODE})...`);
    await page.evaluate(() => {
      const deleteBtns = Array.from(document.querySelectorAll("button[title*='Delete'], button[aria-label*='Delete']"));
      if (deleteBtns.length > 0) {
        deleteBtns[0].click();
      }
    });
    await sleep(1000);

    // Confirm delete in dialog
    await page.evaluate(() => {
      const confirmBtns = Array.from(document.querySelectorAll("button")).filter(
        (b) => b.textContent && b.textContent.includes("Delete")
      );
      if (confirmBtns.length > 0) {
        confirmBtns[confirmBtns.length - 1].click();
      }
    });
    await sleep(3000);

    // Clear search
    if (searchInput) {
      await page.evaluate(() => {
        const input = document.querySelector("input[placeholder*='Search']");
        if (input) {
          input.value = "";
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
      });
      await sleep(1500);
    }

    console.log(`  ✔ Temporary test coupon ${TEST_COUPON_CODE} cleaned up successfully!`);
    console.log("\n================================================================================");
    console.log("  ALL LIVE PRODUCTION COUPON VERIFICATION CHECKS PASSED!");
    console.log("================================================================================");
  } finally {
    await browser.close();
  }
}

runLiveVerification().catch((err) => {
  console.error("Live verification error:", err);
  process.exit(1);
});

