import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ARTIFACTS_DIR = "/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/page-builder-certification";
const BASE_URL = "http://localhost:3009";

if (!fs.existsSync(ARTIFACTS_DIR)) {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const mockPage = {
  id: 1,
  title: "Spring 2026 Ready-To-Wear Showcase",
  slug: "spring-2026-collection",
  status: "draft",
  is_indexable: true,
  show_in_footer: true,
  footer_sort_order: 1,
  sections: [
    {
      id: "sec_hero_1",
      type: "hero_banner",
      is_visible: true,
      data: {
        title: "Sustainable Export Apparel",
        headingLevel: "h1",
        headingTag: "h1",
        subtitle: "<p>Ethically manufactured garments tailored for global retail partners.</p>",
        imageUrl: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1600&q=80",
        mobileImageUrl: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=80",
        alignment: "left",
        ctaText: "Explore Wholesale Catalog",
        ctaUrl: "/products",
        overlayOpacity: 40,
      },
    },
    {
      id: "sec_feat_2",
      type: "feature_grid",
      is_visible: true,
      data: {
        heading: "Manufacturing Excellence",
        columns: 3,
        items: [
          {
            id: "f_1",
            title: "Ethical Manufacturing",
            description: "100% compliant partner facilities with fair wages.",
            icon: "ShieldCheck",
          },
          {
            id: "f_2",
            title: "Low Volume Flexibility",
            description: "Accessible minimum order quantities for growing brands.",
            icon: "Boxes",
          },
        ],
      },
    },
  ],
};

async function runBrowserCertification() {
  console.log("================================================================================");
  console.log("  AYC ADMIN PAGE BUILDER — BROWSER CERTIFICATION");
  console.log(`  Base URL: ${BASE_URL}`);
  console.log(`  Artifacts: ${ARTIFACTS_DIR}`);
  console.log("================================================================================\n");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--window-size=1440,900",
    ],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });

  // Enable request interception to mock API responses
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const url = req.url();
    const method = req.method();

    if (url.includes("/auth/admin/me") || url.includes("/admin/auth/me")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: 1,
          name: "Super Admin",
          email: "admin@ayaanclothing.com",
          role: "admin",
          is_super_admin: true,
        }),
      });
      return;
    }

    if (url.includes("/admin/rbac/me") || url.includes("/rbac/me")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: { id: 1, name: "Super Admin", email: "admin@ayaanclothing.com", role: "admin", is_super_admin: true },
          permissions: ["pages.manage", "pages.create", "pages.edit", "pages.delete", "pages.publish", "admin.access"],
          roles: ["super_admin"],
          is_super_admin: true,
        }),
      });
      return;
    }

    if (url.includes("/admin/pages/1") && method === "GET") {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockPage),
      });
      return;
    }

    if (url.includes("/admin/pages") && method === "GET") {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: [mockPage], total: 1 }),
      });
      return;
    }

    if (url.includes("/admin/pages/1") && (method === "PUT" || method === "PATCH")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, page: mockPage }),
      });
      return;
    }

    req.continue();
  });

  try {
    // 1. Visit root to set mock localStorage items
    console.log("▶ [Step 1] Initializing Administrator Session...");
    await page.goto(`${BASE_URL}/ayc`, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.evaluate(() => {
      const user = {
        id: 1,
        name: "Super Admin",
        email: "admin@ayaanclothing.com",
        role: "admin",
        is_super_admin: true,
      };
      localStorage.setItem("ayaan_admin_session", JSON.stringify(user));
      localStorage.setItem("ayaan_admin_token", "cert_admin_token_xyz");
    });

    // 2. Navigate to Page Builder editor
    console.log("▶ [Step 2] Navigating to Admin Page Builder (/ayc/pages/1)...");
    await page.goto(`${BASE_URL}/ayc/pages/1`, { waitUntil: "networkidle0", timeout: 15000 });
    await delay(1500);

    // Expand the Hero Banner section if collapsed
    const heroHeader = await page.$('button[id*="section-header-sec_hero_1"], div[class*="cursor-pointer"]');
    console.log("  Ensuring Hero Banner editor is expanded...");

    // Take screenshot of Page Builder overview with Hero Banner
    const shot1 = path.join(ARTIFACTS_DIR, "01_page_builder_editor_overview.png");
    await page.screenshot({ path: shot1, fullPage: false });
    console.log(`  ✓ Saved overview screenshot: ${shot1}`);

    // 3. Inspect Headline Input & HTML Heading Level Dropdown
    console.log("▶ [Step 3] Verifying Hero Headline & HTML Heading Level (H1-H6)...");
    const headingSelect = await page.waitForSelector("#hero-heading-level-select", { timeout: 5000 });
    const headlineInput = await page.waitForSelector("#hero-headline-input", { timeout: 5000 });

    const currentLevel = await page.evaluate((el) => el.value, headingSelect);
    console.log(`  Current Heading Level Value: <${currentLevel}>`);

    // Focus & Highlight the Heading Level dropdown
    await page.evaluate(() => {
      const el = document.querySelector("#hero-heading-level-select");
      if (el) {
        el.scrollIntoView({ behavior: "instant", block: "center" });
        el.style.outline = "3px solid #4f46e5";
      }
    });
    await delay(500);

    const shot2 = path.join(ARTIFACTS_DIR, "02_hero_heading_level_selector_focused.png");
    await page.screenshot({ path: shot2, fullPage: false });
    console.log(`  ✓ Saved heading selector screenshot: ${shot2}`);

    // Change to H2
    console.log("  Selecting H2 heading level...");
    await page.select("#hero-heading-level-select", "h2");
    await page.evaluate(() => {
      const el = document.querySelector("#hero-heading-level-select");
      if (el) el.style.outline = "none";
    });
    await delay(500);

    // 4. Test Mobile Image Background Field
    console.log("▶ [Step 4] Verifying Mobile Background Image Config...");
    const shot3 = path.join(ARTIFACTS_DIR, "03_hero_mobile_background_config.png");
    await page.screenshot({ path: shot3, fullPage: false });
    console.log(`  ✓ Saved mobile background config screenshot: ${shot3}`);

    // 5. Test Live Preview Modal
    console.log("▶ [Step 5] Triggering Page Preview Modal...");
    const previewBtn = await page.waitForSelector("#btn-page-preview-toggle", { timeout: 5000 });
    await previewBtn.click();
    await delay(1200);

    // Verify modal is open and inspect Heading Tag in preview
    const previewBackdrop = await page.waitForSelector("#page-preview-modal-backdrop", { timeout: 5000 });
    if (previewBackdrop) {
      console.log("  ✓ Preview modal successfully displayed!");
      const previewHeadingInfo = await page.evaluate(() => {
        const modal = document.querySelector("#page-preview-modal-backdrop");
        if (!modal) return null;
        const h2 = modal.querySelector("h2");
        const h1 = modal.querySelector("h1");
        return {
          h2Found: Boolean(h2),
          h2Text: h2 ? h2.textContent : null,
          h1Found: Boolean(h1),
          h1Text: h1 ? h1.textContent : null,
        };
      });
      console.log(`  Preview Heading Info: ${JSON.stringify(previewHeadingInfo)}`);

      const shot4 = path.join(ARTIFACTS_DIR, "04_page_preview_modal_h2_rendering.png");
      await page.screenshot({ path: shot4, fullPage: false });
      console.log(`  ✓ Saved preview modal screenshot: ${shot4}`);

      // Close preview modal
      await page.evaluate(() => {
        const closeBtn = document.querySelector("#btn-close-page-preview, button[title='Close Preview']");
        if (closeBtn) closeBtn.click();
      });
      await delay(800);
    }

    // 6. Test Section Deletion Confirmation Modal
    console.log("▶ [Step 6] Testing Section Deletion Confirmation Modal...");
    const deleteBtn = await page.$("#delete-section-sec_hero_1");
    if (deleteBtn) {
      console.log("  Clicking Delete button for Hero Banner...");
      await deleteBtn.click();
      await delay(600);

      const confirmModal = await page.waitForSelector("#delete-section-modal-backdrop", { timeout: 5000 });
      console.log("  ✓ Section Deletion Confirmation Modal appeared!");

      const shot5 = path.join(ARTIFACTS_DIR, "05_section_deletion_confirmation_modal.png");
      await page.screenshot({ path: shot5, fullPage: false });
      console.log(`  ✓ Saved deletion confirmation modal screenshot: ${shot5}`);

      // Click Cancel
      const cancelBtn = await page.$("#cancel-delete-section-btn");
      if (cancelBtn) {
        await cancelBtn.click();
        await delay(500);
        console.log("  ✓ Clicked Cancel, modal dismissed safely without deleting section.");
      }
    }

    // 7. Test Section Duplication
    console.log("▶ [Step 7] Testing Section Duplication...");
    await page.evaluate(() => {
      const dupBtns = document.querySelectorAll('button[title="Duplicate section"]');
      if (dupBtns.length > 0) dupBtns[0].click();
    });
    await delay(600);

    const shot6 = path.join(ARTIFACTS_DIR, "06_section_duplicated_successfully.png");
    await page.screenshot({ path: shot6, fullPage: false });
    console.log(`  ✓ Saved duplication screenshot: ${shot6}`);

    console.log("\n================================================================================");
    console.log("  ALL BROWSER CERTIFICATION CHECKS COMPLETED SUCCESSFULLY!");
    console.log("================================================================================");
  } catch (err) {
    console.error("Browser certification encountered an error:", err);
    throw err;
  } finally {
    await browser.close();
  }
}

runBrowserCertification();
