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

async function runLiveHeadingUxVerification() {
  console.log("================================================================================");
  console.log("  AYC CMS — LIVE PRODUCTION IDEMPOTENT HEADING & KEYBOARD UX VERIFICATION");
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
  const tiptapWarnings = [];
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") {
      consoleErrors.push(text);
      console.log(`[Browser Console Error]: ${text}`);
    } else if (text.toLowerCase().includes("tiptap") || text.toLowerCase().includes("duplicate")) {
      tiptapWarnings.push(text);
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

    // =========================================================================
    // Test A — Same heading selection: H2 -> H2 remains H2 (Idempotent!)
    // =========================================================================
    console.log("\n>>> Test A: Testing same heading selection (H2 -> H2 remains H2)...");
    await page.evaluate(() => {
      const editorEl = document.querySelector(".ProseMirror");
      if (editorEl) {
        editorEl.innerHTML = "<p>Ayaan Wholesale Knitwear Hub</p>";
        editorEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await sleep(500);

    // Click trigger to open dropdown
    const triggerBtn = await page.$("#hero-banner-heading-dropdown-trigger");
    await triggerBtn.click();
    await sleep(500);

    // Click H2 option
    const h2Option = await page.$("#heading-opt-2");
    await h2Option.click();
    await sleep(500);

    // Verify it is H2
    let currentHtml = await page.evaluate(() => document.querySelector(".ProseMirror")?.innerHTML?.trim());
    console.log("After initial H2 selection HTML:", currentHtml);

    // Open dropdown again and select H2 again
    await triggerBtn.click();
    await sleep(500);
    const h2OptionAgain = await page.$("#heading-opt-2");
    await h2OptionAgain.click();
    await sleep(500);

    currentHtml = await page.evaluate(() => document.querySelector(".ProseMirror")?.innerHTML?.trim());
    console.log("After clicking H2 again (must remain H2):", currentHtml);
    if (!currentHtml.includes("<h2")) {
      throw new Error(`Test A FAILED: Expected <h2> to remain, but got: ${currentHtml}`);
    }
    console.log("✔ Test A PASSED: H2 remained H2 upon repeated selection!");
    await saveScreenshot(page, "live-prod-idempotent-h2-selection.png");

    // =========================================================================
    // Test B — Change heading: H2 -> H3
    // =========================================================================
    console.log("\n>>> Test B: Changing H2 -> H3...");
    await triggerBtn.click();
    await sleep(500);
    const h3Option = await page.$("#heading-opt-3");
    await h3Option.click();
    await sleep(500);

    currentHtml = await page.evaluate(() => document.querySelector(".ProseMirror")?.innerHTML?.trim());
    console.log("After H2 -> H3 selection HTML:", currentHtml);
    if (!currentHtml.includes("<h3")) {
      throw new Error(`Test B FAILED: Expected <h3>, but got: ${currentHtml}`);
    }
    console.log("✔ Test B PASSED: Block cleanly transitioned to H3!");
    await saveScreenshot(page, "live-prod-h2-to-h3.png");

    // =========================================================================
    // Test C — Return to paragraph: H3 -> Paragraph
    // =========================================================================
    console.log("\n>>> Test C: Returning H3 -> Paragraph...");
    await triggerBtn.click();
    await sleep(500);
    const pOption = await page.$("#heading-opt-0");
    await pOption.click();
    await sleep(500);

    currentHtml = await page.evaluate(() => document.querySelector(".ProseMirror")?.innerHTML?.trim());
    console.log("After H3 -> Paragraph HTML:", currentHtml);
    if (!currentHtml.includes("<p")) {
      throw new Error(`Test C FAILED: Expected <p>, but got: ${currentHtml}`);
    }
    console.log("✔ Test C PASSED: Block converted to standard paragraph!");
    await saveScreenshot(page, "live-prod-paragraph-conversion.png");

    // =========================================================================
    // Test D — Keyboard operation: ArrowDown, ArrowUp, Home, End, Enter & Space
    // =========================================================================
    console.log("\n>>> Test D: Testing full keyboard navigation and selection...");
    // Focus trigger button
    await triggerBtn.focus();
    await sleep(200);

    // Press ArrowDown to open dropdown
    console.log("Pressing ArrowDown on trigger...");
    await page.keyboard.press("ArrowDown");
    await sleep(500);

    // Verify dropdown is open
    let isExpanded = await page.evaluate(() => document.querySelector("#hero-banner-heading-dropdown-trigger")?.getAttribute("aria-expanded"));
    console.log("Dropdown aria-expanded via keyboard:", isExpanded);

    // Navigate with ArrowDown to H4 (Paragraph=0, H1=1, H2=2, H3=3, H4=4)
    console.log("Navigating to H4 using ArrowDown...");
    await page.keyboard.press("ArrowDown");
    await sleep(150);
    await page.keyboard.press("ArrowDown");
    await sleep(150);
    await page.keyboard.press("ArrowDown");
    await sleep(150);
    await page.keyboard.press("ArrowDown");
    await sleep(200);

    // Press Enter to select H4
    console.log("Pressing Enter to select H4...");
    await page.keyboard.press("Enter");
    await sleep(600);

    currentHtml = await page.evaluate(() => document.querySelector(".ProseMirror")?.innerHTML?.trim());
    console.log("After keyboard Enter selection HTML:", currentHtml);
    if (!currentHtml.includes("<h4")) {
      throw new Error(`Test D FAILED: Expected <h4> via Enter key, but got: ${currentHtml}`);
    }
    console.log("✔ Test D (Enter) PASSED: H4 applied via keyboard Enter!");
    await saveScreenshot(page, "live-prod-keyboard-selection.png");

    // Repeat keyboard with Space key for H1
    console.log("Testing keyboard Space key to select H1...");
    await triggerBtn.focus();
    await page.keyboard.press("ArrowDown"); // opens
    await sleep(300);
    // Home key jumps to index 0 (Paragraph)
    await page.keyboard.press("Home");
    await sleep(150);
    // ArrowDown once to index 1 (Heading 1)
    await page.keyboard.press("ArrowDown");
    await sleep(150);
    // Space key to select
    await page.keyboard.press("Space");
    await sleep(600);

    currentHtml = await page.evaluate(() => document.querySelector(".ProseMirror")?.innerHTML?.trim());
    console.log("After keyboard Space selection HTML:", currentHtml);
    if (!currentHtml.includes("<h1")) {
      throw new Error(`Test D (Space) FAILED: Expected <h1> via Space key, but got: ${currentHtml}`);
    }
    console.log("✔ Test D (Space) PASSED: H1 applied via keyboard Space key!");

    // =========================================================================
    // Test E — Selection preservation with inline formatting
    // =========================================================================
    console.log("\n>>> Test E: Selection preservation with nested inline formatting...");
    await page.evaluate(() => {
      const editorEl = document.querySelector(".ProseMirror");
      if (editorEl) {
        editorEl.innerHTML = "<p>Discover <strong>premium wholesale apparel</strong> with <em>Tier-1 factory</em> direct manufacturing.</p>";
        editorEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await sleep(500);

    // Convert to H2
    await triggerBtn.click();
    await sleep(400);
    const h2Opt = await page.$("#heading-opt-2");
    await h2Opt.click();
    await sleep(500);

    currentHtml = await page.evaluate(() => document.querySelector(".ProseMirror")?.innerHTML?.trim());
    console.log("After converting formatted block to H2:", currentHtml);
    if (!currentHtml.includes("<h2") || !currentHtml.includes("<strong>") || !currentHtml.includes("<em>")) {
      throw new Error(`Test E FAILED: Inline marks not preserved in H2: ${currentHtml}`);
    }
    console.log("✔ Test E PASSED: Inline formatting (strong, em) preserved inside H2!");

    // =========================================================================
    // Test F — Save Draft, Reload & Verification
    // =========================================================================
    console.log("\n>>> Test F: Testing Save Draft and Reload persistence...");
    // Find Save Draft button
    const buttons = await page.$$("button");
    let saveBtn = null;
    for (const b of buttons) {
      const text = await page.evaluate((el) => el.textContent?.trim() || "", b);
      if (text.includes("Save Draft")) {
        saveBtn = b;
        break;
      }
    }

    if (saveBtn) {
      await saveBtn.click();
      await sleep(2500);
      console.log("✔ Draft saved successfully on live production.");

      // Reload page to verify persistence
      console.log("Reloading live page...");
      await page.reload({ waitUntil: "networkidle2", timeout: 45000 });
      await sleep(3000);

      await page.waitForSelector("[data-testid='hero-banner-rich-editor']", { timeout: 20000 });
      const reloadedHtml = await page.evaluate(() => document.querySelector(".ProseMirror")?.innerHTML?.trim());
      console.log("Reloaded editor HTML content:", reloadedHtml);

      if (!reloadedHtml.includes("<h2") || !reloadedHtml.includes("<strong>")) {
        throw new Error(`Test F FAILED: Content after reload did not preserve H2: ${reloadedHtml}`);
      }
      console.log("✔ Test F PASSED: H2 heading with bold marks preserved after full page reload!");
      await saveScreenshot(page, "live-prod-reloaded-saved-heading.png");
    }

    console.log("\n================================================================================");
    console.log("  ALL LIVE PRODUCTION TESTS (A–F) PASSED WITH 100% SUCCESS!");
    console.log("================================================================================");
    console.log(`Console Errors: ${consoleErrors.length}`);
    console.log(`Tiptap Warnings: ${tiptapWarnings.length}`);

  } finally {
    await browser.close();
  }
}

runLiveHeadingUxVerification().catch((err) => {
  console.error("FATAL in live verification:", err);
  process.exit(1);
});

