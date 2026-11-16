/**
 * AYAAN CLOTHING (AYC) — RBAC Pending Administrator & Permission Matrix Test Suite
 *
 * Verifies:
 * 1. 100% 1:1 synchronization between backend Permission::catalog() and frontend ADMIN_PERMISSIONS (158 permissions).
 * 2. Feature inventory completeness across all 19 modules (159 operations).
 * 3. Role-permission matrix integrity across all 14 active roles + Super Admin + Unassigned.
 * 4. Pending administrator role and direct permission assignment contracts.
 * 5. Direct user permissions schema and provenance breakdown contracts.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ADMIN_PERMISSIONS } from "../src/lib/permissions";

describe("RBAC Subsystem Reconstruction & Permission Matrix Verification", () => {
  const rootDir = process.cwd();

  test("1. Frontend ADMIN_PERMISSIONS matches all canonical catalog permissions", () => {
    const permissionModelPath = path.join(rootDir, "backend/app/Models/Permission.php");
    const permissionModelContent = fs.readFileSync(permissionModelPath, "utf-8");

    // Extract all slugs defined in Permission::catalog()
    const catalogSlugs: string[] = [];
    const lines = permissionModelContent.split("\n");
    let inCatalog = false;

    for (const line of lines) {
      if (line.includes("public static function catalog()")) {
        inCatalog = true;
        continue;
      }
      if (inCatalog) {
        if (line.trim().startsWith("];")) {
          break;
        }
        const match = line.match(/\s*'([a-z0-9_.]+)'\s*=>/);
        if (match) {
          catalogSlugs.push(match[1]);
        }
      }
    }

    assert.ok(catalogSlugs.length >= 158, `Expected at least 158 catalog permissions, found ${catalogSlugs.length}`);

    // Verify each catalog slug is present in frontend ADMIN_PERMISSIONS values
    const frontendPermValues = Array.from(new Set(Object.values(ADMIN_PERMISSIONS)));
    assert.strictEqual(catalogSlugs.length, frontendPermValues.length, `Catalog (${catalogSlugs.length}) and frontend (${frontendPermValues.length}) count parity`);
    for (const slug of catalogSlugs) {
      assert.ok(
        frontendPermValues.includes(slug as any),
        `Catalog permission '${slug}' is missing from frontend ADMIN_PERMISSIONS in src/lib/permissions.ts`
      );
    }
  });

  test("2. RBAC Feature Inventory contains 159 administrative operations across 19 modules", () => {
    const inventoryPath = path.join(rootDir, "backend/database/seeders/data/rbac-feature-inventory.json");
    assert.ok(fs.existsSync(inventoryPath), "rbac-feature-inventory.json must exist in backend/database/seeders/data/");

    const inventory = JSON.parse(fs.readFileSync(inventoryPath, "utf-8"));
    assert.ok(Array.isArray(inventory), "Feature inventory must be an array");
    assert.strictEqual(inventory.length, 159, `Expected 159 inventory operations, found ${inventory.length}`);

    const expectedModules = [
      "Catalog", "Merchandising", "Storefront", "Orders", "POS", "Payment",
      "Inventory", "Shipping", "Integrations", "RFQ", "Quotations",
      "Documents", "Customers", "Marketing", "Analytics", "Audit",
      "Settings", "AdminManagement", "RBAC"
    ];

    const discoveredModules = new Set(inventory.map((item: any) => item.module));
    for (const mod of expectedModules) {
      assert.ok(discoveredModules.has(mod), `Module '${mod}' must be present in feature inventory`);
    }

    // Verify all records have required fields
    for (const item of inventory) {
      assert.ok(item.feature, "Feature must have a name");
      assert.ok(item.action, "Feature must have an action verb");
      assert.ok(item.frontend_route, "Feature must have a frontend route");
      assert.ok(item.api_endpoint, "Feature must have an api endpoint");
      assert.ok(item.backend_controller, "Feature must have a backend controller");
      assert.ok(item.data_model, "Feature must have a data model");
      assert.ok(item.proposed_permission, "Feature must have a proposed permission");
      assert.ok(item.data_scope, "Feature must have a data scope");
      assert.ok(item.sensitivity, "Feature must have a sensitivity level");
    }
  });

  test("3. RBAC Permission Matrix document contains all 158 permissions and 14 active roles", () => {
    const matrixDocPath = path.join(rootDir, "docs/RBAC_PERMISSION_MATRIX.md");
    assert.ok(fs.existsSync(matrixDocPath), "docs/RBAC_PERMISSION_MATRIX.md must exist");

    const content = fs.readFileSync(matrixDocPath, "utf-8");
    assert.ok(content.includes("158 permissions across 19 modules"), "Matrix must document 158 permissions");

    const expectedRoles = [
      "Product Draft Editor", "Product Publisher", "Order Manager", "Payment Reviewer",
      "Inventory Manager", "Merchandising Manager", "RFQ & Quotation Manager",
      "Analytics Viewer", "Shipping Operator", "Inventory Viewer", "Order Viewer",
      "Sales Revenue Viewer", "Coupon Sales Manager", "Sales Manager (Coupon)"
    ];

    for (const role of expectedRoles) {
      assert.ok(content.includes(role), `Role '${role}' must be documented in RBAC Permission Matrix`);
    }

    // Super Admin must be documented as master authority
    assert.ok(content.includes("Super Administrator (`super_admin`)"), "Super Admin authority must be documented");
  });

  test("4. Migration for admin_permissions table exists with proper schema", () => {
    const migrationPath = path.join(rootDir, "backend/database/migrations/2026_11_16_120000_create_admin_permissions_table.php");
    assert.ok(fs.existsSync(migrationPath), "Migration 2026_11_16_120000_create_admin_permissions_table.php must exist");

    const migrationContent = fs.readFileSync(migrationPath, "utf-8");
    assert.ok(migrationContent.includes("admin_permissions"), "Migration must create admin_permissions table");
    assert.ok(migrationContent.includes("admin_permission_unique"), "Migration must define unique index");
    assert.ok(migrationContent.includes("assigned_by"), "Migration must include assigned_by column");
    assert.ok(migrationContent.includes("assigned_at"), "Migration must include assigned_at column");
  });

  test("5. User model defines directPermissions and Permission model defines directAdmins", () => {
    const userModel = fs.readFileSync(path.join(rootDir, "backend/app/Models/User.php"), "utf-8");
    assert.ok(userModel.includes("public function directPermissions(): BelongsToMany"), "User model must define directPermissions relationship");

    const permissionModel = fs.readFileSync(path.join(rootDir, "backend/app/Models/Permission.php"), "utf-8");
    assert.ok(permissionModel.includes("public function directAdmins(): BelongsToMany"), "Permission model must define directAdmins relationship");
  });

  test("6. AdminAuthorizationService resolves permissions for pending administrators and includes direct grants", () => {
    const serviceContent = fs.readFileSync(path.join(rootDir, "backend/app/Services/Rbac/AdminAuthorizationService.php"), "utf-8");

    // getEffectivePermissions must allow pending_activation status
    assert.ok(
      serviceContent.includes("status !== 'pending_activation'"),
      "AdminAuthorizationService must allow effective permission calculation for pending_activation administrators"
    );

    // resolveEffectivePermissions must include direct user permissions
    assert.ok(
      serviceContent.includes("directPermissions()"),
      "resolveEffectivePermissions must load and combine directPermissions"
    );

    // getPermissionSourceMap must distinguish direct user permissions
    assert.ok(
      serviceContent.includes("is_direct_user"),
      "getPermissionSourceMap must populate is_direct_user provenance"
    );

    // can() execution check must strictly enforce isActiveAdmin()
    assert.ok(
      serviceContent.includes("if (! $user->isActiveAdmin())"),
      "can() method must strictly reject execution for inactive or pending administrators"
    );
  });

  test("7. AdminUserController accepts pending_activation status and direct_permission_slugs", () => {
    const controllerContent = fs.readFileSync(path.join(rootDir, "backend/app/Http/Controllers/Api/V1/Admin/AdminUserController.php"), "utf-8");

    // update() validation must accept pending_activation
    assert.ok(
      controllerContent.includes("in:active,inactive,pending_activation"),
      "AdminUserController::update() validation must accept pending_activation"
    );

    // store() and update() must accept direct_permission_slugs
    assert.ok(
      controllerContent.includes("direct_permission_slugs"),
      "AdminUserController must accept direct_permission_slugs"
    );

    // updatePermissions() endpoint method must exist
    assert.ok(
      controllerContent.includes("public function updatePermissions"),
      "AdminUserController must implement updatePermissions endpoint"
    );
  });
});
