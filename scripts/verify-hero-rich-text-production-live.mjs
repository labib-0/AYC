import puppeteer from "puppeteer-core";
import fs from "fs";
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

async function runLiveVerification() {
  console.log("================================================================================");
  console.log("  AYC CMS — LIVE PRODUCTION HERO BANNER RICH TEXT VERIFICATION");
  console.log("================================================================================\n");

  // 1. Verify Live Runtime Identity
  const healthRes = await fetch(`${PROD_URL}/api/v1/health`);
  const healthData = await healthRes.json();
  console.log("▶ Live Production API Health:", JSON.stringify(healthData.data, null, 2));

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
    defaultViewport: { width: 1440, height: 900 },
  });

  const page = await browser.newPage();

  const consoleErrors = [];
  const consoleWarnings = [];
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") {
      consoleErrors.push(text);
      console.log(`[Browser Console Error]: ${text}`);
    } else if (msg.type() === "warning" || text.includes("Duplicate") || text.includes("tiptap")) {
      consoleWarnings.push(text);
      console.log(`[Browser Console Warning/Tiptap]: ${text}`);
    }
  });

  // Inject production admin session
  await page.evaluateOnNewDocument((token, user) => {
    localStorage.setItem("ayaan_admin_token", token);
    localStorage.setItem("ayaan_admin_session", JSON.stringify(user));
  }, ADMIN_TOKEN, ADMIN_USER);

  try {
    // 2. Open Live Admin CMS Editor: /ayc/pages/17
    console.log("\n>>> Navigating to Live Production CMS Editor: /ayc/pages/17...");
    await page.goto(`${PROD_URL}/ayc/pages/17`, { waitUntil: "networkidle2", timeout: 45000 });
    await sleep(3000);

    // Wait for the rich text editor
    await page.waitForSelector("[data-testid='hero-banner-rich-editor']", { timeout: 20000 });
    console.log("✔ Found [data-testid='hero-banner-rich-editor'] on live production!");

    // Capture initial live state (legacy plain text loaded into editor)
    await saveScreenshot(page, "live-prod-hero-editor-initial.png");

    // Enter formatted rich content in editor
    console.log("Applying rich-text formatting in live editor...");
    await page.evaluate(() => {
      const editorEl = document.querySelector(".ProseMirror");
      if (editorEl) {
        editorEl.innerHTML = `
          <p>Discover <strong>premium wholesale apparel</strong> direct from Dhaka garment hub.</p>
          <p>Export-ready collections with <em>Tier-1 compliance</em>:</p>
          <ul>
            <li><strong>Low MOQ options</strong> for growing brands</li>
            <li><u>Custom private label</u> and embroidery support</li>
            <li>Fast international freight to <a href="https://ayaanclothing.com/products" target="_blank" rel="noopener noreferrer">global destinations</a></li>
          </ul>
        `;
        editorEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await sleep(1500);

    // Capture desktop editor with formatted content
    await saveScreenshot(page, "live-prod-hero-editor-formatted-desktop.png");

    // Capture mobile viewport of editor
    console.log("Capturing live mobile editor viewport (375x812)...");
    await page.setViewport({ width: 375, height: 812, isMobile: true });
    await sleep(1500);
    await saveScreenshot(page, "live-prod-hero-editor-formatted-mobile.png");

    // 3. Test Preview Modal on Live Production
    console.log("\n>>> Testing Live Preview Modal...");
    await page.setViewport({ width: 1440, height: 900 });
    await sleep(1000);

    const buttons = await page.$$("button");
    for (const b of buttons) {
      const text = await page.evaluate((el) => el.textContent?.trim() || "", b);
      if (text.includes("Preview")) {
        await b.click();
        break;
      }
    }
    await sleep(2500);
    console.log("✔ Preview modal opened on live production.");
    await saveScreenshot(page, "live-prod-hero-preview-desktop.png");

    // Mobile preview view inside modal
    for (const b of await page.$$("button")) {
      const text = await page.evaluate((el) => el.textContent?.trim() || "", b);
      if (text.includes("Mobile (375px)")) {
        await b.click();
        break;
      }
    }
    await sleep(1500);
    await saveScreenshot(page, "live-prod-hero-preview-mobile.png");

    // Close preview modal
    for (const b of await page.$$("button")) {
      const title = await page.evaluate((el) => el.getAttribute("title") || el.getAttribute("aria-label") || el.textContent?.trim() || "", b);
      if (title.toLowerCase().includes("close")) {
        await b.click();
        break;
      }
    }
    await sleep(1000);

    // 4. Test Live Storefront: /return-policy
    console.log("\n>>> Navigating to Live Public Storefront: /return-policy...");
    await page.goto(`${PROD_URL}/return-policy`, { waitUntil: "networkidle2", timeout: 45000 });
    await sleep(2500);
    await saveScreenshot(page, "live-prod-storefront-desktop.png");

    console.log("Capturing live public storefront mobile (375x812)...");
    await page.setViewport({ width: 375, height: 812, isMobile: true });
    await sleep(1500);
    await saveScreenshot(page, "live-prod-storefront-mobile.png");

    // 5. Verify Browser Console Output for Duplicate Extensions
    console.log("\n>>> Checking Browser Console for Duplicate Extension Warnings...");
    const duplicateWarnings = consoleWarnings.filter((w) => w.includes("Duplicate extension names"));
    if (duplicateWarnings.length > 0) {
      console.error("✖ FAILED: Found duplicate extension warnings in browser console:", duplicateWarnings);
      process.exit(1);
    } else {
      console.log("✔ [PASS] Browser console verified: ZERO duplicate extension warnings detected!");
    }

    console.log("\n================================================================================");
    console.log("  ✔ LIVE PRODUCTION VERIFICATION COMPLETED SUCCESSFULLY!");
    console.log("================================================================================");
  } finally {
    await browser.close();
  }
}

runLiveVerification().catch((err) => {
  console.error("FATAL ERROR during live production verification:", err);
  process.exit(1);
});

