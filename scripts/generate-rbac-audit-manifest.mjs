import fs from "fs";
import path from "path";
import { execSync } from "child_process";

// 1. Get canonical catalog from PHP Permission::catalog()
const phpCatalogJson = execSync(`cd backend && php -r 'require "vendor/autoload.php"; echo json_encode(App\\Models\\Permission::catalog());'`, { encoding: "utf-8" });
const catalog = JSON.parse(phpCatalogJson);

// 2. Read rbac-feature-inventory.json
const featureInventory = JSON.parse(fs.readFileSync("./backend/database/seeders/data/rbac-feature-inventory.json", "utf-8"));

// 3. Read routes from backend/routes/api.php
const apiRoutes = fs.readFileSync("./backend/routes/api.php", "utf-8");

// Helper to extract routes protected by permission
function findRoutesForPermission(slug) {
  if (slug === "admin.impersonate") {
    return [
      { method: "POST", path: "/api/v1/admin/administrators/{id}/impersonate" },
      { method: "POST", path: "/api/v1/admin/impersonation/exit" },
      { method: "GET", path: "/api/v1/admin/impersonation/status" },
    ];
  }

  const routes = [];
  const lines = apiRoutes.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes(`permission:${slug}`) || line.includes(`permission:`) && line.includes(slug)) {
      // Look backwards up to 6 lines to find the Route:: declaration
      for (let j = i; j >= Math.max(0, i - 6); j--) {
        const routeMatch = lines[j].match(/Route::(get|post|put|patch|delete)\(['"]([^'"]+)['"]/);
        if (routeMatch) {
          routes.push({
            method: routeMatch[1].toUpperCase(),
            path: "/api/v1" + routeMatch[2],
          });
          break;
        }
      }
    }
  }
  return routes;
}

// 4. Map frontend pages and navigation items
const modulePageMap = {
  "Catalog": {
    "product.view": { page: "/efg27/products", nav: "Products", controls: "Product Table, Search, Filter, View button" },
    "product.create": { page: "/efg27/products/new", nav: "Add Product Button", controls: "Product Create Form" },
    "product.save_draft": { page: "/efg27/products/new", nav: "Save Draft Button", controls: "Save Draft action button" },
    "product.edit": { page: "/efg27/products/[id]/edit", nav: "Edit Product Action", controls: "Product Edit Form" },
    "product.publish": { page: "/efg27/products/new", nav: "Publish Button", controls: "Publish action button" },
    "product.archive": { page: "/efg27/products", nav: "Archive Action", controls: "Archive product button" },
    "product.delete": { page: "/efg27/products", nav: "Delete Action", controls: "Delete product modal button" },
    "product.restore": { page: "/efg27/products", nav: "Trashed Modal", controls: "Restore product button" },
    "product.image.view": { page: "/efg27/products/[id]/edit", nav: "Media Gallery", controls: "Image Gallery grid" },
    "product.image.upload": { page: "/efg27/products/new", nav: "Media Uploader", controls: "Dropzone / Upload button" },
    "product.image.replace": { page: "/efg27/products/[id]/edit", nav: "Replace Image", controls: "Image Replace button" },
    "product.image.delete": { page: "/efg27/products/[id]/edit", nav: "Delete Image", controls: "Image Delete button" },
    "product.image.reorder": { page: "/efg27/products/[id]/edit", nav: "Reorder Images", controls: "Image drag handle" },
    "product.variant.view": { page: "/efg27/products/[id]/edit", nav: "Variants Section", controls: "Variant table" },
    "product.variant.manage": { page: "/efg27/products/new", nav: "Manage Variants", controls: "Add/Remove Variant controls" },
    "product.pricing.view": { page: "/efg27/products/new", nav: "Pricing Card", controls: "Pricing summary table" },
    "product.pricing.manage": { page: "/efg27/products/new", nav: "Pricing Inputs", controls: "Price, MOQ, Tier inputs" },
    "product.package.view": { page: "/efg27/products/new", nav: "Package Assortment", controls: "Package view toggle" },
    "product.package.manage": { page: "/efg27/products/new", nav: "Package Editor", controls: "Package allocation inputs" },
    "product.shipping_profile.view": { page: "/efg27/products/new", nav: "Shipping Profiles", controls: "Carton spec display" },
    "product.shipping_profile.manage": { page: "/efg27/products/new", nav: "Shipping Profile Editor", controls: "Carton dimensions & weight" },
    "category.view": { page: "/efg27/categories", nav: "Categories", controls: "Category table, Serial No." },
    "category.create": { page: "/efg27/categories", nav: "New Category", controls: "Create Category Modal" },
    "category.edit": { page: "/efg27/categories", nav: "Edit Category", controls: "Edit Category Modal" },
    "category.delete": { page: "/efg27/categories", nav: "Delete Category", controls: "Delete Category confirmation" },
    "category.activate": { page: "/efg27/categories", nav: "Status Toggle", controls: "Active status switch" },
    "category.deactivate": { page: "/efg27/categories", nav: "Status Toggle", controls: "Deactivate status switch" },
    "category.feature": { page: "/efg27/categories", nav: "Feature Toggle", controls: "Hot sale / Featured badge toggle" },
    "category.reorder": { page: "/efg27/categories", nav: "Reorder Modal", controls: "Category sort order modal / drag" },
    "brand.view": { page: "/efg27/brands", nav: "Brands", controls: "Brand table, Serial No." },
    "brand.create": { page: "/efg27/brands", nav: "New Brand", controls: "Create Brand Modal" },
    "brand.edit": { page: "/efg27/brands", nav: "Edit Brand", controls: "Edit Brand Modal" },
    "brand.delete": { page: "/efg27/brands", nav: "Delete Brand", controls: "Delete Brand confirmation" },
    "brand.activate": { page: "/efg27/brands", nav: "Status Toggle", controls: "Active status switch" },
    "brand.deactivate": { page: "/efg27/brands", nav: "Status Toggle", controls: "Deactivate status switch" },
    "brand.feature": { page: "/efg27/brands", nav: "Feature Toggle", controls: "Featured on homepage switch" },
    "brand.reorder": { page: "/efg27/brands", nav: "Reorder Modal", controls: "Brand sort order modal / drag" },
    "supplier.view": { page: "/efg27/products", nav: "Suppliers Filter", controls: "Supplier dropdown in product forms" },
    "supplier.create": { page: "/efg27/products", nav: "New Supplier", controls: "Quick add supplier modal" },
    "supplier.edit": { page: "/efg27/products", nav: "Edit Supplier", controls: "Supplier details editor" },
    "supplier.delete": { page: "/efg27/products", nav: "Delete Supplier", controls: "Delete supplier button" },
  },
  "Merchandising": {
    "homepage.view": { page: "/efg27/homepage", nav: "Homepage", controls: "Homepage merchandising tabs" },
    "homepage.banner.view": { page: "/efg27/homepage", nav: "Hero Banner", controls: "Hero banner preview" },
    "homepage.banner.edit": { page: "/efg27/homepage", nav: "Edit Banner", controls: "Hero banner rich text editor" },
    "homepage.banner.publish": { page: "/efg27/homepage", nav: "Publish Banner", controls: "Save & Publish banner button" },
    "homepage.brand.manage": { page: "/efg27/homepage", nav: "Featured Brands Tab", controls: "Add/Remove featured brands" },
    "homepage.category.manage": { page: "/efg27/homepage", nav: "Hot Categories Tab", controls: "Add/Remove hot categories" },
    "homepage.product.manage": { page: "/efg27/homepage", nav: "Featured Products Tab", controls: "Featured products reorder list" },
  },
  "Storefront": {
    "page.view": { page: "/efg27/pages", nav: "Pages (CMS)", controls: "CMS pages table, Form responses" },
    "page.create": { page: "/efg27/pages/new", nav: "Create Page", controls: "Page builder / editor" },
    "page.edit": { page: "/efg27/pages/[id]", nav: "Edit Page", controls: "CMS page content editor" },
    "page.publish": { page: "/efg27/pages/[id]", nav: "Publish Page", controls: "Publish / Schedule page switch" },
    "page.delete": { page: "/efg27/pages", nav: "Delete Page", controls: "Delete page modal" },
    "page.footer.manage": { page: "/efg27/pages", nav: "Footer Position", controls: "Footer column and order selector" },
  },
  "Orders": {
    "order.view": { page: "/efg27/orders", nav: "Orders", controls: "Order table, filter, search, view link" },
    "order.view_customer": { page: "/efg27/orders/[id]", nav: "Customer Details", controls: "Customer PII, shipping address" },
    "order.view_items": { page: "/efg27/orders/[id]", nav: "Order Items Card", controls: "Line items table, quantities, prices" },
    "order.update_status": { page: "/efg27/orders/[id]", nav: "Status Dropdown", controls: "Lifecycle stage selector" },
    "order.confirm": { page: "/efg27/orders/[id]", nav: "Confirm Action", controls: "Confirm Order button" },
    "order.cancel": { page: "/efg27/orders/[id]", nav: "Cancel Action", controls: "Cancel Order modal & reason input" },
    "order.update_fulfillment": { page: "/efg27/orders/[id]", nav: "Fulfillment Stage", controls: "Fulfillment status transition" },
    "order.mark_processing": { page: "/efg27/orders/[id]", nav: "Processing Action", controls: "Mark Processing button" },
    "order.mark_shipped": { page: "/efg27/orders/[id]", nav: "Shipment Action", controls: "Mark Shipped & tracking input" },
    "order.mark_delivered": { page: "/efg27/orders/[id]", nav: "Delivered Action", controls: "Mark Delivered button" },
  },
  "POS": {
    "pos.view": { page: "/efg27/pos", nav: "POS", controls: "POS counter register interface" },
    "pos.create": { page: "/efg27/pos", nav: "Checkout Action", controls: "Complete POS sale & tender cash/card" },
    "pos.discount": { page: "/efg27/pos", nav: "Manual Discount", controls: "Manual order discount input" },
  },
  "Payment": {
    "payment.view": { page: "/efg27/orders/[id]", nav: "Payment Card", controls: "Payment & Settlement details card" },
    "payment.receipt.view": { page: "/efg27/orders/[id]", nav: "Proof of Payment", controls: "Bank transfer receipt preview modal" },
    "payment.receipt.download": { page: "/efg27/orders/[id]", nav: "Download Receipt", controls: "Download receipt document button" },
    "payment.receipt.verify": { page: "/efg27/orders/[id]", nav: "Approve Proof", controls: "Approve Payment button" },
    "payment.receipt.reject": { page: "/efg27/orders/[id]", nav: "Reject Proof", controls: "Reject Payment modal & rejection note" },
    "payment.mark_confirmed": { page: "/efg27/orders/[id]", nav: "Manual Payment", controls: "Mark as Paid manual override" },
  },
  "Inventory": {
    "inventory.view": { page: "/efg27/inventory", nav: "Inventory", controls: "Inventory stock table, KPI cards, search" },
    "inventory.adjust": { page: "/efg27/inventory", nav: "Adjust Stock", controls: "Stock Adjustment Modal (add/sub/set)" },
    "inventory.audit": { page: "/efg27/inventory", nav: "History Action", controls: "Inventory audit adjustment history modal" },
  },
  "Shipping": {
    "order.shipping.view": { page: "/efg27/orders/[id]", nav: "Shipping Details", controls: "Shipping method and cost display" },
    "order.shipping.update": { page: "/efg27/orders/[id]", nav: "Update Shipping", controls: "Shipping fee adjustment input" },
    "shipment.view": { page: "/efg27/orders/[id]", nav: "Consignments", controls: "Shipment summary card" },
    "shipment.create": { page: "/efg27/orders/[id]", nav: "Create Shipment", controls: "New shipment consignment modal" },
    "shipment.label.view": { page: "/efg27/orders/[id]", nav: "Print Label", controls: "Shipping AWB label viewer & print" },
    "tracking.view": { page: "/efg27/orders/[id]", nav: "Tracking Card", controls: "Courier tracking progress bar" },
    "tracking.refresh": { page: "/efg27/orders/[id]", nav: "Refresh Tracking", controls: "Sync courier status button" },
  },
  "Integrations": {
    "aramex.settings.view": { page: "/efg27/settings", nav: "Aramex Tab", controls: "Aramex account number, entity, pin display" },
    "aramex.settings.edit": { page: "/efg27/settings", nav: "Edit Aramex", controls: "Aramex credentials form" },
    "aramex.connection.test": { page: "/efg27/settings", nav: "Test Aramex", controls: "Test API Connection button" },
    "aramex.shipment.create": { page: "/efg27/orders/[id]", nav: "Dispatch Aramex", controls: "Generate Aramex AWB button" },
    "aramex.tracking.view": { page: "/efg27/orders/[id]", nav: "Aramex Tracking", controls: "Live Aramex tracking events" },
  },
  "RFQ": {
    "rfq.view": { page: "/efg27/rfq", nav: "RFQs", controls: "RFQ list, search, status filters" },
    "rfq.assign": { page: "/efg27/rfq/[id]", nav: "Assign Staff", controls: "Assign administrator dropdown" },
    "rfq.update_status": { page: "/efg27/rfq/[id]", nav: "Status Actions", controls: "RFQ workflow status transitions" },
    "rfq.message.view": { page: "/efg27/rfq/[id]", nav: "Messages Thread", controls: "Internal & buyer message thread" },
    "rfq.message.send": { page: "/efg27/rfq/[id]", nav: "Send Message", controls: "Send message composer" },
    "rfq.accept": { page: "/efg27/rfq/[id]", nav: "Accept RFQ", controls: "Accept RFQ button" },
    "rfq.reject": { page: "/efg27/rfq/[id]", nav: "Reject RFQ", controls: "Reject RFQ modal" },
  },
  "Quotations": {
    "quotation.view": { page: "/efg27/quotations", nav: "Quotations", controls: "Quotation registry, view quotation" },
    "quotation.create": { page: "/efg27/quotations", nav: "New Quotation", controls: "Create formal quotation form" },
    "quotation.edit": { page: "/efg27/quotations", nav: "Edit Quotation", controls: "Quotation pricing and terms editor" },
    "quotation.revise": { page: "/efg27/quotations", nav: "Revise Quotation", controls: "Issue new revision button" },
    "quotation.send": { page: "/efg27/quotations", nav: "Send Quotation", controls: "Send Quotation to buyer button" },
    "quotation.accept": { page: "/efg27/quotations", nav: "Accept Action", controls: "Mark Quotation accepted" },
    "quotation.reject": { page: "/efg27/quotations", nav: "Reject Action", controls: "Mark Quotation rejected" },
    "quotation.update_status": { page: "/efg27/quotations", nav: "Status Workflow", controls: "Quotation status update control" },
    "quotation.convert_to_order": { page: "/efg27/quotations", nav: "Convert Action", controls: "Convert Quotation to Order button" },
  },
  "Documents": {
    "document.view": { page: "/efg27/documents", nav: "Commercial Documents", controls: "Document repository table, search" },
    "document.generate": { page: "/efg27/documents", nav: "Generate Action", controls: "Generate document button" },
    "document.download": { page: "/efg27/documents", nav: "Download Action", controls: "Download PDF button" },
    "document.invoice.generate": { page: "/efg27/orders/[id]", nav: "Sales Invoice", controls: "Generate Invoice PDF button" },
    "document.proforma.generate": { page: "/efg27/orders/[id]", nav: "Proforma Invoice", controls: "Generate PI PDF button" },
    "document.commercial_invoice.generate": { page: "/efg27/orders/[id]", nav: "Commercial Invoice", controls: "Generate CI PDF button" },
    "document.delivery_challan.generate": { page: "/efg27/orders/[id]", nav: "Delivery Challan", controls: "Generate Challan PDF button" },
    "document.offer_sheet.generate": { page: "/efg27/documents", nav: "Offer Sheet", controls: "Generate Offer Sheet PDF button" },
    "documents.manage": { page: "/efg27/document-management", nav: "Document Management", controls: "Exporter, Banking, Tax settings form" },
  },
  "Customers": {
    "customer.view": { page: "/efg27/customers", nav: "Customers", controls: "Customer list table, search, profiles" },
    "customer.view_orders": { page: "/efg27/customers/[id]", nav: "Order History", controls: "Customer orders tab & order links" },
    "customer.view_spending": { page: "/efg27/customers/[id]", nav: "Spending Stats", controls: "Lifetime value, average order stats" },
    "customer.edit": { page: "/efg27/customers/[id]", nav: "Edit Customer", controls: "Customer details editor" },
    "customer.delete": { page: "/efg27/customers", nav: "Delete Customer", controls: "Delete customer account button" },
  },
  "Marketing": {
    "coupon.view": { page: "/efg27/coupons", nav: "Coupons", controls: "Coupons table, search, code details" },
    "coupon.sales.view": { page: "/efg27/coupon-sales", nav: "Coupon Sales", controls: "Attributed orders, commissions table" },
    "coupon.create": { page: "/efg27/coupons", nav: "New Coupon", controls: "Create Coupon Modal" },
    "coupon.edit": { page: "/efg27/coupons", nav: "Edit Coupon", controls: "Edit Coupon Modal" },
    "coupon.delete": { page: "/efg27/coupons", nav: "Delete Coupon", controls: "Delete coupon confirmation modal" },
    "coupon.activate": { page: "/efg27/coupons", nav: "Activate Toggle", controls: "Activate coupon toggle" },
    "coupon.deactivate": { page: "/efg27/coupons", nav: "Deactivate Toggle", controls: "Deactivate coupon toggle" },
    "marketing.view": { page: "/efg27/marketing", nav: "Marketing & SEO", controls: "Marketing overview & global SEO panel" },
    "marketing.manage": { page: "/efg27/marketing", nav: "Manage SEO", controls: "Save Global SEO settings button" },
  },
  "Analytics": {
    "analytics.dashboard.view": { page: "/efg27/dashboard", nav: "Dashboard", controls: "Executive KPI metric cards & charts" },
    "analytics.sales.view": { page: "/efg27/dashboard", nav: "Sales Analytics", controls: "Revenue trends & sales charts" },
    "analytics.orders.view": { page: "/efg27/dashboard", nav: "Order Analytics", controls: "Order velocity & volume graphs" },
    "analytics.profit.view": { page: "/efg27/dashboard", nav: "Profit Analytics", controls: "Gross profit & net margin metrics" },
    "analytics.cogs.view": { page: "/efg27/dashboard", nav: "COGS Analytics", controls: "Cost of Goods Sold breakdown" },
  },
  "Audit": {
    "audit.view": { page: "/efg27/dashboard", nav: "Activity Trail", controls: "System activity logs card" },
    "audit.view_sensitive": { page: "/efg27/dashboard", nav: "Sensitive Audit", controls: "IP address and admin provenance logs" },
  },
  "Settings": {
    "settings.view": { page: "/efg27/settings", nav: "Settings & Config", controls: "General store settings, tax, currency" },
    "settings.edit": { page: "/efg27/settings", nav: "Save Settings", controls: "Update store configuration button" },
    "integration.view": { page: "/efg27/settings", nav: "Integrations Tab", controls: "External service connectors panel" },
    "integration.manage": { page: "/efg27/settings", nav: "Save Integrations", controls: "Update integration credentials button" },
    "integration.test": { page: "/efg27/settings", nav: "Test Connection", controls: "Test integration webhook/ping button" },
  },
  "AdminManagement": {
    "admin.view": { page: "/efg27/administrators", nav: "Administrators", controls: "Admin directory, email, role badges" },
    "admin.create": { page: "/efg27/administrators", nav: "New Administrator", controls: "Create Admin Modal" },
    "admin.edit": { page: "/efg27/administrators", nav: "Edit Administrator", controls: "Edit admin details modal" },
    "admin.activate": { page: "/efg27/administrators", nav: "Activate Admin", controls: "Activate administrator switch" },
    "admin.deactivate": { page: "/efg27/administrators", nav: "Deactivate Admin", controls: "Suspend administrator switch" },
    "admin.delete": { page: "/efg27/administrators", nav: "Delete Admin", controls: "Delete administrator button" },
    "admin.reset_password": { page: "/efg27/administrators", nav: "Reset Password", controls: "Send password reset email button" },
    "admin.assign_role": { page: "/efg27/administrators", nav: "Assign Roles", controls: "Role assignment multi-select" },
    "admin.remove_role": { page: "/efg27/administrators", nav: "Remove Roles", controls: "Role detachment button" },
    "admin.impersonate": { page: "/efg27/administrators", nav: "Impersonate", controls: "Impersonate admin account button" },
  },
  "RBAC": {
    "role.view": { page: "/efg27/roles", nav: "Roles & Permissions", controls: "Role listing, permission matrix view" },
    "role.create": { page: "/efg27/roles", nav: "New Role", controls: "Create Custom Role modal" },
    "role.edit": { page: "/efg27/roles", nav: "Edit Role", controls: "Role edit & permission checklist" },
    "role.delete": { page: "/efg27/roles", nav: "Delete Role", controls: "Delete custom role button" },
    "role.assign": { page: "/efg27/roles", nav: "Assign Members", controls: "Add members to role modal" },
    "role.unassign": { page: "/efg27/roles", nav: "Remove Members", controls: "Remove member from role action" },
    "permission.view": { page: "/efg27/permissions", nav: "Permission Catalog", controls: "Permission dependency graph & viewer" },
    "permission.manage": { page: "/efg27/permissions", nav: "Manage Permissions", controls: "Role permission toggles (Super Admin)" },
  },
};

// 5. Build Comprehensive Machine-Readable Manifest
const manifest = {
  metadata: {
    generated_at: new Date().toISOString(),
    total_active_permissions: Object.keys(catalog).length,
    total_modules: Object.keys(modulePageMap).length,
    architecture_status: "Active Single-Pool Physical Inventory (Legacy warehouse perms retired)",
  },
  modules: {},
  permissions: [],
};

for (const [moduleName, permMap] of Object.entries(modulePageMap)) {
  manifest.modules[moduleName] = {
    name: moduleName,
    permissions_count: Object.keys(permMap).length,
  };
}

let unmappedCount = 0;

for (const [slug, data] of Object.entries(catalog)) {
  const modData = modulePageMap[data.module]?.[slug] || {
    page: "/efg27/dashboard",
    nav: "Unmapped",
    controls: "None identified",
  };

  const routes = findRoutesForPermission(slug);

  // Check inventory feature inventory
  const feature = featureInventory.find(f => f.proposed_permission === slug);

  const readOps = routes.filter(r => r.method === "GET").map(r => `${r.method} ${r.path}`);
  const mutationOps = routes.filter(r => r.method !== "GET").map(r => `${r.method} ${r.path}`);

  const item = {
    slug,
    name: data.name,
    module: data.module,
    action: data.action,
    description: data.description,
    dependencies: data.requires || [],
    admin_page: modData.page,
    navigation_item: modData.nav,
    relevant_frontend_controls: modData.controls,
    relevant_api_endpoints: routes.map(r => `${r.method} ${r.path}`),
    read_operations: readOps,
    mutation_operations: mutationOps,
    is_connected: routes.length > 0 || !!feature,
    expected_allowed_outcome: `HTTP 200/201, frontend control accessible at ${modData.page}, authorized execution`,
    expected_denied_outcome: `HTTP 403 Forbidden, page gate blocks direct URL ${modData.page}, button hidden or disabled`,
  };

  if (routes.length === 0 && !feature) {
    unmappedCount++;
  }

  manifest.permissions.push(item);
}

manifest.metadata.unmapped_permissions_count = unmappedCount;

fs.mkdirSync("./tests/artifacts", { recursive: true });
fs.writeFileSync("./tests/artifacts/rbac-audit-manifest.json", JSON.stringify(manifest, null, 2));

console.log("==========================================================");
console.log("RBAC AUDIT MANIFEST GENERATED");
console.log(`Total Active Permissions: ${manifest.permissions.length}`);
console.log(`Total Modules Covered:    ${Object.keys(manifest.modules).length}`);
console.log(`Unmapped Permissions:     ${unmappedCount}`);
console.log("Saved: tests/artifacts/rbac-audit-manifest.json");
console.log("==========================================================");
