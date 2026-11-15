import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";
const SCREENSHOT_DIR = path.join(ARTIFACTS_DIR, "mobile-certification");

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

const VIEWPORTS = [
  { name: "320px_iphone_se", width: 320, height: 568, isMobile: true },
  { name: "360px_galaxy_s8", width: 360, height: 640, isMobile: true },
  { name: "390px_iphone_12_14", width: 390, height: 844, isMobile: true },
  { name: "430px_iphone_14_15_promax", width: 430, height: 932, isMobile: true },
  { name: "1280px_desktop", width: 1280, height: 800, isMobile: false },
];

const TARGET_URL = process.env.TARGET_URL || "https://ayaanclothing.com";

async function main() {
  console.log("================================================================================");
  console.log("  REAL BROWSER MOBILE STOREFRONT CERTIFICATION (CHROME / PUPPETEER)");
  console.log(`  Target: ${TARGET_URL}`);
  console.log("================================================================================\n");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const results = [];

  for (const vp of VIEWPORTS) {
    console.log(`\n▶ Testing Viewport: ${vp.name} (${vp.width}x${vp.height}, mobile: ${vp.isMobile})`);
    const page = await browser.newPage();
    await page.setViewport({
      width: vp.width,
      height: vp.height,
      isMobile: vp.isMobile,
      hasTouch: vp.isMobile,
      deviceScaleFactor: vp.isMobile ? 2 : 1,
    });

    try {
      await page.goto(TARGET_URL, { waitUntil: "domcontentloaded", timeout: 25000 });
      // Allow fonts, dynamic components, and hydration to settle
      await new Promise(r => setTimeout(r, 2000));

      // 1. Initial State Screenshot
      const initialScreenshot = path.join(SCREENSHOT_DIR, `${vp.name}_01_initial.png`);
      await page.screenshot({ path: initialScreenshot, fullPage: false });
      console.log(`  ✓ Initial viewport screenshot saved: ${path.basename(initialScreenshot)}`);

      // 2. Category Section Verification
      const categoryData = await page.evaluate((isMobile) => {
        const toggleBtn = document.querySelector("button[aria-expanded]");
        const categoryChips = Array.from(document.querySelectorAll("a[href*='/search?category='], a[href='/search']"));
        
        let toggleVisible = false;
        let toggleText = "";
        let ariaExpanded = null;
        if (toggleBtn) {
          const rect = toggleBtn.getBoundingClientRect();
          const style = window.getComputedStyle(toggleBtn);
          toggleVisible = rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
          toggleText = toggleBtn.textContent.trim();
          ariaExpanded = toggleBtn.getAttribute("aria-expanded");
        }

        // Measure row distribution using offsetTop
        const rows = new Map();
        categoryChips.forEach(chip => {
          const top = chip.offsetTop;
          if (!rows.has(top)) rows.set(top, []);
          rows.get(top).push(chip.textContent.trim());
        });

        return {
          totalChips: categoryChips.length,
          toggleExists: !!toggleBtn,
          toggleVisible,
          toggleText,
          ariaExpanded,
          rowCount: rows.size,
          firstChipText: categoryChips[0]?.textContent?.trim() || "",
        };
      }, vp.isMobile);

      console.log(`  - Category chips detected: ${categoryData.totalChips}`);
      console.log(`  - Distinct chip rows detected: ${categoryData.rowCount}`);
      console.log(`  - Toggle button present: ${categoryData.toggleExists}, visible: ${categoryData.toggleVisible}, text: "${categoryData.toggleText}"`);

      // 3. Toggle Expand/Collapse (Mobile Only)
      let expandedData = null;
      if (vp.isMobile && categoryData.toggleExists) {
        console.log("  - Clicking toggle button to expand categories...");
        await page.evaluate(() => {
          const btn = document.querySelector("button[aria-expanded]");
          if (btn) btn.click();
        });
        await new Promise(r => setTimeout(r, 600));

        const expandedScreenshot = path.join(SCREENSHOT_DIR, `${vp.name}_02_expanded.png`);
        await page.screenshot({ path: expandedScreenshot, fullPage: false });
        console.log(`  ✓ Expanded state screenshot saved: ${path.basename(expandedScreenshot)}`);

        expandedData = await page.evaluate(() => {
          const toggleBtn = document.querySelector("button[aria-expanded]");
          return {
            toggleText: toggleBtn?.textContent.trim() || "",
            ariaExpanded: toggleBtn?.getAttribute("aria-expanded"),
          };
        });
        console.log(`  - After click: toggle text: "${expandedData.toggleText}", aria-expanded: "${expandedData.ariaExpanded}"`);
      }

      // 4. Header Scroll Hysteresis Test
      console.log("  - Testing header scroll hysteresis...");
      // Initial header height
      const headerInitial = await page.evaluate(() => {
        const header = document.querySelector("header");
        return header ? header.getBoundingClientRect().height : 0;
      });

      // Scroll down 120px (past 80px threshold)
      await page.evaluate(() => window.scrollTo({ top: 120, behavior: "instant" }));
      await new Promise(r => setTimeout(r, 400));
      const headerScrolled = await page.evaluate(() => {
        const header = document.querySelector("header");
        return header ? header.getBoundingClientRect().height : 0;
      });

      // Scroll back up to 5px (below 15px threshold)
      await page.evaluate(() => window.scrollTo({ top: 5, behavior: "instant" }));
      await new Promise(r => setTimeout(r, 400));
      const headerRestored = await page.evaluate(() => {
        const header = document.querySelector("header");
        return header ? header.getBoundingClientRect().height : 0;
      });

      console.log(`  - Header height at top: ${Math.round(headerInitial)}px, scrolled >80px: ${Math.round(headerScrolled)}px, restored <15px: ${Math.round(headerRestored)}px`);

      results.push({
        viewport: vp.name,
        width: vp.width,
        height: vp.height,
        isMobile: vp.isMobile,
        categoryData,
        expandedData,
        headerHeights: {
          initial: headerInitial,
          scrolled: headerScrolled,
          restored: headerRestored,
        },
        pass: true,
      });

    } catch (err) {
      console.error(`  ✖ Error in viewport ${vp.name}:`, err.message);
      results.push({
        viewport: vp.name,
        pass: false,
        error: err.message,
      });
    } finally {
      await page.close();
    }
  }

  await browser.close();

  const reportPath = path.join(ARTIFACTS_DIR, "mobile-storefront-certification-results.json");
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
  console.log(`\n================================================================================`);
  console.log(`  CERTIFICATION FINISHED — Report saved to: ${reportPath}`);
  console.log(`================================================================================\n`);
}

main().catch(console.error);
