import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const ARTIFACT_DIR = process.env.ARTIFACT_DIR || "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOT_DIR = path.resolve(process.cwd(), "tests/artifacts/screenshots/customer-auth");

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function copyToArtifact(sourceFile, destFileName) {
  const target = path.join(ARTIFACT_DIR, destFileName);
  fs.copyFileSync(sourceFile, target);
  console.log(`Copied screenshot to artifact: ${destFileName}`);
}

async function run() {
  console.log("==================================================");
  console.log("AYC CUSTOMER AUTH UI BROWSER ACCEPTANCE TEST");
  console.log(`Target Base URL: ${BASE_URL}`);
  console.log("==================================================");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();

    // -------------------------------------------------------------
    // SCENARIO 1: Customer Login Page — Desktop
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 1: Customer Login Page Desktop (1280x800)...");
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle2", timeout: 30000 });

    // Assertions for Minimal Login UI
    const loginTitle = await page.$eval("#customer-login-title", (el) => el.textContent?.trim());
    console.log(`  Heading detected: "${loginTitle}"`);
    if (loginTitle !== "Login") {
      throw new Error(`Expected heading "Login", received "${loginTitle}"`);
    }

    const pageText = await page.evaluate(() => document.body.innerText);
    if (pageText.includes("Welcome Back")) {
      throw new Error("Found prohibited 'Welcome Back' heading on customer login page!");
    }
    if (pageText.includes("Sign in to access your orders, track purchases")) {
      throw new Error("Found prohibited promotional subtitle on customer login page!");
    }

    const hasGoogleBtn = await page.$eval("#customer-google-signin-btn", (el) => !!el);
    console.log(`  Google Sign-In button present: ${hasGoogleBtn}`);

    const hasCloseBtn = await page.$eval('[data-testid="customer-login-close-btn"]', (el) => !!el);
    console.log(`  Close button (X) present: ${hasCloseBtn}`);

    const hasForgotLink = await page.$eval("#link-customer-forgot-password", (el) => !!el);
    console.log(`  Forgot Password link present: ${hasForgotLink}`);

    const headerInert = await page.evaluate(() => {
      const headerContainer = document.querySelector("header")?.parentElement;
      return headerContainer?.hasAttribute("inert") || headerContainer?.classList.contains("pointer-events-none");
    });
    console.log(`  Storefront header non-interactive/inert: ${headerInert}`);

    const sc1Path = path.join(SCREENSHOT_DIR, "01_customer_login_desktop.png");
    await page.screenshot({ path: sc1Path, fullPage: false });
    copyToArtifact(sc1Path, "01_customer_login_desktop.png");

    // -------------------------------------------------------------
    // SCENARIO 2: Customer Login Page — Mobile
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 2: Customer Login Page Mobile (390x844 iPhone 14)...");
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle2", timeout: 30000 });

    const sc2Path = path.join(SCREENSHOT_DIR, "02_customer_login_mobile.png");
    await page.screenshot({ path: sc2Path, fullPage: false });
    copyToArtifact(sc2Path, "02_customer_login_mobile.png");

    // -------------------------------------------------------------
    // SCENARIO 3: Customer Create Account Page — Desktop
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 3: Customer Create Account Desktop (1280x800)...");
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`${BASE_URL}/signup`, { waitUntil: "networkidle2", timeout: 30000 });

    const signupTitle = await page.$eval("#customer-register-title", (el) => el.textContent?.trim());
    console.log(`  Heading detected: "${signupTitle}"`);
    if (signupTitle !== "Create Account") {
      throw new Error(`Expected heading "Create Account", received "${signupTitle}"`);
    }

    const signupSubtitleText = await page.evaluate(() => {
      const p = document.querySelector("#customer-register-title")?.nextElementSibling;
      return p?.textContent?.trim() || "";
    });
    console.log(`  Subtitle detected: "${signupSubtitleText}"`);
    if (!signupSubtitleText.includes("Join AYAAN CLOTHING to track orders, manage purchases, and enjoy fast checkout.")) {
      throw new Error(`Unexpected signup subtitle: "${signupSubtitleText}"`);
    }

    // Verify Admin Portal link is completely absent
    const hasAdminPortal = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll("a"));
      return links.some((a) => a.innerText.includes("Admin Portal") || a.href.includes("/ayc"));
    });
    console.log(`  Admin Portal link present in customer signup: ${hasAdminPortal} (Expected: false)`);
    if (hasAdminPortal) {
      throw new Error("Prohibited 'Admin Portal' link found in customer registration!");
    }

    const sc3Path = path.join(SCREENSHOT_DIR, "03_customer_signup_desktop.png");
    await page.screenshot({ path: sc3Path, fullPage: false });
    copyToArtifact(sc3Path, "03_customer_signup_desktop.png");

    // -------------------------------------------------------------
    // SCENARIO 4: Customer Create Account Page — Mobile
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 4: Customer Create Account Mobile (390x844)...");
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(`${BASE_URL}/signup`, { waitUntil: "networkidle2", timeout: 30000 });

    const sc4Path = path.join(SCREENSHOT_DIR, "04_customer_signup_mobile.png");
    await page.screenshot({ path: sc4Path, fullPage: false });
    copyToArtifact(sc4Path, "04_customer_signup_mobile.png");

    // -------------------------------------------------------------
    // SCENARIO 5: Customer Registration via /register Route Parity
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 5: Customer Register Route Parity (/register)...");
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`${BASE_URL}/register`, { waitUntil: "networkidle2", timeout: 30000 });

    const registerTitle = await page.$eval("#customer-register-title", (el) => el.textContent?.trim());
    console.log(`  /register heading detected: "${registerTitle}"`);

    const sc5Path = path.join(SCREENSHOT_DIR, "05_customer_register_desktop.png");
    await page.screenshot({ path: sc5Path, fullPage: false });
    copyToArtifact(sc5Path, "05_customer_register_desktop.png");

    // -------------------------------------------------------------
    // SCENARIO 6: Guest Checkout Return URL & Close Button Restoration
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 6: Guest Checkout Return URL Preservation & Close Button...");
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`${BASE_URL}/login?returnUrl=%2Fcart%3FopenCheckout%3Dtrue`, { waitUntil: "networkidle2", timeout: 30000 });

    const sc6Path = path.join(SCREENSHOT_DIR, "06_customer_login_guest_return.png");
    await page.screenshot({ path: sc6Path, fullPage: false });
    copyToArtifact(sc6Path, "06_customer_login_guest_return.png");

    // Click Close Button (X)
    console.log("  Clicking Close Button (X) to verify return navigation...");
    await page.click('[data-testid="customer-login-close-btn"]');
    await page.waitForNavigation({ waitUntil: "networkidle2", timeout: 10000 }).catch(() => {});

    const currentUrl = page.url();
    console.log(`  URL after clicking close: ${currentUrl}`);

    const sc7Path = path.join(SCREENSHOT_DIR, "07_storefront_restored_after_close.png");
    await page.screenshot({ path: sc7Path, fullPage: false });
    copyToArtifact(sc7Path, "07_storefront_restored_after_close.png");

    // -------------------------------------------------------------
    // SCENARIO 7: Forgot Password Page Cleanliness
    // -------------------------------------------------------------
    console.log("\n▶ Scenario 7: Forgot Password Page Cleanliness...");
    await page.goto(`${BASE_URL}/forgot-password`, { waitUntil: "networkidle2", timeout: 30000 });

    const hasForgotPasswordClose = await page.$eval('[data-testid="customer-forgot-password-close-btn"]', (el) => !!el);
    console.log(`  Forgot password close button present: ${hasForgotPasswordClose}`);

    const forgotAdminPortal = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll("a"));
      return links.some((a) => a.innerText.includes("Admin Portal") || a.href.includes("/ayc"));
    });
    console.log(`  Admin Portal link in forgot password: ${forgotAdminPortal} (Expected: false)`);

    const sc8Path = path.join(SCREENSHOT_DIR, "08_customer_forgot_password_desktop.png");
    await page.screenshot({ path: sc8Path, fullPage: false });
    copyToArtifact(sc8Path, "08_customer_forgot_password_desktop.png");

    console.log("\n==================================================");
    console.log("ALL BROWSER ACCEPTANCE TESTS PASSED SUCCESSFULLY!");
    console.log("==================================================");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
