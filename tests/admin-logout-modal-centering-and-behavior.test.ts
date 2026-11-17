import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Admin Logout Confirmation Modal Centering & Behavioral Contract Tests
 */

describe("Admin Logout Confirmation Modal Structure & Behavior", () => {
  const modalFilePath = path.resolve(process.cwd(), "src/components/admin/layout/AdminLogoutConfirmModal.tsx");
  const modalSource = fs.readFileSync(modalFilePath, "utf8");

  it("renders through createPortal to document.body to escape header containing block", () => {
    assert.ok(
      modalSource.includes('import { createPortal } from "react-dom";'),
      "Must import createPortal from react-dom"
    );
    assert.ok(
      modalSource.includes("return createPortal(modalElement, document.body);"),
      "Must portal modalElement directly to document.body"
    );
  });

  it("applies fixed inset-0 viewport positioning with centered flexbox alignment", () => {
    assert.ok(
      modalSource.includes("fixed inset-0 z-[9999] flex items-center justify-center"),
      "Backdrop must use fixed inset-0 with high z-index and flex centering"
    );
    assert.ok(
      modalSource.includes("relative w-full max-w-md my-auto"),
      "Dialog container must have max-w-md, full width, and my-auto for vertical centering"
    );
  });

  it("locks and restores document body scroll when modal is toggled", () => {
    assert.ok(
      modalSource.includes('document.body.style.overflow = "hidden";'),
      "Must lock document.body.style.overflow to hidden when open"
    );
    assert.ok(
      modalSource.includes("document.body.style.overflow = originalOverflow;"),
      "Must restore previous overflow style on cleanup"
    );
  });

  it("implements keyboard accessibility including Escape key and Tab focus trap", () => {
    assert.ok(
      modalSource.includes('e.key === "Escape"'),
      "Must handle Escape key navigation"
    );
    assert.ok(
      modalSource.includes('e.key === "Tab"'),
      "Must handle Tab key focus wrapping"
    );
    assert.ok(
      modalSource.includes('role="dialog"'),
      "Must specify role=dialog"
    );
    assert.ok(
      modalSource.includes('aria-modal="true"'),
      "Must specify aria-modal=true"
    );
  });

  it("isolates modal card clicks from backdrop click dismissal", () => {
    assert.ok(
      modalSource.includes("onClick={handleClose}"),
      "Backdrop must call handleClose when clicked"
    );
    assert.ok(
      modalSource.includes("onClick={(e) => e.stopPropagation()}"),
      "Dialog card must stop propagation to prevent unintentional dismissal"
    );
  });

  it("provides distinct Cancel and Confirm Sign Out actions", () => {
    assert.ok(
      modalSource.includes('id="btn-cancel-admin-logout"'),
      "Must have cancel button with specific id"
    );
    assert.ok(
      modalSource.includes('id="btn-confirm-admin-logout"'),
      "Must have confirm button with specific id"
    );
    assert.ok(
      modalSource.includes("await onConfirm()"),
      "Confirm action must await onConfirm prop"
    );
  });
});
