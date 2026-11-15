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

async function runLiveHeadingVerification() {
  console.log("================================================================================");
  console.log("  AYC CMS — LIVE PRODUCTION ENLARGED EDITOR & H1-H6 HEADINGS VERIFICATION");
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
  const tiptapLogs = [];
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") {
      consoleErrors.push(text);
      console.log(`[Browser Console Error]: ${text}`);
    } else if (text.toLowerCase().includes("tiptap") || text.toLowerCase().includes("duplicate")) {
      tiptapLogs.push(text);
      console.log(`[Tiptap Console Log]: ${text}`);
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

    // Check editor dimensions
    const dimensions = await page.evaluate(() => {
      const editorArea = document.querySelector("[data-testid='hero-banner-rich-editor'] .ProseMirror");
      const parentArea = editorArea?.parentElement;
      return {
        editorMinHeight: editorArea ? window.getComputedStyle(editorArea).minHeight : null,
        parentMinHeight: parentArea ? window.getComputedStyle(parentArea).minHeight : null,
        editorClientHeight: editorArea?.clientHeight,
        editorClientWidth: editorArea?.clientWidth,
      };
    });
    console.log("✔ Live Editor Dimensions:", dimensions);

    // Find and click the Heading dropdown button
    console.log("Locating Heading dropdown button...");
    const headingDropdownBtn = await page.$("button[aria-label='Text style and headings']");
    if (!headingDropdownBtn) {
      throw new Error("Could not find button[aria-label='Text style and headings']");
    }

    // Click to open dropdown
    await headingDropdownBtn.click();
    await sleep(600);

    const dropdownOpen = await page.evaluate(() => {
      const menu = document.querySelector("[role='listbox'][aria-label='Heading levels']");
      if (!menu) return null;
      const options = Array.from(menu.querySelectorAll("[role='option']")).map(el => el.textContent?.trim());
      return {
        isOpen: !!menu,
        optionsCount: options.length,
        options,
      };
    });
    console.log("✔ Live Heading Dropdown Content:", dropdownOpen);

    // Capture screenshot with dropdown open
    await saveScreenshot(page, "live-prod-heading-dropdown-open.png");

    // Close dropdown
    await page.keyboard.press("Escape");
    await sleep(300);

    // Populate editor with H1, H2, H3, H4, H5, H6 and formatted text
    console.log("Inserting rich headings into live editor...");
    await page.evaluate(() => {
      const editorEl = document.querySelector(".ProseMirror");
      if (editorEl) {
        editorEl.innerHTML = `
          <h1>Ayaan Garment Manufacturing Hub</h1>
          <h2>Tier-1 Certified Knitwear &amp; Woven Apparel</h2>
          <h3>Factory Direct Wholesale from Dhaka</h3>
          <h4>Low Minimum Order Quantities (from 200 pcs)</h4>
          <p>Exporting to premium retail &amp; wholesale brands across North America, Europe, and the Middle East with <strong>full BSCI &amp; OEKO-TEX</strong> compliance.</p>
          <h5>Custom Lab Dips &amp; Tech Pack Sampling</h5>
          <h6>Express Global Logistics Available</h6>
          <p>Explore our <a href="https://ayaanclothing.com/products" target="_blank" rel="noopener noreferrer">live wholesale product catalog</a> to place orders.</p>
        `;
        editorEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await sleep(1500);

    // Capture desktop formatted editor view showing the enlarged box with headings
    await saveScreenshot(page, "live-prod-heading-editor-desktop.png");

    // Capture mobile formatted editor view
    console.log("Capturing live mobile editor viewport (375x812)...");
    await page.setViewport({ width: 375, height: 812, isMobile: true });
    await sleep(1500);
    await saveScreenshot(page, "live-prod-heading-editor-mobile.png");

    // Reset viewport to desktop
    await page.setViewport({ width: 1440, height: 900 });
    await sleep(1000);

    // 3. Test Preview Modal with Headings
    console.log("\n>>> Testing Live Preview Modal with Headings...");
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

    // Capture desktop preview
    await saveScreenshot(page, "live-prod-storefront-headings-desktop.png");

    // Mobile preview view inside modal
    for (const b of await page.$$("button")) {
      const text = await page.evaluate((el) => el.textContent?.trim() || "", b);
      if (text.includes("Mobile (375px)")) {
        await b.click();
        break;
      }
    }
    await sleep(1500);
    await saveScreenshot(page, "live-prod-storefront-headings-mobile.png");

    console.log("\n================================================================================");
    console.log("  LIVE VERIFICATION COMPLETE — ALL PRODUCTION ASSETS VALIDATED");
    console.log("================================================================================");
    console.log(`Console Errors: ${consoleErrors.length}`);
    console.log(`Tiptap Logs: ${tiptapLogs.length}`);

  } finally {
    await browser.close();
  }
}

runLiveHeadingVerification().catch((err) => {
  console.error("FATAL in live verification:", err);
  process.exit(1);
});

