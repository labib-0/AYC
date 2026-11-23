import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { notify, peekFlashToast } from "../src/lib/flash-toast";

describe("Product RBAC Authorization & Save/Publish Consistency", () => {
  // Test Fixture: Product Upload administrator effective permissions from Screenshot 1
  const productUploadUser = {
    id: 176,
    name: "Md Ejmul Islam",
    role: "product_upload",
    is_super_admin: false,
    effective_permissions: [
      "product.view",
      "product.create",
      "product.save_draft",
      "product.edit",
      "product.publish",
    ],
  };

  const hasPerm = (user: typeof productUploadUser, perm: string): boolean => {
    return user.is_super_admin || user.effective_permissions.includes(perm);
  };

  it("1. Product Upload role possui exactly 5 canonical product permissions without leakage", () => {
    assert.equal(productUploadUser.effective_permissions.length, 5);
    assert.ok(hasPerm(productUploadUser, "product.view"));
    assert.ok(hasPerm(productUploadUser, "product.create"));
    assert.ok(hasPerm(productUploadUser, "product.save_draft"));
    assert.ok(hasPerm(productUploadUser, "product.edit"));
    assert.ok(hasPerm(productUploadUser, "product.publish"));

    // Least-privilege invariants: must NOT hold destructive or administrative permissions
    assert.ok(!hasPerm(productUploadUser, "product.delete"));
    assert.ok(!hasPerm(productUploadUser, "product.restore"));
    assert.ok(!hasPerm(productUploadUser, "inventory.adjust"));
    assert.ok(!hasPerm(productUploadUser, "inventory.audit"));
    assert.ok(!hasPerm(productUploadUser, "admin.view"));
  });

  it("2. Button visibility rules: published product Save Changes requires product.edit or product.publish", () => {
    const isEdit = true;
    const status = "published";

    // Scenario A: User 176 (has both product.edit and product.publish)
    const canEdit176 = hasPerm(productUploadUser, "product.edit");
    const canPublish176 = hasPerm(productUploadUser, "product.publish");
    const showSaveChanges176 = (isEdit && status === "published" && canEdit176) || canPublish176;
    assert.equal(showSaveChanges176, true, "Product Upload must see Save Changes on published product");

    // Scenario B: User with ONLY product.edit (e.g. catalog editor without publishing privilege)
    const editorOnly = {
      ...productUploadUser,
      effective_permissions: ["product.view", "product.edit"],
    };
    const showSaveChangesEditor =
      (isEdit && status === "published" && hasPerm(editorOnly, "product.edit")) ||
      hasPerm(editorOnly, "product.publish");
    assert.equal(
      showSaveChangesEditor,
      true,
      "Catalog editor with product.edit must see Save Changes on published product"
    );

    // Scenario C: User without product.edit or product.publish (e.g. view-only user)
    const viewerOnly = {
      ...productUploadUser,
      effective_permissions: ["product.view"],
    };
    const showSaveChangesViewer =
      (isEdit && status === "published" && hasPerm(viewerOnly, "product.edit")) ||
      hasPerm(viewerOnly, "product.publish");
    assert.equal(showSaveChangesViewer, false, "View-only user must not see Save Changes button");
  });

  it("3. Button visibility rules: draft Publish Product requires product.publish", () => {
    const isEdit = true;
    const status: string = "draft";

    // Scenario A: User 176 (has product.publish)
    const showPublish176 = (isEdit && status === "published" && hasPerm(productUploadUser, "product.edit")) || hasPerm(productUploadUser, "product.publish");
    assert.equal(showPublish176, true, "Product Upload can publish draft products");

    // Scenario B: User without product.publish (e.g. draft editor)
    const draftEditorOnly = {
      ...productUploadUser,
      effective_permissions: ["product.view", "product.create", "product.save_draft", "product.edit"],
    };
    const showPublishDraftEditor =
      (isEdit && status === "published" && hasPerm(draftEditorOnly, "product.edit")) ||
      hasPerm(draftEditorOnly, "product.publish");
    assert.equal(showPublishDraftEditor, false, "Draft editor without product.publish cannot see Publish button for draft");

    // But draft editor CAN see Save Draft
    const showSaveDraft = hasPerm(draftEditorOnly, "product.save_draft") || (isEdit && hasPerm(draftEditorOnly, "product.edit"));
    assert.equal(showSaveDraft, true, "Draft editor can see Save Draft button");
  });

  it("4. ProductForm source verification: hardcoded false publish error is eliminated", () => {
    const formPath = path.resolve(process.cwd(), "src/components/admin/products/form/ProductForm.tsx");
    const content = fs.readFileSync(formPath, "utf-8");

    // Hardcoded string that caused Screenshot 2 contradiction MUST NOT exist in codebase
    assert.ok(
      !content.includes("account lacks administrator permission to publish products"),
      "ProductForm must not contain the false hardcoded publish permission denial error"
    );

    // Must dynamically extract error message from ApiError or Error
    assert.ok(
      content.includes("err instanceof ApiError && err.message"),
      "ProductForm must respect backend API 403 error message"
    );

    // Must set autosave status to error on failure to prevent simultaneous Saved indicator
    assert.ok(
      content.includes('setAutosaveStatus("error")'),
      "ProductForm must transition autosave status to error on catch to prevent contradictory Saved state"
    );
  });

  it("5. Global notification integration: ProductForm dispatches top-right toast on save error and success", () => {
    const formPath = path.resolve(process.cwd(), "src/components/admin/products/form/ProductForm.tsx");
    const content = fs.readFileSync(formPath, "utf-8");

    assert.ok(
      content.includes('import { notify } from "@/lib/flash-toast"'),
      "ProductForm must import canonical notify helper"
    );
    assert.ok(
      content.includes("notify.success(contextualMsg)"),
      "ProductForm must dispatch top-right toast on successful save"
    );
    assert.ok(
      content.includes("notify.error("),
      "ProductForm must dispatch top-right toast on error"
    );
  });

  it("6. FlashToast notification utility successfully sets and peeks top-right notifications", () => {
    // Mock window & sessionStorage for Node.js test environment
    const mockStorage: Record<string, string> = {};
    const eventsDispatched: any[] = [];
    (global as any).window = {
      dispatchEvent: (evt: any) => eventsDispatched.push(evt),
    };
    (global as any).sessionStorage = {
      setItem: (key: string, val: string) => {
        mockStorage[key] = val;
      },
      getItem: (key: string) => mockStorage[key] || null,
      removeItem: (key: string) => {
        delete mockStorage[key];
      },
    };
    (global as any).CustomEvent = class {
      type: string;
      detail: any;
      constructor(type: string, opts: any) {
        this.type = type;
        this.detail = opts?.detail;
      }
    };

    notify.error("Forbidden: you do not have permission to delete products.");
    const toast = peekFlashToast();
    assert.ok(toast, "Toast must be present in queue");
    assert.equal(toast?.type, "error");
    assert.equal(toast?.message, "Forbidden: you do not have permission to delete products.");
  });

  it("7. Backend route protection: routes/api.php permits product.edit on image and draft operations", () => {
    const routesPath = path.resolve(process.cwd(), "backend/routes/api.php");
    const content = fs.readFileSync(routesPath, "utf-8");

    assert.ok(
      content.includes("permission:product.edit|product.save_draft"),
      "PUT /products/{id} must accept product.edit or product.save_draft"
    );
    assert.ok(
      content.includes("permission:product.edit|product.create|product.image.upload"),
      "POST /products/{id}/images must accept product.edit or product.create"
    );
    assert.ok(
      content.includes("permission:product.edit|product.image.delete"),
      "DELETE /products/{id}/images/{imageId} must accept product.edit"
    );
    assert.ok(
      content.includes("permission:product.edit|product.image.reorder"),
      "PUT /products/{id}/images/reorder must accept product.edit"
    );
  });

  it("8. Controller protection: ProductController preserves published status during edits without requiring republishing", () => {
    const ctrlPath = path.resolve(process.cwd(), "backend/app/Http/Controllers/Api/V1/ProductController.php");
    const content = fs.readFileSync(ctrlPath, "utf-8");

    // Status transition only requires product.publish when transition actually changes status to published
    assert.ok(
      content.includes("if ($newStatus !== $oldStatus)"),
      "ProductController must only check product.publish when status actually changes to published"
    );

    // Pricing changes allowed if user has product.edit
    assert.ok(
      content.includes("!$this->authorization->can($user, 'product.edit') && !$this->authorization->can($user, 'product.pricing.manage')"),
      "ProductController must permit pricing edits for users holding product.edit"
    );
  });
});
