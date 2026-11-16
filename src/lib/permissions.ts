/**
 * Centralized RBAC Permission Constants and Helpers for Ayaan Clothing Admin Portal.
 * Complete canonical synchronization with Permission::catalog() (158 permissions across 19 modules).
 */

export const ADMIN_PERMISSIONS = {
  // ── Catalog (41) ──────────────────────────────────────────
  PRODUCT_VIEW: "product.view",
  PRODUCT_CREATE: "product.create",
  PRODUCT_SAVE_DRAFT: "product.save_draft",
  PRODUCT_EDIT: "product.edit",
  PRODUCT_PUBLISH: "product.publish",
  PRODUCT_ARCHIVE: "product.archive",
  PRODUCT_DELETE: "product.delete",
  PRODUCT_RESTORE: "product.restore",
  PRODUCT_IMAGE_VIEW: "product.image.view",
  PRODUCT_IMAGE_UPLOAD: "product.image.upload",
  PRODUCT_IMAGE_REPLACE: "product.image.replace",
  PRODUCT_IMAGE_DELETE: "product.image.delete",
  PRODUCT_IMAGE_REORDER: "product.image.reorder",
  PRODUCT_VARIANT_VIEW: "product.variant.view",
  PRODUCT_VARIANT_MANAGE: "product.variant.manage",
  PRODUCT_PRICING_VIEW: "product.pricing.view",
  PRODUCT_PRICING_MANAGE: "product.pricing.manage",
  PRODUCT_PACKAGE_VIEW: "product.package.view",
  PRODUCT_PACKAGE_MANAGE: "product.package.manage",
  PRODUCT_SHIPPING_PROFILE_VIEW: "product.shipping_profile.view",
  PRODUCT_SHIPPING_PROFILE_MANAGE: "product.shipping_profile.manage",
  CATEGORY_VIEW: "category.view",
  CATEGORY_CREATE: "category.create",
  CATEGORY_EDIT: "category.edit",
  CATEGORY_DELETE: "category.delete",
  CATEGORY_ACTIVATE: "category.activate",
  CATEGORY_DEACTIVATE: "category.deactivate",
  CATEGORY_FEATURE: "category.feature",
  CATEGORY_REORDER: "category.reorder",
  BRAND_VIEW: "brand.view",
  BRAND_CREATE: "brand.create",
  BRAND_EDIT: "brand.edit",
  BRAND_DELETE: "brand.delete",
  BRAND_ACTIVATE: "brand.activate",
  BRAND_DEACTIVATE: "brand.deactivate",
  BRAND_FEATURE: "brand.feature",
  BRAND_REORDER: "brand.reorder",
  SUPPLIER_VIEW: "supplier.view",
  SUPPLIER_CREATE: "supplier.create",
  SUPPLIER_EDIT: "supplier.edit",
  SUPPLIER_DELETE: "supplier.delete",

  // ── Merchandising (7) ──────────────────────────────────────────
  HOMEPAGE_VIEW: "homepage.view",
  HOMEPAGE_BANNER_VIEW: "homepage.banner.view",
  HOMEPAGE_BANNER_EDIT: "homepage.banner.edit",
  HOMEPAGE_BANNER_PUBLISH: "homepage.banner.publish",
  HOMEPAGE_BRAND_MANAGE: "homepage.brand.manage",
  HOMEPAGE_CATEGORY_MANAGE: "homepage.category.manage",
  HOMEPAGE_PRODUCT_MANAGE: "homepage.product.manage",

  // ── Storefront (6) ──────────────────────────────────────────
  PAGE_VIEW: "page.view",
  PAGE_CREATE: "page.create",
  PAGE_EDIT: "page.edit",
  PAGE_PUBLISH: "page.publish",
  PAGE_DELETE: "page.delete",
  PAGE_FOOTER_MANAGE: "page.footer.manage",

  // ── Orders (10) ──────────────────────────────────────────
  ORDER_VIEW: "order.view",
  ORDER_VIEW_CUSTOMER: "order.view_customer",
  ORDER_VIEW_ITEMS: "order.view_items",
  ORDER_UPDATE_STATUS: "order.update_status",
  ORDER_CONFIRM: "order.confirm",
  ORDER_CANCEL: "order.cancel",
  ORDER_UPDATE_FULFILLMENT: "order.update_fulfillment",
  ORDER_MARK_PROCESSING: "order.mark_processing",
  ORDER_MARK_SHIPPED: "order.mark_shipped",
  ORDER_MARK_DELIVERED: "order.mark_delivered",

  // ── POS (3) ──────────────────────────────────────────
  POS_VIEW: "pos.view",
  POS_CREATE: "pos.create",
  POS_DISCOUNT: "pos.discount",

  // ── Payment (6) ──────────────────────────────────────────
  PAYMENT_VIEW: "payment.view",
  PAYMENT_RECEIPT_VIEW: "payment.receipt.view",
  PAYMENT_RECEIPT_DOWNLOAD: "payment.receipt.download",
  PAYMENT_RECEIPT_VERIFY: "payment.receipt.verify",
  PAYMENT_RECEIPT_REJECT: "payment.receipt.reject",
  PAYMENT_MARK_CONFIRMED: "payment.mark_confirmed",

  // ── Inventory (5) ──────────────────────────────────────────
  INVENTORY_VIEW: "inventory.view",
  INVENTORY_VIEW_WAREHOUSE: "inventory.view_warehouse",
  INVENTORY_ADJUST: "inventory.adjust",
  INVENTORY_AUDIT: "inventory.audit",
  INVENTORY_TRANSFER: "inventory.transfer",

  // ── Shipping (7) ──────────────────────────────────────────
  ORDER_SHIPPING_VIEW: "order.shipping.view",
  ORDER_SHIPPING_UPDATE: "order.shipping.update",
  SHIPMENT_VIEW: "shipment.view",
  SHIPMENT_CREATE: "shipment.create",
  SHIPMENT_LABEL_VIEW: "shipment.label.view",
  TRACKING_VIEW: "tracking.view",
  TRACKING_REFRESH: "tracking.refresh",

  // ── Integrations (5) ──────────────────────────────────────────
  ARAMEX_SETTINGS_VIEW: "aramex.settings.view",
  ARAMEX_SETTINGS_EDIT: "aramex.settings.edit",
  ARAMEX_CONNECTION_TEST: "aramex.connection.test",
  ARAMEX_SHIPMENT_CREATE: "aramex.shipment.create",
  ARAMEX_TRACKING_VIEW: "aramex.tracking.view",

  // ── RFQ (7) ──────────────────────────────────────────
  RFQ_VIEW: "rfq.view",
  RFQ_ASSIGN: "rfq.assign",
  RFQ_UPDATE_STATUS: "rfq.update_status",
  RFQ_MESSAGE_VIEW: "rfq.message.view",
  RFQ_MESSAGE_SEND: "rfq.message.send",
  RFQ_ACCEPT: "rfq.accept",
  RFQ_REJECT: "rfq.reject",

  // ── Quotations (9) ──────────────────────────────────────────
  QUOTATION_VIEW: "quotation.view",
  QUOTATION_CREATE: "quotation.create",
  QUOTATION_EDIT: "quotation.edit",
  QUOTATION_REVISE: "quotation.revise",
  QUOTATION_SEND: "quotation.send",
  QUOTATION_ACCEPT: "quotation.accept",
  QUOTATION_REJECT: "quotation.reject",
  QUOTATION_UPDATE_STATUS: "quotation.update_status",
  QUOTATION_CONVERT_TO_ORDER: "quotation.convert_to_order",

  // ── Documents (9) ──────────────────────────────────────────
  DOCUMENT_VIEW: "document.view",
  DOCUMENT_GENERATE: "document.generate",
  DOCUMENT_DOWNLOAD: "document.download",
  DOCUMENT_INVOICE_GENERATE: "document.invoice.generate",
  DOCUMENT_PROFORMA_GENERATE: "document.proforma.generate",
  DOCUMENT_COMMERCIAL_INVOICE_GENERATE: "document.commercial_invoice.generate",
  DOCUMENT_DELIVERY_CHALLAN_GENERATE: "document.delivery_challan.generate",
  DOCUMENT_OFFER_SHEET_GENERATE: "document.offer_sheet.generate",
  DOCUMENTS_MANAGE: "documents.manage",
  DOCUMENT_MANAGE: "documents.manage",

  // ── Customers (5) ──────────────────────────────────────────
  CUSTOMER_VIEW: "customer.view",
  CUSTOMER_VIEW_ORDERS: "customer.view_orders",
  CUSTOMER_VIEW_SPENDING: "customer.view_spending",
  CUSTOMER_EDIT: "customer.edit",
  CUSTOMER_DELETE: "customer.delete",

  // ── Marketing (9) ──────────────────────────────────────────
  COUPON_VIEW: "coupon.view",
  COUPON_SALES_VIEW: "coupon.sales.view",
  COUPON_CREATE: "coupon.create",
  COUPON_EDIT: "coupon.edit",
  COUPON_DELETE: "coupon.delete",
  COUPON_ACTIVATE: "coupon.activate",
  COUPON_DEACTIVATE: "coupon.deactivate",
  MARKETING_VIEW: "marketing.view",
  MARKETING_MANAGE: "marketing.manage",

  // ── Analytics (5) ──────────────────────────────────────────
  ANALYTICS_DASHBOARD_VIEW: "analytics.dashboard.view",
  ANALYTICS_SALES_VIEW: "analytics.sales.view",
  ANALYTICS_ORDERS_VIEW: "analytics.orders.view",
  ANALYTICS_PROFIT_VIEW: "analytics.profit.view",
  ANALYTICS_COGS_VIEW: "analytics.cogs.view",

  // ── Audit (2) ──────────────────────────────────────────
  AUDIT_VIEW: "audit.view",
  AUDIT_VIEW_SENSITIVE: "audit.view_sensitive",

  // ── Settings (5) ──────────────────────────────────────────
  SETTINGS_VIEW: "settings.view",
  SETTINGS_EDIT: "settings.edit",
  INTEGRATION_VIEW: "integration.view",
  INTEGRATION_MANAGE: "integration.manage",
  INTEGRATION_TEST: "integration.test",

  // ── AdminManagement (10) ──────────────────────────────────────────
  ADMIN_VIEW: "admin.view",
  ADMIN_CREATE: "admin.create",
  ADMIN_EDIT: "admin.edit",
  ADMIN_ACTIVATE: "admin.activate",
  ADMIN_DEACTIVATE: "admin.deactivate",
  ADMIN_DELETE: "admin.delete",
  ADMIN_RESET_PASSWORD: "admin.reset_password",
  ADMIN_ASSIGN_ROLE: "admin.assign_role",
  ADMIN_REMOVE_ROLE: "admin.remove_role",
  ADMIN_IMPERSONATE: "admin.impersonate",

  // ── RBAC (8) ──────────────────────────────────────────
  ROLE_VIEW: "role.view",
  ROLE_CREATE: "role.create",
  ROLE_EDIT: "role.edit",
  ROLE_DELETE: "role.delete",
  ROLE_ASSIGN: "role.assign",
  ROLE_UNASSIGN: "role.unassign",
  PERMISSION_VIEW: "permission.view",
  PERMISSION_MANAGE: "permission.manage",

} as const;

export type AdminPermissionSlug = (typeof ADMIN_PERMISSIONS)[keyof typeof ADMIN_PERMISSIONS] | string;
