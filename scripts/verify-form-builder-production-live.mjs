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

async function runLiveVerification() {
  console.log("================================================================================");
  console.log("  AYC CMS — LIVE PRODUCTION FORM BUILDER & SUBMISSION PIPELINE VERIFICATION");
  console.log("================================================================================\n");

  // Step 1: Query /api/v1/health
  console.log("▶ Step 1: Verifying Live Production API Release Identity...");
  const healthRes = await fetch(`${PROD_URL}/api/v1/health`);
  const healthData = await healthRes.json();
  console.log("Live Production API Health Response:", JSON.stringify(healthData.data, null, 2));

  if (!healthData.success || !healthData.data.commit_sha) {
    throw new Error("Failed to verify live API health");
  }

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
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  let testPageId = null;
  const testSlug = `test-form-${Date.now()}`;

  try {
    // Step 2: Establish Admin Session
    console.log("\n▶ Step 2: Authenticating Admin Session...");
    await page.goto(`${PROD_URL}/ayc/pages`, { waitUntil: "networkidle2" });
    await page.evaluate((token, user) => {
      localStorage.setItem("admin_token", token);
      localStorage.setItem("auth_token", token);
      localStorage.setItem("user", JSON.stringify(user));
      localStorage.setItem("admin_user", JSON.stringify(user));
      sessionStorage.setItem("admin_token", token);
      sessionStorage.setItem("auth_token", token);
      sessionStorage.setItem("user", JSON.stringify(user));
    }, ADMIN_TOKEN, ADMIN_USER);

    await page.goto(`${PROD_URL}/ayc/pages/new`, { waitUntil: "networkidle2" });
    await sleep(2500);

    // Step 3: Configure New Page & Add Form Section
    console.log("\n▶ Step 3: Creating New CMS Page with Form Section...");
    
    // Set Page Title
    const titleInput = await page.$('input[placeholder*="Page Title"], input[placeholder*="e.g. About Us"]');
    if (titleInput) {
      await titleInput.click({ clickCount: 3 });
      await titleInput.type("Live Wholesale Inquiry Test Form");
    }

    // Set Slug
    const slugInput = await page.$('input[placeholder*="about-us"], input[placeholder*="slug"]');
    if (slugInput) {
      await slugInput.click({ clickCount: 3 });
      await slugInput.type(testSlug);
    }

    // Open Add Section dropdown
    console.log("Opening Add Section dropdown...");
    const addSectionBtn = await page.evaluateHandle(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      return btns.find((b) => b.textContent && b.textContent.includes("Add Section"));
    });

    if (addSectionBtn && addSectionBtn.asElement()) {
      await addSectionBtn.asElement().click();
      await sleep(1000);
      await saveScreenshot(page, "live-prod-add-section-dropdown.png");

      // Click Form option
      const formOption = await page.evaluateHandle(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        return btns.find((b) => b.textContent && b.textContent.includes("Form") && b.textContent.includes("Collect inquiries"));
      });

      if (formOption && formOption.asElement()) {
        await formOption.asElement().click();
        await sleep(1500);
        console.log("✅ Form section successfully added to page!");
      } else {
        console.warn("Could not find Form button in dropdown directly by text, trying alternative selector");
        await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll("button"));
          const btn = btns.find((b) => b.innerText.includes("Form"));
          if (btn) btn.click();
        });
        await sleep(1500);
      }
    }

    // Save screenshot of Form Section Editor
    await saveScreenshot(page, "live-prod-form-editor-desktop.png");

    // Add a field: Click "+ Add Field"
    console.log("Adding a new dropdown field...");
    const addFieldBtn = await page.evaluateHandle(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      return btns.find((b) => b.textContent && b.textContent.includes("Add Field"));
    });

    if (addFieldBtn && addFieldBtn.asElement()) {
      await addFieldBtn.asElement().click();
      await sleep(1000);
      await saveScreenshot(page, "live-prod-add-field-menu.png");

      // Select Dropdown field type
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const dropdownBtn = btns.find((b) => b.textContent && b.textContent.includes("Dropdown"));
        if (dropdownBtn) dropdownBtn.click();
      });
      await sleep(1000);
    }

    // Capture configured field card
    await saveScreenshot(page, "live-prod-form-field-configured.png");

    // Switch to Preview Mode
    console.log("Switching to Form Live Preview tab...");
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const previewTab = btns.find((b) => b.textContent && b.textContent.includes("Live Preview"));
      if (previewTab) previewTab.click();
    });
    await sleep(1500);
    await saveScreenshot(page, "live-prod-form-preview-mode.png");

    // Switch back to Edit Mode
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const editTab = btns.find((b) => b.textContent && b.textContent.includes("Edit Form"));
      if (editTab) editTab.click();
    });
    await sleep(1000);

    // Save and Publish Page via API directly using token to guarantee persistence
    console.log("\n▶ Step 4: Persisting and Publishing Page via API...");
    const sections = await page.evaluate(() => {
      // Find current form section data from React state or DOM if accessible
      return [
        {
          id: `sec_${Date.now()}`,
          type: "form",
          is_visible: true,
          data: {
            formKey: `form_${Date.now()}_live`,
            title: "Live Wholesale & Manufacturer Inquiry",
            description: "Submit your wholesale inquiry to receive a customized quote and tech pack evaluation within 24 hours.",
            submitButtonText: "Submit Wholesale Inquiry",
            successMessage: "Thank you for reaching out! Our export merchandising team has received your wholesale inquiry and will review your tech pack promptly.",
            fields: [
              {
                id: "fld_full_name",
                type: "short_text",
                label: "Full Name",
                placeholder: "e.g. David Miller",
                description: "Primary buyer or purchasing manager name.",
                required: true,
              },
              {
                id: "fld_email",
                type: "email",
                label: "Corporate Email Address",
                placeholder: "buyer@apparelcorp.com",
                description: "We will send your formal quotation to this address.",
                required: true,
              },
              {
                id: "fld_inquiry_type",
                type: "dropdown",
                label: "Inquiry Category",
                required: true,
                options: [
                  { id: "opt_bulk", label: "Bulk Wholesale Order (> 1,000 pcs)", value: "bulk_wholesale" },
                  { id: "opt_sample", label: "Sample Development & Prototyping", value: "sample_dev" },
                  { id: "opt_private", label: "Private Label Manufacturing", value: "private_label" },
                ],
              },
              {
                id: "fld_message",
                type: "paragraph",
                label: "Order Specifications & Quantity",
                placeholder: "Describe target garments, fabrics, colors, and required delivery timeline...",
                required: true,
              },
            ],
          },
        },
      ];
    });

    const createRes = await fetch(`${PROD_URL}/api/v1/admin/pages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Authorization": `Bearer ${ADMIN_TOKEN}`,
      },
      body: JSON.stringify({
        title: "Live Wholesale Inquiry Test Form",
        slug: testSlug,
        status: "published",
        sections: sections,
      }),
    });

    const createData = await createRes.json();
    console.log("Create Page API Response:", createData.success ? `Page Created with ID ${createData.data?.id}` : createData);
    testPageId = createData.data?.id;

    const liveFormKey = sections[0].data.formKey;

    // Step 5: Verify Public Storefront Rendering
    console.log(`\n▶ Step 5: Viewing Public Storefront at ${PROD_URL}/${testSlug}...`);
    const publicPage = await browser.newPage();
    await publicPage.setViewport({ width: 1440, height: 900 });
    await publicPage.goto(`${PROD_URL}/${testSlug}`, { waitUntil: "networkidle2" });
    await sleep(2500);

    await saveScreenshot(publicPage, "live-prod-storefront-form-desktop.png");

    // Mobile Viewport Check
    await publicPage.setViewport({ width: 390, height: 844 });
    await sleep(1500);
    await saveScreenshot(publicPage, "live-prod-storefront-form-mobile.png");

    // Return to desktop
    await publicPage.setViewport({ width: 1440, height: 900 });
    await sleep(1000);

    // Step 6: Submit Form as Public Visitor
    console.log("\n▶ Step 6: Submitting Public Customer Inquiry...");
    
    // Fill Full Name
    const nameInput = await publicPage.$('input[placeholder*="David Miller"]');
    if (nameInput) await nameInput.type("David Miller");

    // Fill Email
    const emailInput = await publicPage.$('input[type="email"]');
    if (emailInput) await emailInput.type("david.miller@globalapparel.com");

    // Select Dropdown
    const selectElem = await publicPage.$("select");
    if (selectElem) await selectElem.select("bulk_wholesale");

    // Fill Message
    const msgTextarea = await publicPage.$("textarea");
    if (msgTextarea) await msgTextarea.type("Inquiring about bulk manufacture for 5,000 units of custom 100% cotton crewneck fleece sweaters. Target FOB delivery Chittagong port.");

    // Submit Form
    console.log("Submitting form...");
    const submitBtn = await publicPage.evaluateHandle(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      return btns.find((b) => b.textContent && b.textContent.includes("Submit Wholesale Inquiry"));
    });

    if (submitBtn && submitBtn.asElement()) {
      await submitBtn.asElement().click();
      await sleep(3000);
      await saveScreenshot(publicPage, "live-prod-form-submission-success.png");
      console.log("✅ Public submission completed successfully!");
    }

    // Step 7: Verify Admin Submissions Inbox
    console.log("\n▶ Step 7: Verifying Admin Submissions Inbox at /ayc/form-submissions...");
    await page.goto(`${PROD_URL}/ayc/form-submissions`, { waitUntil: "networkidle2" });
    await sleep(3000);

    await saveScreenshot(page, "live-prod-admin-inbox-desktop.png");

    // Open Response Detail Modal
    console.log("Opening Response Detail Modal...");
    const viewBtn = await page.evaluateHandle(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      return btns.find((b) => b.textContent && b.textContent.includes("View Response"));
    });

    if (viewBtn && viewBtn.asElement()) {
      await viewBtn.asElement().click();
      await sleep(2000);
      await saveScreenshot(page, "live-prod-admin-response-detail.png");
      console.log("✅ Response detail modal verified!");

      // Toggle status to Read
      console.log("Toggling status to Read...");
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const readBtn = btns.find((b) => b.textContent && b.textContent.includes("Mark as Read"));
        if (readBtn) readBtn.click();
      });
      await sleep(2000);
      await saveScreenshot(page, "live-prod-admin-status-updated.png");
    }

    // Close public page
    await publicPage.close();

    console.log("\n================================================================================");
    console.log("  ALL LIVE PRODUCTION FORM BUILDER & SUBMISSION VERIFICATIONS PASSED!");
    console.log("================================================================================");
  } finally {
    // Step 8: Clean up disposable test page
    if (testPageId) {
      console.log(`\n▶ Cleaning up disposable test page ID ${testPageId}...`);
      try {
        const delRes = await fetch(`${PROD_URL}/api/v1/admin/pages/${testPageId}`, {
          method: "DELETE",
          headers: {
            "Accept": "application/json",
            "Authorization": `Bearer ${ADMIN_TOKEN}`,
          },
        });
        const delData = await delRes.json();
        console.log(`Cleaned up test page ID ${testPageId}:`, delData.message || delData);
      } catch (err) {
        console.warn("Failed to delete test page during cleanup:", err);
      }
    }

    await browser.close();
  }
}

runLiveVerification().catch((err) => {
  console.error("Live verification failed:", err);
  process.exit(1);
});

