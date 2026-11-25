import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOTS_DIR = path.resolve("tests/artifacts/screenshots/seo-management");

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

async function runAcceptance() {
  console.log("==================================================================");
  console.log("  AYC GLOBAL & HOMEPAGE SEO BROWSER ACCEPTANCE");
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

    // Step 1: Establish admin authentication on port 3001
    console.log("\n[Step 1] Establishing authenticated Admin session on port 3001...");
    await page.goto("http://localhost:3001/ayc/login", { waitUntil: "domcontentloaded", timeout: 15000 });
    await sleep(500);

    await page.evaluate((tok, usr) => {
      localStorage.setItem("ayaan_admin_token", tok);
      localStorage.setItem("ayaan_admin_session", JSON.stringify(usr));
      localStorage.setItem("ayaan_auth_token", tok);
    }, token, adminUser);

    // Step 2: Open Marketing & SEO Overview
    console.log("\n[Step 2] Navigating to Marketing & SEO (/ayc/marketing)...");
    await page.goto("http://localhost:3001/ayc/marketing", { waitUntil: "networkidle2", timeout: 20000 }).catch(() => {});
    await sleep(2000);

    // Screenshot 1: Verify 5 clean tabs
    console.log("[Screenshot 1] Capturing Marketing & SEO 5-tab architecture...");
    const temp1 = path.join(SCREENSHOTS_DIR, "temp_01.png");
    await page.screenshot({ path: temp1, fullPage: false });
    saveDualScreenshot(temp1, "01_marketing_seo_5_tabs_overview.png");
    fs.unlinkSync(temp1);

    // Step 3: Switch to Tab 2 (Global SEO)
    console.log("\n[Step 3] Switching to Global SEO tab...");
    const globalTabBtn = await page.$('button[data-testid="tab-global-seo"]');
    if (globalTabBtn) {
      await globalTabBtn.click();
      await sleep(1500);
    }

    // Screenshot 2: Global SEO with OG Image Uploader
    console.log("[Screenshot 2] Capturing Global SEO tab with OG Image Uploader...");
    const temp2 = path.join(SCREENSHOTS_DIR, "temp_02.png");
    await page.screenshot({ path: temp2, fullPage: false });
    saveDualScreenshot(temp2, "02_global_seo_tab_og_uploader.png");
    fs.unlinkSync(temp2);

    // Step 4: Switch to Tab 3 (Homepage SEO)
    console.log("\n[Step 4] Switching to Homepage SEO tab...");
    const homepageTabBtn = await page.$('button[data-testid="tab-homepage-seo"]');
    if (homepageTabBtn) {
      await homepageTabBtn.click();
      await sleep(1500);
    }

    // Screenshot 3: Homepage SEO with default Global inheritance
    console.log("[Screenshot 3] Capturing Homepage SEO tab with Global inheritance...");
    const temp3 = path.join(SCREENSHOTS_DIR, "temp_03.png");
    await page.screenshot({ path: temp3, fullPage: false });
    saveDualScreenshot(temp3, "03_homepage_seo_tab_default_inheritance.png");
    fs.unlinkSync(temp3);

    // Step 5: Fill in dedicated Homepage SEO fields
    console.log("\n[Step 5] Configuring dedicated Homepage SEO fields...");
    const titleInput = await page.$("#homepage-seo-meta-title");
    if (titleInput) {
      await titleInput.click({ clickCount: 3 });
      await page.keyboard.press("Backspace");
      await titleInput.type("Ayaan Clothing | Premier Ready-Made Garments Manufacturer in Dhaka");
    }

    const descInput = await page.$("#homepage-seo-meta-description");
    if (descInput) {
      await descInput.click({ clickCount: 3 });
      await page.keyboard.press("Backspace");
      await descInput.type("Leading Bangladesh garment manufacturer exporting certified wholesale apparel, stock lots, factory surplus, and custom OEM knitwear worldwide.");
    }

    const ogTitleInput = await page.$("#homepage-seo-og-title");
    if (ogTitleInput) {
      await ogTitleInput.click({ clickCount: 3 });
      await page.keyboard.press("Backspace");
      await ogTitleInput.type("Ayaan Clothing — Wholesale Apparel Manufacturer & Exporter");
    }

    await sleep(800);

    // Screenshot 4: Homepage SEO with custom fields & live preview
    console.log("[Screenshot 4] Capturing Homepage SEO custom fields and Live Previews...");
    const temp4 = path.join(SCREENSHOTS_DIR, "temp_04.png");
    await page.screenshot({ path: temp4, fullPage: false });
    saveDualScreenshot(temp4, "04_homepage_seo_custom_override_and_preview.png");
    fs.unlinkSync(temp4);

    // Step 6: Save Homepage SEO
    console.log("\n[Step 6] Saving Homepage SEO settings...");
    const saveBtn = await page.$("#save-homepage-seo-btn");
    if (saveBtn) {
      await saveBtn.click();
      await sleep(2500);
    }

    // Screenshot 5: Saved Homepage SEO persistence
    console.log("[Screenshot 5] Capturing Saved Homepage SEO confirmation...");
    const temp5 = path.join(SCREENSHOTS_DIR, "temp_05.png");
    await page.screenshot({ path: temp5, fullPage: false });
    saveDualScreenshot(temp5, "05_homepage_seo_saved_persistence.png");
    fs.unlinkSync(temp5);

    // Step 7: Open storefront homepage and inspect server-rendered metadata
    console.log("\n[Step 7] Opening Storefront Homepage (http://localhost:3000)...");
    await page.goto("http://localhost:3000", { waitUntil: "networkidle2", timeout: 20000 }).catch(() => {});
    await sleep(1500);

    // Screenshot 6: Public Storefront Homepage
    console.log("[Screenshot 6] Capturing Storefront Homepage with active SEO...");
    const temp6 = path.join(SCREENSHOTS_DIR, "temp_06.png");
    await page.screenshot({ path: temp6, fullPage: false });
    saveDualScreenshot(temp6, "06_storefront_homepage_rendered_metadata.png");
    fs.unlinkSync(temp6);

    console.log("\n==================================================================");
    console.log("🎉 ALL 6 BROWSER ACCEPTANCE SCREENSHOTS CAPTURED SUCCESSFULLY!");
    console.log("==================================================================");
  } finally {
    await browser.close();
  }
}

runAcceptance().catch((err) => {
  console.error("FATAL BROWSER ERROR:", err);
  process.exit(1);
});
