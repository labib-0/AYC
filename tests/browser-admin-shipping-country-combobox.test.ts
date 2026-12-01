/**
 * Real Headless Chrome E2E Acceptance Suite:
 * Admin Product Create Form -> Shipping Pricing -> Country-Specific Rate Overrides
 * Tests real browser interaction, search filtering, keyboard navigation,
 * duplicate prevention, override value preservation, and desktop/mobile layout.
 */

import assert from "node:assert/strict";
import { spawn, ChildProcess } from "node:child_process";
import puppeteer, { Browser, Page } from "puppeteer-core";

const CHROME_PATH =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const PORT = 3311;
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry until Next.js server listens
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

async function setupAdminApiInterception(page: Page, capturedSaves: unknown[]): Promise<void> {
  await page.setRequestInterception(true);

  page.on("request", (req) => {
    const url = req.url();
    const method = req.method();

    // Allow local Next.js pages, static chunks, and images
    if (
      url.startsWith(BASE_URL) &&
      !url.includes("/api/v1/")
    ) {
      return req.continue();
    }

    const respondJson = (body: unknown, status = 200) => {
      req.respond({
        status,
        contentType: "application/json",
        headers: {
          "Access-Control-Allow-Origin": BASE_URL,
          "Access-Control-Allow-Credentials": "true",
        },
        body: JSON.stringify(body),
      });
    };

    if (method === "OPTIONS") {
      return req.respond({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": BASE_URL,
          "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type,Authorization",
        },
        body: "",
      });
    }

    if (url.includes("/auth/me")) {
      return respondJson({
        success: true,
        data: {
          id: 1,
          name: "Test Super Admin",
          email: "admin@ayaanclothing.test",
          role: "admin",
          is_super_admin: true,
          status: "active",
        },
      });
    }

    if (url.includes("/admin/rbac/me")) {
      return respondJson({
        success: true,
        data: {
          is_super_admin: true,
          assigned_roles: ["super_admin"],
          effective_permissions: [
            "product.create",
            "product.update",
            "product.view",
            "product.publish",
            "inventory.adjust",
          ],
        },
      });
    }

    if (url.includes("/brands")) {
      return respondJson({
        success: true,
        data: [{ id: "1", name: "Faberlic", slug: "faberlic" }],
      });
    }

    if (url.includes("/categories")) {
      return respondJson({
        success: true,
        data: [{ id: "1", name: "Sweaters", slug: "sweaters" }],
      });
    }

    if (url.includes("/site-settings")) {
      return respondJson({
        success: true,
        data: { site_name: "AYAAN CLOTHING", shipping_rate_per_kg_usd: 12 },
      });
    }

    if (url.includes("/products") && method === "POST") {
      try {
        capturedSaves.push(JSON.parse(req.postData() || "{}"));
      } catch {
        capturedSaves.push(req.postData());
      }
      return respondJson({
        success: true,
        data: { id: 999, name: "Verified Product", slug: "verified-product" },
      }, 201);
    }

    if (url.includes("/api/v1/")) {
      return respondJson({ success: true, data: [] });
    }

    return req.abort();
  });
}

async function run() {
  const serverProc: ChildProcess = spawn(
    "npx",
    ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production" },
    }
  );

  let browser: Browser | null = null;
  const capturedSaves: unknown[] = [];

  try {
    await waitForServer(`${BASE_URL}/efg27/products/new`);

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      defaultViewport: { width: 1280, height: 800 },
    });

    const page = await browser.newPage();
    await setupAdminApiInterception(page, capturedSaves);

    await page.evaluateOnNewDocument(() => {
      localStorage.setItem("ayaan_admin_token", "test-valid-admin-token");
      localStorage.setItem(
        "ayaan_admin_session",
        JSON.stringify({
          id: 1,
          name: "Test Super Admin",
          email: "admin@ayaanclothing.test",
          role: "admin",
          is_super_admin: true,
        })
      );
    });

    await page.goto(`${BASE_URL}/efg27/products/new`, { waitUntil: "networkidle2" });

    // Wait for Country combobox trigger to mount inside Shipping Pricing
    const triggerSel = '[data-testid="admin-shipping-country-select"]';
    await page.waitForSelector(triggerSel, { timeout: 15000 });

    const initialText = await page.$eval(triggerSel, (el) => el.textContent?.trim() || "");
    assert.ok(initialText.includes("Select country..."), `Expected 'Select country...', got '${initialText}'`);

    // Scroll combobox cleanly into view & open dropdown
    await page.$eval(triggerSel, (el) => el.scrollIntoView({ block: "center" }));
    await page.click(triggerSel);

    const dropdownSel = '[data-testid="admin-shipping-country-dropdown"]';
    const searchSel = '[data-testid="admin-shipping-country-search"]';
    await page.waitForSelector(dropdownSel);
    await page.waitForSelector(searchSel);

    const placeholder = await page.$eval(searchSel, (el) => (el as HTMLInputElement).placeholder);
    assert.equal(placeholder, "Search country or country code...");

    // Width match check & internal scroll check
    const dims = await page.evaluate(
      (tSel, dSel) => {
        const t = document.querySelector(tSel)!.getBoundingClientRect();
        const d = document.querySelector(dSel)!.getBoundingClientRect();
        const list = document.querySelector(`${dSel} [role="listbox"]`)!;
        list.scrollTop = 120;
        const searchTop = document.querySelector(`${tSel.replace("-select", "-search")}`)!.getBoundingClientRect().top;
        return {
          triggerWidth: t.width,
          dropdownWidth: d.width,
          scrollTopAfterScroll: list.scrollTop,
          searchStillVisible: searchTop >= d.top && searchTop < d.bottom,
        };
      },
      triggerSel,
      dropdownSel
    );
    assert.ok(Math.abs(dims.dropdownWidth - dims.triggerWidth) <= 2, "Dropdown must match field width");
    assert.ok(dims.scrollTopAfterScroll > 0, "Long country list must scroll internally");
    assert.ok(dims.searchStillVisible, "Search field must remain visible while list scrolls");

    const getVisibleOptionCodes = async (): Promise<string[]> =>
      page.$$eval('[data-testid="admin-shipping-country-dropdown"] [role="option"]', (els) =>
        els.map((el) => el.getAttribute("data-country-code") || "")
      );

    // Search tests: united, australia, AU, gb, bang, usa, empty
    await page.type(searchSel, "united");
    let codes = await getVisibleOptionCodes();
    assert.ok(codes.includes("GB") && codes.includes("US"), `"united" must find GB and US`);

    const clearAndType = async (text: string) => {
      await page.$eval(searchSel, (el) => {
        (el as HTMLInputElement).focus();
      });
      await page.keyboard.down("Control");
      await page.keyboard.press("a");
      await page.keyboard.up("Control");
      // macOS Meta+A compatibility fallback: click select & set via keyboard Backspace if needed
      await page.$eval(searchSel, (el) => {
        (el as HTMLInputElement).select();
      });
      await page.keyboard.press("Backspace");
      if (text) await page.type(searchSel, text);
    };

    await clearAndType("australia");
    codes = await getVisibleOptionCodes();
    assert.equal(codes[0], "AU");

    await clearAndType("AU");
    codes = await getVisibleOptionCodes();
    assert.equal(codes[0], "AU");

    await clearAndType("  gb  ");
    codes = await getVisibleOptionCodes();
    assert.equal(codes[0], "GB");

    await clearAndType("bang");
    codes = await getVisibleOptionCodes();
    assert.equal(codes[0], "BD");

    await clearAndType("usa");
    codes = await getVisibleOptionCodes();
    assert.equal(codes[0], "US");

    await clearAndType("nonexistent-xyz");
    const emptyText = await page.$eval('[data-testid="admin-shipping-country-empty"]', (el) => el.textContent?.trim());
    assert.equal(emptyText, "No countries found");

    // Keyboard: select GB using Enter -> closes dropdown, resets search, updates trigger
    await clearAndType("gb");
    await page.keyboard.press("Enter");
    const dropdownAfterEnter = await page.$(dropdownSel);
    assert.equal(dropdownAfterEnter, null, "Dropdown should close after Enter selection");
    const selectedTriggerText = await page.$eval(triggerSel, (el) => el.textContent?.trim() || "");
    assert.ok(selectedTriggerText.includes("United Kingdom (GB)"));

    // Reopen dropdown: search is cleared, full list shown, GB highlighted with checkmark; Escape closes
    await page.click(triggerSel);
    await page.waitForSelector(dropdownSel);
    const searchValOnReopen = await page.$eval(searchSel, (el) => (el as HTMLInputElement).value);
    assert.equal(searchValOnReopen, "");
    const gbSelectedAttr = await page.$eval('[data-testid="admin-shipping-country-option-GB"]', (el) =>
      el.getAttribute("aria-selected")
    );
    assert.equal(gbSelectedAttr, "true");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    assert.equal(await page.$(dropdownSel), null, "Escape must close dropdown");

    // Verify legacy FOB inputs do not exist in DOM, then add Door-to-Door 2.10 for GB
    assert.equal(await page.$("#new-shipping-country-fob"), null, "FOB country input must be removed");
    assert.equal(await page.$("#product-shipping-fob-default"), null, "FOB default input must be removed");
    await page.type("#new-shipping-country-d2d", "2.10", { delay: 15 });
    await page.click("#add-shipping-country-rate-btn");

    // Verify table row added & duplicate prevention (GB removed from available dropdown options)
    const tableText1 = await page.$eval("table", (el) => el.textContent || "");
    assert.ok(tableText1.includes("United Kingdom") && tableText1.includes("(GB)"));

    await page.click(triggerSel);
    await page.waitForSelector(dropdownSel);
    await page.type(searchSel, "gb");
    assert.equal(
      await page.$('[data-testid="admin-shipping-country-option-GB"]'),
      null,
      "Duplicate country GB must not appear in available options"
    );
    await clearAndType("United Kingdom");
    assert.ok(
      await page.$('[data-testid="admin-shipping-country-empty"]'),
      "Added country United Kingdom must not appear in available options"
    );

    // Select AU via ArrowDown / Enter and add Door-to-Door 3.25
    await clearAndType("australia");
    await page.keyboard.press("Enter");
    await page.type("#new-shipping-country-d2d", "3.25");
    await page.click("#add-shipping-country-rate-btn");

    // Verify existing GB value $2.10 was preserved alongside AU $3.25 and precision 0.00032 works (zero FOB inputs)
    const tableRowsText = await page.$eval("table tbody", (el) => el.textContent || "");
    assert.ok(tableRowsText.includes("$2.10"), `Expected GB $2.10 in unified table, got ${tableRowsText}`);
    assert.ok(tableRowsText.includes("$3.25"), `Expected AU $3.25 in unified table, got ${tableRowsText}`);
    await page.click('[data-testid="edit-country-rate-GB"]');
    assert.equal(await page.$eval('[data-testid="edit-country-d2d-GB"]', (el) => (el as HTMLInputElement).value), "2.1");
    await page.click('[data-testid="save-edit-country-GB"]');
    await page.click('[data-testid="edit-country-rate-AU"]');
    assert.equal(await page.$eval('[data-testid="edit-country-d2d-AU"]', (el) => (el as HTMLInputElement).value), "3.25");
    await page.click('[data-testid="save-edit-country-AU"]');

    // Verify high-precision decimal input (0.00032) is accepted and preserved cleanly without truncation
    await page.type("#product-shipping-d2d-default", "0.00032", { delay: 15 });
    const d2dPrecisionVal = await page.$eval("#product-shipping-d2d-default", (el) => (el as HTMLInputElement).value);
    assert.equal(d2dPrecisionVal, "0.00032");

    // Mobile viewport responsive verification (375x812, zero horizontal overflow in Pricing Section / Combobox)
    await page.setViewport({ width: 375, height: 812 });
    await page.$eval(triggerSel, (el) => el.scrollIntoView({ block: "center" }));
    await page.click(triggerSel);
    await page.waitForSelector(dropdownSel);
    await page.type(searchSel, "bang");
    const mobileMetrics = await page.evaluate(
      (tSel, dSel, sSel) => {
        const trigger = document.querySelector(tSel)!;
        const dropdown = document.querySelector(dSel)!;
        const search = document.querySelector(sSel)!;
        const pricingCard = trigger.closest('[data-testid="admin-shipping-pricing-section"]') || trigger.parentElement!;
        const tRect = trigger.getBoundingClientRect();
        const dRect = dropdown.getBoundingClientRect();
        const sRect = search.getBoundingClientRect();
        const cRect = pricingCard.getBoundingClientRect();
        return {
          innerWidth: window.innerWidth,
          cardScrollWidth: pricingCard.scrollWidth,
          cardClientWidth: pricingCard.clientWidth,
          cardRight: cRect.right,
          triggerRight: tRect.right,
          dropdownRight: dRect.right,
          searchRight: sRect.right,
          dropdownWidthDiff: Math.abs(dRect.width - tRect.width),
          searchFocused: document.activeElement === search,
        };
      },
      triggerSel,
      dropdownSel,
      searchSel
    );
    assert.ok(mobileMetrics.searchFocused, "Mobile search input must be focused cleanly");
    assert.ok(mobileMetrics.dropdownWidthDiff <= 2, "Mobile dropdown must match country field width");
    assert.ok(mobileMetrics.cardScrollWidth <= mobileMetrics.cardClientWidth + 1, "Pricing section must not overflow internally on mobile");
    assert.ok(mobileMetrics.dropdownRight <= mobileMetrics.innerWidth, "Mobile dropdown must stay within viewport");
    assert.ok(mobileMetrics.searchRight <= mobileMetrics.innerWidth, "Mobile search field must stay within viewport");
    await page.keyboard.press("Escape");

    console.log("PASS: Real Chrome browser verification passed all 15 admin country combobox checks on Desktop (1280x800) & Mobile (375x812)!");
  } finally {
    if (browser) await browser.close();
    serverProc.kill("SIGTERM");
  }
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
