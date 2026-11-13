import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";

test("AYAAN CLOTHING Admin Security Phase 2: Frontend Directives & Controls Suite", async (t) => {
  const rootDir = process.cwd();

  await t.test("Requirement 22: Admin Logout Confirmation Dialog Integration", () => {
    const adminHeaderPath = path.join(rootDir, "src/components/admin/layout/AdminHeader.tsx");
    const modalPath = path.join(rootDir, "src/components/admin/layout/AdminLogoutConfirmModal.tsx");

    assert.ok(fs.existsSync(adminHeaderPath), "AdminHeader.tsx must exist");
    assert.ok(fs.existsSync(modalPath), "AdminLogoutConfirmModal.tsx must exist");

    const headerContent = fs.readFileSync(adminHeaderPath, "utf-8");
    const modalContent = fs.readFileSync(modalPath, "utf-8");

    // Check modal imports and usage in AdminHeader
    assert.match(
      headerContent,
      /import\s+AdminLogoutConfirmModal\s+from\s+["']\.\/AdminLogoutConfirmModal["']/,
      "AdminHeader must import AdminLogoutConfirmModal"
    );
    assert.match(
      headerContent,
      /<AdminLogoutConfirmModal[\s\S]*?isOpen=\{showLogoutConfirm\}/,
      "AdminHeader must render AdminLogoutConfirmModal wired to showLogoutConfirm state"
    );

    // Verify sign out button opens modal instead of triggering immediate logout
    assert.match(
      headerContent,
      /id="btn-admin-sign-out"[\s\S]*?onClick=\{\(\)\s*=>\s*setShowLogoutConfirm\(true\)\}/,
      "btn-admin-sign-out must open modal rather than directly invoking onSignOut"
    );

    // Verify modal has Cancel button, Confirm button, Escape handler, and duplicate click prevention
    assert.match(modalContent, /id="btn-cancel-admin-logout"/, "Modal must provide cancel button");
    assert.match(modalContent, /id="btn-confirm-admin-logout"/, "Modal must provide confirm button");
    assert.match(modalContent, /e\.key\s*===\s*["']Escape["']/, "Modal must support Escape key dismissal");
    assert.match(modalContent, /if\s*\(submitting\)\s*return;/, "Modal must prevent duplicate submissions");
    assert.match(modalContent, /aria-modal=["']true["']/, "Modal must have accessible aria-modal attribute");
    assert.match(modalContent, /role=["']dialog["']/, "Modal must have role=dialog");
  });

  await t.test("Requirement 30: Storefront View Option Restricted Strictly to Super Admin", () => {
    const adminHeaderPath = path.join(rootDir, "src/components/admin/layout/AdminHeader.tsx");
    const headerContent = fs.readFileSync(adminHeaderPath, "utf-8");

    // Verify btn-admin-preview-storefront is guarded by isSuperAdmin
    assert.match(
      headerContent,
      /\{isSuperAdmin\s*&&\s*\([\s\S]*?id="btn-admin-preview-storefront"/,
      "btn-admin-preview-storefront must be strictly gated by isSuperAdmin"
    );

    // Verify isSalesManagerOnly is not used directly for the storefront preview button
    assert.doesNotMatch(
      headerContent,
      /\{!isSalesManagerOnly\s*&&\s*\(\s*<div[^>]*>[\s\S]{0,100}<button[^>]*id="btn-admin-preview-storefront"/,
      "btn-admin-preview-storefront must NOT use loose !isSalesManagerOnly check"
    );
  });

  await t.test("Requirement 28: Dashboard Least-Privilege Access Controls", () => {
    const dashboardPagePath = path.join(rootDir, "src/app/ayc/dashboard/page.tsx");
    const salesProfitPath = path.join(rootDir, "src/components/admin/dashboard/SalesProfitOverview.tsx");
    const quickActionsPath = path.join(rootDir, "src/components/admin/dashboard/DashboardQuickActions.tsx");
    const sidebarPath = path.join(rootDir, "src/components/admin/layout/AdminSidebar.tsx");

    assert.ok(fs.existsSync(dashboardPagePath), "Dashboard page.tsx must exist");
    assert.ok(fs.existsSync(salesProfitPath), "SalesProfitOverview.tsx must exist");
    assert.ok(fs.existsSync(quickActionsPath), "DashboardQuickActions.tsx must exist");
    assert.ok(fs.existsSync(sidebarPath), "AdminSidebar.tsx must exist");

    const dashboardContent = fs.readFileSync(dashboardPagePath, "utf-8");
    const salesProfitContent = fs.readFileSync(salesProfitPath, "utf-8");
    const quickActionsContent = fs.readFileSync(quickActionsPath, "utf-8");
    const sidebarContent = fs.readFileSync(sidebarPath, "utf-8");

    // Dashboard page accepts anyOf operational permissions
    assert.match(
      dashboardContent,
      /anyOf=\{[\s\S]*?"analytics\.dashboard\.view"[\s\S]*?"product\.view"[\s\S]*?"order\.view"[\s\S]*?\}/,
      "Dashboard page AdminPageGate must accept anyOf operational view permissions"
    );

    // Quick actions gated
    assert.match(quickActionsContent, /canAddProduct\s*=\s*isSuperAdmin\s*\|\|\s*can\("product\.create"\)/);
    assert.match(quickActionsContent, /canReviewOrders\s*=\s*isSuperAdmin\s*\|\|\s*can\("order\.view"\)/);
    assert.match(quickActionsContent, /canManageInventory\s*=\s*isSuperAdmin\s*\|\|\s*can\("inventory\.view"\)/);

    // SalesProfitOverview gates profit and margin with analytics.profit.view
    assert.match(
      salesProfitContent,
      /canViewProfit\s*=\s*isSuperAdmin\s*\|\|\s*can\("analytics\.profit\.view"\)/,
      "SalesProfitOverview must check analytics.profit.view permission"
    );
    assert.match(
      salesProfitContent,
      /\{canViewProfit\s*&&\s*\([\s\S]*?GROSS PROFIT[\s\S]*?\)\}/,
      "Gross Profit metric card must be conditionally rendered on canViewProfit"
    );
    assert.match(
      salesProfitContent,
      /\{canViewProfit\s*&&\s*\([\s\S]*?PROFIT MARGIN[\s\S]*?\)\}/,
      "Profit Margin metric card must be conditionally rendered on canViewProfit"
    );

    // Sidebar navigation allows authorized dashboard access
    assert.match(
      sidebarContent,
      /item\.href\s*===\s*["']\/ayc\/dashboard["']/,
      "AdminSidebar must allow operational roles to navigate to dashboard"
    );
  });
});
