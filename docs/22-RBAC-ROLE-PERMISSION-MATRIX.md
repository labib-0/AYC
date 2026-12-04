> **Document:** `22-RBAC-ROLE-PERMISSION-MATRIX.md` | **Audience:** Both | **Scope:** `Authoritative 158-permission x 17-role matrix (Super Admin, Unassigned + 15 seeded roles from Permission::catalog() and RbacPermissionCatalogSeeder), transitive dependencies & legacy DB/matrix drift` | **Verified against:** Local (`development@fc20df26` / `main@0478e6e2`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-04`

# 22 — RBAC Role-Permission Matrix (`158` Permissions × `17` Roles)

Companion to [`08-AUTHENTICATION-AND-AUTHORIZATION.md`](08-AUTHENTICATION-AND-AUTHORIZATION.md). Every permission slug, description, module grouping, and dependency chain below is extracted directly from [`App\Models\Permission::catalog()`](../backend/app/Models/Permission.php) (`158` permissions across `19` modules), and role grants reflect transitive `requires` closure over [`RbacPermissionCatalogSeeder`](../backend/database/seeders/RbacPermissionCatalogSeeder.php) (`[CONFIRMED]`). Retired pre-warehouse snapshot [`archive/legacy-docs/RBAC_PERMISSION_MATRIX.md`](../archive/legacy-docs/RBAC_PERMISSION_MATRIX.md) (`159` rows) is retained outside `docs/` as a historical snapshot while [`tests/rbac-pending-admin-and-matrix.test.ts`](../tests/rbac-pending-admin-and-matrix.test.ts) verifies this document against the authoritative `158`-permission catalog.

---

## 1. Role Definitions & Authority Archetypes — `[CONFIRMED]`

| Abbr | Role Slug | Display Name | Seeded Direct / Effective | `is_system` | Authority Scope Summary |
|:---:|:---|:---|---:|:---:|:---|
| `Super` | `super_admin` | Super Administrator | Bypass (`158` / `158`) | User flag `is_super_admin` | Master architectural owner; unrestricted bypass (`AdminAuthorizationService`) except guarded impersonation rules. |
| `Unassign` | `unassigned` | Unassigned Baseline | `0` / `0` | N/A | Newly created or unassigned admin account; denied all privileged routes/controls (`HTTP 403`). |
| `PDE` | `product_draft_editor` | Product Draft Editor | `16` / `16` | `true` | Authors product catalog, variants, pricing, packages, and shipping profiles; cannot publish. |
| `PP` | `product_publisher` | Product Publisher | `22` / `22` | `true` | Full catalog management including publishing, archiving, deleting images, and reordering gallery. |
| `OM` | `order_manager` | Order Manager | `17` / `19` | `true` | Manages orders, status transitions, fulfillment, POS (`pos.*` incl. discounts), and invoicing (`document.generate` + `document.view` via transitive `requires`). |
| `PR` | `payment_reviewer` | Payment Reviewer | `6` / `6` | `true` | Reviews, verifies, and rejects offline payment receipts (`order.view`, `payment.*`). |
| `IM` | `inventory_manager` | Inventory Manager | `5` / `5` | `true` | Manages single-pool stock counts, adjustments (`inventory.adjust`), and adjustment history. |
| `MM` | `merchandising_manager` | Merchandising Manager | `21` / `21` | `true` | Controls homepage banners/featured grids, CMS pages (`page.*`), and coupon lifecycle. |
| `RQM` | `rfq_quotation_manager` | RFQ & Quotation Manager | `20` / `20` | `true` | Handles RFQ intake, messaging threads, commercial quotations, and offer sheet downloads. |
| `AV` | `analytics_viewer` | Analytics Viewer | `5` / `5` | `true` | Executive read-only visibility across sales, orders, gross profit, and COGS. |
| `SO` | `shipping_operator` | Shipping Operator | `11` / `11` | `true` | Creates shipments / Aramex consignments, manages order shipping quotes, and refreshes tracking. |
| `IV` | `inventory_viewer` | Inventory Viewer | `2` / `2` | `true` | Read-only stock balance visibility (`inventory.view`, `product.view`); zero mutation access. |
| `OV` | `order_viewer` | Order Viewer | `4` / `4` | `true` | Read-only order history, line items, and customer profile viewer. |
| `SV` | `sales_viewer` | Sales Revenue Viewer | `3` / `3` | `true` | Sales revenue & order metrics without access to profit margins or COGS (`analytics.cogs.view` denied). |
| `CS` | `coupon_sales` | Coupon Sales Manager | `6` / `6` | `false` | General coupon sales viewer (`coupon.view`, `order.view*`, `analytics.sales.view`, `analytics.orders.view`). See §4 regarding legacy matrix `coupon.sales.view` drift. |
| `SMC` | `sales_manager_coupon` | Sales Manager (Coupon) | `1` / `1` | `true` | Protected strict scoped role (`coupon.sales.view` only, exclusive `sync()`); row-scoped to bound coupons via `/efg27/coupon-sales`. |
| `PU` | `product_upload` | Product Upload | `1` / `1` | `false` | Editable seeded role (`is_system = false`) holding `product.view` only for catalog verification without inventory access (omitted from legacy 14-role matrix). |

## 2. Matrix Conventions — `[CONFIRMED]`

- **`ALLOW`**: Granted either directly by [`RbacPermissionCatalogSeeder`](../backend/database/seeders/RbacPermissionCatalogSeeder.php) or via transitive `requires` expansion in [`AdminAuthorizationService`](../backend/app/Services/Rbac/AdminAuthorizationService.php).
- **`SCOPED`**: Granted with mandatory row-level scoping (used on `coupon.sales.view` for `sales_manager_coupon`, restricting queries to bound coupons via `Order::scopeForCouponSalesAdmin`).
- **`-`**: Denied by default under Zero-Trust least privilege.

---

## 3. Complete `158` × `17` Module-by-Module Permission Matrix — `[CONFIRMED]`

### Catalog Module (41 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `product.view` | View product list and details in admin | — | **ALLOW** | - | ALLOW | ALLOW | - | - | ALLOW | ALLOW | - | - | - | ALLOW | - | - | - | - | ALLOW |
| `product.create` | Create new product records | `product.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.save_draft` | Save product in draft state | `product.view`, `product.create` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.edit` | Edit existing product details | `product.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.publish` | Publish a product to the storefront | `product.view`, `product.save_draft` | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.archive` | Archive (hide) a published product | `product.view` | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.delete` | Permanently delete a product | `product.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.restore` | Restore a soft-deleted product | `product.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.view` | View product image gallery | `product.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.upload` | Upload new product images | `product.view`, `product.image.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.replace` | Replace existing product image | `product.view`, `product.image.view` | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.delete` | Remove a product image | `product.view`, `product.image.view` | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.reorder` | Reorder product image gallery | `product.view`, `product.image.view` | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.variant.view` | View product size/color variants | `product.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.variant.manage` | Add, edit, delete product variants | `product.view`, `product.variant.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.pricing.view` | View wholesale/tier/buying prices | `product.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.pricing.manage` | Edit wholesale, tier and buying prices | `product.view`, `product.pricing.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.package.view` | View package/assortment configuration | `product.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.package.manage` | Edit package assortment allocations | `product.view`, `product.package.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.shipping_profile.view` | View product shipping package profiles | `product.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.shipping_profile.manage` | Edit product shipping package profiles | `product.view`, `product.shipping_profile.view` | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.view` | View category list and details | — | **ALLOW** | - | ALLOW | ALLOW | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `category.create` | Create new categories | `category.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.edit` | Edit category name, image, metadata | `category.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.delete` | Delete categories | `category.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.activate` | Activate a category on storefront | `category.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.deactivate` | Deactivate a category from storefront | `category.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.feature` | Mark a category as featured/hot sale | `category.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.reorder` | Change display order of categories | `category.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.view` | View brand list and details | — | **ALLOW** | - | ALLOW | ALLOW | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `brand.create` | Create new brands | `brand.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.edit` | Edit brand name, logo, metadata | `brand.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.delete` | Delete brands | `brand.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.activate` | Activate brand on storefront | `brand.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.deactivate` | Deactivate brand from storefront | `brand.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.feature` | Mark a brand as featured on homepage | `brand.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.reorder` | Change display order of brands | `brand.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `supplier.view` | View supplier directory, contact details, and procurement profiles | — | **ALLOW** | - | - | ALLOW | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - |
| `supplier.create` | Register new manufacturing suppliers and factory sources | `supplier.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `supplier.edit` | Edit supplier profiles, contact details, and notes | `supplier.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `supplier.delete` | Deactivate or delete suppliers | `supplier.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Merchandising Module (7 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `homepage.view` | View homepage configuration | — | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `homepage.banner.view` | View homepage promotional banner | `homepage.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `homepage.banner.edit` | Edit homepage banner content and styling | `homepage.view`, `homepage.banner.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `homepage.banner.publish` | Publish/activate homepage banner changes | `homepage.view`, `homepage.banner.view`, `homepage.banner.edit` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `homepage.brand.manage` | Set and reorder featured brands on homepage | `homepage.view`, `brand.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `homepage.category.manage` | Set and reorder hot sale categories | `homepage.view`, `category.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `homepage.product.manage` | Set and reorder featured products on homepage | `homepage.view`, `product.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |

### Storefront Module (6 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `page.view` | View list and details of CMS storefront pages | — | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `page.create` | Create new storefront CMS pages and drafts | `page.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `page.edit` | Edit page sections, styling, and metadata | `page.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `page.publish` | Publish, unpublish, or schedule CMS pages | `page.view`, `page.edit` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `page.delete` | Archive or soft-delete CMS pages | `page.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `page.footer.manage` | Control page visibility and order in the footer | `page.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |

### Orders Module (10 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `order.view` | View order list and order details | — | **ALLOW** | - | - | - | ALLOW | ALLOW | - | - | - | - | ALLOW | - | ALLOW | - | ALLOW | - | - |
| `order.view_customer` | View customer PII on orders | `order.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | ALLOW | - | ALLOW | - | - |
| `order.view_items` | View individual line items of orders | `order.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | ALLOW | - | ALLOW | - | - |
| `order.update_status` | Change general order status | `order.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `order.confirm` | Confirm a pending order | `order.view`, `order.update_status` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `order.cancel` | Cancel an order | `order.view`, `order.update_status` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `order.update_fulfillment` | Update fulfillment/shipping status | `order.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `order.mark_processing` | Set order to processing state | `order.view`, `order.update_status` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `order.mark_shipped` | Mark order as shipped | `order.view`, `order.update_fulfillment` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `order.mark_delivered` | Mark order as delivered | `order.view`, `order.update_fulfillment` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |

### POS Module (3 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `pos.view` | Access Point of Sale interface and view POS data | — | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `pos.create` | Create and confirm Point of Sale orders | `pos.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `pos.discount` | Apply manual discounts and price overrides on POS sales | `pos.view`, `pos.create` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |

### Payment Module (6 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `payment.view` | View payment records | — | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `payment.receipt.view` | View uploaded payment proof/receipt | `payment.view` | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `payment.receipt.download` | Download payment receipt file | `payment.view`, `payment.receipt.view` | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `payment.receipt.verify` | Mark payment receipt as verified | `payment.view`, `payment.receipt.view` | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `payment.receipt.reject` | Reject a payment receipt | `payment.view`, `payment.receipt.view` | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `payment.mark_confirmed` | Manually confirm a payment | `payment.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Inventory Module (3 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `inventory.view` | View inventory levels and summary | — | **ALLOW** | - | - | - | - | - | ALLOW | - | - | - | - | ALLOW | - | - | - | - | - |
| `inventory.adjust` | Add or remove stock with audit trail | `inventory.view` | **ALLOW** | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - |
| `inventory.audit` | View inventory adjustment history | `inventory.view` | **ALLOW** | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - |

### Shipping Module (8 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `order.shipping.view` | View shipping details for orders | `order.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `order.shipping.update` | Update shipping quote on orders | `order.view`, `order.shipping.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `shipment.view` | View shipment records | — | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `shipment.create` | Create a new shipment | `order.view`, `order.shipping.view`, `shipment.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `shipment.label.view` | View/download shipping labels | `shipment.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `tracking.view` | View shipment tracking status | `shipment.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `tracking.refresh` | Trigger a live tracking refresh | `shipment.view`, `tracking.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `shipping.rate.manage` | Configure per-kg shipping rate and weight-based shipping settings | `settings.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Integrations Module (5 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `aramex.settings.view` | View Aramex API credentials and config | — | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `aramex.settings.edit` | Edit Aramex API credentials and config | `aramex.settings.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `aramex.connection.test` | Send test ping to Aramex API | `aramex.settings.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `aramex.shipment.create` | Create shipment via Aramex API | `shipment.create`, `aramex.settings.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `aramex.tracking.view` | Retrieve tracking from Aramex API | `tracking.view`, `aramex.settings.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |

### RFQ Module (7 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `rfq.view` | View RFQ list and details | — | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `rfq.assign` | Assign RFQ to admin staff | `rfq.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `rfq.update_status` | Change RFQ workflow state | `rfq.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `rfq.message.view` | Read internal RFQ messages | `rfq.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `rfq.message.send` | Send message in RFQ thread | `rfq.view`, `rfq.message.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `rfq.accept` | Accept an RFQ and proceed to quotation | `rfq.view`, `rfq.update_status` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `rfq.reject` | Reject an RFQ | `rfq.view`, `rfq.update_status` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |

### Quotations Module (9 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `quotation.view` | View commercial quotation list and details | — | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `quotation.create` | Create formal commercial quotation | `quotation.view`, `rfq.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `quotation.edit` | Edit quotation line items and pricing | `quotation.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `quotation.revise` | Issue revised version of a quotation | `quotation.view`, `quotation.edit` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `quotation.send` | Send quotation to customer | `quotation.view`, `quotation.create` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `quotation.accept` | Mark quotation as accepted | `quotation.view`, `quotation.update_status` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `quotation.reject` | Mark quotation as rejected | `quotation.view`, `quotation.update_status` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `quotation.update_status` | Change quotation workflow status | `quotation.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `quotation.convert_to_order` | Convert accepted quotation to order | `quotation.view`, `order.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Documents Module (9 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `document.view` | View generated commercial documents | — | **ALLOW** | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `document.generate` | Generate commercial documents | `document.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `document.download` | Download generated documents | `document.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `document.invoice.generate` | Generate and download sales invoice document | `document.view`, `document.generate`, `order.view` | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `document.proforma.generate` | Generate proforma invoice document | `document.view`, `document.generate`, `order.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `document.commercial_invoice.generate` | Generate commercial invoice document | `document.view`, `document.generate`, `order.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `document.delivery_challan.generate` | Generate delivery challan document | `document.view`, `document.generate`, `order.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `document.offer_sheet.generate` | Generate offer sheet document | `document.view`, `document.generate`, `quotation.view` | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `documents.manage` | Configure Exporter info, Beneficiary Banking, and Tax settings for commercial documents | `document.view`, `settings.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Customers Module (5 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `customer.view` | View customer account list and profiles | — | **ALLOW** | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - | - |
| `customer.view_orders` | View a customer's order history | `customer.view`, `order.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `customer.view_spending` | View customer spending analytics | `customer.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `customer.edit` | Edit customer profile details | `customer.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `customer.delete` | Delete customer accounts | `customer.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Marketing Module (9 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `coupon.view` | View coupon list and details | — | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | ALLOW | - | - |
| `coupon.sales.view` | View exclusive coupon sales, orders, and commissions for assigned coupons | — | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | **SCOPED** | - |
| `coupon.create` | Create new discount coupons | `coupon.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `coupon.edit` | Edit existing coupon configuration | `coupon.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `coupon.delete` | Delete coupons | `coupon.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `coupon.activate` | Activate a coupon code | `coupon.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `coupon.deactivate` | Deactivate a coupon code | `coupon.view` | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `marketing.view` | View marketing overview and SEO configurations | — | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `marketing.manage` | Manage global SEO settings and marketing controls | `marketing.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Analytics Module (5 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `analytics.dashboard.view` | View dashboard summary metrics | — | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - |
| `analytics.sales.view` | View sales revenue data | — | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | ALLOW | ALLOW | - | - |
| `analytics.orders.view` | View order volume analytics | — | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | ALLOW | ALLOW | - | - |
| `analytics.profit.view` | View profit and margin analytics | — | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `analytics.cogs.view` | View cost-of-goods analytics | — | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |

### Audit Module (2 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `audit.view` | View system activity audit trail | — | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `audit.view_sensitive` | View sensitive audit entries (IP, PII) | `audit.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Settings Module (5 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `settings.view` | View application settings | — | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `settings.edit` | Edit application settings | `settings.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `integration.view` | View configured external integrations | `settings.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `integration.manage` | Edit external integration configuration | `settings.view`, `integration.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `integration.test` | Test external integration connectivity | `settings.view`, `integration.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### AdminManagement Module (10 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `admin.view` | View list of admin accounts | — | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.create` | Create new admin accounts | `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.edit` | Edit admin account details | `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.activate` | Activate suspended admin account | `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.deactivate` | Deactivate admin account | `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.delete` | Permanently delete admin account | `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.reset_password` | Reset administrator password | `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.assign_role` | Assign RBAC roles to administrators | `admin.view`, `role.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.remove_role` | Remove RBAC roles from administrators | `admin.view`, `role.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.impersonate` | Impersonate an active administrator account (Super Admin only) | `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### RBAC Module (8 permissions)

| Permission Slug | Description (Code Catalog) | Dependencies (`requires`) | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC | PU |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `role.view` | View RBAC role list and assignments | — | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.create` | Create new RBAC roles | `role.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.edit` | Edit RBAC role name and description | `role.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.delete` | Delete non-system RBAC roles | `role.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.assign` | Assign roles to administrators | `role.view`, `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.unassign` | Remove roles from administrators | `role.view`, `admin.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `permission.view` | View permission catalog | `role.view` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `permission.manage` | Assign/remove permissions from roles. Super Admin only by default. | `permission.view`, `role.view`, `role.edit` | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

---

## 4. Matrix vs. Live DB & Seeder Drift Log — `[CONFLICTING]` / `[CONFIRMED]`

| Item | Code (`Permission::catalog()` / Seeder) | Retired Legacy Matrix (`159` rows) | Live Production DB (`ayaan_production`) | Resolution / Notes |
|:---|:---|:---|:---|:---|
| **Catalog Count & Dropped Warehouse Slugs** | **`158` slugs** across `19` modules (`Inventory`: `3` — `inventory.view`, `inventory.adjust`, `inventory.audit`; `Shipping`: `8` — including `shipping.rate.manage`). | Lists **`159` rows**, including dropped `inventory.view_warehouse` (`ALLOW` on `IM`, `IV`) & `inventory.transfer` (`-` on all seeded roles), and omits `shipping.rate.manage`. | **`159` rows** still present pre-deploy (`Inventory: 5` due to column/pivot bug in `2026_11_24_160000`; `shipping.rate.manage` added in `2026_11_25_000001`). | Reconciled [`tests/rbac-pending-admin-and-matrix.test.ts`](../tests/rbac-pending-admin-and-matrix.test.ts) & `rbac-feature-inventory.json` to `158` canonical slugs; prune the 2 legacy DB rows cleanly. |
| **`coupon_sales` (`CS`) on `coupon.sales.view`** | Seeder assigns `6` permissions (`coupon.view`, `order.view`, `order.view_customer`, `order.view_items`, `analytics.sales.view`, `analytics.orders.view`); does **not** include `coupon.sales.view`. | Marks `CS` column as `SCOPED` on `coupon.sales.view`. | Reflects seeder grants (`coupon.sales.view` omitted unless manually attached). | Treated as legacy matrix documentation drift; `sales_manager_coupon` (`SMC`) is the protected `coupon.sales.view` role. |
| **Missing Seeded Role (`product_upload`)** | Seeder defines `15th` seeded role `product_upload` (`Product Upload`, `is_system=false`, `[product.view]`). | Omitted (`14` seeded columns + `Super` + `Unassign` = `16`). | Present in `roles` (`15` seeded roles active). | Added as `PU` column above (`17` total matrix columns). |
| **Description Wording Diffs (`2` slugs)** | `admin.impersonate`: `"Impersonate an active administrator account (Super Admin only)"`; `customer.view_orders`: `"View a customer's order history"`. | `admin.impersonate`: `"Super Admin session impersonation of administrator"`; `customer.view_orders`: truncated `"View a customer"`. | Synced from `Permission::catalog()` on seed. | Table above uses exact `Permission::catalog()` strings. |
| **`order_manager` Transitive Expansion** | Direct grants (`17`) include `document.invoice.generate`, which expands via `requires` to include `document.generate` & `document.view` (`19` effective). | Matches (`19` `ALLOW` cells). | `AdminAuthorizationService` resolves `19` effective slugs. | Exact parity between expanded code and effective runtime checks. |

---

## Unverified items and open questions

1. **[UNVERIFIED: Production `role_permissions` links to the `2` unpruned warehouse permissions]:** Whether any non-standard manually edited roles in `ayaan_production` reference `inventory.view_warehouse` or `inventory.transfer` row IDs beyond total `role_permissions` count (`150`) was not queried row-by-row.
