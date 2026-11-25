/**
 * AYAAN CLOTHING (AYC) — RBAC Pending Administrator & Permission Matrix Test Suite
 *
 * Verifies:
 * 1. 100% 1:1 synchronization between backend Permission::catalog() and frontend ADMIN_PERMISSIONS (158 permissions).
 * 2. Feature inventory completeness across all 19 modules (158 operations matching Permission::catalog() 1:1).
 * 3. Authoritative RBAC role-permission matrix integrity across all 15 seeded roles + Super Admin + Unassigned.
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

    const uniqueCatalogSlugs = Array.from(new Set(catalogSlugs));
    assert.strictEqual(catalogSlugs.length, uniqueCatalogSlugs.length, "Permission::catalog() must not contain duplicate slugs");
    assert.strictEqual(catalogSlugs.length, 158, `Expected 158 canonical catalog permissions, found ${catalogSlugs.length}`);

    // Verify bidirectional 1:1 parity with frontend ADMIN_PERMISSIONS values
    const frontendPermValues = Array.from(new Set(Object.values(ADMIN_PERMISSIONS)));
    assert.strictEqual(catalogSlugs.length, frontendPermValues.length, `Catalog (${catalogSlugs.length}) and frontend (${frontendPermValues.length}) count parity`);
    for (const slug of catalogSlugs) {
      assert.ok(
        frontendPermValues.includes(slug as any),
        `Catalog permission '${slug}' is missing from frontend ADMIN_PERMISSIONS in src/lib/permissions.ts`
      );
    }
    for (const slug of frontendPermValues) {
      assert.ok(
        uniqueCatalogSlugs.includes(slug),
        `Frontend ADMIN_PERMISSIONS entry '${slug}' does not exist in backend Permission::catalog()`
      );
    }
  });

  test("2. RBAC Feature Inventory contains 158 canonical administrative operations across 19 modules", () => {
    const permissionModelContent = fs.readFileSync(path.join(rootDir, "backend/app/Models/Permission.php"), "utf-8");
    const catalogSlugs: string[] = [];
    let inCatalog = false;
    for (const line of permissionModelContent.split("\n")) {
      if (line.includes("public static function catalog()")) {
        inCatalog = true;
        continue;
      }
      if (inCatalog) {
        if (line.trim().startsWith("];")) break;
        const m = line.match(/\s*'([a-z0-9_.]+)'\s*=>/);
        if (m) catalogSlugs.push(m[1]);
      }
    }

    const inventoryPath = path.join(rootDir, "backend/database/seeders/data/rbac-feature-inventory.json");
    assert.ok(fs.existsSync(inventoryPath), "rbac-feature-inventory.json must exist in backend/database/seeders/data/");

    const inventory = JSON.parse(fs.readFileSync(inventoryPath, "utf-8"));
    assert.ok(Array.isArray(inventory), "Feature inventory must be an array");
    assert.strictEqual(inventory.length, 158, `Expected 158 inventory operations, found ${inventory.length}`);

    const inventorySlugs = inventory.map((item: any) => item.proposed_permission);
    assert.strictEqual(new Set(inventorySlugs).size, inventorySlugs.length, "Feature inventory must not duplicate proposed_permission slugs");
    for (const slug of catalogSlugs) {
      assert.ok(inventorySlugs.includes(slug), `Feature inventory is missing canonical permission '${slug}'`);
    }
    for (const slug of inventorySlugs) {
      assert.ok(catalogSlugs.includes(slug), `Feature inventory contains obsolete/non-catalog permission '${slug}'`);
    }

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

  test("3. Authoritative RBAC Role-Permission Matrix documents all 158 permissions and 15 seeded roles", () => {
    const matrixDocPath = path.join(rootDir, "docs/22-RBAC-ROLE-PERMISSION-MATRIX.md");
    assert.ok(fs.existsSync(matrixDocPath), "docs/22-RBAC-ROLE-PERMISSION-MATRIX.md must exist");

    const content = fs.readFileSync(matrixDocPath, "utf-8");
    assert.ok(content.includes("`158` permissions across `19` modules"), "Matrix must document 158 permissions across 19 modules");

    const expectedRoles = [
      "Product Draft Editor", "Product Publisher", "Order Manager", "Payment Reviewer",
      "Inventory Manager", "Merchandising Manager", "RFQ & Quotation Manager",
      "Analytics Viewer", "Shipping Operator", "Inventory Viewer", "Order Viewer",
      "Sales Revenue Viewer", "Coupon Sales Manager", "Sales Manager (Coupon)",
      "Product Upload"
    ];

    for (const role of expectedRoles) {
      assert.ok(content.includes(role), `Role '${role}' must be documented in docs/22-RBAC-ROLE-PERMISSION-MATRIX.md`);
    }

    // Super Admin and Unassigned baseline must be documented
    assert.ok(content.includes("Super Administrator") && content.includes("super_admin"), "Super Admin authority must be documented");
    assert.ok(content.includes("Unassigned Baseline") && content.includes("unassigned"), "Unassigned baseline must be documented");

    // Every canonical Permission::catalog() slug must appear in the authoritative matrix
    const permissionModelContent = fs.readFileSync(path.join(rootDir, "backend/app/Models/Permission.php"), "utf-8");
    let inCatalog = false;
    for (const line of permissionModelContent.split("\n")) {
      if (line.includes("public static function catalog()")) {
        inCatalog = true;
        continue;
      }
      if (inCatalog) {
        if (line.trim().startsWith("];")) break;
        const m = line.match(/\s*'([a-z0-9_.]+)'\s*=>/);
        if (m) {
          assert.ok(content.includes("`" + m[1] + "`"), `Matrix doc must include canonical permission '${m[1]}'`);
        }
      }
    }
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
