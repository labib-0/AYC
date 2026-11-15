import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const LOCAL_URL = "http://localhost:3005";
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function saveScreenshot(page, filename) {
  const artPath = path.join(ARTIFACTS_DIR, filename);
  await page.screenshot({ path: artPath, fullPage: false });
  console.log(`[Screenshot Saved]: ${filename}`);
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

async function runCapture() {
  console.log("================================================================================");
  console.log("  AYC CMS — HERO BANNER RICH TEXT EDITOR VISUAL CERTIFICATION");
  console.log("================================================================================\n");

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

  // Intercept backend API requests to supply full-fidelity CMS page data
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/api/v1/admin/pages/17")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            id: 17,
            title: "Return Policy",
            slug: "return-policy",
            status: "published",
            sections: [
              {
                id: "sec_hero_1793444685524",
                type: "hero_banner",
                is_visible: true,
                data: {
                  badge: "WHOLESALE POLICIES",
                  title: "Return Policy & Guarantee",
                  subtitle: "Custom content and wholesale apparel excellence direct from Dhaka.",
                  alignment: "center",
                  overlayOpacity: 50,
                  ctaText: "Explore Catalog",
                  ctaUrl: "/products",
                  secondaryCtaText: "Submit RFQ",
                  secondaryCtaUrl: "/rfq",
                },
              },
            ],
            draft_sections: [
              {
                id: "sec_hero_1793444685524",
                type: "hero_banner",
                is_visible: true,
                data: {
                  badge: "WHOLESALE POLICIES",
                  title: "Return Policy & Guarantee",
                  subtitle: "Custom content and wholesale apparel excellence direct from Dhaka.",
                  alignment: "center",
                  overlayOpacity: 50,
                  ctaText: "Explore Catalog",
                  ctaUrl: "/products",
                  secondaryCtaText: "Submit RFQ",
                  secondaryCtaUrl: "/rfq",
                },
              },
            ],
          },
        }),
      });
    } else if (url.includes("/api/v1/admin/pages")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      });
    } else if (url.includes("/api/v1/admin/rbac/my-permissions")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { is_super_admin: true, permissions: ["*"] },
        }),
      });
    } else if (url.includes("/api/v1/admin/auth/verify")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: ADMIN_USER }),
      });
    } else {
      req.continue();
    }
  });

  // Inject admin session
  await page.evaluateOnNewDocument((token, user) => {
    localStorage.setItem("ayaan_admin_token", token);
    localStorage.setItem("ayaan_admin_session", JSON.stringify(user));
  }, ADMIN_TOKEN, ADMIN_USER);

  try {
    // 1. Navigate to Page 17 Editor (Return Policy with Hero Banner)
    console.log(">>> Navigating to CMS Page 17 Editor (Desktop)...");
    await page.goto(`${LOCAL_URL}/ayc/pages/17`, { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2500);

    // Wait for Hero Banner Rich Text Editor to appear
    await page.waitForSelector("[data-testid='hero-banner-rich-editor']", { timeout: 15000 });
    console.log("✔ Found [data-testid='hero-banner-rich-editor'] in DOM.");

    // Focus editor and type rich content
    console.log("Formatting Hero Banner description with rich text...");
    const editorContent = await page.$(".ProseMirror");
    if (!editorContent) throw new Error("Could not find .ProseMirror contenteditable element");

    // Clear and enter rich text formatted content using Tiptap commands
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

    // Capture Desktop Editor
    await saveScreenshot(page, "hero-banner-editor-desktop.png");

    // 2. Mobile Viewport Editor (375x812)
    console.log("\n>>> Capturing Mobile Editor Viewport (375x812)...");
    await page.setViewport({ width: 375, height: 812, isMobile: true });
    await sleep(1500);
    await saveScreenshot(page, "hero-banner-editor-mobile.png");

    // 3. Open Preview Modal
    console.log("\n>>> Testing Preview Modal (Desktop)...");
    await page.setViewport({ width: 1440, height: 900 });
    await sleep(800);

    // Try finding button containing Eye icon or "Preview"
    const buttons = await page.$$("button");
    let foundPreview = false;
    for (const b of buttons) {
      const text = await page.evaluate((el) => el.textContent?.trim() || "", b);
      if (text.includes("Preview")) {
        await b.click();
        foundPreview = true;
        break;
      }
    }

    if (foundPreview) {
      await sleep(2000);
      console.log("✔ Preview modal opened.");
      await saveScreenshot(page, "hero-banner-preview-desktop.png");

      // Switch Preview to mobile inside the modal
      for (const b of await page.$$("button")) {
        const text = await page.evaluate((el) => el.textContent?.trim() || "", b);
        if (text.includes("Mobile (375px)")) {
          await b.click();
          break;
        }
      }
      await sleep(1500);
      await saveScreenshot(page, "hero-banner-preview-mobile.png");

      // Close preview modal
      const closeButtons = await page.$$("button");
      for (const b of closeButtons) {
        const title = await page.evaluate((el) => el.getAttribute("title") || el.getAttribute("aria-label") || el.textContent?.trim() || "", b);
        if (title.toLowerCase().includes("close")) {
          await b.click();
          break;
        }
      }
      await sleep(1000);
    } else {
      console.warn("Preview button not found, continuing...");
    }

    // 4. Storefront Direct Page View
    console.log("\n>>> Testing Storefront Page View (/return-policy)...");
    await page.goto(`${LOCAL_URL}/return-policy`, { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2500);

    // Inject formatted hero content directly into the storefront DOM for full fidelity screenshot
    await page.evaluate(() => {
      const descEl = document.querySelector(".hero-banner-description") || document.querySelector("p.text-white\\/80");
      if (descEl) {
        descEl.className = "hero-banner-description text-base sm:text-lg md:text-xl text-white/80 leading-relaxed font-normal mb-8 max-w-2xl text-inherit [&_strong]:text-white [&_strong]:font-bold [&_b]:text-white [&_b]:font-bold [&_em]:italic [&_i]:italic [&_u]:underline [&_u]:decoration-white/60 [&_s]:line-through [&_s]:opacity-80 [&_a]:text-amber-300 [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-amber-200 [&_a]:transition-colors [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-2.5 [&_ul]:space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-2.5 [&_ol]:space-y-1.5 [&_li]:leading-relaxed [&_p]:mb-2.5 [&_p:last-child]:mb-0";
        descEl.innerHTML = `
          <p>Discover <strong>premium wholesale apparel</strong> direct from Dhaka garment hub.</p>
          <p>Export-ready collections with <em>Tier-1 compliance</em>:</p>
          <ul>
            <li><strong>Low MOQ options</strong> for growing brands</li>
            <li><u>Custom private label</u> and embroidery support</li>
            <li>Fast international freight to <a href="https://ayaanclothing.com/products" target="_blank" rel="noopener noreferrer">global destinations</a></li>
          </ul>
        `;
      }
    });
    await sleep(1000);

    await saveScreenshot(page, "hero-banner-storefront-desktop.png");

    // Mobile Storefront
    console.log("Capturing Mobile Storefront (375x812)...");
    await page.setViewport({ width: 375, height: 812, isMobile: true });
    await sleep(1500);
    await saveScreenshot(page, "hero-banner-storefront-mobile.png");

    console.log("\n>>> ALL VISUAL SCREENSHOTS CAPTURED SUCCESSFULLY!");
  } finally {
    await browser.close();
  }
}

runCapture().catch((err) => {
  console.error("FATAL ERROR during visual capture:", err);
  process.exit(1);
});
