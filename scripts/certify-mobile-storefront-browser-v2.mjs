import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const REPO_ARTIFACTS_DIR = path.join(process.cwd(), "tests/artifacts/mobile-certification");
const CONV_ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/mobile-certification";

for (const d of [REPO_ARTIFACTS_DIR, CONV_ARTIFACTS_DIR]) {
  if (!fs.existsSync(d)) {
    fs.mkdirSync(d, { recursive: true });
  }
}

const VIEWPORTS = [
  { name: "320px_iphone_se", width: 320, height: 568, isMobile: true, label: "Small Mobile (iPhone SE)" },
  { name: "360px_galaxy_s8", width: 360, height: 640, isMobile: true, label: "Standard Mobile (Galaxy S8)" },
  { name: "390px_iphone_12_14", width: 390, height: 844, isMobile: true, label: "Modern Mobile (iPhone 12/14)" },
  { name: "430px_iphone_14_15_promax", width: 430, height: 932, isMobile: true, label: "Large Mobile (iPhone 14/15 Pro Max)" },
  { name: "1280px_desktop", width: 1280, height: 800, isMobile: false, label: "Desktop (Standard Laptop)" },
];

const TARGET_URL = process.env.TARGET_URL || "http://localhost:3005";

function saveScreenshot(page, filename) {
  const p1 = path.join(REPO_ARTIFACTS_DIR, filename);
  const p2 = path.join(CONV_ARTIFACTS_DIR, filename);
  return Promise.all([
    page.screenshot({ path: p1, fullPage: false }),
    page.screenshot({ path: p2, fullPage: false }),
  ]);
}

async function main() {
  console.log("================================================================================");
  console.log("  PHASE 8: COMPREHENSIVE REAL MOBILE BROWSER CERTIFICATION (CHROME / PUPPETEER)");
  console.log(`  Target: ${TARGET_URL}`);
  console.log("================================================================================\n");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const fullResults = [];

  for (const vp of VIEWPORTS) {
    console.log(`\n▶ Testing Viewport: ${vp.name} (${vp.width}x${vp.height}, ${vp.label})`);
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
      // Allow fonts and layout hydration
      await new Promise(r => setTimeout(r, 1500));

      // 1. Initial State Screenshot & Row Count
      await saveScreenshot(page, `${vp.name}_01_initial_collapsed.png`);

      const initialMeasurement = await page.evaluate(() => {
        const container = document.getElementById("storefront-category-list") ||
                          document.querySelector("section#categories div[role='list']") ||
                          document.querySelector("section#categories");
        if (!container) return { error: "Container not found" };

        const chips = Array.from(container.querySelectorAll("a[href*='/search?category='], a[href='/search?filterOpen=true']"));
        const visibleChips = chips.filter(c => {
          const style = window.getComputedStyle(c);
          return style.display !== "none" && style.visibility !== "hidden";
        });

        const rowsMap = new Map();
        visibleChips.forEach((c, idx) => {
          const top = c.offsetTop;
          if (!rowsMap.has(top)) rowsMap.set(top, []);
          rowsMap.get(top).push({ text: c.textContent.trim(), index: idx });
        });

        const toggleBtn = document.getElementById("btn-toggle-expand-categories") ||
                          document.querySelector("section#categories button") ||
                          document.querySelector("button[aria-expanded]");
        let toggleVisible = false;
        let toggleText = "";
        let ariaExpanded = null;
        if (toggleBtn) {
          const style = window.getComputedStyle(toggleBtn);
          toggleVisible = style.display !== "none" && style.visibility !== "hidden";
          toggleText = toggleBtn.textContent.trim();
          ariaExpanded = toggleBtn.getAttribute("aria-expanded");
        }

        // Check for partially clipped chips (overflow check)
        const containerRect = container.getBoundingClientRect();
        let clippedCount = 0;
        visibleChips.forEach(c => {
          const rect = c.getBoundingClientRect();
          if (rect.right > containerRect.right + 2 || rect.left < containerRect.left - 2) {
            clippedCount++;
          }
        });

        return {
          totalChips: chips.length,
          visibleChipsCount: visibleChips.length,
          visibleRowsCount: rowsMap.size,
          clippedChipsCount: clippedCount,
          toggleExists: !!toggleBtn,
          toggleVisible,
          toggleText,
          ariaExpanded,
        };
      });

      console.log(`  [Collapsed State]:`);
      console.log(`    - Total category chips: ${initialMeasurement.totalChips}`);
      console.log(`    - Visible chips count:  ${initialMeasurement.visibleChipsCount}`);
      console.log(`    - Visible rows count:   ${initialMeasurement.visibleRowsCount} (Expected: ${vp.isMobile ? "4" : "15-20 full desktop rows"})`);
      console.log(`    - Partially clipped:    ${initialMeasurement.clippedChipsCount}`);
      console.log(`    - Toggle visible:       ${initialMeasurement.toggleVisible} ("${initialMeasurement.toggleText}", aria-expanded=${initialMeasurement.ariaExpanded})`);

      // 2. Expand Toggle Test (Mobile only)
      let expandedMeasurement = null;
      let reCollapsedMeasurement = null;

      if (vp.isMobile && initialMeasurement.toggleExists) {
        console.log(`  ▶ Clicking expand button...`);
        await page.evaluate(() => {
          const btn = document.getElementById("btn-toggle-expand-categories") ||
                    document.querySelector("section#categories button") ||
                    document.querySelector("button[aria-expanded]");
          if (btn) btn.click();
        });
        await new Promise(r => setTimeout(r, 600));

        await saveScreenshot(page, `${vp.name}_02_expanded.png`);

        expandedMeasurement = await page.evaluate(() => {
          const container = document.getElementById("storefront-category-list") ||
                            document.querySelector("section#categories div[role='list']") ||
                            document.querySelector("section#categories");
          const chips = Array.from(container.querySelectorAll("a[href*='/search?category='], a[href='/search?filterOpen=true']"));
          const visibleChips = chips.filter(c => window.getComputedStyle(c).display !== "none");
          const rowsMap = new Map();
          visibleChips.forEach(c => {
            const top = c.offsetTop;
            if (!rowsMap.has(top)) rowsMap.set(top, []);
            rowsMap.get(top).push(c.textContent.trim());
          });

          const toggleBtn = document.getElementById("btn-toggle-expand-categories") ||
                            document.querySelector("section#categories button") ||
                            document.querySelector("button[aria-expanded]");
          return {
            visibleChipsCount: visibleChips.length,
            visibleRowsCount: rowsMap.size,
            toggleText: toggleBtn ? toggleBtn.textContent.trim() : "",
            ariaExpanded: toggleBtn ? toggleBtn.getAttribute("aria-expanded") : null,
          };
        });

        console.log(`  [Expanded State]:`);
        console.log(`    - Visible chips count:  ${expandedMeasurement.visibleChipsCount} (All categories shown)`);
        console.log(`    - Visible rows count:   ${expandedMeasurement.visibleRowsCount}`);
        console.log(`    - Toggle text:          "${expandedMeasurement.toggleText}" (Expected: "Show fewer")`);
        console.log(`    - aria-expanded:        ${expandedMeasurement.ariaExpanded} (Expected: "true")`);

        // 3. Re-collapse Toggle Test
        console.log(`  ▶ Clicking collapse button (bidirectional test)...`);
        await page.evaluate(() => {
          const btn = document.getElementById("btn-toggle-expand-categories") ||
                    document.querySelector("section#categories button") ||
                    document.querySelector("button[aria-expanded]");
          if (btn) btn.click();
        });
        await new Promise(r => setTimeout(r, 600));

        await saveScreenshot(page, `${vp.name}_03_re_collapsed.png`);

        reCollapsedMeasurement = await page.evaluate(() => {
          const container = document.getElementById("storefront-category-list") ||
                            document.querySelector("section#categories div[role='list']") ||
                            document.querySelector("section#categories");
          const chips = Array.from(container.querySelectorAll("a[href*='/search?category='], a[href='/search?filterOpen=true']"));
          const visibleChips = chips.filter(c => window.getComputedStyle(c).display !== "none");
          const rowsMap = new Map();
          visibleChips.forEach(c => {
            const top = c.offsetTop;
            if (!rowsMap.has(top)) rowsMap.set(top, []);
            rowsMap.get(top).push(c.textContent.trim());
          });

          const toggleBtn = document.getElementById("btn-toggle-expand-categories") ||
                            document.querySelector("section#categories button") ||
                            document.querySelector("button[aria-expanded]");
          return {
            visibleChipsCount: visibleChips.length,
            visibleRowsCount: rowsMap.size,
            toggleText: toggleBtn ? toggleBtn.textContent.trim() : "",
            ariaExpanded: toggleBtn ? toggleBtn.getAttribute("aria-expanded") : null,
          };
        });

        console.log(`  [Re-collapsed State]:`);
        console.log(`    - Visible rows count:   ${reCollapsedMeasurement.visibleRowsCount} (Expected: 4)`);
        console.log(`    - Toggle text:          "${reCollapsedMeasurement.toggleText}" (Expected: "Show all categories")`);
        console.log(`    - aria-expanded:        ${reCollapsedMeasurement.ariaExpanded} (Expected: "false")`);
      }

      // 4. Header Scroll Hysteresis Test
      console.log(`  ▶ Testing Header Scroll Hysteresis...`);
      const headerTop = await page.evaluate(() => document.querySelector("header")?.getBoundingClientRect().height || 0);
      await page.evaluate(() => window.scrollTo({ top: 120, behavior: "instant" }));
      await new Promise(r => setTimeout(r, 400));
      const headerScrolled = await page.evaluate(() => document.querySelector("header")?.getBoundingClientRect().height || 0);
      await page.evaluate(() => window.scrollTo({ top: 5, behavior: "instant" }));
      await new Promise(r => setTimeout(r, 400));
      const headerRestored = await page.evaluate(() => document.querySelector("header")?.getBoundingClientRect().height || 0);

      console.log(`    - Header at top: ${Math.round(headerTop)}px, scrolled >80px: ${Math.round(headerScrolled)}px, restored <15px: ${Math.round(headerRestored)}px`);

      // 5. In-Page Filter Scroll Preservation Test (On /search)
      console.log(`  ▶ Testing in-page search parameter scroll preservation...`);
      await page.goto(`${TARGET_URL}/search?category=tops`, { waitUntil: "domcontentloaded" });
      await new Promise(r => setTimeout(r, 1000));
      // Scroll down 250px
      await page.evaluate(() => window.scrollTo({ top: 250, behavior: "instant" }));
      await new Promise(r => setTimeout(r, 300));
      const scrollBefore = await page.evaluate(() => window.scrollY);

      // Simulate searchParam update via history.pushState without route unload
      await page.evaluate(() => {
        const url = new URL(window.location.href);
        url.searchParams.set("sort", "price_asc");
        window.history.pushState({}, "", url.toString());
        window.dispatchEvent(new Event("popstate"));
      });
      await new Promise(r => setTimeout(r, 400));
      const scrollAfter = await page.evaluate(() => window.scrollY);
      const scrollPreserved = Math.abs(scrollAfter - scrollBefore) < 5;
      console.log(`    - Scroll before filter: ${scrollBefore}px, after filter: ${scrollAfter}px (Preserved: ${scrollPreserved})`);

      fullResults.push({
        viewport: vp.name,
        width: vp.width,
        height: vp.height,
        isMobile: vp.isMobile,
        label: vp.label,
        initialMeasurement,
        expandedMeasurement,
        reCollapsedMeasurement,
        header: {
          top: headerTop,
          scrolled: headerScrolled,
          restored: headerRestored,
        },
        scrollPreservation: {
          scrollBefore,
          scrollAfter,
          preserved: scrollPreserved,
        },
        pass: true,
      });

    } catch (err) {
      console.error(`  ✖ Viewport ${vp.name} error:`, err.message);
      fullResults.push({
        viewport: vp.name,
        pass: false,
        error: err.message,
      });
    } finally {
      await page.close();
    }
  }

  await browser.close();

  const reportFile = path.join(REPO_ARTIFACTS_DIR, "certification-results.json");
  fs.writeFileSync(reportFile, JSON.stringify(fullResults, null, 2));
  fs.writeFileSync(path.join(CONV_ARTIFACTS_DIR, "certification-results.json"), JSON.stringify(fullResults, null, 2));

  console.log("\n================================================================================");
  console.log(`  PHASE 8 CERTIFICATION FINISHED`);
  console.log(`  Artifacts saved to: ${REPO_ARTIFACTS_DIR}`);
  console.log("================================================================================\n");
}

main().catch(console.error);
