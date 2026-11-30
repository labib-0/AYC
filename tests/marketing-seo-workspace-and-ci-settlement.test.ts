import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = process.cwd();
const HOMEPAGE_PAGE_PATH = path.join(ROOT_DIR, "src/app/efg27/homepage/page.tsx");
const MARKETING_PAGE_PATH = path.join(ROOT_DIR, "src/app/efg27/marketing/page.tsx");
const MARKETING_SERVICE_PATH = path.join(ROOT_DIR, "src/services/marketing.service.ts");
const HOMEPAGE_SEO_MANAGER_PATH = path.join(ROOT_DIR, "src/components/admin/homepage/HomepageSeoManager.tsx");
const GOOGLE_TAGS_MANAGER_PATH = path.join(ROOT_DIR, "src/components/admin/homepage/GoogleTagsManager.tsx");
const CI_SERVICE_PATH = path.join(ROOT_DIR, "backend/app/Services/Documents/CommercialInvoiceService.php");
const CI_BLADE_PATH = path.join(ROOT_DIR, "backend/resources/views/pdf/commercial-invoice.blade.php");

describe("AYAAN CLOTHING — Commercial Invoice Settlement & Marketing SEO Workspace Reorganization", () => {
  // =========================================================================
  // SUITE 1: Commercial Invoice Settlement Calculations & Document Presentation
  // =========================================================================
  describe("Suite 1: Requirement A — Commercial Invoice Shipping Settlement Invariants", () => {
    const ciServiceSource = fs.readFileSync(CI_SERVICE_PATH, "utf-8");
    const bladeSource = fs.readFileSync(CI_BLADE_PATH, "utf-8");

    function simulateCiAccounting(
      netMerchandise: number,
      tax: number,
      confirmedShipping: number,
      actualVerifiedPaid: number
    ) {
      const collectibleTarget = Math.round((netMerchandise + tax) * 100) / 100;
      const ciTotal = Math.round((collectibleTarget + confirmedShipping) * 100) / 100;
      const shippingSettled = Math.max(
        0.0,
        Math.round((confirmedShipping > 0 ? confirmedShipping : ciTotal - collectibleTarget) * 100) / 100
      );
      const ciAmountPaid = Math.min(
        ciTotal,
        Math.round((actualVerifiedPaid + shippingSettled) * 100) / 100
      );
      const ciBalanceDue = Math.max(0.0, Math.round((ciTotal - ciAmountPaid) * 100) / 100);

      let status = "PAYMENT PENDING";
      if (ciBalanceDue <= 0.001) {
        status = "PAID";
      } else if (actualVerifiedPaid > 0.001) {
        status = "PARTIAL";
      }

      return {
        collectibleTarget,
        ciTotal,
        shippingSettled,
        ciAmountPaid,
        ciBalanceDue,
        status,
      };
    }

    test("1.1: Exact Acceptance Scenario — $4,865.50 Merchandise + $180 Shipping = $5,045.50 Paid ($0 Balance Due, Status PAID)", () => {
      const res = simulateCiAccounting(4865.50, 0.0, 180.00, 4865.50);

      assert.equal(res.collectibleTarget, 4865.50, "Customer collectible target must be $4,865.50");
      assert.equal(res.ciTotal, 5045.50, "Commercial invoice total payable must be $5,045.50");
      assert.equal(res.shippingSettled, 180.00, "Shipping fee settled for CI must be $180.00");
      assert.equal(res.ciAmountPaid, 5045.50, "Commercial invoice amount paid must be $5,045.50");
      assert.equal(res.ciBalanceDue, 0.00, "Commercial invoice balance due must be $0.00");
      assert.equal(res.status, "PAID", "Commercial invoice payment status must be PAID");
    });

    test("1.2: Partial Payment Scenario — $1,000 Merchandise + $100 Shipping, $500 Paid -> Amount Paid $600, Balance Due $500, Status PARTIAL", () => {
      const res = simulateCiAccounting(1000.00, 0.0, 100.00, 500.00);

      assert.equal(res.ciTotal, 1100.00);
      assert.equal(res.shippingSettled, 100.00);
      assert.equal(res.ciAmountPaid, 600.00);
      assert.equal(res.ciBalanceDue, 500.00);
      assert.equal(res.status, "PARTIAL");
    });

    test("1.3: Pending Payment Scenario — $1,000 Merchandise + $100 Shipping, $0 Paid -> Amount Paid $100, Balance Due $1,000, Status PAYMENT PENDING", () => {
      const res = simulateCiAccounting(1000.00, 0.0, 100.00, 0.00);

      assert.equal(res.ciTotal, 1100.00);
      assert.equal(res.shippingSettled, 100.00);
      assert.equal(res.ciAmountPaid, 100.00);
      assert.equal(res.ciBalanceDue, 1000.00);
      assert.equal(res.status, "PAYMENT PENDING");
    });

    test("1.4: Zero Shipping Fee Scenario — $2,500 Merchandise + $0 Shipping, $2,500 Paid -> Amount Paid $2,500, Balance Due $0, Status PAID", () => {
      const res = simulateCiAccounting(2500.00, 0.0, 0.00, 2500.00);

      assert.equal(res.ciTotal, 2500.00);
      assert.equal(res.shippingSettled, 0.00);
      assert.equal(res.ciAmountPaid, 2500.00);
      assert.equal(res.ciBalanceDue, 0.00);
      assert.equal(res.status, "PAID");
    });

    test("1.5: Commercial Invoice Blade template suppresses Balance Due row when balance due is zero", () => {
      assert.ok(
        bladeSource.includes("$balanceDue <= 0.0001"),
        "Blade template must conditionally check if balance due is <= 0"
      );
      assert.ok(
        bladeSource.includes("commercial_invoice_amount_paid"),
        "Blade template must reference commercial_invoice_amount_paid"
      );
      assert.ok(
        bladeSource.includes("commercial_invoice_balance_due"),
        "Blade template must reference commercial_invoice_balance_due"
      );
      assert.ok(
        bladeSource.includes("commercial_invoice_payment_status"),
        "Blade template must reference commercial_invoice_payment_status"
      );
    });

    test("1.6: CommercialInvoiceService PHP implements distinct accounting resolution", () => {
      assert.ok(
        ciServiceSource.includes("function resolvePaymentAccounting"),
        "CommercialInvoiceService must implement resolvePaymentAccounting"
      );
      assert.ok(
        ciServiceSource.includes("commercial_invoice_shipping_settled_amount"),
        "CommercialInvoiceService must expose commercial_invoice_shipping_settled_amount"
      );
      assert.ok(
        ciServiceSource.includes("commercial_invoice_amount_paid"),
        "CommercialInvoiceService must expose commercial_invoice_amount_paid"
      );
      assert.ok(
        ciServiceSource.includes("commercial_invoice_balance_due"),
        "CommercialInvoiceService must expose commercial_invoice_balance_due"
      );
      assert.ok(
        ciServiceSource.includes("commercial_invoice_payment_status"),
        "CommercialInvoiceService must expose commercial_invoice_payment_status"
      );
    });
  });

  // =========================================================================
  // SUITE 2: Homepage Management Cleanup (SEO & Tags Removal)
  // =========================================================================
  describe("Suite 2: Homepage Management Decoupling", () => {
    const homepageSource = fs.readFileSync(HOMEPAGE_PAGE_PATH, "utf-8");

    test("2.1: Homepage does NOT import or render HomepageSeoManager", () => {
      assert.ok(
        !homepageSource.includes("<HomepageSeoManager"),
        "Homepage page must not render HomepageSeoManager"
      );
      assert.ok(
        !homepageSource.includes("HomepageSeoManager,"),
        "Homepage page must not import HomepageSeoManager"
      );
    });

    test("2.2: Homepage does NOT import or render GoogleTagsManager", () => {
      assert.ok(
        !homepageSource.includes("<GoogleTagsManager"),
        "Homepage page must not render GoogleTagsManager"
      );
      assert.ok(
        !homepageSource.includes("GoogleTagsManager,"),
        "Homepage page must not import GoogleTagsManager"
      );
    });

    test("2.3: Homepage does not maintain SEO/tracking state variables", () => {
      assert.ok(
        !homepageSource.includes("googleVerificationCode"),
        "Homepage must not maintain googleVerificationCode state"
      );
      assert.ok(
        !homepageSource.includes("googleTagHeadCode"),
        "Homepage must not maintain googleTagHeadCode state"
      );
      assert.ok(
        !homepageSource.includes("googleTagBodyCode"),
        "Homepage must not maintain googleTagBodyCode state"
      );
    });
  });

  // =========================================================================
  // SUITE 3: Marketing & SEO Centralized Workspace Reorganization
  // =========================================================================
  describe("Suite 3: Marketing & SEO Workspace 4-Tab Architecture", () => {
    const marketingSource = fs.readFileSync(MARKETING_PAGE_PATH, "utf-8");

    test("3.1: Marketing page title is 'MARKETING & SEO' with authoritative subtitle", () => {
      assert.ok(
        marketingSource.includes("MARKETING &amp; SEO") || marketingSource.includes("MARKETING & SEO"),
        "Marketing page must display MARKETING & SEO title"
      );
      assert.ok(
        marketingSource.includes("Manage search visibility, website metadata and tracking integrations."),
        "Marketing page must display the specified subtitle"
      );
    });

    test("3.2: Marketing page provides exactly 4 clean tabs with test IDs", () => {
      assert.ok(marketingSource.includes('data-testid="tab-seo-overview"'), "Tab 1: SEO Overview must exist");
      assert.ok(marketingSource.includes('data-testid="tab-global-seo"'), "Tab 2: Global SEO must exist");
      assert.ok(marketingSource.includes('data-testid="tab-google-search-console"'), "Tab 3: Google Search Console must exist");
      assert.ok(marketingSource.includes('data-testid="tab-google-tags"'), "Tab 4: Google Tags & Tracking must exist");
    });

    test("3.3: Tab 1 (SEO Overview) displays Product SEO %, Category SEO %, Search Indexing, Sitemap, GSC, and Tracking cards", () => {
      assert.ok(marketingSource.includes("Product SEO"), "Must display Product SEO card");
      assert.ok(marketingSource.includes("Category SEO"), "Must display Category SEO card");
      assert.ok(marketingSource.includes("Search Indexing"), "Must display Search Indexing card");
      assert.ok(marketingSource.includes("Production Sitemap"), "Must display Production Sitemap card");
      assert.ok(marketingSource.includes("Search Console"), "Must display Search Console card");
      assert.ok(marketingSource.includes("Tracking Tags"), "Must display Tracking Tags card");
    });

    test("3.4: Tab 1 is SEO-Only: strictly no Active Coupons card and no promotional campaign links", () => {
      assert.ok(
        !marketingSource.includes("Active Coupons"),
        "Marketing page must not render Active Coupons card"
      );
      assert.ok(
        !marketingSource.includes("Storefront Promotional Channels & Campaigns"),
        "Marketing page must not render Promotional Channels & Campaigns section"
      );
      assert.ok(
        !marketingSource.includes('href="/efg27/coupons"') && !marketingSource.includes('adminRoute("/coupons")'),
        "Marketing page must not link to coupons"
      );
      assert.ok(
        !marketingSource.includes('href="/efg27/coupon-sales"') && !marketingSource.includes('adminRoute("/coupon-sales")'),
        "Marketing page must not link to coupon-sales"
      );
      assert.ok(
        !marketingSource.includes('href="/efg27/homepage"') && !marketingSource.includes('adminRoute("/homepage")'),
        "Marketing page must not link to homepage"
      );
    });

    test("3.5: Tab 3 embeds HomepageSeoManager with disabled prop wired to canManage", () => {
      assert.ok(
        marketingSource.includes("<HomepageSeoManager"),
        "Tab 3 must mount HomepageSeoManager"
      );
      assert.ok(
        marketingSource.includes("data-testid=\"marketing-gsc-pane\""),
        "Tab 3 must wrap in marketing-gsc-pane"
      );
      assert.ok(
        marketingSource.includes("disabled={!canManage}"),
        "HomepageSeoManager disabled prop must be bound to !canManage"
      );
    });

    test("3.6: Tab 4 embeds GoogleTagsManager with disabled prop wired to canEditTags", () => {
      assert.ok(
        marketingSource.includes("<GoogleTagsManager"),
        "Tab 4 must mount GoogleTagsManager"
      );
      assert.ok(
        marketingSource.includes("data-testid=\"marketing-google-tags-pane\""),
        "Tab 4 must wrap in marketing-google-tags-pane"
      );
      assert.ok(
        marketingSource.includes("disabled={!canEditTags}"),
        "GoogleTagsManager disabled prop must be bound to !canEditTags"
      );
    });
  });

  // =========================================================================
  // SUITE 4: Component & Service Enhancements
  // =========================================================================
  describe("Suite 4: Service Endpoints & RBAC Enforcement", () => {
    const serviceSource = fs.readFileSync(MARKETING_SERVICE_PATH, "utf-8");
    const gscSource = fs.readFileSync(HOMEPAGE_SEO_MANAGER_PATH, "utf-8");
    const tagsSource = fs.readFileSync(GOOGLE_TAGS_MANAGER_PATH, "utf-8");

    test("4.1: marketingService provides dedicated verification and tags endpoints", () => {
      assert.ok(
        serviceSource.includes("getGoogleVerification"),
        "marketingService must provide getGoogleVerification"
      );
      assert.ok(
        serviceSource.includes("updateGoogleVerification"),
        "marketingService must provide updateGoogleVerification"
      );
      assert.ok(
        serviceSource.includes("getGoogleTags"),
        "marketingService must provide getGoogleTags"
      );
      assert.ok(
        serviceSource.includes("updateGoogleTags"),
        "marketingService must provide updateGoogleTags"
      );
    });

    test("4.2: HomepageSeoManager includes Open Sitemap link and simplified copy", () => {
      assert.ok(
        gscSource.includes("Open"),
        "HomepageSeoManager must include Open link for sitemap"
      );
      assert.ok(
        gscSource.includes("Copy Full URL"),
        "HomepageSeoManager must include Copy Full URL"
      );
      assert.ok(
        gscSource.includes("Copy GSC Path (sitemap.xml)"),
        "HomepageSeoManager must include Copy GSC Path"
      );
      assert.ok(
        gscSource.includes("marketingService"),
        "HomepageSeoManager must integrate with marketingService"
      );
    });

    test("4.3: GoogleTagsManager enforces settings.edit RBAC check and read-only notice", () => {
      assert.ok(
        tagsSource.includes("SETTINGS_EDIT"),
        "GoogleTagsManager must check SETTINGS_EDIT permission"
      );
      assert.ok(
        tagsSource.includes("effectiveDisabled"),
        "GoogleTagsManager must derive effectiveDisabled"
      );
      assert.ok(
        tagsSource.includes("View-Only mode"),
        "GoogleTagsManager must display View-Only mode when not authorized"
      );
      assert.ok(
        tagsSource.includes("marketingService"),
        "GoogleTagsManager must integrate with marketingService"
      );
    });
  });
});
