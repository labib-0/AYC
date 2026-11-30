import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";

test("AYAAN CLOTHING Admin Security Phase 2: Frontend Directives & Controls Suite", async (t) => {
  const rootDir = process.cwd();

  await t.test("Requirement 22: Admin Logout Confirmation Dialog Integration & Full Accessibility Trap", () => {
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
    assert.match(modalContent, /aria-labelledby=["']logout-dialog-title["']/, "Modal must have aria-labelledby");
    assert.match(modalContent, /aria-describedby=["']logout-dialog-description["']/, "Modal must have aria-describedby");

    // Accessibility focus trap & restoration
    assert.match(modalContent, /triggerRef\s*=\s*useRef/, "Modal must capture trigger element ref for restoration");
    assert.match(modalContent, /triggerRef\.current\s*=\s*\(document\.activeElement/, "Modal must capture activeElement on open");
    assert.match(modalContent, /triggerRef\.current\?\.focus\(\)/, "Modal must restore focus to trigger element on dismiss");
    assert.match(modalContent, /e\.key\s*===\s*["']Tab["']/, "Modal must intercept Tab navigation for focus trap");
    assert.match(modalContent, /e\.shiftKey/, "Modal must handle Shift+Tab backward wrap");
    assert.match(modalContent, /role=["']alert["']/, "Modal must display failed logout error with role=alert");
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

  await t.test("Requirement 28: Dashboard Least-Privilege & Strict Independent Financial Controls", () => {
    const dashboardPagePath = path.join(rootDir, "src/app/efg27/dashboard/page.tsx");
    const salesProfitPath = path.join(rootDir, "src/components/admin/dashboard/SalesProfitOverview.tsx");
    const quickActionsPath = path.join(rootDir, "src/components/admin/dashboard/DashboardQuickActions.tsx");
    const sidebarPath = path.join(rootDir, "src/components/admin/layout/AdminSidebar.tsx");
    const dashboardServicePath = path.join(rootDir, "src/services/admin/dashboard.service.ts");
    const analyticsServicePath = path.join(rootDir, "src/services/admin/analytics.service.ts");

    assert.ok(fs.existsSync(dashboardPagePath), "Dashboard page.tsx must exist");
    assert.ok(fs.existsSync(salesProfitPath), "SalesProfitOverview.tsx must exist");
    assert.ok(fs.existsSync(quickActionsPath), "DashboardQuickActions.tsx must exist");
    assert.ok(fs.existsSync(sidebarPath), "AdminSidebar.tsx must exist");
    assert.ok(fs.existsSync(dashboardServicePath), "dashboard.service.ts must exist");
    assert.ok(fs.existsSync(analyticsServicePath), "analytics.service.ts must exist");

    const dashboardContent = fs.readFileSync(dashboardPagePath, "utf-8");
    const salesProfitContent = fs.readFileSync(salesProfitPath, "utf-8");
    const quickActionsContent = fs.readFileSync(quickActionsPath, "utf-8");
    const sidebarContent = fs.readFileSync(sidebarPath, "utf-8");
    const dashboardServiceContent = fs.readFileSync(dashboardServicePath, "utf-8");
    const analyticsServiceContent = fs.readFileSync(analyticsServicePath, "utf-8");

    // Dashboard page accepts anyOf operational & financial permissions
    assert.match(
      dashboardContent,
      /anyOf=\{[\s\S]*?"analytics\.dashboard\.view"[\s\S]*?"product\.view"[\s\S]*?"order\.view"[\s\S]*?"analytics\.sales\.view"[\s\S]*?"analytics\.profit\.view"[\s\S]*?"analytics\.cogs\.view"[\s\S]*?\}/,
      "Dashboard page AdminPageGate must accept anyOf operational and independent financial permissions"
    );

    // Quick actions gated
    assert.match(quickActionsContent, /canAddProduct\s*=\s*isSuperAdmin\s*\|\|\s*can\("product\.create"\)/);
    assert.match(quickActionsContent, /canReviewOrders\s*=\s*isSuperAdmin\s*\|\|\s*can\("order\.view"\)/);
    assert.match(quickActionsContent, /canManageInventory\s*=\s*isSuperAdmin\s*\|\|\s*can\("inventory\.view"\)/);

    // SalesProfitOverview independent permissions
    assert.match(salesProfitContent, /canViewSales\s*=\s*isSuperAdmin\s*\|\|\s*can\("analytics\.sales\.view"\)/);
    assert.match(salesProfitContent, /canViewProfit\s*=\s*isSuperAdmin\s*\|\|\s*can\("analytics\.profit\.view"\)/);
    assert.match(salesProfitContent, /canViewCogs\s*=\s*isSuperAdmin\s*\|\|\s*can\("analytics\.cogs\.view"\)/);

    // Total Sales gated by canViewSales
    assert.match(salesProfitContent, /\{canViewSales\s*&&\s*\([\s\S]*?TOTAL SALES[\s\S]*?\)\}/);
    // Units Sold gated by canViewSales
    assert.match(salesProfitContent, /\{canViewSales\s*&&\s*\([\s\S]*?UNITS SOLD[\s\S]*?\)\}/);
    // Gross Profit gated by canViewProfit
    assert.match(salesProfitContent, /\{canViewProfit\s*&&\s*\([\s\S]*?GROSS PROFIT[\s\S]*?\)\}/);
    // Profit Margin gated by canViewProfit
    assert.match(salesProfitContent, /\{canViewProfit\s*&&\s*\([\s\S]*?PROFIT MARGIN[\s\S]*?\)\}/);

    // Chart lines gated independently
    assert.match(salesProfitContent, /\{canViewSales\s*&&\s*\(\s*<Line[^>]*dataKey="sales"/);
    assert.match(salesProfitContent, /\{canViewProfit\s*&&\s*\(\s*<Line[^>]*dataKey="gross_profit"/);

    // Dashboard service preserves null for financial metrics without casting to 0.0
    assert.match(dashboardServiceContent, /revenue:\s*data\.revenue\s*!==\s*null/);
    assert.match(dashboardServiceContent, /sales:\s*data\.sales\s*!==\s*null/);
    assert.match(dashboardServiceContent, /gross_profit:\s*data\.gross_profit\s*!==\s*null/);

    // Analytics service interfaces allow nullable fields
    assert.match(analyticsServiceContent, /total_sales:\s*number\s*\|\s*null;/);
    assert.match(analyticsServiceContent, /gross_profit:\s*number\s*\|\s*null;/);
    assert.match(analyticsServiceContent, /total_cogs\?:\s*number\s*\|\s*null;/);

    // Sidebar navigation allows authorized dashboard access
    assert.match(
      sidebarContent,
      /item\.href\s*===\s*(?:adminRoute\(["']\/dashboard["']\)|["']\/efg27\/dashboard["'])/,
      "AdminSidebar must allow operational roles to navigate to dashboard"
    );
  });
});
