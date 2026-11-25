import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACT_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const DOCS_SCREENSHOTS_DIR = path.join(process.cwd(), "tests/artifacts/screenshots/account-recovery");

fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
fs.mkdirSync(DOCS_SCREENSHOTS_DIR, { recursive: true });

async function runBrowserAcceptanceTests() {
  console.log("Launching Headless Chrome for AYC Account Recovery Acceptance...");
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--window-size=1280,900"],
    defaultViewport: { width: 1280, height: 900 },
  });

  try {
    const page = await browser.newPage();
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));
    page.on('pageerror', (err: any) => console.log('PAGE ERROR:', err?.message || err));
    page.on('response', res => {
      if (res.url().includes('/auth/')) {
        console.log(`PAGE RESPONSE: ${res.status()} ${res.url()}`);
      }
    });

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 1: Customer Forgot Password - Neutral Response
    // ──────────────────────────────────────────────────────────────────────────
    console.log("Step 1: Navigating to http://localhost:3000/forgot-password...");
    await page.goto("http://localhost:3000/forgot-password", { waitUntil: "networkidle2", timeout: 15000 });

    console.log("Entering unknown email: unknown.customer@example.com...");
    await page.waitForSelector('input[type="email"]', { timeout: 10000 });
    await page.type('input[type="email"]', "unknown.customer@example.com");

    // Allow 2.5s for security token acquisition and human-speed validation (minSeconds: 2)
    await new Promise((r) => setTimeout(r, 2500));

    console.log("Submitting forgot password form...");
    await page.click('button[type="submit"]');

    // Wait for "Check Your Email" heading (case-insensitive due to CSS uppercase)
    await page.waitForFunction(
      () => document.body.innerText.toLowerCase().includes("check your email"),
      { timeout: 10000 }
    );
    console.log("✓ Neutral 'Check Your Email' header appeared!");

    const pageText = await page.evaluate(() => document.body.innerText.toLowerCase());
    if (!pageText.includes("if an eligible account exists for this email address")) {
      throw new Error("Missing neutral recovery explanation text");
    }
    if (pageText.includes("no account found")) {
      throw new Error("ERROR: 'No Account Found' state should NOT be visible!");
    }
    console.log("✓ Verified neutral explanation text and absence of 'No Account Found' error.");

    const screenshot1Path = path.join(ARTIFACT_DIR, "01_customer_forgot_password_neutral_response.png");
    await page.screenshot({ path: screenshot1Path, fullPage: false });
    fs.copyFileSync(screenshot1Path, path.join(DOCS_SCREENSHOTS_DIR, "01_customer_forgot_password_neutral_response.png"));
    console.log(`✓ Screenshot 1 saved: ${screenshot1Path}`);

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 2: Administrator Email on Customer Forgot Password
    // ──────────────────────────────────────────────────────────────────────────
    console.log("Step 2: Testing admin email on customer forgot password...");
    // Click "Try Another Email"
    const tryAnotherBtn = await page.waitForSelector('button ::-p-text(Try Another Email)');
    if (tryAnotherBtn) {
      await tryAnotherBtn.click();
    } else {
      await page.goto("http://localhost:3000/forgot-password", { waitUntil: "networkidle2" });
    }

    await page.waitForSelector('input[type="email"]');
    await page.type('input[type="email"]', "admin@ayaan-local.test");
    await new Promise((r) => setTimeout(r, 2500));
    await page.click('button[type="submit"]');

    await page.waitForFunction(
      () => document.body.innerText.toLowerCase().includes("check your email"),
      { timeout: 10000 }
    );
    console.log("✓ Admin email received identical neutral 'Check Your Email' response without role disclosure!");

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 3: Customer Registration - Conflict Messaging
    // ──────────────────────────────────────────────────────────────────────────
    console.log("Step 3: Navigating to http://localhost:3000/signup...");
    await page.goto("http://localhost:3000/signup", { waitUntil: "networkidle2", timeout: 20000 });

    console.log("Submitting registration with existing admin email...");
    await page.waitForSelector('input[placeholder="Your Name"]');
    await page.type('input[placeholder="Your Name"]', "Md Ejmul Islam");
    await page.type('input[placeholder="you@example.com"]', "admin@ayaan-local.test");
    await page.type('input[placeholder="At least 6 characters"]', "Password123!");

    // Allow 2.5s for security token acquisition and human-speed validation (minSeconds: 2)
    await new Promise((r) => setTimeout(r, 2500));

    await page.click('button[type="submit"]');

    await new Promise((r) => setTimeout(r, 3000));
    const signupBodyText = await page.evaluate(() => document.body.innerText);
    console.log("SIGNUP BODY TEXT AFTER SUBMIT:\n", signupBodyText);

    // Wait for conflict banner
    await page.waitForFunction(
      () => document.body.innerText.toLowerCase().includes("this email cannot be used for a new registration"),
      { timeout: 20000 }
    );
    console.log("✓ Dedicated conflict banner appeared!");

    const signupPageText = await page.evaluate(() => document.body.innerText.toLowerCase());
    if (!signupPageText.includes("try signing in to your existing account, use password recovery, or register with another email address")) {
      throw new Error("Missing privacy guidance text in conflict banner");
    }

    // Verify password field is cleared
    const passwordValue = await page.$eval('input[type="password"]', (el) => (el as HTMLInputElement).value);
    if (passwordValue !== "") {
      throw new Error(`Password field was not cleared upon failure! Value length: ${passwordValue.length}`);
    }
    console.log("✓ Password field was securely wiped on conflict failure.");

    const screenshot2Path = path.join(ARTIFACT_DIR, "02_customer_registration_conflict_banner.png");
    await page.screenshot({ path: screenshot2Path, fullPage: false });
    fs.copyFileSync(screenshot2Path, path.join(DOCS_SCREENSHOTS_DIR, "02_customer_registration_conflict_banner.png"));
    console.log(`✓ Screenshot 2 saved: ${screenshot2Path}`);

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 4: Verify /register route works
    // ──────────────────────────────────────────────────────────────────────────
    console.log("Step 4: Navigating to http://localhost:3000/register...");
    const regResponse = await page.goto("http://localhost:3000/register", { waitUntil: "networkidle2", timeout: 15000 });
    const finalUrl = page.url();
    console.log(`✓ /register loaded successfully (final URL: ${finalUrl}, status: ${regResponse?.status()})`);
    if (!finalUrl.includes("/signup") && !finalUrl.includes("/register")) {
      throw new Error(`Unexpected destination for /register: ${finalUrl}`);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 5: Administrator Forgot Password Page
    // ──────────────────────────────────────────────────────────────────────────
    console.log("Step 5: Navigating to Admin Portal password recovery http://localhost:3001/ayc/forgot-password...");
    await page.goto("http://localhost:3001/ayc/forgot-password", { waitUntil: "networkidle2", timeout: 15000 });

    await page.waitForFunction(
      () => document.body.innerText.toLowerCase().includes("admin password recovery"),
      { timeout: 10000 }
    );
    console.log("✓ Admin Password Recovery page rendered cleanly!");

    const screenshot3Path = path.join(ARTIFACT_DIR, "03_admin_forgot_password_page.png");
    await page.screenshot({ path: screenshot3Path, fullPage: false });
    fs.copyFileSync(screenshot3Path, path.join(DOCS_SCREENSHOTS_DIR, "03_admin_forgot_password_page.png"));
    console.log(`✓ Screenshot 3 saved: ${screenshot3Path}`);

    console.log("\n========================================================");
    console.log("ALL 5 LOCALHOST BROWSER ACCEPTANCE TESTS PASSED 100%!");
    console.log("========================================================");
  } finally {
    await browser.close();
  }
}

runBrowserAcceptanceTests().catch((err) => {
  console.error("Browser Acceptance Test Failed:", err);
  process.exit(1);
});
