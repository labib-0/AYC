# AYAAN CLOTHING (AYC) — Customers & Administration Architecture

**Document Purpose**: Detailed technical specification for customer self-service portals, administrative management suite (`/ayc`), manual catalog sorting workflows, role-based access control (RBAC), and showroom Point-of-Sale (POS) operations.
**Audience**: Operations Managers, Admin Developers, System Administrators, Security Engineers, and Merchandisers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Customer Self-Service Portal (`/dashboard`)

The customer portal provides international wholesale buyers with self-service tools for managing orders, shipments, commercial documents, and custom RFQs:

```mermaid
graph TD
    DashboardRoot["Customer Dashboard (/dashboard)"]

    DashboardRoot --> OrdersTab["Orders Management (/dashboard/orders)<br/>Order progression, status timeline, wire receipt upload"]
    DashboardRoot --> TrackingTab["Carrier Tracking (/dashboard/orders/[id])<br/>Air/sea freight milestones and tracking details"]
    DashboardRoot --> DocumentsTab["Document Center (/dashboard/documents)<br/>Consolidated Offer Sheets & Proforma Invoices"]
    DashboardRoot --> QuotesTab["RFQ Hub (/dashboard/rfq)<br/>Submitted tech-packs, supplier quotations, quote acceptance"]
    DashboardRoot --> SettingsTab["Account Settings (/dashboard/settings)<br/>Company profile, delivery addresses, password update"]
```

### Key Customer Capabilities:
* **Order Tracking**: Real-time status badges (`pending_payment`, `payment_uploaded`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`).
* **Instant Document Downloads**: Single-click downloads of official Proforma Invoices (PI) and merged multi-product Offer Sheets directly from order cards.
* **Wire Proof Upload**: Scanned payment receipt upload modal (JPG, JPEG, PNG, WebP up to 10 MB). Validated and stored securely in persistent shared storage.
* **Mandatory Email Verification Gate**: Unverified customers attempting to checkout receive an explicit verification challenge dialog. Orders cannot be created until email verification is confirmed.

---

## 2. Administrative Portal Architecture (`/ayc`)

The admin suite is hosted under the unified `/ayc` path namespace and served via a dedicated Node.js gateway process ([`scripts/admin-proxy.js`](file:///Users/labibhasan/Documents/AYC/scripts/admin-proxy.js) on port 3001, PM2 process `ayaan-admin`).

### Gateway Request Routing:
1. Nginx proxies requests matching `/ayc` to `http://127.0.0.1:3001` (`ayaan-admin`).
2. `admin-proxy.js` injects `X-Admin-App: true` and `X-Is-Admin-Host: 1` headers and proxies internally to Next.js on port 3000 (`ayaan-customer`).
3. Next.js App Router evaluates these headers and renders the administrative component tree under `src/app/ayc/*`.
4. Administrative API calls (`/ayc/api/*`) are rewritten by Nginx directly to `/api/*` and dispatched to the PHP 8.4-FPM socket.

```mermaid
sequenceDiagram
    participant Browser as Admin Browser
    participant Nginx as Nginx (Port 443)
    participant Gateway as admin-proxy.js (Port 3001)
    participant NextJS as ayaan-customer (Port 3000)
    participant PHP as PHP 8.4-FPM (/run/php/php8.4-fpm.sock)

    Browser->>Nginx: GET /ayc/products
    Nginx->>Gateway: Proxy to localhost:3001
    Gateway->>NextJS: Proxy to localhost:3000 + Inject X-Admin-App: true
    NextJS-->>Gateway: Rendered Admin HTML
    Gateway-->>Nginx: Response Stream
    Nginx-->>Browser: HTTP 200 OK

    Browser->>Nginx: PUT /ayc/api/v1/products/reorder
    Nginx->>PHP: Rewrite to /api/v1/products/reorder via FastCGI
    PHP-->>Nginx: JSON { success: true }
    Nginx-->>Browser: HTTP 200 OK
```

---

## 3. Product Catalog Management, Position Sorting & Serial Numbers

The Products management interface ([`src/app/ayc/products/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/ayc/products/page.tsx)) gives factory merchandisers complete manual control over product ordering:

### A. The Serial Number Column
In [`ProductTable.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductTable.tsx), the table header and rows render an explicit **Serial No.** column:
```text
Table Column Layout:
Drag Handle | Checkbox | Serial No. | Image | ID | Product | Brand | Categories | Price | Stock | MOQ | Status | Actions
```
* **Sequential Indexing**: Displays `1, 2, 3...` matching full catalog manual rank.
* **Filter & Search Preservation**: When an administrator searches by title or filters by brand/category, the serial number reflects the product's true global position in the manual catalog sequence rather than the filtered row index.
* **Pagination Consistency**: Page 2 begins with Serial No. 21 (for a 20-per-page view), preserving global sequence across paginated sets.

### B. The Position Sorting Modal
In [`ProductSortModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductSortModal.tsx):
1. **Trigger**: Accessed exclusively from the three-dot action menu on each product row (**Sort** action).
2. **Input**: Merchandiser inputs the desired target position ($1$ to $N$).
3. **Automatic Sequential Shifting**:
   - Moving product from position 12 to position 3 automatically shifts products 3–11 down to 4–12.
   - Moving product from position 3 to position 12 automatically shifts products 4–12 up to 3–11.
   - Reordering triggers `PUT /api/v1/products/reorder` with updated `{id, sort_order}` pairs.
4. **Pinned Product Constraint**:
   - Pinned products (`is_pinned = true`) remain anchored at the top of the catalog.
   - If an unpinned product is placed ahead of a pinned product, server-side invariant fallback automatically shifts unpinned items below pinned items.
5. **Cache Invalidation**:
   - Updates immediately invalidate Redis cache keys and purge the public homepage featured products cache via `CatalogCacheService::invalidateProducts()`.

---

## 4. Role-Based Access Control (RBAC) Architecture

Access control is governed by database entities `roles` and `permissions`, mapped to users through Eloquent relationships (`admin_roles` and `role_permissions`):

```mermaid
graph LR
    User["User Model<br/>role: customer | admin"] --> Role["Role Model<br/>(Super Admin, Merchandiser, Sales Operator)"]
    Role --> PermissionAssignment["role_permissions"]
    PermissionAssignment --> Permission["Permission Model<br/>(product.create, payment.receipt.verify, pos.create, etc.)"]
```

### A. Role Hierarchy
* **`customer`**: Storefront buyers. Has no administrative permissions; access restricted to own profile, orders, and documents.
* **`admin`**: Factory operators and staff. Access controlled by granular permission flags.
* **Super Admin**: Has `is_super_admin: true` or `access_level: super_admin`; automatically bypasses granular permission checks.

### B. Core Verified Permissions Catalog
| Permission Code | Category | Operational Scope |
| :--- | :--- | :--- |
| `product.view` | Catalog | View catalog items, inventory levels, and specifications. |
| `product.create` | Catalog | Create new garment catalog profiles and upload galleries. |
| `product.edit` | Catalog | Update product pricing curves, MOQ, descriptions, and sort order. |
| `product.delete` | Catalog | Soft-delete catalog items. |
| `payment.receipt.view` | Finance | Inspect uploaded customer wire transfer receipts. |
| `payment.receipt.verify` | Finance | Confirm bank deposit receipt and transition order to `confirmed`. |
| `pos.view` | POS | Access the factory showroom POS terminal interface. |
| `pos.create` | POS | Finalize in-person cash/wire sales and generate receipts. |
| `pos.discount` | POS | Apply custom order-level or item-level discounts. |
| `rfq.manage` | Sourcing | Construct quotations and respond to buyer inquiries. |
| `admin.manage` | System | Create staff accounts and assign administrative roles. |

---

## 5. Related Architecture Documents

* **[`ADMIN_POS_AND_PERMISSIONS.md`](ADMIN_POS_AND_PERMISSIONS.md)**: Detailed POS terminal operation, barcode scanning, walk-in sales, RBAC permission matrix.
* **[`PRODUCTS_AND_CATALOG.md`](PRODUCTS_AND_CATALOG.md)**: Product catalog lifecycle, 3-tier wholesale pricing, serial numbers, and position sorting.
* **[`ORDERS_AND_CHECKOUT.md`](ORDERS_AND_CHECKOUT.md)**: B2B checkout pipeline, order state machine, idempotency protection.
* **[`PAYMENTS_AND_INVENTORY.md`](PAYMENTS_AND_INVENTORY.md)**: Wire transfer verification, payment receipt proof uploads, inventory reservation/restores.
