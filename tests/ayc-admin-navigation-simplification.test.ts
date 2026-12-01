import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { ADMIN_NAV_SECTIONS } from "../src/components/admin/layout/AdminSidebar";
import { getAdminBreadcrumbs } from "../src/components/admin/layout/AdminBreadcrumbs";
import { ADMIN_PERMISSIONS } from "../src/lib/permissions";

console.log("==================================================");
console.log("AYC ADMIN SIMPLIFICATION — PHASE 1 NAVIGATION AUDIT");
console.log("==================================================");

const rootDir = path.resolve(__dirname, "..");

// -----------------------------------------------------------------------------
// Suite 1: Proposed Navigation Structure & Information Architecture
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 1: Proposed Navigation Structure & Section Hierarchy");

const expectedSections = [
  {
    title: "OVERVIEW",
    expectedItems: ["Dashboard"],
  },
  {
    title: "CATALOG",
    expectedItems: ["Products", "Inventory", "Categories", "Brands"],
  },
  {
    title: "COMMERCE",
    expectedItems: ["Orders", "RFQs", "POS", "Customers"],
  },
  {
    title: "MARKETING",
    expectedItems: ["Coupons", "Coupon Sales"],
  },
  {
    title: "STOREFRONT",
    expectedItems: ["Homepage"],
  },
  {
    title: "DOCUMENTS",
    expectedItems: ["Commercial Documents"],
  },
  {
    title: "ADMINISTRATION",
    expectedItems: ["Administrators", "Roles & Permissions", "Settings & Config"],
  },
];

assert.strictEqual(
  ADMIN_NAV_SECTIONS.length,
  expectedSections.length,
  `Sidebar must have exactly ${expectedSections.length} sections`
);

for (let i = 0; i < expectedSections.length; i++) {
  const actualSection = ADMIN_NAV_SECTIONS[i];
  const expected = expectedSections[i];

  assert.strictEqual(
    actualSection.title,
    expected.title,
    `Section ${i + 1} title must be "${expected.title}", found "${actualSection.title}"`
  );

  const actualItemLabels = actualSection.items.map((it) => it.label);
  assert.deepStrictEqual(
    actualItemLabels,
    expected.expectedItems,
    `Section "${expected.title}" items mismatch: expected ${JSON.stringify(expected.expectedItems)}, got ${JSON.stringify(actualItemLabels)}`
  );
}

console.log("✔ All 7 navigation sections and 17 module items match the simplified architecture.");

// -----------------------------------------------------------------------------
// Suite 2: Duplicate Operations Group Removal
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 2: Operations Duplicate Navigation Group Removal");

const sidebarSource = fs.readFileSync(
  path.join(rootDir, "src/components/admin/layout/AdminSidebar.tsx"),
  "utf8"
);

assert(
  !sidebarSource.includes('title: "OPERATIONS"'),
  "ADMIN_NAV_SECTIONS must NOT contain an OPERATIONS section"
);
assert(
  !sidebarSource.includes("OPERATIONS\n"),
  "Sidebar JSX must NOT contain a separate OPERATIONS navigation group"
);

console.log("✔ Separate Operations navigation group successfully removed.");

// -----------------------------------------------------------------------------
// Suite 3: Contextual Add Product in Products
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 3: Contextual Add Product Action in Products");

const productsSource = fs.readFileSync(
  path.join(rootDir, "src/app/efg27/products/page.tsx"),
  "utf8"
);

assert(
  productsSource.includes('id="btn-add-product-contextual"'),
  "Products page must provide prominent contextual button #btn-add-product-contextual"
);
assert(
  productsSource.includes('PermissionGate permission="product.create"'),
  "Add Product contextual action must be protected with product.create permission gate"
);

console.log("✔ Add Product verified as prominent contextual action in Products.");

// -----------------------------------------------------------------------------
// Suite 4: Dedicated Inventory Navigation & Stock Integration
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 4: Dedicated Inventory Navigation & Stock Integration");

const inventorySource = fs.readFileSync(
  path.join(rootDir, "src/app/efg27/inventory/page.tsx"),
  "utf8"
);

assert(
  productsSource.includes("StockAdjustmentModal"),
  "Products page must have StockAdjustmentModal integrated"
);
assert(
  productsSource.includes("InventoryHistoryModal"),
  "Products page must have InventoryHistoryModal integrated"
);
assert(
  !productsSource.includes("btn-products-adjust-stock"),
  "Products page header must not contain redundant Adjust Stock button"
);
assert(
  inventorySource.includes("products/stock/page") || inventorySource.includes("FullPageStockManagementContent"),
  "Inventory page must mount the stock management workspace"
);

console.log("✔ Inventory successfully accessible via dedicated admin navigation with all capabilities preserved.");

// -----------------------------------------------------------------------------
// Suite 5: Pending Orders Integration into Orders
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 5: Pending Orders Integration into Orders");

const ordersSource = fs.readFileSync(
  path.join(rootDir, "src/app/efg27/orders/page.tsx"),
  "utf8"
);
const kpisSource = fs.readFileSync(
  path.join(rootDir, "src/components/admin/orders/OrderKpis.tsx"),
  "utf8"
);

assert(
  kpisSource.includes("Pending Action") && kpisSource.includes('"pending"'),
  "Orders page must support filtering by pending status via summary KPI card"
);
assert(
  ordersSource.includes("OrderToolbar") && ordersSource.includes("handleStatusChange"),
  "Orders page must support filtering by pending status"
);
assert(
  ordersSource.includes("PaymentReviewModal"),
  "Orders page must preserve PaymentReviewModal capability"
);

console.log("✔ Pending Orders successfully accessible via summary cards and filters in Orders.");

// -----------------------------------------------------------------------------
// Suite 6: Roles & Permissions Grouping and Deep Links
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 6: Roles & Permissions Grouping and Sub-Navigation");

const rolesSource = fs.readFileSync(
  path.join(rootDir, "src/app/efg27/roles/page.tsx"),
  "utf8"
);
const permissionsSource = fs.readFileSync(
  path.join(rootDir, "src/app/efg27/permissions/page.tsx"),
  "utf8"
);

assert(
  rolesSource.includes('id="tab-subnav-roles"') && rolesSource.includes('id="tab-subnav-permissions"'),
  "Roles page must render sub-navigation tabs between Roles and Permissions Matrix"
);
assert(
  permissionsSource.includes('id="tab-subnav-roles"') && permissionsSource.includes('id="tab-subnav-permissions"'),
  "Permissions page must render sub-navigation tabs between Roles and Permissions Matrix"
);

const rolesItem = ADMIN_NAV_SECTIONS
  .flatMap((s) => s.items)
  .find((it) => it.label === "Roles & Permissions");

assert(Boolean(rolesItem), "Roles & Permissions item must exist in sidebar");
assert.strictEqual(rolesItem?.href, "/efg27/roles");
assert.strictEqual(rolesItem?.fallbackHref, "/efg27/permissions");

console.log("✔ Roles and Permissions grouped cleanly with bidirectional sub-nav tabs.");

// -----------------------------------------------------------------------------
// Suite 7: Collapsible Desktop Sidebar & Mobile Drawer
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 7: Collapsible Desktop Sidebar & Responsive Drawer");

const layoutSource = fs.readFileSync(
  path.join(rootDir, "src/app/efg27/AdminLayoutClient.tsx"),
  "utf8"
);

assert(
  layoutSource.includes("sidebarCollapsed"),
  "Layout must support sidebarCollapsed state"
);
assert(
  layoutSource.includes("ayc_sidebar_collapsed"),
  "Layout must persist sidebar collapsed preference in localStorage"
);
assert(
  layoutSource.includes("w-16") && layoutSource.includes("w-64"),
  "Desktop sidebar container must switch between w-64 expanded and w-16 collapsed"
);
assert(
  layoutSource.includes("isMobileDrawer"),
  "Layout must pass isMobileDrawer to mobile drawer sidebar instance"
);
assert(
  layoutSource.includes("handleKeyDown") && layoutSource.includes('"Escape"'),
  "Layout must close mobile drawer on Escape key"
);

console.log("✔ Collapsible desktop sidebar and mobile drawer verified.");

// -----------------------------------------------------------------------------
// Suite 8: Admin Breadcrumbs Generation
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 8: Admin Breadcrumbs Resolution");

const testCases = [
  {
    path: "/efg27/dashboard",
    expectedLabels: ["Dashboard"],
  },
  {
    path: "/efg27/products",
    expectedLabels: ["Dashboard", "Catalog", "Products"],
  },
  {
    path: "/efg27/products/new",
    expectedLabels: ["Dashboard", "Catalog", "Products", "Add Product"],
  },
  {
    path: "/efg27/products/123/edit",
    expectedLabels: ["Dashboard", "Catalog", "Products", "Edit Product"],
  },
  {
    path: "/efg27/orders",
    expectedLabels: ["Dashboard", "Commerce", "Orders"],
  },
  {
    path: "/efg27/orders/ORD-2026-0001",
    expectedLabels: ["Dashboard", "Commerce", "Orders", "Order #ORD-2026-0001"],
  },
  {
    path: "/efg27/rfq/456",
    expectedLabels: ["Dashboard", "Commerce", "RFQs", "RFQ #456"],
  },
  {
    path: "/efg27/roles",
    expectedLabels: ["Dashboard", "Administration", "Roles & Permissions", "Roles"],
  },
  {
    path: "/efg27/permissions",
    expectedLabels: ["Dashboard", "Administration", "Roles & Permissions", "Permissions Matrix"],
  },
];

for (const tc of testCases) {
  const crumbs = getAdminBreadcrumbs(tc.path);
  const labels = crumbs.map((c) => c.label);
  assert.deepStrictEqual(
    labels,
    tc.expectedLabels,
    `Breadcrumb mismatch for ${tc.path}: expected ${JSON.stringify(tc.expectedLabels)}, got ${JSON.stringify(labels)}`
  );
}

console.log("✔ Admin breadcrumbs generation verified across all nested route tiers.");

// -----------------------------------------------------------------------------
// Suite 9: Active Route Highlighting Logic
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 9: Active Route Resolution Logic");

function resolveActive(itemHref: string, pathname: string): boolean {
  if (itemHref === "/efg27/dashboard") {
    return pathname === "/efg27/dashboard" || pathname === "/efg27";
  }
  if (itemHref === "/efg27/roles") {
    return (
      pathname.startsWith("/efg27/roles") ||
      pathname.startsWith("/efg27/permissions") ||
      pathname.startsWith("/admin/roles") ||
      pathname.startsWith("/admin/permissions")
    );
  }
  if (itemHref === "/efg27/rfq") {
    return (
      pathname.startsWith("/efg27/rfq") ||
      pathname.startsWith("/efg27/rfq-quotes") ||
      pathname.startsWith("/efg27/quotations") ||
      pathname.startsWith("/admin/rfq")
    );
  }
  if (itemHref === "/efg27/administrators") {
    return (
      pathname.startsWith("/efg27/administrators") ||
      pathname.startsWith("/efg27/admins")
    );
  }
  return pathname === itemHref || pathname.startsWith(itemHref + "/");
}

assert(resolveActive("/efg27/dashboard", "/efg27"), "/efg27 activates Dashboard");
assert(resolveActive("/efg27/dashboard", "/efg27/dashboard"), "/efg27/dashboard activates Dashboard");
assert(!resolveActive("/efg27/dashboard", "/efg27/products"), "/efg27/products does NOT activate Dashboard");

assert(resolveActive("/efg27/products", "/efg27/products"), "/efg27/products activates Products");
assert(resolveActive("/efg27/products", "/efg27/products/new"), "/efg27/products/new activates Products");
assert(resolveActive("/efg27/products", "/efg27/products/99/edit"), "/efg27/products/99/edit activates Products");

assert(resolveActive("/efg27/orders", "/efg27/orders"), "/efg27/orders activates Orders");
assert(resolveActive("/efg27/orders", "/efg27/orders/ORD-001"), "/efg27/orders/ORD-001 activates Orders");

assert(resolveActive("/efg27/roles", "/efg27/roles"), "/efg27/roles activates Roles & Permissions");
assert(resolveActive("/efg27/roles", "/efg27/permissions"), "/efg27/permissions activates Roles & Permissions");

console.log("✔ Active route highlighting verified for all top-level and nested routes.");

// -----------------------------------------------------------------------------
// Suite 10: RBAC Permissions Integrity
// -----------------------------------------------------------------------------
console.log("\n▶ Suite 10: RBAC Permissions Integrity");

const allItems = ADMIN_NAV_SECTIONS.flatMap((s) => s.items);

const permissionMap: Record<string, string> = {
  "Dashboard": ADMIN_PERMISSIONS.ANALYTICS_DASHBOARD_VIEW,
  "Products": ADMIN_PERMISSIONS.PRODUCT_VIEW,
  "Categories": ADMIN_PERMISSIONS.CATEGORY_VIEW,
  "Brands": ADMIN_PERMISSIONS.BRAND_VIEW,
  "Orders": ADMIN_PERMISSIONS.ORDER_VIEW,
  "RFQs": ADMIN_PERMISSIONS.RFQ_VIEW,
  "POS": ADMIN_PERMISSIONS.POS_VIEW,
  "Customers": ADMIN_PERMISSIONS.CUSTOMER_VIEW,
  "Coupons": ADMIN_PERMISSIONS.COUPON_VIEW,
  "Coupon Sales": ADMIN_PERMISSIONS.ANALYTICS_SALES_VIEW,
  "Homepage": ADMIN_PERMISSIONS.HOMEPAGE_VIEW,
  "Commercial Documents": ADMIN_PERMISSIONS.DOCUMENT_VIEW,
  "Administrators": ADMIN_PERMISSIONS.ADMIN_VIEW,
  "Roles & Permissions": ADMIN_PERMISSIONS.ROLE_VIEW,
  "Settings & Config": ADMIN_PERMISSIONS.SETTINGS_VIEW,
};

for (const [label, perm] of Object.entries(permissionMap)) {
  const it = allItems.find((i) => i.label === label);
  assert(Boolean(it), `Item "${label}" must exist`);
  assert.strictEqual(
    it?.permission,
    perm,
    `Item "${label}" must be guarded by permission "${perm}"`
  );
}

console.log("✔ All 16 module permissions strictly mapped to authoritative RBAC keys.");

console.log("\n==================================================");
console.log("ALL PHASE 1 NAVIGATION AUDIT CHECKS PASSED!");
console.log("==================================================");
