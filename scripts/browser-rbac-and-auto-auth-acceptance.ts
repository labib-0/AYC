import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACT_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const DOCS_SCREENSHOTS_DIR = path.join(process.cwd(), "tests/artifacts/screenshots/rbac-least-privilege");

fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
fs.mkdirSync(DOCS_SCREENSHOTS_DIR, { recursive: true });

async function runBrowserAcceptanceTests() {
  console.log("==================================================================");
  console.log("🚀 AYC BROWSER ACCEPTANCE: RBAC LEAST-PRIVILEGE & CUSTOMER AUTO-AUTH");
  console.log("==================================================================");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--window-size=1280,900"],
    defaultViewport: { width: 1280, height: 900 },
  });

  try {
    const page = await browser.newPage();
    page.on("console", (msg) => console.log("PAGE LOG:", msg.text()));
    page.on("pageerror", (err: any) => console.log("PAGE ERROR:", err?.message || err));

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 1: Customer Registration Auto-Authentication
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n[Step 1] Testing Customer Registration Auto-Authentication...");
    await page.goto("http://localhost:3000/signup", { waitUntil: "networkidle2", timeout: 20000 });

    const customerEmail = `auto_auth_${Date.now()}@ayaanclothing.com`;
    console.log(`Entering registration details for: ${customerEmail}`);

    await page.waitForSelector('input[placeholder="Your Name"]', { timeout: 10000 });
    await page.type('input[placeholder="Your Name"]', "Auto Auth Client");
    await page.type('input[placeholder="you@example.com"]', customerEmail);
    await page.type('input[placeholder="At least 6 characters"]', "CustomerPass123!");

    // Allow 2.5s for security token acquisition & anti-bot minSeconds
    await new Promise((r) => setTimeout(r, 2500));

    console.log("Submitting registration form...");
    await page.click('button[type="submit"]');

    console.log("Waiting for redirection to /dashboard...");
    await page.waitForFunction(
      () => window.location.pathname === "/dashboard",
      { timeout: 15000 }
    );

    const currentUrl = page.url();
    console.log(`✓ Successfully redirected to: ${currentUrl}`);

    // Wait for customer dashboard layout
    await page.waitForFunction(
      () => document.body.innerText.includes("Auto Auth Client") || document.body.innerText.includes("Dashboard") || document.body.innerText.includes("Please verify your email"),
      { timeout: 10000 }
    );

    const dashboardBody = await page.evaluate(() => document.body.innerText);
    if (dashboardBody.includes("Please log in with a customer account to continue.")) {
      throw new Error("REGRESSION: 'Please log in with a customer account to continue.' flash notice detected on customer dashboard!");
    }

    const screenshot1Path = path.join(ARTIFACT_DIR, "01_customer_registration_auto_auth_dashboard.png");
    await page.screenshot({ path: screenshot1Path, fullPage: false });
    fs.copyFileSync(screenshot1Path, path.join(DOCS_SCREENSHOTS_DIR, "01_customer_registration_auto_auth_dashboard.png"));
    console.log(`✓ Screenshot 1 saved: ${screenshot1Path}`);

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 2: Administrator Login with Product Upload Staff (product.view only)
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n[Step 2] Testing Admin Login with Product Upload Role...");
    await page.goto("http://localhost:3001/ayc/login", { waitUntil: "networkidle2", timeout: 20000 });

    console.log("Logging in as upload@ayaan-local.test...");
    await page.waitForSelector('input[type="email"]', { timeout: 10000 });
    await page.type('input[type="email"]', "upload@ayaan-local.test");
    await page.type('input[type="password"]', "UploadLocal!12345");

    await new Promise((r) => setTimeout(r, 2500));
    await page.click('button[type="submit"]');

    // Wait for navigation into admin area
    await page.waitForFunction(
      () => window.location.pathname.startsWith("/ayc") && window.location.pathname !== "/ayc/login",
      { timeout: 15000 }
    );

    // Navigate directly to Products page to inspect sidebar and products catalog
    console.log("Navigating to http://localhost:3001/ayc/products...");
    await page.goto("http://localhost:3001/ayc/products", { waitUntil: "networkidle2", timeout: 15000 });

    // Wait for Products table or header
    await page.waitForFunction(
      () => document.body.innerText.includes("Products") && document.body.innerText.includes("Manage your wholesale product catalog"),
      { timeout: 10000 }
    );

    // Verify sidebar items
    const sidebarText = await page.evaluate(() => {
      const aside = document.querySelector('aside[aria-label="Admin Navigation Sidebar"]') || document.querySelector("aside");
      return aside ? (aside as HTMLElement).innerText : document.body.innerText;
    });

    console.log("Inspecting sidebar items for Product Upload role...");
    console.log("Extracted sidebar text snippet:", sidebarText.slice(0, 300));
    if (!sidebarText.includes("Products")) {
      throw new Error("ERROR: Products nav item is missing from sidebar!");
    }
    if (sidebarText.includes("Inventory")) {
      throw new Error("LEAST-PRIVILEGE DEFECT: Inventory nav item is incorrectly visible in sidebar for product_upload role!");
    }
    if (sidebarText.includes("Orders") || sidebarText.includes("Customers") || sidebarText.includes("Roles & Permissions")) {
      throw new Error("LEAST-PRIVILEGE DEFECT: Unauthorized modules visible in sidebar!");
    }
    console.log("✓ Sidebar contains strictly permitted 'Products' module. 'Inventory' and other modules are completely hidden.");

    const screenshot2Path = path.join(ARTIFACT_DIR, "02_admin_product_upload_sidebar_products_only.png");
    await page.screenshot({ path: screenshot2Path, fullPage: false });
    fs.copyFileSync(screenshot2Path, path.join(DOCS_SCREENSHOTS_DIR, "02_admin_product_upload_sidebar_products_only.png"));
    console.log(`✓ Screenshot 2 saved: ${screenshot2Path}`);

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 3: Direct URL Protection Gate (/ayc/inventory)
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n[Step 3] Testing Direct URL Gate on http://localhost:3001/ayc/inventory...");
    await page.goto("http://localhost:3001/ayc/inventory", { waitUntil: "networkidle2", timeout: 15000 });
    await new Promise((r) => setTimeout(r, 2000));

    const gateText = await page.evaluate(() => document.body.innerText);
    console.log("Current page URL:", page.url());
    console.log("Current page text snippet:\n", gateText.slice(0, 500));

    if (!gateText.toUpperCase().includes("HTTP 403") || !gateText.toUpperCase().includes("ACCESS FORBIDDEN")) {
      throw new Error(`ERROR: Expected HTTP 403 — Access Forbidden banner on /ayc/inventory! Got:\n${gateText.slice(0, 300)}`);
    }
    console.log("✓ AdminPageGate successfully intercepted direct navigation to /ayc/inventory with HTTP 403 Access Forbidden!");

    const screenshot3Path = path.join(ARTIFACT_DIR, "03_admin_product_upload_inventory_403_gate.png");
    await page.screenshot({ path: screenshot3Path, fullPage: false });
    fs.copyFileSync(screenshot3Path, path.join(DOCS_SCREENSHOTS_DIR, "03_admin_product_upload_inventory_403_gate.png"));
    console.log(`✓ Screenshot 3 saved: ${screenshot3Path}`);

    // ──────────────────────────────────────────────────────────────────────────
    // STEP 4: Product Catalog View-Only Actions & Controls Gate
    // ──────────────────────────────────────────────────────────────────────────
    console.log("\n[Step 4] Testing Product Catalog Action Controls on /ayc/products...");
    await page.goto("http://localhost:3001/ayc/products", { waitUntil: "networkidle2", timeout: 15000 });

    // Verify Add Product button is NOT rendered
    const hasAddProduct = await page.$("#btn-add-product-contextual");
    if (hasAddProduct) {
      throw new Error("ERROR: Add Product button is visible to user without product.create permission!");
    }
    console.log("✓ Verified: Add Product button is NOT rendered.");

    // Verify Trash button is NOT rendered
    const hasTrashBtn = await page.$("#btn-view-trashed-products");
    if (hasTrashBtn) {
      throw new Error("ERROR: Trash button is visible to user without product.delete/restore permission!");
    }
    console.log("✓ Verified: Trash button is NOT rendered.");

    // Open first product row action dropdown
    console.log("Opening row action menu...");
    const menuButton = await page.waitForSelector('button[aria-label^="Actions for "]', { timeout: 10000 });
    if (menuButton) {
      await menuButton.click();
      await new Promise((r) => setTimeout(r, 600));

      // Inspect open menu items
      const menuText = await page.evaluate(() => {
        const menus = document.querySelectorAll('[role="menu"]');
        let combined = "";
        menus.forEach((m) => (combined += (m as HTMLElement).innerText + "\n"));
        return combined;
      });

      console.log("Menu text:\n", menuText);

      if (menuText.includes("Edit Product")) {
        throw new Error("ERROR: 'Edit Product' is visible without product.edit permission!");
      }
      if (menuText.includes("Delete")) {
        throw new Error("ERROR: 'Delete' is visible without product.delete permission!");
      }
      if (menuText.includes("Adjust Stock")) {
        throw new Error("ERROR: 'Adjust Stock' is visible without inventory.adjust permission!");
      }
      if (menuText.includes("Stock Movement History")) {
        throw new Error("ERROR: 'Stock Movement History' is visible without inventory.audit permission!");
      }
      if (menuText.includes("Mark as Sold Out")) {
        throw new Error("ERROR: 'Mark as Sold Out' is visible without product.edit permission!");
      }
      if (menuText.includes("Publish") || menuText.includes("Unpublish")) {
        throw new Error("ERROR: 'Publish/Unpublish' is visible without product.publish permission!");
      }

      console.log("✓ Row action menu contains only authorized view operations (e.g. Offer Sheet, View Storefront).");
    }

    const screenshot4Path = path.join(ARTIFACT_DIR, "04_admin_product_upload_read_only_action_menu.png");
    await page.screenshot({ path: screenshot4Path, fullPage: false });
    fs.copyFileSync(screenshot4Path, path.join(DOCS_SCREENSHOTS_DIR, "04_admin_product_upload_read_only_action_menu.png"));
    console.log(`✓ Screenshot 4 saved: ${screenshot4Path}`);

    console.log("\n==================================================================");
    console.log("🎉 ALL BROWSER ACCEPTANCE TESTS PASSED SUCCESSFULLY!");
    console.log("==================================================================");
  } finally {
    await browser.close();
  }
}

runBrowserAcceptanceTests().catch((err) => {
  console.error("Browser Acceptance Test Failed:", err);
  process.exit(1);
});
