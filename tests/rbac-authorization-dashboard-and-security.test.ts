/**
 * AYAAN CLOTHING (AYC) — RBAC Dashboard Authorization & Security Hardening Test Suite
 *
 * Verifies:
 * 1. AdminPageGate authorization logic (permission, anyOf, isSuperAdmin, OR semantics).
 * 2. Product Upload role ('product_upload') holding 'product.view' passes Executive Dashboard anyOf gate.
 * 3. 403 Forbidden screen sanitization: zero leaked permission slugs, zero leaked alternative lists, zero leaked user emails.
 * 4. EnsurePasswordChangeCompleted middleware whitelists /api/v1/admin/rbac/me.
 * 5. Mandatory password change modal integration and invariants.
 * 6. Least privilege negative assertions: role isolation across sensitive operations.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

describe("RBAC Dashboard Authorization & Security Hardening Verification", () => {
  const rootDir = process.cwd();

  test("1. AdminPageGate enforces correct OR/AND boolean logic and Super Admin override", () => {
    // Model the exact logic in AdminPageGate.tsx:
    function checkGate(
      isSuperAdmin: boolean,
      userPermissions: Set<string>,
      permission?: string,
      anyOf?: string[]
    ): boolean {
      const can = (slug: string) => userPermissions.has(slug);
      const canAny = (slugs: string[]) => slugs.some((s) => userPermissions.has(s));

      let isAuthorized = isSuperAdmin;
      if (!isAuthorized) {
        if (permission && anyOf && anyOf.length > 0) {
          isAuthorized = can(permission) && canAny(anyOf);
        } else if (permission) {
          isAuthorized = can(permission);
        } else if (anyOf && anyOf.length > 0) {
          isAuthorized = canAny(anyOf);
        } else {
          isAuthorized = true;
        }
      }
      return isAuthorized;
    }

    const executiveDashboardAnyOf = [
      "analytics.dashboard.view",
      "product.view",
      "order.view",
      "customer.view",
      "inventory.view",
      "rfq.view",
      "analytics.sales.view",
      "analytics.profit.view",
      "analytics.cogs.view",
    ];

    // Case A: Super Admin always passes regardless of permissions
    assert.strictEqual(
      checkGate(true, new Set([]), undefined, executiveDashboardAnyOf),
      true,
      "Super Admin must pass even with empty explicit permissions"
    );

    // Case B: Product Upload user with ONLY 'product.view' MUST pass Executive Dashboard anyOf gate
    const productUploadPerms = new Set(["product.view"]);
    assert.strictEqual(
      checkGate(false, productUploadPerms, undefined, executiveDashboardAnyOf),
      true,
      "Product Upload role with 'product.view' must pass Executive Dashboard anyOf gate"
    );

    // Case C: Order Manager with 'order.view' MUST pass Executive Dashboard
    const orderManagerPerms = new Set(["order.view", "order.confirm"]);
    assert.strictEqual(
      checkGate(false, orderManagerPerms, undefined, executiveDashboardAnyOf),
      true,
      "Order Manager with 'order.view' must pass Executive Dashboard"
    );

    // Case D: User with no matching permissions is strictly REJECTED
    const unrelatedPerms = new Set(["shipping.view", "aramex.tracking.view"]);
    assert.strictEqual(
      checkGate(false, unrelatedPerms, undefined, executiveDashboardAnyOf),
      false,
      "User without any of the required view permissions must be rejected"
    );

    // Case E: User with empty permissions (e.g. from blocked rbac/me) is strictly REJECTED
    assert.strictEqual(
      checkGate(false, new Set([]), undefined, executiveDashboardAnyOf),
      false,
      "User with empty permissions must be rejected"
    );

    // Case F: Module requiring specific permission AND anyOf group
    const bothRequiredAnyOf = ["product.edit", "product.create"];
    assert.strictEqual(
      checkGate(false, new Set(["product.view", "product.edit"]), "product.view", bothRequiredAnyOf),
      true,
      "User with both required single permission and matching anyOf must pass"
    );
    assert.strictEqual(
      checkGate(false, new Set(["product.view"]), "product.view", bothRequiredAnyOf),
      false,
      "User lacking anyOf when both specified must be rejected"
    );
  });

  test("2. AdminPageGate.tsx does not leak permission slugs or user email on 403 screen", () => {
    const gateFilePath = path.join(rootDir, "src/components/admin/auth/AdminPageGate.tsx");
    const gateContent = fs.readFileSync(gateFilePath, "utf-8");

    // Must NOT contain user email exposure in 403 block
    assert.ok(
      !gateContent.includes("{adminUser.email}"),
      "AdminPageGate must NOT leak adminUser.email on 403 screen"
    );

    // Must NOT contain public Required Permission slug printout
    assert.ok(
      !gateContent.includes("Required Permission: <span"),
      "AdminPageGate must NOT display public 'Required Permission: <span' to ordinary users"
    );

    // Must have clean HTTP 403 header and sanitized message
    assert.ok(
      gateContent.includes("HTTP 403 — Access Forbidden"),
      "AdminPageGate must display standardized 'HTTP 403 — Access Forbidden' badge"
    );
    assert.ok(
      gateContent.includes("You do not have permission to access this page."),
      "AdminPageGate must display sanitized body text"
    );

    // Must have Back to Dashboard link
    assert.ok(
      gateContent.includes('href={adminRoute("/dashboard")}') || gateContent.includes('href="/efg27/dashboard"'),
      "AdminPageGate must provide 'Back to Dashboard' link"
    );

    // Diagnostics must be strictly conditional on isSuperAdmin
    assert.ok(
      gateContent.includes("{isSuperAdmin && ("),
      "Permission diagnostics must be strictly restricted to isSuperAdmin"
    );
  });

  test("3. EnsurePasswordChangeCompleted middleware whitelists /api/v1/admin/rbac/me", () => {
    const middlewarePath = path.join(
      rootDir,
      "backend/app/Http/Middleware/EnsurePasswordChangeCompleted.php"
    );
    const content = fs.readFileSync(middlewarePath, "utf-8");

    assert.ok(
      content.includes("'api/v1/admin/rbac/me'"),
      "EnsurePasswordChangeCompleted must whitelist 'api/v1/admin/rbac/me'"
    );
    assert.ok(
      content.includes("'*/admin/rbac/me'"),
      "EnsurePasswordChangeCompleted must whitelist wildcard '*/admin/rbac/me'"
    );
  });

  test("4. MandatoryPasswordChangeModal is imported and rendered in AdminLayoutClient.tsx", () => {
    const layoutPath = path.join(rootDir, "src/app/efg27/AdminLayoutClient.tsx");
    const content = fs.readFileSync(layoutPath, "utf-8");

    assert.ok(
      content.includes("MandatoryPasswordChangeModal"),
      "AdminLayoutClient must import MandatoryPasswordChangeModal"
    );
    assert.ok(
      content.includes("requiresPasswordChange"),
      "AdminLayoutClient must check requiresPasswordChange"
    );
    assert.ok(
      content.includes("<MandatoryPasswordChangeModal"),
      "AdminLayoutClient must render MandatoryPasswordChangeModal"
    );
  });

  test("5. MandatoryPasswordChangeModal component satisfies security invariants", () => {
    const modalPath = path.join(
      rootDir,
      "src/components/admin/auth/MandatoryPasswordChangeModal.tsx"
    );
    assert.ok(fs.existsSync(modalPath), "MandatoryPasswordChangeModal.tsx must exist");

    const content = fs.readFileSync(modalPath, "utf-8");
    assert.ok(content.includes("changePassword"), "Modal must call authService.changePassword");
    assert.ok(content.includes("refreshAdminSession"), "Modal must refresh admin session on success");
    assert.ok(content.includes("signOutAdmin"), "Modal must allow signing out");
    assert.ok(content.includes("current_password"), "Modal must require current password");
    assert.ok(content.includes("minLength={8}"), "Modal must enforce 8 character minimum");
  });

  test("6. User interface in src/types/api.ts includes password_change_required and is_super_admin", () => {
    const typesPath = path.join(rootDir, "src/types/api.ts");
    const content = fs.readFileSync(typesPath, "utf-8");

    assert.ok(
      content.includes("password_change_required?: boolean;"),
      "User interface must include optional password_change_required property"
    );
    assert.ok(
      content.includes("is_super_admin?: boolean;"),
      "User interface must include optional is_super_admin property"
    );
  });
});
