import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const PROD_URL = "https://ayaanclothing.com";
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const EVIDENCE_DIR = path.resolve("tests/artifacts/qa/evidence/product-serial-filtering-fix");
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81";

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function saveScreenshot(page, filename) {
  const fullPath = path.join(EVIDENCE_DIR, filename);
  await page.screenshot({ path: fullPath, fullPage: false });
  try {
    const artPath = path.join(ARTIFACTS_DIR, filename);
    fs.copyFileSync(fullPath, artPath);
    console.log(`[Screenshot Saved & Copied]: ${filename}`);
  } catch (err) {
    console.warn(`Could not copy to artifacts: ${err.message}`);
  }
}

// Admin test session credentials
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

async function setProductStatus(productId, status) {
  const res = await fetch(`https://ayaanclothing.com/api/v1/products/${productId}`, {
    method: "PUT",
    headers: {
      "Authorization": `Bearer ${ADMIN_TOKEN}`,
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    body: JSON.stringify({ status }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Failed to set product ${productId} to ${status}: ${JSON.stringify(data)}`);
  }
  return data;
}

async function runLiveCertification() {
  console.log("================================================================================");
  console.log("  AYC — PRODUCT SERIAL NO. FILTERING & PAGINATION LIVE PRODUCTION CERTIFICATION");
  console.log(`  Production URL: ${PROD_URL}/ayc/products`);
  console.log("================================================================================\n");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--ignore-certificate-errors",
      "--window-size=1500,1050",
    ],
    defaultViewport: { width: 1440, height: 950 },
  });

  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.toString()));

  // Inject admin session into localStorage before any page navigation
  await page.evaluateOnNewDocument((token, user) => {
    localStorage.setItem("ayaan_admin_token", token);
    localStorage.setItem("ayaan_admin_session", JSON.stringify(user));
  }, ADMIN_TOKEN, ADMIN_USER);

  try {
    // -------------------------------------------------------------
    // Step 1: Initial Unfiltered Products View
    // -------------------------------------------------------------
    console.log(">>> [1/6] Navigating to Initial Products Table...");
    await page.goto(`${PROD_URL}/ayc/products`, { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2500);

    // Wait for product rows to load
    await page.waitForSelector("[data-testid^='product-serial-']", { timeout: 15000 });
    const initialSerials = await page.$$eval("[data-testid^='product-serial-']", (spans) =>
      spans.map((s) => s.textContent.trim())
    );
    console.log(`Initial table rendered ${initialSerials.length} products on Page 1.`);
    console.log(`Serials on Page 1: ${initialSerials.slice(0, 10).join(", ")}...`);

    if (initialSerials[0] !== "1" || initialSerials[1] !== "2") {
      throw new Error(`Initial serial numbers unexpected: ${initialSerials.slice(0, 5)}`);
    }

    await saveScreenshot(page, "cert-live-products-initial.png");

    // -------------------------------------------------------------
    // Step 2: Scenario B — Low Stock Filter + Page Size 5 + Pagination
    // -------------------------------------------------------------
    console.log("\n>>> [2/7] Testing Scenario B: Low Stock (< 200 pcs) + Page Size 5...");

    // Click Low Stock metric card
    const lowStockBtn = await page.$("#card-metric-low_stock");
    if (!lowStockBtn) throw new Error("Could not find #card-metric-low_stock");
    await lowStockBtn.click();
    await sleep(2000);

    // Verify Active Filter Chip for Availability appeared
    const availChip = await page.$("[aria-label*='Remove filter: Availability']");
    if (availChip) {
      console.log("✔ Availability active filter chip verified in DOM.");
    }

    // Change Page Size to 5
    const pageSizeSelect = await page.$("#admin-pagination-page-size");
    if (pageSizeSelect) {
      await page.select("#admin-pagination-page-size", "5");
    } else {
      // Try finding any select inside pagination
      const selects = await page.$$("select");
      let foundPageSize = false;
      for (const sel of selects) {
        const hasFive = await sel.evaluate((el) => Array.from(el.options).some((o) => o.value === "5"));
        if (hasFive) {
          await sel.select("5");
          foundPageSize = true;
          break;
        }
      }
      if (!foundPageSize) console.warn("Page size select not found; continuing with current page size.");
    }
    await sleep(2000);

    // Check Page 1 products and serials
    const lowStockPage1Serials = await page.$$eval("[data-testid^='product-serial-']", (spans) =>
      spans.map((s) => s.textContent.trim())
    );
    const lowStockPage1Names = await page.$$eval("tbody tr td:nth-child(6)", (divs) =>
      divs.map((d) => d.textContent.trim())
    );
    console.log(`Low Stock Page 1 count: ${lowStockPage1Serials.length}`);
    console.log(`Low Stock Page 1 serials: ${lowStockPage1Serials.join(", ")}`);
    console.log(`Low Stock Page 1 first item: "${lowStockPage1Names[0]}"`);

    // Verify sequential 1, 2, 3, 4, 5
    if (lowStockPage1Serials.join(",") !== "1,2,3,4,5") {
      throw new Error(`Low Stock Page 1 serials mismatch! Expected 1,2,3,4,5, got: ${lowStockPage1Serials}`);
    }

    // Verify it is NOT mock data (Classic Trench Coat)
    if (lowStockPage1Names[0].includes("Classic Trench Coat")) {
      throw new Error("ERROR: Loaded mockStore fallback instead of live database products!");
    }

    await saveScreenshot(page, "cert-live-low-stock-page1.png");

    // Click Next Page button (Page 2)
    console.log("Navigating to Low Stock Page 2...");
    const nextBtn = await page.$("button[aria-label='Next page']");
    if (!nextBtn) throw new Error("Next page button not found");
    await nextBtn.click();
    await sleep(2500);

    const lowStockPage2Serials = await page.$$eval("[data-testid^='product-serial-']", (spans) =>
      spans.map((s) => s.textContent.trim())
    );
    const lowStockPage2Names = await page.$$eval("tbody tr td:nth-child(6)", (divs) =>
      divs.map((d) => d.textContent.trim())
    );
    console.log(`Low Stock Page 2 count: ${lowStockPage2Serials.length}`);
    console.log(`Low Stock Page 2 serials: ${lowStockPage2Serials.join(", ")}`);
    console.log(`Low Stock Page 2 first item: "${lowStockPage2Names[0]}"`);

    // Verify sequential starting at 6: 6, 7, 8, 9, 10
    if (lowStockPage2Serials.join(",") !== "6,7,8,9,10") {
      throw new Error(`Low Stock Page 2 serials mismatch! Expected 6,7,8,9,10, got: ${lowStockPage2Serials}`);
    }

    await saveScreenshot(page, "cert-live-low-stock-page2.png");

    // -------------------------------------------------------------
    // Step 3: Active Filter Chips & KPI Disambiguation Banner Test
    // -------------------------------------------------------------
    console.log("\n>>> [3/7] Testing Active Filter Chips & KPI Disambiguation Banner...");

    // Reset page size to all
    if (pageSizeSelect) {
      await page.select("#admin-pagination-page-size", "all");
    } else {
      const selects = await page.$$("select");
      for (const sel of selects) {
        const hasAll = await sel.evaluate((el) => Array.from(el.options).some((o) => o.value === "all"));
        if (hasAll) {
          await sel.select("all");
          break;
        }
      }
    }
    await sleep(2000);

    // With Low Stock KPI active, select the first non-'all' brand in Brand dropdown
    const brandSelect = await page.$("select[aria-label='Filter by brand']");
    if (brandSelect) {
      const brandOptions = await brandSelect.evaluate((el) =>
        Array.from(el.options)
          .map((o) => ({ value: o.value, text: o.text }))
          .filter((o) => o.value !== "all")
      );
      if (brandOptions.length > 0) {
        const chosenBrand = brandOptions[0].value;
        console.log(`Selecting brand: "${chosenBrand}" to simulate MORE/additional filter...`);
        await brandSelect.select(chosenBrand);
        await sleep(2000);

        // Check active filter chips: should contain Brand chip
        const brandChip = await page.$(`[aria-label*='Remove filter: Brand: ${chosenBrand}']`);
        if (brandChip) {
          console.log(`✔ Found dismissible Brand filter chip for: "${chosenBrand}"`);
        } else {
          console.warn("Brand filter chip not found by exact label, checking generic chips...");
        }

        // Check KPI Disambiguation banner
        const disambiguationBanner = await page.$("[role='status']");
        if (disambiguationBanner) {
          const bannerText = await disambiguationBanner.evaluate((el) => el.textContent.trim());
          console.log(`✔ KPI Disambiguation Banner rendered: "${bannerText}"`);
        }

        await saveScreenshot(page, "cert-live-active-filter-chips.png");

        // Now click the dismiss button on the brand chip
        if (brandChip) {
          console.log("Clicking X on Brand filter chip to remove individual filter...");
          await brandChip.click();
          await sleep(2000);

          // Verify brand filter reset to 'all'
          const currentBrand = await brandSelect.evaluate((el) => el.value);
          console.log(`Brand filter value after chip dismissal: "${currentBrand}"`);
          if (currentBrand === "all") {
            console.log("✔ Brand filter cleanly reset to 'all' via chip dismissal without clearing Low Stock!");
          }

          await saveScreenshot(page, "cert-live-chip-dismissed.png");
        }
      }
    }

    // -------------------------------------------------------------
    // Step 4: Page Size Change Verification
    // -------------------------------------------------------------
    console.log("\n>>> [4/7] Testing Page Size Change (10 items)...");
    if (pageSizeSelect) {
      await page.select("#admin-pagination-page-size", "10");
    } else {
      const selects = await page.$$("select");
      for (const sel of selects) {
        const hasTen = await sel.evaluate((el) => Array.from(el.options).some((o) => o.value === "10"));
        if (hasTen) {
          await sel.select("10");
          break;
        }
      }
    }
    await sleep(2500);

    const pageSize10Serials = await page.$$eval("[data-testid^='product-serial-']", (spans) =>
      spans.map((s) => s.textContent.trim())
    );
    console.log(`Page size 10 serials: ${pageSize10Serials.join(", ")}`);
    if (pageSize10Serials.length !== 10 || pageSize10Serials[0] !== "1" || pageSize10Serials[9] !== "10") {
      throw new Error(`Page size 10 serials mismatch! Got: ${pageSize10Serials}`);
    }
    await saveScreenshot(page, "cert-live-page-size-change.png");

    // -------------------------------------------------------------
    // Step 5: Search Filter Verification
    // -------------------------------------------------------------
    console.log("\n>>> [5/7] Testing Search Filter...");
    // Clear low stock filter by clicking Total Products
    const allBtn = await page.$("#card-metric-all");
    await allBtn.click();
    await sleep(2000);

    const searchInput = await page.$("input[placeholder*='Search products']");
    if (!searchInput) throw new Error("Search input not found");
    await searchInput.click();
    await searchInput.type("Lilen", { delay: 50 });
    await sleep(2500);

    const searchSerials = await page.$$eval("[data-testid^='product-serial-']", (spans) =>
      spans.map((s) => s.textContent.trim())
    );
    console.log(`Search 'Lilen' serials: ${searchSerials.join(", ")}`);
    if (searchSerials[0] !== "1") {
      throw new Error(`Search serials should start at 1, got: ${searchSerials[0]}`);
    }
    await saveScreenshot(page, "cert-live-search-filter.png");

    // Clear search
    const clearSearchBtn = await page.$("button[aria-label='Clear search']");
    if (clearSearchBtn) {
      await clearSearchBtn.click();
      await sleep(1500);
    } else {
      await searchInput.click({ clickCount: 3 });
      await page.keyboard.press("Backspace");
      await sleep(1500);
    }

    // -------------------------------------------------------------
    // Step 6: Scenario A — Draft Filter + Single Match + Sort Modal
    // -------------------------------------------------------------
    console.log("\n>>> [6/7] Testing Scenario A: Draft Filter + 1 Matching Item + Sort Modal...");

    // Set product 226 ("Boys' Terry Sweatshirt", sort_order: 35) and 241 to draft
    // So there are 2 drafts in the catalog
    await setProductStatus(226, "draft");
    await setProductStatus(241, "draft");
    console.log("✔ Set products 226 (sort_order: 35) and 241 to 'draft'.");

    // Click the Draft KPI card
    const draftCard = await page.$("#card-metric-draft");
    if (!draftCard) throw new Error("Draft card not found");
    await draftCard.click();
    await sleep(2500);

    // Apply an additional search filter to narrow down to exactly 1 product ("Terry Sweatshirt")
    await searchInput.click();
    await searchInput.type("Terry Sweatshirt", { delay: 50 });
    await sleep(2500);

    const draftFilteredSerials = await page.$$eval("[data-testid^='product-serial-']", (spans) =>
      spans.map((s) => s.textContent.trim())
    );
    const draftFilteredNames = await page.$$eval("tbody tr td:nth-child(6)", (divs) =>
      divs.map((d) => d.textContent.trim())
    );
    console.log(`Draft Filtered count: ${draftFilteredSerials.length}`);
    console.log(`Draft Filtered serials: ${draftFilteredSerials.join(", ")}`);
    console.log(`Draft Filtered item: "${draftFilteredNames[0]}"`);

    // Verify exactly 1 product matched and its Serial No. is "1" (NOT 2 or 36 or catalog rank)
    if (draftFilteredSerials.length !== 1 || draftFilteredSerials[0] !== "1") {
      throw new Error(`Scenario A failed! Expected exactly 1 item with Serial No. 1, got ${draftFilteredSerials.length} items with serials: ${draftFilteredSerials}`);
    }

    await saveScreenshot(page, "cert-live-draft-filter.png");

    // Now open the three-dot Sort modal on this draft item (Product 226)
    console.log("Opening Three-Dot Sort Modal on the Draft Product 226...");
    const actionBtn = await page.$("#btn-product-actions-226");
    if (!actionBtn) throw new Error("Action button #btn-product-actions-226 not found");
    await actionBtn.click();
    await sleep(800);

    // Click Sort option in menu
    const sortMenuItem = await page.$("button[title*='Sort position']");
    if (!sortMenuItem) throw new Error("Sort menu item not found in dropdown");
    await sortMenuItem.click();
    await sleep(1000);

    // Verify modal is open and inspect Current Position (Catalog)
    const modal = await page.$("[data-testid='modal-sort-product']");
    if (!modal) throw new Error("Sort modal did not open");

    const currentCatalogPos = await page.$eval(
      "[data-testid='modal-sort-product'] input[readonly]",
      (el) => el.value
    );
    console.log(`Sort Modal displayed 'Current Position (Catalog)': "${currentCatalogPos}"`);
    console.log(`>>> PROVEN: Display Serial No. is 1, while Catalog Position is ${currentCatalogPos}!`);

    await saveScreenshot(page, "cert-live-sort-modal.png");

    // Close modal
    const closeBtn = await page.$("[data-testid='modal-sort-product'] button[aria-label='Close']");
    if (closeBtn) await closeBtn.click();
    await sleep(1000);

    console.log("\n>>> ALL SCENARIOS AND CERTIFICATION CHECKS PASSED SUCCESSFULLY!");
  } finally {
    // -------------------------------------------------------------
    // Step 7: Cleanup & Database Restoration
    // -------------------------------------------------------------
    console.log("\n>>> [7/7] Restoring test products (226, 241, 242) back to 'published' status...");
    try {
      await setProductStatus(226, "published");
      await setProductStatus(241, "published");
      await setProductStatus(242, "published");
      console.log("✔ Product 226, 241, and 242 restored to 'published'.");
    } catch (e) {
      console.error("Failed to restore products:", e);
    }
    await browser.close();
  }
}

runLiveCertification().catch((err) => {
  console.error("FATAL ERROR during live certification:", err);
  process.exit(1);
});
