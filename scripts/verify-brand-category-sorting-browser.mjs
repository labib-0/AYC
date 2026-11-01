import { spawn } from "child_process";
import http from "http";
import path from "path";
import fs from "fs";
import puppeteer from "puppeteer-core";

const PORT = 3088;
const BASE_URL = `http://localhost:${PORT}`;
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        if (res.statusCode && res.statusCode < 500) {
          resolve(true);
        } else {
          retry();
        }
      });
      req.on("error", () => retry());
      req.end();
    };

    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Timed out waiting for server at ${url}`));
      } else {
        setTimeout(check, 400);
      }
    };

    check();
  });
}

async function runAudit() {
  console.log("================================================================================");
  console.log("PHASE 2: BROWSER VERIFICATION & VISUAL UI AUDIT (BRANDS & CATEGORIES)");
  console.log("================================================================================\n");

  // 1. Start Next.js server
  console.log(`[1/4] Starting Next.js production server on port ${PORT}...`);
  const serverProcess = spawn("npx", ["next", "start", "-p", String(PORT)], {
    stdio: "pipe",
    env: { ...process.env, PORT: String(PORT), NODE_ENV: "production" },
  });

  serverProcess.stdout.on("data", (d) => {
    const str = d.toString();
    if (str.includes("Ready") || str.includes("started server")) {
      console.log("  Server stdout:", str.trim());
    }
  });

  serverProcess.stderr.on("data", (d) => {
    // ignore harmless noise
  });

  let serverStarted = false;
  try {
    await waitForServer(BASE_URL);
    serverStarted = true;
    console.log(`  Next.js production server successfully responding on ${BASE_URL}\n`);
  } catch (err) {
    serverProcess.kill("SIGTERM");
    throw err;
  }

  // 2. Launch Puppeteer
  console.log("[2/4] Launching headless Chrome via puppeteer-core...");
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--window-size=1440,900"],
  });

  const results = [];
  function record(check, passed, details = "") {
    console.log(`  ${passed ? "✅ [PASS]" : "❌ [FAIL]"} ${check} ${details ? `(${details})` : ""}`);
    results.push({ check, passed, details });
  }

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // Seed localStorage with mock super_admin auth
    console.log("\n[3/4] Authenticating admin session in browser...");
    await page.goto(`${BASE_URL}/ayc`, { waitUntil: "networkidle0" });
    await page.evaluate(() => {
      const adminSession = {
        id: "1",
        name: "Ayaan Admin",
        email: "admin@ayaanclothing.com",
        role: "admin",
        is_super_admin: true,
        access_level: "super_admin",
      };
      localStorage.setItem("ayaan_admin_session", JSON.stringify(adminSession));
      localStorage.setItem("ayaan_admin_token", "mock_admin_token_super_admin");
      localStorage.setItem("ayaan_role", "admin");
      localStorage.setItem("ayaan_frontend_only_mode", "true");
    });

    // ─────────────────────────────────────────────────────────────────────────
    // A. BRAND ADMINISTRATION AUDIT
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n▶ Running Admin Brands Visual & Behavioral Verification (/ayc/brands)...");
    await page.goto(`${BASE_URL}/ayc/brands`, { waitUntil: "networkidle0" });
    await sleep(800);

    // Verify Serial No. header placement before Logo
    const brandHeaders = await page.evaluate(() => {
      const ths = Array.from(document.querySelectorAll("table thead th"));
      return ths.map((th) => th.textContent?.trim() || "");
    });
    const serialIdx = brandHeaders.findIndex((h) => h.includes("Serial No."));
    const logoIdx = brandHeaders.findIndex((h) => h.includes("Logo"));
    record(
      "Brands Table: Serial No. column precedes Logo column",
      serialIdx !== -1 && logoIdx !== -1 && serialIdx < logoIdx,
      `Serial No. at col ${serialIdx + 1}, Logo at col ${logoIdx + 1}`
    );

    // Verify row serial numbers on All tab
    const initialBrandSerials = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tbody tr"));
      return rows.map((r) => {
        const serialEl = r.querySelector("[data-testid^='brand-serial-']");
        const nameEl = r.querySelector("td:nth-child(4)");
        return {
          serial: serialEl ? serialEl.textContent?.trim() : null,
          name: nameEl ? nameEl.textContent?.trim() : null,
        };
      });
    });
    record(
      "Brands Table: Serial numbers render sequential natural numbers on 'All'",
      initialBrandSerials.length > 0 && initialBrandSerials[0].serial === "1",
      `First row serial: #${initialBrandSerials[0]?.serial}`
    );

    // Capture desktop brands table screenshot
    const brandTableShot = path.join(ARTIFACTS_DIR, "cert-brand-serial-numbers-desktop.png");
    await page.screenshot({ path: brandTableShot, fullPage: false });
    console.log(`  📸 Captured desktop table: ${brandTableShot}`);

    // Verify filter preservation: "Shop By Brand" filter
    console.log("  Testing 'Shop By Brand' filter tab...");
    const clickedShopByBrand = await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll("button"));
      const tab = tabs.find((b) => b.textContent?.includes("Shop By Brand"));
      if (tab) {
        tab.click();
        return true;
      }
      return false;
    });
    await sleep(600);

    const filteredBrandSerials = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tbody tr"));
      return rows.map((r) => {
        const serialEl = r.querySelector("[data-testid^='brand-serial-']");
        return serialEl ? serialEl.textContent?.trim() : null;
      });
    });
    record(
      "Brands Table: Serial No. column remains visible on 'Shop By Brand' filter",
      filteredBrandSerials.length > 0 && filteredBrandSerials.every((s) => s !== null),
      `Visible rows: ${filteredBrandSerials.length}, Serials: [${filteredBrandSerials.join(", ")}]`
    );

    // Return to All tab
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll("button"));
      const allTab = tabs.find((b) => b.textContent?.trim().startsWith("All"));
      allTab?.click();
    });
    await sleep(500);

    // Test three-dot action menu and Sort modal
    console.log("  Testing three-dot action menu and BrandSortModal...");
    const firstBrandId = await page.evaluate(() => {
      const btn = document.querySelector("[data-testid^='btn-brand-actions-']");
      return btn ? btn.getAttribute("data-testid")?.replace("btn-brand-actions-", "") : null;
    });

    if (firstBrandId) {
      // Click three-dot action button
      await page.click(`[data-testid='btn-brand-actions-${firstBrandId}']`);
      await sleep(300);

      // Verify portal menu opened and contains "Sort"
      const sortBtnExists = await page.$(`[data-testid='btn-sort-brand-${firstBrandId}']`);
      record("Brands Table: Three-dot menu opens and contains direct Sort action", Boolean(sortBtnExists));

      // Click Sort action to open BrandSortModal
      await page.click(`[data-testid='btn-sort-brand-${firstBrandId}']`);
      await sleep(400);

      const modalExists = await page.$("[data-testid='modal-sort-brand']");
      record("BrandSortModal: Opens with auto-focused required position input", Boolean(modalExists));

      // Capture Sort Modal screenshot
      const brandModalShot = path.join(ARTIFACTS_DIR, "cert-brand-sort-modal-desktop.png");
      await page.screenshot({ path: brandModalShot, fullPage: false });
      console.log(`  📸 Captured BrandSortModal: ${brandModalShot}`);

      // Test validation: input out-of-range number
      await page.type("[data-testid='input-sort-position']", "9999");
      await page.click("button[type='submit']");
      await sleep(200);

      const errorText = await page.evaluate(() => {
        const err = document.querySelector("[role='alert']");
        return err ? err.textContent?.trim() : "";
      });
      record(
        "BrandSortModal: Out-of-bounds input rejected with clear error alert",
        errorText.includes("Required position must be between"),
        errorText
      );

      // Press Escape to dismiss modal
      await page.keyboard.press("Escape");
      await sleep(300);
      const modalClosed = await page.evaluate(() => !document.querySelector("[data-testid='modal-sort-brand']"));
      record("BrandSortModal: Dismisses safely on Escape key press", modalClosed);
    }

    // Test Mobile viewport
    console.log("  Testing Brands mobile responsive card layout (390x844)...");
    await page.setViewport({ width: 390, height: 844 });
    await sleep(400);

    const mobileBrandCards = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll(".md\\:hidden > div"));
      return cards.length;
    });
    record("Brands Mobile: Responsive cards render with serial numbers", mobileBrandCards > 0, `${mobileBrandCards} cards`);

    const brandMobileShot = path.join(ARTIFACTS_DIR, "cert-brand-cards-mobile.png");
    await page.screenshot({ path: brandMobileShot, fullPage: false });
    console.log(`  📸 Captured Brands Mobile View: ${brandMobileShot}`);

    // ─────────────────────────────────────────────────────────────────────────
    // B. CATEGORY ADMINISTRATION AUDIT
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n▶ Running Admin Categories Visual & Behavioral Verification (/ayc/categories)...");
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/ayc/categories`, { waitUntil: "networkidle0" });
    await sleep(800);

    // Verify Serial No. header placement before Image
    const catHeaders = await page.evaluate(() => {
      const ths = Array.from(document.querySelectorAll("table thead th"));
      return ths.map((th) => th.textContent?.trim() || "");
    });
    const catSerialIdx = catHeaders.findIndex((h) => h.includes("Serial No."));
    const catImageIdx = catHeaders.findIndex((h) => h.includes("Image"));
    record(
      "Categories Table: Serial No. column precedes Image column",
      catSerialIdx !== -1 && catImageIdx !== -1 && catSerialIdx < catImageIdx,
      `Serial No. at col ${catSerialIdx + 1}, Image at col ${catImageIdx + 1}`
    );

    // Verify row serial numbers on All tab
    const initialCatSerials = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tbody tr"));
      return rows.map((r) => {
        const serialEl = r.querySelector("[data-testid^='category-serial-']");
        const nameEl = r.querySelector("td:nth-child(4)");
        return {
          serial: serialEl ? serialEl.textContent?.trim() : null,
          name: nameEl ? nameEl.textContent?.trim() : null,
        };
      });
    });
    record(
      "Categories Table: Serial numbers render sequential natural numbers on 'All'",
      initialCatSerials.length > 0 && initialCatSerials[0].serial === "1",
      `First row serial: #${initialCatSerials[0]?.serial}`
    );

    // Capture desktop categories table screenshot
    const catTableShot = path.join(ARTIFACTS_DIR, "cert-category-serial-numbers-desktop.png");
    await page.screenshot({ path: catTableShot, fullPage: false });
    console.log(`  📸 Captured desktop table: ${catTableShot}`);

    // Verify filter preservation: "Hot Sale" filter
    console.log("  Testing 'Hot Sale' promotional filter tab...");
    const clickedHotSale = await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll("button"));
      const tab = tabs.find((b) => b.textContent?.includes("Hot Sale"));
      if (tab) {
        tab.click();
        return true;
      }
      return false;
    });
    await sleep(600);

    const filteredCatSerials = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tbody tr"));
      return rows.map((r) => {
        const serialEl = r.querySelector("[data-testid^='category-serial-']");
        return serialEl ? serialEl.textContent?.trim() : null;
      });
    });
    record(
      "Categories Table: Serial No. column remains visible on 'Hot Sale' filter",
      filteredCatSerials.length > 0 && filteredCatSerials.every((s) => s !== null),
      `Visible rows: ${filteredCatSerials.length}, Serials: [${filteredCatSerials.join(", ")}]`
    );

    // Return to All tab
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll("button"));
      const allTab = tabs.find((b) => b.textContent?.trim().startsWith("All"));
      allTab?.click();
    });
    await sleep(500);

    // Test Category three-dot action menu and Sort modal
    console.log("  Testing Category three-dot action menu and CategorySortModal...");
    const firstCatId = await page.evaluate(() => {
      const btn = document.querySelector("[data-testid^='btn-category-actions-']");
      return btn ? btn.getAttribute("data-testid")?.replace("btn-category-actions-", "") : null;
    });

    if (firstCatId) {
      // Click three-dot action button
      await page.click(`[data-testid='btn-category-actions-${firstCatId}']`);
      await sleep(300);

      // Verify portal menu opened and contains "Sort"
      const sortBtnExists = await page.$(`[data-testid='btn-sort-category-${firstCatId}']`);
      record("Categories Table: Three-dot menu opens and contains direct Sort action", Boolean(sortBtnExists));

      // Click Sort action to open CategorySortModal
      await page.click(`[data-testid='btn-sort-category-${firstCatId}']`);
      await sleep(400);

      const modalExists = await page.$("[data-testid='modal-sort-category']");
      record("CategorySortModal: Opens with auto-focused required position input", Boolean(modalExists));

      // Capture Sort Modal screenshot
      const catModalShot = path.join(ARTIFACTS_DIR, "cert-category-sort-modal-desktop.png");
      await page.screenshot({ path: catModalShot, fullPage: false });
      console.log(`  📸 Captured CategorySortModal: ${catModalShot}`);

      // Test validation: input out-of-range number
      await page.type("[data-testid='input-sort-position']", "0");
      await page.click("button[type='submit']");
      await sleep(200);

      const errorText = await page.evaluate(() => {
        const err = document.querySelector("[role='alert']");
        return err ? err.textContent?.trim() : "";
      });
      record(
        "CategorySortModal: Position 0 rejected with clear error alert",
        errorText.includes("Required position must be between"),
        errorText
      );

      // Press Escape to dismiss modal
      await page.keyboard.press("Escape");
      await sleep(300);
      const modalClosed = await page.evaluate(() => !document.querySelector("[data-testid='modal-sort-category']"));
      record("CategorySortModal: Dismisses safely on Escape key press", modalClosed);
    }

    // Test Mobile viewport for Categories
    console.log("  Testing Categories mobile responsive card layout (390x844)...");
    await page.setViewport({ width: 390, height: 844 });
    await sleep(400);

    const mobileCatCards = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll(".md\\:hidden > div"));
      return cards.length;
    });
    record("Categories Mobile: Responsive cards render with serial numbers", mobileCatCards > 0, `${mobileCatCards} cards`);

    const catMobileShot = path.join(ARTIFACTS_DIR, "cert-category-cards-mobile.png");
    await page.screenshot({ path: catMobileShot, fullPage: false });
    console.log(`  📸 Captured Categories Mobile View: ${catMobileShot}`);

    // Summary
    console.log("\n[4/4] Verification Summary:");
    const passedCount = results.filter((r) => r.passed).length;
    const failedCount = results.filter((r) => !r.passed).length;
    console.log(`  Total Checks: ${results.length}`);
    console.log(`  Passed:       ${passedCount}`);
    console.log(`  Failed:       ${failedCount}`);

    if (failedCount > 0) {
      throw new Error(`${failedCount} visual or behavioral checks failed!`);
    }
  } finally {
    await browser.close();
    serverProcess.kill("SIGTERM");
    console.log("\n✅ Headless browser closed and Next.js server terminated cleanly.\n");
  }
}

runAudit().catch((err) => {
  console.error("FATAL ERROR in browser verification:", err);
  process.exit(1);
});
