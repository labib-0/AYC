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

const SAMPLE_FORM_PAGE = {
  id: 25,
  title: "Wholesale Inquiry & Partnership",
  slug: "wholesale-inquiry",
  status: "published",
  meta_title: "Wholesale Apparel Inquiry — Ayaan Clothing",
  meta_description: "Connect with Ayaan Clothing for custom wholesale manufacturing, private label apparel, and direct factory orders.",
  sections: [
    {
      id: "sec_hero_wholesale",
      type: "hero_banner",
      is_visible: true,
      data: {
        title: "Wholesale & Custom Manufacturing",
        subtitle: "<p>Partner with Bangladesh's premier export apparel manufacturer. Submit your inquiry below for direct factory quotation.</p>",
        badge: "B2B APPAREL EXPORTS",
        alignment: "center",
      },
    },
    {
      id: "sec_form_wholesale",
      type: "form",
      is_visible: true,
      data: {
        formKey: "form_wholesale_partner_2026",
        title: "Wholesale Inquiry Form",
        description: "Complete the form below and our export sales team will review your tech pack and respond within 24 hours.",
        fields: [
          {
            id: "fld_name",
            type: "short_text",
            label: "Full Name",
            placeholder: "e.g. John Doe",
            required: true,
          },
          {
            id: "fld_company",
            type: "short_text",
            label: "Company / Brand Name",
            placeholder: "e.g. Nordic Textiles AB",
            required: true,
          },
          {
            id: "fld_email",
            type: "email",
            label: "Business Email Address",
            placeholder: "purchasing@brand.com",
            required: true,
          },
          {
            id: "fld_phone",
            type: "phone",
            label: "Direct Phone Number",
            placeholder: "+1 (555) 000-0000",
            required: false,
          },
          {
            id: "fld_category",
            type: "dropdown",
            label: "Primary Product Category",
            required: true,
            options: [
              { id: "opt_knit", label: "Knitwear & Heavy Fleece", value: "knitwear" },
              { id: "opt_woven", label: "Woven Shirts & Denim", value: "woven" },
              { id: "opt_outer", label: "Technical Outerwear & Jackets", value: "outerwear" },
              { id: "opt_active", label: "Activewear & Athleisure", value: "activewear" },
            ],
          },
          {
            id: "fld_qty",
            type: "single_choice",
            label: "Estimated Production Volume",
            required: true,
            options: [
              { id: "opt_q1", label: "500 - 2,000 pcs (Initial Trial)", value: "500_2000" },
              { id: "opt_q2", label: "2,000 - 10,000 pcs (Standard Run)", value: "2000_10000" },
              { id: "opt_q3", label: "10,000+ pcs (Volume Container)", value: "10000_plus" },
            ],
          },
          {
            id: "fld_services",
            type: "multiple_choice",
            label: "Required Production Services",
            required: false,
            options: [
              { id: "opt_s1", label: "Custom Fabric Knitting & Dyeing", value: "fabric_dyeing" },
              { id: "opt_s2", label: "Screen Printing / High-Density Puff", value: "screen_printing" },
              { id: "opt_s3", label: "Private Label Neck Tags & Packaging", value: "branding_packaging" },
              { id: "opt_s4", label: "Door-to-Door DDP Freight Clearance", value: "ddp_shipping" },
            ],
          },
          {
            id: "fld_details",
            type: "paragraph",
            label: "Project Specifications & Target Timeline",
            placeholder: "Please describe your GSM requirements, fabric composition, target delivery date, or special certifications needed...",
            required: true,
          },
          {
            id: "fld_consent",
            type: "checkbox",
            label: "I agree to have Ayaan Clothing contact me regarding this wholesale manufacturing inquiry.",
            required: true,
          },
        ],
        submitButtonText: "Submit Wholesale Request",
        successMessage: "Thank you for contacting Ayaan Clothing! Your inquiry has been routed to our Senior Merchandising Desk. A technical specialist will contact you shortly.",
        privacyNotice: "Your technical specifications and business details are kept strictly confidential under our non-disclosure terms.",
        layoutWidth: "standard",
      },
    },
  ],
};

const SAMPLE_SUBMISSIONS = [
  {
    id: 101,
    uuid: "sub_cfs_94102_wholesale",
    form_key: "form_wholesale_partner_2026",
    form_title: "Wholesale Inquiry Form",
    page_id: 25,
    page_title: "Wholesale & Custom Manufacturing",
    submitter_name: "Marcus Lindqvist",
    submitter_email: "marcus.l@scandivogue.com",
    status: "new",
    ip_address: "194.218.42.15",
    user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    submitted_at: new Date(Date.now() - 3600000 * 2).toISOString(),
    field_labels: {
      fld_name: "Full Name",
      fld_company: "Company / Brand Name",
      fld_email: "Business Email Address",
      fld_phone: "Direct Phone Number",
      fld_category: "Primary Product Category",
      fld_qty: "Estimated Production Volume",
      fld_services: "Required Production Services",
      fld_details: "Project Specifications & Target Timeline",
      fld_consent: "I agree to have Ayaan Clothing contact me regarding this wholesale manufacturing inquiry.",
    },
    responses: {
      fld_name: "Marcus Lindqvist",
      fld_company: "ScandiVogue Retail Group",
      fld_email: "marcus.l@scandivogue.com",
      fld_phone: "+46 70 812 3456",
      fld_category: "Knitwear & Heavy Fleece",
      fld_qty: "2,000 - 10,000 pcs (Standard Run)",
      fld_services: [
        "Custom Fabric Knitting & Dyeing",
        "Screen Printing / High-Density Puff",
        "Private Label Neck Tags & Packaging",
      ],
      fld_details: "Requesting quotation for 4,500 pcs oversized heavyweight 420 GSM hoodies with custom pigment dye and tonal embroidery on chest. Target delivery to Gothenburg Port by September 2026.",
      fld_consent: true,
    },
  },
  {
    id: 102,
    uuid: "sub_cfs_94103_contact",
    form_key: "form_contact_general",
    form_title: "Customer Contact Form",
    page_id: 2,
    page_title: "Contact Us",
    submitter_name: "Sophie Bennett",
    submitter_email: "sophie@bennett-apparel.co.uk",
    status: "read",
    ip_address: "82.165.197.1",
    user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    submitted_at: new Date(Date.now() - 3600000 * 26).toISOString(),
    field_labels: {
      fld_name: "Full Name",
      fld_email: "Email Address",
      fld_details: "Message",
    },
    responses: {
      fld_name: "Sophie Bennett",
      fld_email: "sophie@bennett-apparel.co.uk",
      fld_details: "Could you please send through your minimum order quantities for organic combed cotton t-shirts?",
    },
  },
];

async function runCapture() {
  console.log("================================================================================");
  console.log("  AYC CMS — FORM BUILDER & SUBMISSIONS VISUAL CERTIFICATION");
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

  // Intercept backend API requests
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const url = req.url();

    if (url.includes("/api/v1/admin/pages/25")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: SAMPLE_FORM_PAGE }),
      });
      return;
    }

    if (url.includes("/api/v1/pages/wholesale-inquiry")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: SAMPLE_FORM_PAGE }),
      });
      return;
    }

    if (url.includes("/api/v1/admin/form-submissions")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            data: SAMPLE_SUBMISSIONS,
            total: SAMPLE_SUBMISSIONS.length,
            per_page: 15,
            current_page: 1,
            last_page: 1,
          },
        }),
      });
      return;
    }

    if (url.includes("/api/v1/public/forms/")) {
      req.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          message: SAMPLE_FORM_PAGE.sections[1].data.successMessage,
        }),
      });
      return;
    }

    req.continue();
  });

  // Set Auth tokens in localStorage
  await page.goto(`${LOCAL_URL}/ayc/login`, { waitUntil: "networkidle2" });
  await page.evaluate(
    ({ token, user }) => {
      localStorage.setItem("admin_token", token);
      localStorage.setItem("admin_user", JSON.stringify(user));
      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify(user));
      document.cookie = `admin_token=${token}; path=/; max-age=86400`;
    },
    { token: ADMIN_TOKEN, user: ADMIN_USER }
  );

  // 1. Add Section dropdown showing Form option
  console.log("1. Capturing Add Section Dropdown with Form option...");
  await page.goto(`${LOCAL_URL}/ayc/pages/new`, { waitUntil: "networkidle2" });
  await sleep(1500);

  // Click "Add Section" button
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const target = btns.find((b) => b.textContent && b.textContent.includes("Add Section"));
    if (target) target.click();
  });
  await sleep(600);
  await saveScreenshot(page, "cms-form-add-section-dropdown.png");

  // 2. Form Editor in CMS Page Editor
  console.log("2. Capturing CMS Form Builder configuration editor...");
  await page.goto(`${LOCAL_URL}/ayc/pages/25`, { waitUntil: "networkidle2" });
  await sleep(2000);

  // Expand the form section if needed
  await page.evaluate(() => {
    const headers = Array.from(document.querySelectorAll("div"));
    const formHeader = headers.find((d) => d.textContent && d.textContent.includes("Form") && d.textContent.includes("Collect inquiries"));
    if (formHeader) formHeader.click();
  });
  await sleep(600);
  await saveScreenshot(page, "cms-form-editor-desktop.png");

  // 3. Field Card Detail close-up
  console.log("3. Capturing Field Card Detail & Choice Options...");
  // Scroll down to the fields
  await page.evaluate(() => {
    window.scrollBy(0, 450);
  });
  await sleep(500);
  await saveScreenshot(page, "cms-form-field-card-detail.png");

  // 4. Live Preview Mode inside Editor
  console.log("4. Capturing Live Form Preview Mode...");
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const previewBtn = btns.find((b) => b.textContent && b.textContent.includes("Live Preview"));
    if (previewBtn) previewBtn.click();
  });
  await sleep(600);
  await page.evaluate(() => {
    window.scrollTo(0, 200);
  });
  await sleep(400);
  await saveScreenshot(page, "cms-form-live-preview-mode.png");

  // 5. Public Storefront Form (Desktop)
  console.log("5. Capturing Public Storefront Form (Desktop)...");
  await page.goto(`${LOCAL_URL}/wholesale-inquiry`, { waitUntil: "networkidle2" });
  await sleep(1500);
  await page.evaluate(() => {
    window.scrollTo(0, 350);
  });
  await sleep(500);
  await saveScreenshot(page, "cms-form-storefront-desktop.png");

  // 6. Public Storefront Form (Mobile)
  console.log("6. Capturing Public Storefront Form (Mobile 375x812)...");
  await page.setViewport({ width: 375, height: 812, isMobile: true });
  await page.reload({ waitUntil: "networkidle2" });
  await sleep(1500);
  await page.evaluate(() => {
    window.scrollTo(0, 300);
  });
  await sleep(500);
  await saveScreenshot(page, "cms-form-storefront-mobile.png");

  // 7. Storefront Submission Success
  console.log("7. Capturing Storefront Submission Success Screen...");
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${LOCAL_URL}/wholesale-inquiry`, { waitUntil: "networkidle2" });
  await sleep(1500);
  await page.evaluate(() => {
    // Fill required fields
    const nameInput = document.querySelector('input[placeholder="e.g. John Doe"]');
    if (nameInput) {
      nameInput.value = "Marcus Lindqvist";
      nameInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const companyInput = document.querySelector('input[placeholder="e.g. Nordic Textiles AB"]');
    if (companyInput) {
      companyInput.value = "ScandiVogue Retail Group";
      companyInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const emailInput = document.querySelector('input[placeholder="purchasing@brand.com"]');
    if (emailInput) {
      emailInput.value = "marcus.l@scandivogue.com";
      emailInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const selects = Array.from(document.querySelectorAll("select"));
    if (selects.length > 0) {
      selects[0].value = "knitwear";
      selects[0].dispatchEvent(new Event("change", { bubbles: true }));
    }
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'));
    if (radios.length > 0) {
      radios[0].checked = true;
      radios[0].dispatchEvent(new Event("change", { bubbles: true }));
    }
    const textareas = Array.from(document.querySelectorAll("textarea"));
    if (textareas.length > 0) {
      textareas[0].value = "Production inquiry for custom heavyweight hoodies.";
      textareas[0].dispatchEvent(new Event("input", { bubbles: true }));
    }
    const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
    if (checkboxes.length > 0) {
      checkboxes[checkboxes.length - 1].checked = true;
      checkboxes[checkboxes.length - 1].dispatchEvent(new Event("change", { bubbles: true }));
    }

    const form = document.querySelector("form");
    if (form) form.requestSubmit();
  });
  await sleep(1200);
  await page.evaluate(() => {
    window.scrollTo(0, 300);
  });
  await sleep(400);
  await saveScreenshot(page, "cms-form-submission-success.png");

  // 8. Admin Form Submissions Inbox
  console.log("8. Capturing Admin Form Submissions Inbox...");
  await page.goto(`${LOCAL_URL}/ayc/form-submissions`, { waitUntil: "networkidle2" });
  await sleep(1500);
  await saveScreenshot(page, "cms-form-admin-inbox-desktop.png");

  // 9. Admin Response Detail View (Slide-over / Modal)
  console.log("9. Capturing Admin Response Detail View Modal...");
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const viewBtn = btns.find((b) => b.textContent && b.textContent.includes("View Response"));
    if (viewBtn) viewBtn.click();
  });
  await sleep(700);
  await saveScreenshot(page, "cms-form-admin-response-detail.png");

  console.log("\n================================================================================");
  console.log("  ALL CMS FORM BUILDER SCREENSHOTS CAPTURED SUCCESSFULLY!");
  console.log("================================================================================\n");

  await browser.close();
}

runCapture().catch((err) => {
  console.error("Capture failed:", err);
  process.exit(1);
});
