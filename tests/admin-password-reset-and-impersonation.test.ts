import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();

test("Admin Password Reset Simplification & Super Admin Impersonation Test Suite", async (t) => {
  await t.test("1. AdminResetPasswordModal contains NO manual password inputs and adapts to account status", () => {
    const modalPath = path.join(rootDir, "src/components/admin/administrators/AdminResetPasswordModal.tsx");
    assert.ok(fs.existsSync(modalPath), "AdminResetPasswordModal.tsx must exist");

    const content = fs.readFileSync(modalPath, "utf-8");

    // Must NOT contain manual password inputs or tab switcher
    assert.strictEqual(
      content.includes('type="password"'),
      false,
      "Modal must NOT contain any manual password input fields"
    );
    assert.strictEqual(
      content.includes('activeTab === "set_password"'),
      false,
      "Modal must NOT contain the legacy set_password tab"
    );
    assert.strictEqual(
      content.includes("force_password_change"),
      false,
      "Modal must NOT contain the legacy force_password_change checkbox"
    );

    // Must adapt to Active, Pending, and Inactive states
    assert.ok(content.includes("Send Password Reset Link"), "Must offer Send Password Reset Link for active accounts");
    assert.ok(content.includes("Resend Account Setup Link"), "Must offer Resend Account Setup Link for pending accounts");
    assert.ok(content.includes("Account is Currently Inactive"), "Must explain inactive state for deactivated accounts");
    assert.ok(content.includes("maskEmail"), "Must mask recipient email in feedback");
  });

  await t.test("2. Public /efg27/reset-password page exists and submits to /api/v1/auth/reset-password", () => {
    const resetPagePath = path.join(rootDir, "src/app/efg27/reset-password/page.tsx");
    assert.ok(fs.existsSync(resetPagePath), "src/app/efg27/reset-password/page.tsx must exist");

    const content = fs.readFileSync(resetPagePath, "utf-8");
    assert.ok(content.includes("authService.resetPassword"), "Must submit to authService.resetPassword");
    assert.ok(content.includes("Reset Admin Password"), "Must have admin reset heading");
    assert.ok(content.includes("token"), "Must read token from searchParams");
    assert.ok(content.includes("email"), "Must read email from searchParams");

    // Verify AdminLayoutClient exempts /efg27/reset-password from authentication barrier
    const layoutPath = path.join(rootDir, "src/app/efg27/AdminLayoutClient.tsx");
    const layoutContent = fs.readFileSync(layoutPath, "utf-8");
    assert.ok(
      layoutContent.includes('pathname === adminRoute("/reset-password")') ||
        layoutContent.includes('pathname === "/efg27/reset-password"'),
      "AdminLayoutClient must exempt /efg27/reset-password from admin login barrier"
    );
  });

  await t.test("3. AdminRowActionMenu offers 'Login as This Admin' strictly for eligible active normal admins", () => {
    const menuPath = path.join(rootDir, "src/components/admin/administrators/AdminRowActionMenu.tsx");
    const content = fs.readFileSync(menuPath, "utf-8");

    assert.ok(content.includes("Login as This Admin"), "Menu must contain 'Login as This Admin'");
    assert.ok(
      content.includes("isCurrentUserSuperAdmin && !isSuper && !isSelf && admin.status === \"active\""),
      "Must restrict impersonation strictly to super admin actor on active normal admin targets"
    );
  });

  await t.test("4. AdminImpersonationBanner and AdminImpersonateDialog exist and mount in AdminLayoutClient", () => {
    const bannerPath = path.join(rootDir, "src/components/admin/administrators/AdminImpersonationBanner.tsx");
    const dialogPath = path.join(rootDir, "src/components/admin/administrators/AdminImpersonateDialog.tsx");

    assert.ok(fs.existsSync(bannerPath), "AdminImpersonationBanner.tsx must exist");
    assert.ok(fs.existsSync(dialogPath), "AdminImpersonateDialog.tsx must exist");

    const bannerContent = fs.readFileSync(bannerPath, "utf-8");
    assert.ok(bannerContent.includes("Viewing as:"), "Banner must state 'Viewing as:'");
    assert.ok(
      bannerContent.includes("You are currently viewing the application with this administrator") &&
      bannerContent.includes("permissions"),
      "Banner must display permission explanation"
    );
    assert.ok(bannerContent.includes("Exit Impersonation"), "Banner must have 'Exit Impersonation' button");

    const layoutPath = path.join(rootDir, "src/app/efg27/AdminLayoutClient.tsx");
    const layoutContent = fs.readFileSync(layoutPath, "utf-8");
    assert.ok(layoutContent.includes("<AdminImpersonationBanner />"), "Layout must render AdminImpersonationBanner");
  });

  await t.test("5. Backend AdminImpersonationService and Controller enforce security invariants", () => {
    const servicePath = path.join(rootDir, "backend/app/Services/Auth/AdminImpersonationService.php");
    const controllerPath = path.join(rootDir, "backend/app/Http/Controllers/Api/V1/Admin/AdminImpersonationController.php");
    const middlewarePath = path.join(rootDir, "backend/app/Http/Middleware/ResolveImpersonationContext.php");

    assert.ok(fs.existsSync(servicePath), "AdminImpersonationService.php must exist");
    assert.ok(fs.existsSync(controllerPath), "AdminImpersonationController.php must exist");
    assert.ok(fs.existsSync(middlewarePath), "ResolveImpersonationContext.php must exist");

    const serviceContent = fs.readFileSync(servicePath, "utf-8");
    assert.ok(serviceContent.includes("assertSuperAdmin") || serviceContent.includes("isSuperAdmin()"), "Service must check isSuperAdmin()");
    assert.ok(serviceContent.includes("Impersonation of Super Administrators is strictly forbidden"), "Must block impersonating super admins");
    assert.ok(serviceContent.includes("You cannot impersonate your own account"), "Must block self-impersonation");
    assert.ok(serviceContent.includes("CACHE_TTL_SECONDS = 7200"), "Must have 2-hour TTL");

    const middlewareContent = fs.readFileSync(middlewarePath, "utf-8");
    assert.ok(middlewareContent.includes("impersonated_by"), "Middleware must record impersonated_by attribute");
    assert.ok(middlewareContent.includes("is_impersonating"), "Middleware must record is_impersonating attribute");
    assert.ok(middlewareContent.includes("setUserResolver"), "Middleware must switch request user resolver");
  });

  await t.test("6. ActivityLogger and AuthController::me record impersonation context and parity", () => {
    const loggerPath = path.join(rootDir, "backend/app/Services/Audit/ActivityLogger.php");
    const loggerContent = fs.readFileSync(loggerPath, "utf-8");

    assert.ok(loggerContent.includes("performed_by"), "ActivityLogger must log performed_by (Super Admin)");
    assert.ok(loggerContent.includes("performed_as"), "ActivityLogger must log performed_as (target admin)");

    const authControllerPath = path.join(rootDir, "backend/app/Http/Controllers/Api/V1/AuthController.php");
    const authContent = fs.readFileSync(authControllerPath, "utf-8");
    assert.ok(authContent.includes("is_impersonating"), "AuthController::me must attach is_impersonating");
    assert.ok(authContent.includes("is_super_admin'] = false"), "AuthController::me must enforce is_super_admin = false for target parity");
  });

  await t.test("7. Routes and migrations are registered for impersonation and reset links", () => {
    const routesPath = path.join(rootDir, "backend/routes/api.php");
    const routesContent = fs.readFileSync(routesPath, "utf-8");

    assert.ok(routesContent.includes("/administrators/{id}/impersonate"), "Route /administrators/{id}/impersonate must exist");
    assert.ok(routesContent.includes("/impersonation/exit"), "Route /impersonation/exit must exist");
    assert.ok(routesContent.includes("/impersonation/status"), "Route /impersonation/status must exist");
    assert.ok(routesContent.includes("impersonation"), "Middleware 'impersonation' must be in admin route group");

    const migrationPath = path.join(rootDir, "backend/database/migrations/2026_11_16_140000_add_admin_impersonate_permission.php");
    assert.ok(fs.existsSync(migrationPath), "Migration for admin.impersonate must exist");
  });
});
