import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const CHECKOUT_MODAL_PATH = path.resolve(process.cwd(), "src/components/cart/CheckoutModal.tsx");
const ADDRESS_FORM_PATH = path.resolve(process.cwd(), "src/components/account/address/AddressForm.tsx");
const DASHBOARD_ADDRESS_MODAL_PATH = path.resolve(
  process.cwd(),
  "src/components/account/address/DashboardAddressModal.tsx"
);

describe("Add New Address Modal — Prevent Accidental Closing", () => {
  const checkoutModal = fs.readFileSync(CHECKOUT_MODAL_PATH, "utf-8");
  const addressForm = fs.readFileSync(ADDRESS_FORM_PATH, "utf-8");
  const dashboardModal = fs.readFileSync(DASHBOARD_ADDRESS_MODAL_PATH, "utf-8");

  const overlayStart = checkoutModal.indexOf('data-testid="address-sheet-overlay"');
  const overlayEnd = checkoutModal.indexOf("DEFERRED AUTHENTICATION GATE MODAL");
  const addressModalSection = checkoutModal.slice(overlayStart, overlayEnd);

  it("1. Clicking dark/blurred backdrop or outer overlay does NOT close the Add New Address modal", () => {
    assert.ok(overlayStart > -1 && overlayEnd > overlayStart, "Add New Address overlay block must exist");

    // Outer overlay stops propagation and must NOT invoke handleCloseAddressSheet or setAddressFormMode(null)
    const backdropStart = addressModalSection.indexOf('data-testid="address-sheet-backdrop"');
    const dialogStart = addressModalSection.indexOf('data-testid="address-sheet-dialog"');
    const overlayHeader = addressModalSection.slice(0, backdropStart);
    const backdropTag = addressModalSection.slice(backdropStart, dialogStart);

    assert.ok(
      !overlayHeader.includes("handleCloseAddressSheet") && !overlayHeader.includes("setAddressFormMode(null)"),
      "Outer overlay must NOT close the Add New Address modal on outside clicks"
    );
    assert.ok(
      overlayHeader.includes("stopPropagation()"),
      "Outer overlay must stop click/pointer propagation from reaching parent modal"
    );
    assert.ok(
      !backdropTag.includes("handleCloseAddressSheet") && !backdropTag.includes("setAddressFormMode(null)"),
      "Backdrop layer must NOT close the Add New Address modal on click"
    );
    assert.ok(
      backdropTag.includes("stopPropagation()") && !backdropTag.includes("cursor-pointer"),
      "Backdrop layer must stop propagation and not present a clickable close cursor"
    );
  });

  it("2. Pressing Escape does NOT close the Add New Address modal (or underlying Checkout modal while open)", () => {
    assert.match(
      checkoutModal,
      /if\s*\(\s*e\.key\s*===\s*"Escape"\s*\)\s*\{\s*if\s*\(\s*addressFormMode\s*!==\s*null\s*\)\s*\{\s*return;\s*\}/,
      "Escape key listener must return early without dismissing when addressFormMode !== null"
    );
  });

  it("3. Inner dialog is accessible (role=dialog, aria-modal=true) and stops click propagation from fields/dropdowns", () => {
    assert.ok(
      addressModalSection.includes('role="dialog"') &&
        addressModalSection.includes('aria-modal="true"') &&
        addressModalSection.includes('aria-labelledby="address-modal-heading"'),
      "Add New Address container must use proper dialog ARIA attributes"
    );
    assert.ok(
      addressModalSection.includes('data-testid="address-sheet-dialog"') &&
        addressModalSection.includes("onClick={(e) => e.stopPropagation()}"),
      "Dialog container must prevent field/label/dropdown clicks from bubbling out"
    );
  });

  it("4. Top-right X button is the ONLY manual dismissal control and footer Cancel button is removed", () => {
    assert.ok(
      addressModalSection.includes('id="btn-close-address-modal"') &&
        addressModalSection.includes('aria-label="Close address form"') &&
        addressModalSection.includes("onClick={handleCloseAddressSheet}") &&
        addressModalSection.includes("shrink-0"),
      "Top-right X close button must exist, remain visible (shrink-0), and invoke handleCloseAddressSheet"
    );
    assert.ok(
      addressModalSection.includes("disabled={addressFormSaving}"),
      "Top-right X close button must be disabled while a save request is in flight"
    );
    assert.ok(
      checkoutModal.includes("if (addressFormSaving) return;"),
      "handleCloseAddressSheet must refuse manual close while saving is in progress"
    );

    // Must NOT pass onCancel or cancelLabel to AddressForm inside CheckoutModal
    const addressFormInvocation = addressModalSection.slice(addressModalSection.indexOf("<AddressForm"));
    assert.ok(
      !addressFormInvocation.includes("onCancel=") && !addressFormInvocation.includes("cancelLabel="),
      "Checkout AddressForm must NOT render a footer Cancel button"
    );
    assert.ok(
      addressFormInvocation.includes('submitLabel={addressFormMode === "edit" ? "Save Changes" : "Save & Use This Address"}'),
      "Primary submit button must remain 'Save & Use This Address' in add mode"
    );
  });

  it("5. Save closes ONLY after success and preserves user-entered fields when API/validation fails", () => {
    assert.ok(
      checkoutModal.includes("setAddressFormMode(null);") &&
        checkoutModal.includes("setAddressFormError(") &&
        checkoutModal.includes("setAddressFormSaving(false);"),
      "handleSaveAddress closes on success and sets error without closing on failure"
    );
    assert.ok(
      addressForm.includes("hasUserEditedRef") &&
        addressForm.includes("if (initialData && !hasUserEditedRef.current)"),
      "AddressForm must preserve user-entered values across parent re-renders (saving/error states)"
    );
  });

  it("6. Unrelated dialogs (DashboardAddressModal & main CheckoutModal) keep their own independent dismissal behavior", () => {
    assert.ok(
      dashboardModal.includes("onCancel={handleClose}") || dashboardModal.includes("onClose"),
      "DashboardAddressModal must remain unchanged for standalone address book workflows"
    );
    assert.ok(
      checkoutModal.includes('data-testid="checkout-modal-backdrop"'),
      "Main CheckoutModal backdrop remains independent"
    );
  });
});
