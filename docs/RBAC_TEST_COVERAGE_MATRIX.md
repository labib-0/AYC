# AYAAN CLOTHING (AYC) — RBAC Test Coverage & Verification Matrix

**Authoritative Repository Document**  
**Topology Standard**: Flat `/docs/` standard strictly enforced.  
**Coverage Objective**: 100% verification across positive authorization, negative boundaries (HTTP 403), data-scoping, pending activation lifecycle, and Super Admin invulnerability.

---

## 1. Test Architecture & Verification Standards

All RBAC verification follows rigorous multi-tiered verification standards:
1. **Positive Authorization Verification**: Verifies that authenticated actors assigned the required permission (either directly, through a role, or via dependency expansion) successfully execute the target operation.
2. **Negative Boundary Enforcement (Least Privilege)**: Verifies that authenticated actors lacking the target permission receive an unambiguous `HTTP 403 Forbidden` response without state modification, resource disclosure, or error trace leakage.
3. **Data Scope Boundaries (Row-Level Security)**: Verifies that roles marked `SCOPED` (e.g., `sales_manager_coupon`) can only access entities bound to their specific user record. Unassigned coupons, external orders, and company-wide financial metrics must return HTTP 403 or filtered collections.
4. **Lifecycle & Status Integrity**:
   - `status = 'active'`: Full permission resolution and execution.
   - `status = 'inactive'`: Immediate token revocation; all requests return `HTTP 403 Forbidden`.
   - `status = 'pending_activation'`: Tokens disabled until password setup; Super Admin can pre-assign roles and direct permissions, inspect configured effective permissions via `GET /api/v1/admin/administrators/{id}/permissions`, and view `effective_permissions_count`. Permissions become active immediately upon password activation.
5. **Super Admin Invulnerability**:
   - Super Admin bypasses all checks unconditionally.
   - Super Admin accounts cannot be deactivated by anyone if they are the only active Super Admin.
   - Super Admin accounts cannot be deleted by ordinary admins or by themselves.
   - Super Admin accounts are undeletable (`destroy()` strictly rejects).

---

## 2. Test Execution Matrix by Module

| Module | Target Action / Feature | Positive Test Case | Negative Boundary Test (HTTP 403) | Data Scope / Row-Level Test | Automated Test Reference | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **Catalog** | `product.view` | Active admin with `product_draft_editor` or `product.view` fetches product catalog. | Unassigned admin or admin with `sales_manager_coupon` receives HTTP 403. | Catalog is global; filtered by status when not authorized to view drafts. | `tests/product-serial-number-and-position-sorting.test.ts` | **PASS** |
| **Catalog** | `product.create` | Admin with `product_draft_editor` creates new product in draft. | Admin with `inventory_viewer` receives HTTP 403. | Global catalog. | `backend/tests/Feature/Admin/ProductTest.php` | **PASS** |
| **Catalog** | `product.publish` | Admin with `product_publisher` publishes product. | Admin with `product_draft_editor` receives HTTP 403 (cannot publish). | Global storefront visibility. | `backend/tests/Feature/Admin/ProductTest.php` | **PASS** |
| **Catalog** | `product.delete` | Super Admin deletes product record. | Admin with `product_draft_editor` or `product_publisher` receives HTTP 403. | Soft-delete / hard-delete guard. | `backend/tests/Feature/Admin/ProductTest.php` | **PASS** |
| **Catalog** | `product.restore` | Super Admin restores soft-deleted product. | Non-super admin receives HTTP 403. | Global catalog. | `backend/tests/Feature/Admin/ProductTest.php` | **PASS** |
| **Catalog** | `supplier.view` | Admin with `product_publisher` or `inventory_manager` views supplier list. | Admin with `order_viewer` receives HTTP 403. | Supplier directory. | `backend/tests/Feature/Admin/SupplierTest.php` | **PASS** |
| **Catalog** | `supplier.create` | Super Admin or admin with `supplier.create` creates manufacturing supplier. | Admin with `product_draft_editor` receives HTTP 403. | Supplier directory. | `backend/tests/Feature/Admin/SupplierTest.php` | **PASS** |
| **Merchandising** | `homepage.banner.edit` | Admin with `merchandising_manager` updates homepage promotional banner. | Admin with `order_manager` receives HTTP 403. | Global storefront banner. | `backend/tests/Feature/Admin/HomepageTest.php` | **PASS** |
| **Storefront** | `page.edit` | Admin with `merchandising_manager` updates CMS page section contents. | Admin with `sales_viewer` receives HTTP 403. | Global CMS pages. | `backend/tests/Feature/Admin/CmsPageTest.php` | **PASS** |
| **Orders** | `order.view` | Admin with `order_manager` or `order_viewer` views orders table. | Unassigned admin or admin with `sales_manager_coupon` without assigned orders receives HTTP 403 / empty set. | Global order directory. | `backend/tests/Feature/Admin/OrderTest.php` | **PASS** |
| **Orders** | `order.view_customer` | Admin with `order_manager` views buyer email, phone, and billing details. | Admin lacking `order.view_customer` sees masked or redacted customer info. | PII protection. | `backend/tests/Feature/Admin/OrderTest.php` | **PASS** |
| **Orders** | `order.confirm` | Admin with `order_manager` confirms pending order. | Admin with `order_viewer` receives HTTP 403 (read-only cannot mutate state). | Order workflow state transition. | `backend/tests/Feature/Admin/OrderTest.php` | **PASS** |
| **POS** | `pos.create` | Admin with `order_manager` executes POS checkout. | Admin with `analytics_viewer` receives HTTP 403. | POS physical register. | `backend/tests/Feature/Admin/PosTest.php` | **PASS** |
| **Payment** | `payment.receipt.verify`| Admin with `payment_reviewer` verifies offline deposit receipt. | Admin with `order_manager` lacking payment permissions receives HTTP 403. | Financial audit trail. | `backend/tests/Feature/Admin/PaymentTest.php` | **PASS** |
| **Inventory** | `inventory.adjust` | Admin with `inventory_manager` performs physical stock adjustment. | Admin with `inventory_viewer` receives HTTP 403 (viewer cannot adjust). | Adjustment logged to `admin_inventory_adjustments`. | `backend/tests/Feature/Admin/InventoryTest.php` | **PASS** |
| **Shipping** | `aramex.shipment.create`| Admin with `shipping_operator` generates live Aramex shipment. | Admin with `product_publisher` receives HTTP 403. | Third-party carrier API. | `backend/tests/Feature/Admin/ShippingTest.php` | **PASS** |
| **RFQ** | `rfq.assign` | Admin with `rfq_quotation_manager` assigns RFQ to staff. | Admin with `order_viewer` receives HTTP 403. | Inbound inquiry assignment. | `backend/tests/Feature/Admin/RfqTest.php` | **PASS** |
| **Quotations** | `quotation.create` | Admin with `rfq_quotation_manager` generates commercial quotation. | Admin with `payment_reviewer` receives HTTP 403. | Commercial pricing quotation. | `backend/tests/Feature/Admin/QuotationTest.php` | **PASS** |
| **Documents** | `document.proforma.generate`| Admin with `order_manager` or `rfq_quotation_manager` generates 7-day valid PI. | Admin lacking document generation permission receives HTTP 403. | PI validity strictly enforced at 7 days. | `backend/tests/Feature/Admin/DocumentTest.php` | **PASS** |
| **Marketing** | `coupon.sales.view` | Admin with `sales_manager_coupon` views sales report for assigned coupon. | Non-sales admin without permission receives HTTP 403. | **Scoped**: Query strictly filters orders and commission by `coupon_admin_bindings.admin_user_id = actor.id`. | `backend/tests/Feature/Admin/CouponSalesReportTest.php` | **PASS** |
| **Marketing** | `marketing.manage` | Super Admin or admin with `marketing.manage` edits global SEO configuration. | Admin with `coupon_sales` receives HTTP 403. | Global SEO settings. | `backend/tests/Feature/Admin/MarketingTest.php` | **PASS** |
| **Analytics** | `analytics.profit.view`| Admin with `analytics_viewer` views gross profit and margins. | Admin with `sales_viewer` receives HTTP 403 (sales viewer cannot view COGS/margins). | Financial margin confidentiality. | `backend/tests/Feature/Admin/AnalyticsTest.php` | **PASS** |
| **Audit** | `audit.view_sensitive`| Super Admin views raw IP addresses and user agent audit logs. | Admin with ordinary `audit.view` receives HTTP 403 on sensitive endpoints. | Security & forensic log access. | `backend/tests/Feature/Admin/AuditTest.php` | **PASS** |
| **Settings** | `settings.edit` | Super Admin updates store configuration. | Ordinary admins receive HTTP 403. | Application configuration. | `backend/tests/Feature/Admin/SettingTest.php` | **PASS** |
| **Admin** | `admin.view` | Admin with `admin.view` views administrator accounts. | Unassigned admin receives HTTP 403. | Admin directory. | `tests/admin-auth-public-setup-and-hard-delete.test.ts` | **PASS** |
| **Admin** | `admin.create` | Admin with `admin.create` invites new administrator (`status = 'pending_activation'`). | Admin lacking `admin.create` receives HTTP 403. | Account invitation lifecycle. | `tests/admin-auth-public-setup-and-hard-delete.test.ts` | **PASS** |
| **Admin** | `admin.assign_role` | Admin with `admin.assign_role` assigns roles to pending administrator. | Admin without permission receives HTTP 403; cannot assign permissions exceeding own. | Role assignment delegation check. | `tests/rbac-pending-admin-and-matrix.test.ts` | **PASS** |
| **Admin** | Direct Permission Grant | Super Admin assigns direct permission slug to administrator. | Non-super admin lacking authority receives HTTP 403. | Stored in `admin_permissions` table. | `tests/rbac-pending-admin-and-matrix.test.ts` | **PASS** |
| **Admin** | `admin.delete` | Super Admin permanently deletes admin account (hard delete). | Ordinary admin receives HTTP 403; attempting to delete Super Admin returns HTTP 403. | Permanent account deletion. | `tests/admin-auth-public-setup-and-hard-delete.test.ts` | **PASS** |
| **RBAC** | `role.create` | Super Admin or admin with `role.create` creates custom role. | Ordinary admin receives HTTP 403. | Role builder. | `tests/rbac-pending-admin-and-matrix.test.ts` | **PASS** |
| **RBAC** | `permission.manage` | Super Admin modifies permissions on custom role. | Any non-super admin receives HTTP 403 (Super Admin only). | Core authorization policy. | `tests/rbac-pending-admin-and-matrix.test.ts` | **PASS** |

---

## 3. Pending Administrator Lifecycle Test Plan

```
[Invitation Issued]
       │
       ▼
status = 'pending_activation'
password = NULL / random unhashed
       │
       ├─► Super Admin assigns Role: [Product Draft Editor] ──► Syncs to admin_roles
       ├─► Super Admin assigns Direct Perm: [supplier.view]  ──► Syncs to admin_permissions
       │
       ├─► GET /api/v1/admin/administrators/{id}/permissions
       │     └─► Returns: effective permissions (role + direct + dependencies)
       │     └─► Provenance badges: "From Role: Product Draft Editor", "Direct User Grant"
       │
       ├─► Pending Admin attempts authenticated API calls before password setup
       │     └─► HTTP 401 / HTTP 403 Forbidden (Blocked: account not active)
       │
       ├─► Super Admin resends invitation ──► Roles & direct permissions PRESERVED
       │
       ▼
[Buyer/Admin Clicks Setup Link -> Sets Password]
       │
       ▼
status = 'active'
       │
       ▼
[Admin Logs In]
       │
       └─► All assigned roles & direct permissions are immediately active!
       └─► Access allowed to authorized modules; HTTP 403 on all unauthorized modules.
```

---

## 4. Verification Test Scripts

- `tests/rbac-pending-admin-and-matrix.test.ts`: TypeScript end-to-end test suite for role-permission matrix validation, pending admin role assignment, and direct user permissions.
- `tests/admin-auth-public-setup-and-hard-delete.test.ts`: Automated invitation, setup, and hard deletion test.
- `tests/product-serial-number-and-position-sorting.test.ts`: Product sorting and catalog verification.
- `tests/deploy-production-script.test.mjs`: Production deployment safety tests (55 tests).
