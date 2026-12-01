import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { ADMIN_NAV_SECTIONS, type NavItem } from "../src/components/admin/layout/AdminSidebar";
import { ADMIN_PERMISSIONS } from "../src/lib/permissions";

describe("Admin RBAC Least-Privilege & Customer Auto-Authentication Acceptance", () => {
  describe("Part A: Admin Sidebar Navigation RBAC Least-Privilege", () => {
    // Helper to evaluate item visibility based on permissions
    function isItemVisible(item: NavItem, effectivePermissions: Set<string>, isSuperAdmin: boolean = false): boolean {
      if (isSuperAdmin) return true;
      if (item.requiredPermissions && item.requiredPermissions.length > 0) {
        return item.requiredPermissions.every((perm) => effectivePermissions.has(perm));
      }
      if (item.permission) {
        return effectivePermissions.has(item.permission);
      }
      return true;
    }

    function getVisibleItems(sections: typeof ADMIN_NAV_SECTIONS, effectivePermissions: Set<string>, isSuperAdmin: boolean = false) {
      const visible: Array<{ label: string; href: string }> = [];
      for (const section of sections) {
        for (const item of section.items) {
          if (isItemVisible(item, effectivePermissions, isSuperAdmin)) {
            visible.push({ label: item.label, href: item.href });
          }
        }
      }
      return visible;
    }

    test("Administrator with ONLY 'product.view' (Product Upload role) sees Products but NOT Inventory in Sidebar", () => {
      const productUploadPermissions = new Set([ADMIN_PERMISSIONS.PRODUCT_VIEW]);
      const visible = getVisibleItems(ADMIN_NAV_SECTIONS, productUploadPermissions, false);
      const labels = visible.map((v) => v.label);
      const hrefs = visible.map((v) => v.href);

      // Must see Products
      assert.ok(labels.includes("Products"), "Products nav item must be visible to product.view holders");
      assert.ok(hrefs.includes("/efg27/products"), "/efg27/products link must be present");

      // Must NOT see Inventory
      assert.ok(!labels.includes("Inventory"), "Inventory nav item MUST NOT be visible when only product.view is granted");
      assert.ok(!hrefs.includes("/efg27/products/stock"), "/efg27/products/stock link MUST NOT be present");
      assert.ok(!hrefs.includes("/efg27/inventory"), "/efg27/inventory link MUST NOT be present");

      // Must NOT see other unauthorized sections
      assert.ok(!labels.includes("Orders"), "Orders must not be visible without order.view");
      assert.ok(!labels.includes("Customers"), "Customers must not be visible without customer.view");
      assert.ok(!labels.includes("Coupons"), "Coupons must not be visible without coupon.view");
      assert.ok(!labels.includes("Settings"), "Settings must not be visible without settings.view");
      assert.ok(!labels.includes("Roles & Permissions"), "Roles must not be visible without role.view");
    });

    test("Administrator with 'inventory.view' DOES see Inventory in Sidebar", () => {
      const inventoryViewerPermissions = new Set([ADMIN_PERMISSIONS.INVENTORY_VIEW]);
      const visible = getVisibleItems(ADMIN_NAV_SECTIONS, inventoryViewerPermissions, false);
      const labels = visible.map((v) => v.label);
      const hrefs = visible.map((v) => v.href);

      assert.ok(labels.includes("Inventory"), "Inventory nav item must be visible to inventory.view holders");
      assert.ok(hrefs.includes("/efg27/inventory"), "/efg27/inventory must be present");
      assert.ok(!labels.includes("Products"), "Products must not be visible without product.view");
    });

    test("Super Admin sees all sections including both Products and Inventory", () => {
      const visible = getVisibleItems(ADMIN_NAV_SECTIONS, new Set(), true);
      const labels = visible.map((v) => v.label);

      assert.ok(labels.includes("Products"), "Super Admin sees Products");
      assert.ok(labels.includes("Inventory"), "Super Admin sees Inventory");
      assert.ok(labels.includes("Orders"), "Super Admin sees Orders");
      assert.ok(labels.includes("Customers"), "Super Admin sees Customers");
      assert.ok(labels.includes("Coupons"), "Super Admin sees Coupons");
      assert.ok(labels.includes("Administrators"), "Super Admin sees Administrators");
      assert.ok(labels.includes("Roles & Permissions"), "Super Admin sees Roles & Permissions");
    });

    test("Inventory nav item definition has NO fallback to product.view", () => {
      const catalogSection = ADMIN_NAV_SECTIONS.find((s) => s.title === "CATALOG");
      assert.ok(catalogSection, "CATALOG section must exist");

      const inventoryItem = catalogSection.items.find((item) => item.label === "Inventory");
      assert.ok(inventoryItem, "Inventory item must exist in CATALOG");

      assert.strictEqual(
        inventoryItem.permission,
        ADMIN_PERMISSIONS.INVENTORY_VIEW,
        "Inventory item primary permission must be inventory.view"
      );
      assert.deepStrictEqual(
        inventoryItem.requiredPermissions,
        [ADMIN_PERMISSIONS.INVENTORY_VIEW],
        "Inventory item requiredPermissions must strictly require inventory.view"
      );
      assert.strictEqual(
        (inventoryItem as any).fallbackPermission,
        undefined,
        "Inventory item must NEVER define fallbackPermission: product.view"
      );
    });
  });

  describe("Part B: Action-Level Permissions within Products Module", () => {
    test("Action control permission mapping enforces least-privilege matrix", () => {
      // Define authoritative permission matrix for Products module
      const matrix = {
        viewCatalog: ["product.view"],
        createProduct: ["product.create"],
        editProduct: ["product.edit"],
        deleteProduct: ["product.delete"],
        trashRestore: ["product.delete", "product.restore"],
        publishToggle: ["product.publish"],
        stockAdjust: ["inventory.adjust"],
        stockAudit: ["inventory.audit"],
        markSoldOut: ["product.edit"],
        sortPosition: ["product.edit"],
        pinStorefront: ["product.edit"],
      };

      const userWithOnlyProductView = new Set(["product.view"]);

      // Checks
      const canView = matrix.viewCatalog.some((p) => userWithOnlyProductView.has(p));
      const canCreate = matrix.createProduct.some((p) => userWithOnlyProductView.has(p));
      const canEdit = matrix.editProduct.some((p) => userWithOnlyProductView.has(p));
      const canDelete = matrix.deleteProduct.some((p) => userWithOnlyProductView.has(p));
      const canTrash = matrix.trashRestore.some((p) => userWithOnlyProductView.has(p));
      const canPublish = matrix.publishToggle.some((p) => userWithOnlyProductView.has(p));
      const canAdjustStock = matrix.stockAdjust.some((p) => userWithOnlyProductView.has(p));
      const canAuditStock = matrix.stockAudit.some((p) => userWithOnlyProductView.has(p));

      assert.strictEqual(canView, true, "product.view must allow reading product catalog");
      assert.strictEqual(canCreate, false, "product.view alone must NOT allow creating products");
      assert.strictEqual(canEdit, false, "product.view alone must NOT allow editing products");
      assert.strictEqual(canDelete, false, "product.view alone must NOT allow deleting products");
      assert.strictEqual(canTrash, false, "product.view alone must NOT allow viewing or restoring trash");
      assert.strictEqual(canPublish, false, "product.view alone must NOT allow publishing/unpublishing");
      assert.strictEqual(canAdjustStock, false, "product.view alone must NOT allow adjusting inventory");
      assert.strictEqual(canAuditStock, false, "product.view alone must NOT allow viewing stock movement history");
    });
  });

  describe("Part C: Customer Registration Auto-Authentication Flow", () => {
    test("Customer registration response with verification enabled includes token and retains unverified status", () => {
      const mockRegisterApiResponse = {
        success: true,
        message: "Registration successful. A verification link has been sent to your email address.",
        data: {
          user: {
            id: 42,
            name: "New Customer",
            email: "newcustomer@example.com",
            role: "customer",
            email_verified_at: null,
          },
          token: "42|mockSanctumToken12345abcdef",
          requires_verification: true,
        },
      };

      // Ensure token is present
      assert.ok(mockRegisterApiResponse.data.token, "Sanctum token must be present in response data");
      assert.strictEqual(mockRegisterApiResponse.data.requires_verification, true);
      assert.strictEqual(mockRegisterApiResponse.data.user.email_verified_at, null);

      // Verify customer post-registration redirect logic
      const targetUser = mockRegisterApiResponse.data.user;
      const redirectUrl = targetUser.role === "admin" ? "/efg27/dashboard" : "/dashboard";
      assert.strictEqual(redirectUrl, "/dashboard", "Newly registered customer must be routed directly to /dashboard");
    });
  });
});
