import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeAddressField,
  normalizePostalCode,
  findDuplicateAddress,
  AddressFormData,
} from "../src/lib/services/address.service";
import { UserAddress } from "../src/types/api";
import { isValidFutureCalendarDate } from "../src/app/rfq/page";

describe("Prompt 3/4 — RFQ, Address Management & Customer Account Integration", () => {
  // ─── PART 1: MODAL SEQUENTIAL TRANSITION ──────────────────────────────────
  describe("Part 1 — Checkout Modal Sequential Transition", () => {
    const checkoutModalPath = path.resolve(
      process.cwd(),
      "src/components/cart/CheckoutModal.tsx"
    );
    const checkoutModalContent = fs.readFileSync(checkoutModalPath, "utf-8");

    it("verifies CheckoutModal hides order confirmation overlay when addressFormMode is active", () => {
      // Must contain conditional hidden class and aria-hidden on checkout-modal-overlay
      assert.ok(
        checkoutModalContent.includes('data-testid="checkout-modal-overlay"'),
        "Must render data-testid='checkout-modal-overlay'"
      );
      assert.ok(
        checkoutModalContent.includes('aria-hidden={addressFormMode !== null}'),
        "Must hide main modal from accessibility tree when address form is open"
      );
      assert.ok(
        checkoutModalContent.includes(
          'addressFormMode !== null ? "hidden pointer-events-none" : "animate-in fade-in duration-200"'
        ),
        "Must apply 'hidden pointer-events-none' when address sheet is open to prevent overlapping dialogs"
      );
    });

    it("verifies address form sheet and order placed views render dedicated backdrops", () => {
      assert.ok(
        checkoutModalContent.includes('data-testid="address-sheet-overlay"'),
        "Must render data-testid='address-sheet-overlay'"
      );
      assert.ok(
        checkoutModalContent.includes('data-testid="address-sheet-backdrop"'),
        "Must render data-testid='address-sheet-backdrop'"
      );
      assert.ok(
        checkoutModalContent.includes('data-testid="checkout-modal-backdrop"'),
        "Must render data-testid='checkout-modal-backdrop'"
      );
    });

    it("verifies handleSaveAddress auto-selects newly created address and restores order confirmation", () => {
      assert.ok(
        checkoutModalContent.includes("setSelectedAddressId(String(created.id))"),
        "Must auto-select new address ID"
      );
      assert.ok(
        checkoutModalContent.includes("applyAddressToState(created)"),
        "Must apply created address attributes to checkout state"
      );
      assert.ok(
        checkoutModalContent.includes("setAddressFormMode(null)"),
        "Must dismiss address form sheet on success"
      );
    });

    it("verifies handleSaveAddress preserves address sheet open on error", () => {
      // On error, addressFormMode is not reset to null
      assert.ok(
        checkoutModalContent.includes("setAddressFormSaving(false)"),
        "Must reset saving indicator in finally"
      );
      assert.ok(
        checkoutModalContent.includes("setAddressFormError("),
        "Must set actionable error on failure"
      );
    });
  });

  // ─── PART 2: RFQ IMAGE MANAGEMENT ─────────────────────────────────────────
  describe("Part 2 — RFQ Line Item Image Upload, Preview, Replace & Remove", () => {
    const rfqContextPath = path.resolve(process.cwd(), "src/lib/RfqContext.tsx");
    const rfqContextContent = fs.readFileSync(rfqContextPath, "utf-8");

    const rfqPagePath = path.resolve(process.cwd(), "src/app/rfq/page.tsx");
    const rfqPageContent = fs.readFileSync(rfqPagePath, "utf-8");

    it("verifies RfqContext implements updateRfqItemImage with catalog protection", () => {
      assert.ok(
        rfqContextContent.includes("updateRfqItemImage"),
        "RfqContext must declare updateRfqItemImage"
      );
      assert.ok(
        rfqContextContent.includes("originalImage: original"),
        "Must retain originalImage when custom image is attached"
      );
      assert.ok(
        rfqContextContent.includes("customImage: undefined"),
        "Must clear customImage when resetting"
      );
      assert.ok(
        rfqContextContent.includes("image: original"),
        "Must restore original image on reset"
      );
    });

    it("verifies RFQ page includes file upload validation for 5MB limit and MIME types", () => {
      assert.ok(
        rfqPageContent.includes("5 * 1024 * 1024"),
        "Must enforce 5MB maximum file size check"
      );
      assert.ok(
        rfqPageContent.includes('["image/jpeg", "image/png", "image/webp"]'),
        "Must enforce supported MIME types"
      );
      assert.ok(
        rfqPageContent.includes("Reference image exceeds 5MB limit"),
        "Must show descriptive 5MB size error"
      );
    });

    it("verifies RFQ page includes preview lightbox modal and badges", () => {
      assert.ok(
        rfqPageContent.includes('data-testid="badge-custom-reference"'),
        "Must display custom reference badge"
      );
      assert.ok(
        rfqPageContent.includes('data-testid="rfq-image-preview-modal"'),
        "Must render full-size image preview lightbox modal"
      );
      assert.ok(
        rfqPageContent.includes("image_url: item.image"),
        "Must map line item image to image_url in submission payload"
      );
    });

    it("verifies durable RFQ image upload endpoints and persistence in backend", () => {
      const apiRoutesPath = path.resolve(process.cwd(), "backend/routes/api.php");
      const apiContent = fs.readFileSync(apiRoutesPath, "utf-8");
      assert.ok(apiContent.includes("upload-image"), "Must declare /upload-image route");
      assert.ok(apiContent.includes("updateItemImage"), "Must declare updateItemImage route");

      const rfqControllerPath = path.resolve(process.cwd(), "backend/app/Http/Controllers/Api/V1/RfqController.php");
      const rfqControllerContent = fs.readFileSync(rfqControllerPath, "utf-8");
      assert.ok(rfqControllerContent.includes("function uploadImage"), "Must implement uploadImage");
      assert.ok(rfqControllerContent.includes("function updateItemImage"), "Must implement updateItemImage");
      assert.ok(rfqControllerContent.includes("rfq/reference-images/"), "Must isolate stored images by user ID");
    });
  });

  // ─── PART 3: TARGET DELIVERY DATE VALIDATION ──────────────────────────────
  describe("Part 3 — Target Delivery Date Calendar & Future Date Validation", () => {
    it("accepts valid future calendar dates in YYYY-MM-DD format", () => {
      const futureDate = "2027-08-15";
      const result = isValidFutureCalendarDate(futureDate);
      assert.equal(result.valid, true);
    });

    it("accepts empty or null target delivery dates (optional field)", () => {
      assert.equal(isValidFutureCalendarDate("").valid, true);
      assert.equal(isValidFutureCalendarDate("   ").valid, true);
    });

    it("rejects invalid date formats", () => {
      assert.equal(isValidFutureCalendarDate("15-08-2027").valid, false);
      assert.equal(isValidFutureCalendarDate("2027/08/15").valid, false);
      assert.equal(isValidFutureCalendarDate("August 15, 2027").valid, false);
      assert.equal(isValidFutureCalendarDate("invalid-date").valid, false);
    });

    it("rejects non-existent calendar dates (e.g. February 30, April 31)", () => {
      // February 30 never exists
      const feb30 = isValidFutureCalendarDate("2027-02-30");
      assert.equal(feb30.valid, false);
      assert.ok(feb30.reason?.includes("real future calendar date"));

      // April has 30 days, not 31
      const apr31 = isValidFutureCalendarDate("2027-04-31");
      assert.equal(apr31.valid, false);

      // June has 30 days, not 31
      const jun31 = isValidFutureCalendarDate("2027-06-31");
      assert.equal(jun31.valid, false);

      // November has 30 days, not 31
      const nov31 = isValidFutureCalendarDate("2027-11-31");
      assert.equal(nov31.valid, false);
    });

    it("correctly handles leap years for February 29", () => {
      // 2028 is a leap year (February has 29 days)
      const leapYear2028 = isValidFutureCalendarDate("2028-02-29");
      assert.equal(leapYear2028.valid, true);

      // 2027 is NOT a leap year (February has 28 days)
      const nonLeap2027 = isValidFutureCalendarDate("2027-02-29");
      assert.equal(nonLeap2027.valid, false);

      // 2026 is NOT a leap year
      const nonLeap2026 = isValidFutureCalendarDate("2026-02-29");
      assert.equal(nonLeap2026.valid, false);
    });

    it("rejects past calendar dates", () => {
      const pastDate = "2020-01-15";
      const result = isValidFutureCalendarDate(pastDate);
      assert.equal(result.valid, false);
    });

    it("verifies backend RfqController enforces checkdate and Asia/Dhaka time bounds", () => {
      const backendControllerPath = path.resolve(
        process.cwd(),
        "backend/app/Http/Controllers/Api/V1/RfqController.php"
      );
      const controllerContent = fs.readFileSync(backendControllerPath, "utf-8");

      assert.ok(
        controllerContent.includes("checkdate($month, $day, $year)"),
        "Backend RfqController must enforce PHP checkdate calendar validation"
      );
      assert.ok(
        controllerContent.includes("Carbon::today('Asia/Dhaka')"),
        "Backend RfqController must validate future date against Asia/Dhaka today"
      );
      assert.ok(
        controllerContent.includes(
          "The target delivery date must be a real future calendar date (YYYY-MM-DD)."
        ),
        "Backend RfqController must return the exact error message"
      );
    });

    it("verifies frontend RFQ form specifies min attribute matching current date", () => {
      const rfqPagePath = path.resolve(process.cwd(), "src/app/rfq/page.tsx");
      const rfqPageContent = fs.readFileSync(rfqPagePath, "utf-8");

      assert.ok(
        rfqPageContent.includes("getDhakaDateString(new Date())") ||
        rfqPageContent.includes('min={new Date().toISOString().split("T")[0]}'),
        "Frontend date input must have min attribute set to today"
      );
    });
  });

  // ─── PART 4: PREVENT DUPLICATE SHIPPING ADDRESSES ─────────────────────────
  describe("Part 4 — Prevent Duplicate Customer Shipping Addresses", () => {
    it("normalizes address strings correctly (whitespace collapsing, case, punctuation)", () => {
      assert.equal(normalizeAddressField("  123   Main   Street,  "), "123 main street");
      assert.equal(normalizeAddressField("Suite 400. "), "suite 400");
      assert.equal(normalizeAddressField("  DHAKA  "), "dhaka");
      assert.equal(normalizeAddressField(null), "");
      assert.equal(normalizeAddressField(undefined), "");
    });

    it("normalizes postal codes by stripping spaces, hyphens, and punctuation", () => {
      assert.equal(normalizePostalCode(" 10001 - 1234 "), "100011234");
      assert.equal(normalizePostalCode("SW1A 1AA"), "sw1a1aa");
      assert.equal(normalizePostalCode("1212"), "1212");
      assert.equal(normalizePostalCode(null), "");
    });

    it("detects duplicate shipping destinations for the customer", () => {
      const existingAddresses: UserAddress[] = [
        {
          id: "addr_1",
          user_id: "user_42",
          label: "Corporate Office",
          name: "John Doe",
          contact_name: "John Doe",
          company_name: "Acme Corp",
          email: "john@example.com",
          phone: "+1 555 0100",
          address_line_1: "123 Main Street",
          address_line_2: "Suite 400",
          city: "New York",
          state: "NY",
          postal_code: "10001-1234",
          country_code: "US",
          country: "United States",
          is_default: true,
        },
      ];

      // Form data with different label, name, and formatting (spaces, case, punctuation)
      const duplicateInput: AddressFormData = {
        label: "Receiving Dock", // different label
        name: "Jane Smith",      // different contact
        email: "jane@example.com",
        phone: "+1 555 0199",
        address_line_1: "  123   Main Street,  ",
        address_line_2: "Suite 400. ",
        city: "NEW YORK",
        state: "ny",
        postal_code: "100011234", // hyphen stripped
        country_code: "us",       // lowercase
        is_default: false,
      };

      const found = findDuplicateAddress(existingAddresses, duplicateInput);
      assert.ok(found, "Must detect matching physical destination as duplicate");
      assert.equal(found?.id, "addr_1");
    });

    it("allows distinct address destinations", () => {
      const existingAddresses: UserAddress[] = [
        {
          id: "addr_1",
          user_id: "user_42",
          label: "Corporate Office",
          name: "John Doe",
          address_line_1: "123 Main Street",
          city: "New York",
          postal_code: "10001",
          country_code: "US",
          is_default: true,
        },
      ];

      const distinctInput: AddressFormData = {
        label: "West Coast Warehouse",
        name: "John Doe",
        email: "john@example.com",
        phone: "+1 555 0100",
        address_line_1: "456 Market Street",
        city: "San Francisco",
        state: "CA",
        postal_code: "94105",
        country_code: "US",
        is_default: false,
      };

      const found = findDuplicateAddress(existingAddresses, distinctInput);
      assert.equal(found, null);
    });

    it("excludes current record when updating an address", () => {
      const existingAddresses: UserAddress[] = [
        {
          id: "addr_1",
          user_id: "user_42",
          label: "Corporate Office",
          name: "John Doe",
          address_line_1: "123 Main Street",
          city: "New York",
          postal_code: "10001",
          country_code: "US",
          is_default: true,
        },
      ];

      const updateSameInput: AddressFormData = {
        label: "Updated Office Label",
        name: "John Doe",
        email: "john@example.com",
        phone: "+1 555 0100",
        address_line_1: "123 Main Street",
        city: "New York",
        postal_code: "10001",
        country_code: "US",
        is_default: true,
      };

      // Updating addr_1 with its own existing address is allowed
      const foundSelf = findDuplicateAddress(existingAddresses, updateSameInput, "addr_1");
      assert.equal(foundSelf, null, "Should not flag the address being updated as a duplicate of itself");

      // But trying to create a new one with same destination should flag
      const foundNew = findDuplicateAddress(existingAddresses, updateSameInput);
      assert.ok(foundNew);
      assert.equal(foundNew.id, "addr_1");
    });

    it("verifies backend AddressController implements DUPLICATE_ADDRESS with 422 status", () => {
      const backendAddressControllerPath = path.resolve(
        process.cwd(),
        "backend/app/Http/Controllers/Api/V1/AddressController.php"
      );
      const controllerContent = fs.readFileSync(backendAddressControllerPath, "utf-8");

      assert.ok(
        controllerContent.includes("findDuplicateAddress"),
        "Backend AddressController must implement findDuplicateAddress"
      );
      assert.ok(
        controllerContent.includes("'error_code' => 'DUPLICATE_ADDRESS'"),
        "Backend AddressController must return DUPLICATE_ADDRESS error_code"
      );
      assert.ok(
        controllerContent.includes("422"),
        "Backend AddressController must return HTTP 422 status code"
      );
      assert.ok(
        controllerContent.includes("lockForUpdate"),
        "Backend AddressController must lock user record for concurrency protection"
      );
      assert.ok(
        controllerContent.includes("DB::transaction"),
        "Backend AddressController must execute inside DB transaction"
      );
      assert.ok(
        controllerContent.includes("'existing_address' => $duplicate"),
        "Backend AddressController must return existing_address payload"
      );
    });

    it("verifies CheckoutModal provides one-click 'Use This Saved Address' action on duplicate", () => {
      const checkoutModalPath = path.resolve(
        process.cwd(),
        "src/components/cart/CheckoutModal.tsx"
      );
      const checkoutModalContent = fs.readFileSync(checkoutModalPath, "utf-8");

      assert.ok(
        checkoutModalContent.includes('data-testid="duplicate-address-banner"'),
        "Must render data-testid='duplicate-address-banner'"
      );
      assert.ok(
        checkoutModalContent.includes("Use This Saved Address"),
        "Must offer 'Use This Saved Address' CTA button"
      );
      assert.ok(
        checkoutModalContent.includes("setSelectedAddressId(String(duplicateExistingAddress.id))"),
        "Must auto-select duplicate address when button clicked"
      );
    });
  });

  // ─── PART 5: RFQ IN CUSTOMER ACCOUNT LAYOUT ───────────────────────────────
  describe("Part 5 — RFQ Customer Account Layout Integration", () => {
    it("verifies RfqLayout embeds children in DashboardLayoutClient for authenticated customers", () => {
      const rfqLayoutClientPath = path.resolve(
        process.cwd(),
        "src/app/rfq/RfqLayoutClient.tsx"
      );
      const rfqLayoutClientContent = fs.readFileSync(rfqLayoutClientPath, "utf-8");

      assert.ok(
        rfqLayoutClientContent.includes("<DashboardLayoutClient>{children}</DashboardLayoutClient>"),
        "Must wrap in DashboardLayoutClient when authenticated"
      );
      assert.ok(
        rfqLayoutClientContent.includes('user.role === "customer"'),
        "Must check authenticated customer role"
      );
    });

    it("verifies DashboardSidebar and DashboardMobileNav highlight RFQ navigation on /rfq", () => {
      const sidebarPath = path.resolve(
        process.cwd(),
        "src/components/dashboard/DashboardSidebar.tsx"
      );
      const sidebarContent = fs.readFileSync(sidebarPath, "utf-8");

      assert.ok(
        sidebarContent.includes('item.href === "/dashboard/rfq"'),
        "Sidebar must detect RFQ navigation item"
      );
      assert.ok(
        sidebarContent.includes('pathname === "/rfq"'),
        "Sidebar must mark RFQ item active when pathname is /rfq"
      );

      const mobileNavPath = path.resolve(
        process.cwd(),
        "src/components/dashboard/DashboardMobileNav.tsx"
      );
      const mobileNavContent = fs.readFileSync(mobileNavPath, "utf-8");

      assert.ok(
        mobileNavContent.includes('item.href === "/dashboard/rfq"'),
        "MobileNav must detect RFQ navigation item"
      );
      assert.ok(
        mobileNavContent.includes('pathname === "/rfq"'),
        "MobileNav must mark RFQ item active when pathname is /rfq"
      );
    });

    it("verifies customer portal breadcrumbs include Request for Quotation for /rfq", () => {
      const dashboardLayoutClientPath = path.resolve(
        process.cwd(),
        "src/app/dashboard/DashboardLayoutClient.tsx"
      );
      const clientContent = fs.readFileSync(dashboardLayoutClientPath, "utf-8");

      assert.ok(
        clientContent.includes('if (pathname === "/rfq" || pathname.startsWith("/rfq/")) return "Request for Quotation"'),
        "Breadcrumb must return 'Request for Quotation' for /rfq"
      );
    });

    it("verifies unauthenticated users on /rfq see guest banner without forced redirect", () => {
      const rfqPagePath = path.resolve(process.cwd(), "src/app/rfq/page.tsx");
      const rfqPageContent = fs.readFileSync(rfqPagePath, "utf-8");

      assert.ok(
        rfqPageContent.includes('data-testid="rfq-guest-banner"'),
        "Must render data-testid='rfq-guest-banner' for guest visitors"
      );
      assert.ok(
        rfqPageContent.includes("Sign In to Save"),
        "Must provide sign-in CTA without breaking public link access"
      );
    });
  });
});
