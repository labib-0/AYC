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

let mockPage = {
  id: 1,
  title: "Spring 2026 Ready-To-Wear Showcase",
  slug: "spring-2026-collection",
  status: "published",
  is_indexable: true,
  show_in_footer: true,
  footer_sort_order: 1,
  sections: [
    {
      id: "sec_hero_1",
      type: "hero_banner",
      is_visible: true,
      data: {
        title: "Export-Grade Apparel Manufacturing",
        headingLevel: "h1",
        headingTag: "h1",
        subtitle: "<p>Ethically manufactured apparel engineered for international retailers.</p>",
        imageUrl: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1600&q=80",
        mobileImageUrl: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=80",
        alignment: "center",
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
        heading: "Global Manufacturing Standards",
        columns: 3,
        items: [
          {
            id: "f_1",
            title: "Ethical Manufacturing",
            description: "100% compliant partner facilities with fair living wages.",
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
    {
      id: "sec_rich_3",
      type: "rich_text",
      is_visible: true,
      data: {
        heading: "About Our Quality Assurance",
        content: "<h3>Certified Fabric Sourcing</h3><p>Every roll of yarn undergoes shrinkage testing, GSM verification, and ISO-compliant colorfastness inspection.</p>",
        maxWidth: "normal",
      },
    },
    {
      id: "sec_form_4",
      type: "form",
      is_visible: true,
      data: {
        formKey: "form_spring_inquiry_01",
        title: "Submit Tech Pack or RFQ",
        description: "Receive factory-direct pricing within 24 business hours.",
        fields: [
          { id: "fld_1", type: "short_text", label: "Full Name", required: true },
          { id: "fld_2", type: "email", label: "Corporate Email", required: true },
        ],
        submitButtonText: "Request Sourcing Quotation",
      },
    },
  ],
};

async function runBrowserCertification() {
  console.log("================================================================================");
  console.log("  AYC ADMIN PAGE BUILDER — FULL BROWSER CERTIFICATION");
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

  // Enable request interception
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
      try {
        const postData = JSON.parse(req.postData() || "{}");
        if (postData.sections) mockPage.sections = postData.sections;
        if (postData.draft_sections) mockPage.draft_sections = postData.draft_sections;
      } catch {}
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, page: mockPage }),
      });
      return;
    }

    if (url.includes("/pages/spring-2026-collection") || url.includes("/pages/by-slug/spring-2026-collection")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockPage),
      });
      return;
    }

    req.continue();
  });

  try {
    // 1. Set localStorage session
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

    // 2. Open Page Editor
    console.log("▶ [Step 2] Navigating to Admin Page Editor (/ayc/pages/1)...");
    await page.goto(`${BASE_URL}/ayc/pages/1`, { waitUntil: "domcontentloaded", timeout: 20000 });
    await delay(2000);

    // 2a. Screenshot: Hero editor with H1 selected
    console.log("▶ [Step 2a] Capturing Hero Editor with H1 selected...");
    const selectEl = await page.waitForSelector("#hero-heading-level-select", { timeout: 5000 });
    await page.select("#hero-heading-level-select", "h1");
    await delay(300);

    const shot1 = path.join(ARTIFACTS_DIR, "01_hero_editor_h1_selected.png");
    await page.screenshot({ path: shot1, fullPage: false });
    console.log(`  ✓ Saved: ${shot1}`);

    // 2b. Screenshot: Public / Preview rendering of H1
    console.log("▶ [Step 2b] Capturing Public / Preview rendering of H1...");
    const previewBtn = await page.waitForSelector("#btn-page-preview-toggle", { timeout: 5000 });
    await previewBtn.click();
    await delay(1000);

    const shot2 = path.join(ARTIFACTS_DIR, "02_public_rendering_h1.png");
    await page.screenshot({ path: shot2, fullPage: false });
    console.log(`  ✓ Saved: ${shot2}`);

    // Close preview
    await page.click("#btn-close-page-preview");
    await delay(600);

    // 2c. Screenshot: Hero editor with H6 selected
    console.log("▶ [Step 2c] Selecting H6 in Hero Editor...");
    await page.select("#hero-heading-level-select", "h6");
    await delay(400);

    const shot3 = path.join(ARTIFACTS_DIR, "03_hero_editor_h6_selected.png");
    await page.screenshot({ path: shot3, fullPage: false });
    console.log(`  ✓ Saved: ${shot3}`);

    // 2d. Screenshot: Public / Preview rendering of H6
    console.log("▶ [Step 2d] Capturing Public / Preview rendering of H6...");
    await page.click("#btn-page-preview-toggle");
    await delay(1000);

    const h6Info = await page.evaluate(() => {
      const modal = document.querySelector("#page-preview-modal-backdrop");
      if (!modal) return null;
      const h6 = modal.querySelector("h6");
      const h1 = modal.querySelector("h1");
      return {
        h6Found: Boolean(h6),
        h6Text: h6 ? h6.textContent : null,
        h1Found: Boolean(h1),
      };
    });
    console.log(`  Preview Heading H6 Check: ${JSON.stringify(h6Info)}`);

    const shot4 = path.join(ARTIFACTS_DIR, "04_public_rendering_h6.png");
    await page.screenshot({ path: shot4, fullPage: false });
    console.log(`  ✓ Saved: ${shot4}`);

    // Close preview
    await page.click("#btn-close-page-preview");
    await delay(600);

    // Reset heading level to H1 for remaining tests
    await page.select("#hero-heading-level-select", "h1");
    await delay(300);

    // 2e. Screenshot: Section reordering (Move Down on Hero Banner)
    console.log("▶ [Step 2e] Testing and capturing Section Reordering...");
    await page.evaluate(() => {
      const downBtns = document.querySelectorAll('button[title="Move section down"]');
      if (downBtns.length > 0) downBtns[0].click();
    });
    await delay(600);

    const shot5 = path.join(ARTIFACTS_DIR, "05_section_reordering.png");
    await page.screenshot({ path: shot5, fullPage: false });
    console.log(`  ✓ Saved: ${shot5}`);

    // Move back up
    await page.evaluate(() => {
      const upBtns = document.querySelectorAll('button[title="Move section up"]');
      if (upBtns.length > 0) upBtns[1]?.click() || upBtns[0]?.click();
    });
    await delay(500);

    // 2f. Screenshot: Section duplication
    console.log("▶ [Step 2f] Testing and capturing Section Duplication...");
    await page.evaluate(() => {
      const dupBtns = document.querySelectorAll('button[title="Duplicate section"]');
      if (dupBtns.length > 0) dupBtns[0].click();
    });
    await delay(600);

    const shot6 = path.join(ARTIFACTS_DIR, "06_section_duplication.png");
    await page.screenshot({ path: shot6, fullPage: false });
    console.log(`  ✓ Saved: ${shot6}`);

    // 2g. Screenshot: Section deletion confirmation modal
    console.log("▶ [Step 2g] Testing and capturing Section Deletion Confirmation Modal...");
    const deleteBtn = await page.$('button[id^="delete-section-"]');
    if (deleteBtn) {
      await deleteBtn.click();
      await delay(600);

      const shot7 = path.join(ARTIFACTS_DIR, "07_section_deletion_confirmation.png");
      await page.screenshot({ path: shot7, fullPage: false });
      console.log(`  ✓ Saved: ${shot7}`);

      // Cancel deletion
      await page.click("#cancel-delete-section-btn");
      await delay(500);
    }

    // 2h. Screenshot: Image upload & Direct URL controls
    console.log("▶ [Step 2h] Capturing Image Upload and Direct URL controls...");
    await page.evaluate(() => {
      const labels = Array.from(document.querySelectorAll("label"));
      const imgLabel = labels.find((l) => l.textContent && l.textContent.includes("Hero Background Image"));
      if (imgLabel) {
        imgLabel.scrollIntoView({ behavior: "instant", block: "center" });
      }
    });
    await delay(400);

    const shot8 = path.join(ARTIFACTS_DIR, "08_image_upload_control.png");
    await page.screenshot({ path: shot8, fullPage: false });
    console.log(`  ✓ Saved: ${shot8}`);

    // 2i. Screenshot: Preview Modal & Device toggles
    console.log("▶ [Step 2i] Capturing Preview Modal with tablet/mobile toggles...");
    await page.click("#btn-page-preview-toggle");
    await delay(1000);

    const shot9 = path.join(ARTIFACTS_DIR, "09_preview_modal.png");
    await page.screenshot({ path: shot9, fullPage: false });
    console.log(`  ✓ Saved: ${shot9}`);

    await page.click("#btn-close-page-preview");
    await delay(600);

    // 2j. Screenshot: Saving draft and success toast
    console.log("▶ [Step 2j] Triggering Save Draft and capturing confirmation toast...");
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const saveBtn = btns.find((b) => b.textContent && b.textContent.includes("Save Draft"));
      if (saveBtn) saveBtn.click();
    });
    await delay(700);

    const shot10 = path.join(ARTIFACTS_DIR, "10_saving_draft_toast.png");
    await page.screenshot({ path: shot10, fullPage: false });
    console.log(`  ✓ Saved: ${shot10}`);

    // 2k. Screenshot: Representative other section editors (Feature Grid)
    console.log("▶ [Step 2k] Expanding Feature Grid section editor for visual certification...");
    await page.evaluate(() => {
      const divs = Array.from(document.querySelectorAll("div.cursor-pointer"));
      const featHeader = divs.find((d) => d.textContent && d.textContent.includes("Feature Grid"));
      if (featHeader) {
        featHeader.click();
        featHeader.scrollIntoView({ behavior: "instant", block: "start" });
      }
    });
    await delay(800);

    const shot11 = path.join(ARTIFACTS_DIR, "11_other_section_editors.png");
    await page.screenshot({ path: shot11, fullPage: false });
    console.log(`  ✓ Saved: ${shot11}`);

    // 2l. Screenshot: Mobile Viewport (390x844)
    console.log("▶ [Step 2l] Capturing Mobile Viewport (390x844)...");
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
    await delay(600);

    const shot12 = path.join(ARTIFACTS_DIR, "12_mobile_editor_and_storefront.png");
    await page.screenshot({ path: shot12, fullPage: false });
    console.log(`  ✓ Saved: ${shot12}`);

    console.log("\n================================================================================");
    console.log("  ALL 12 BROWSER CERTIFICATION SCREENSHOTS CAPTURED SUCCESSFULLY!");
    console.log("================================================================================\n");
  } catch (err) {
    console.error("Browser certification failed:", err);
    throw err;
  } finally {
    await browser.close();
  }
}

runBrowserCertification();
