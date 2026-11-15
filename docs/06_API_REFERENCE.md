# 06 — Complete API Reference & Integration Specification

- **Document Purpose**: Authoritative REST API specification, standard JSON envelopes, authentication guards, status codes, and endpoint catalogs across all 328 backend API routes.
- **Audience**: Backend Engineers, Frontend Engineers, Mobile Developers, System Integrators, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Tool-Derived Metrics**: Exactly **328 registered API endpoints** parsed from `backend/routes/api.php`.
- **Companion Machine Inventory**: Full OpenAPI 3.1.0 specification (9,771 lines) is available in [`docs/openapi.yaml`](file:///Users/labibhasan/Documents/AYC/docs/openapi.yaml).
- **Prerequisites**: RESTful API standards, JSON Schema, HTTP status codes, and Bearer token / stateful cookie authentication.

---

## 1. Architectural API Conventions

### 1.1 Standard JSON Response Envelopes
All API responses emitted by `App\Http\Controllers\Api\ApiController` adhere strictly to standard envelopes:

#### Success Response Envelope (HTTP 200, 201)
```json
{
  "success": true,
  "message": "Resource retrieved successfully",
  "data": {
    "id": 42,
    "name": "Men's Pique Polo Shirt"
  }
}
```

#### Validation Error Envelope (HTTP 422)
```json
{
  "success": false,
  "message": "The given data was invalid.",
  "errors": {
    "email": [
      "The email field is required."
    ],
    "quantity": [
      "The quantity must be at least the Minimum Order Quantity (MOQ)."
    ]
  }
}
```

#### Authentication / Authorization Error Envelope (HTTP 401, 403)
```json
{
  "success": false,
  "message": "Unauthenticated or unauthorized access. Missing required permission: orders.approve_payment."
}
```

### 1.2 Authentication Headers & Session Guards
1. **Bearer Token Authentication**:
   ```http
   Authorization: Bearer ayc_abc123...
   ```
2. **First-Party Stateful Cookies**: SPA requests from `ayaanclothing.com` include the `laravel_session` and `XSRF-TOKEN` cookie validated via Laravel Sanctum.
3. **Internal Loopback Secret**: Server-side Next.js SSR calls pass:
   ```http
   X-Internal-Secret: <INTERNAL_API_SECRET>
   ```

---

## 2. API Route Groups (328 Registered Endpoints)

The 328 endpoints are partitioned into three functional domains:

```
                            API Route Domains
                                    |
          +-------------------------+-------------------------+
          |                         |                         |
    Public Storefront       Customer Authenticated     Admin Workspace
    (/api/v1/...)           (/api/v1/customer/...)     (/api/v1/admin/...)
    - Catalog & Search      - Order Tracking           - Order Management
    - Auth & Onboarding     - Receipt Uploads          - Payment Approval
    - Cart & Checkout       - RFQ Negotiation          - Catalog Reordering
    - CMS & Forms           - Profile & Addresses      - Marketing & SEO
```

---

## 3. Core Storefront Public API Reference

### 3.1 Authentication & Email Verification

#### `POST /api/v1/auth/register`
- **Description**: Registers a new wholesale buyer account.
- **Middleware**: `api`, `throttle:6,1`.
- **Validation Rules**: `name` (required|string|max:255), `email` (required|email|unique:users), `password` (required|string|min:8|confirmed), `company_name` (nullable|string), `phone` (nullable|string).
- **Response (201 Created)**: Emits user profile and Sanctum token. Requires email verification before checkout.

#### `POST /api/v1/auth/login`
- **Description**: Authenticates buyer accounts. Reject administrative staff accounts.
- **Response (200 OK)**: Emits Sanctum Bearer token.

#### `POST /api/v1/auth/admin/login`
- **Description**: Authenticates administrative staff.
- **Guard**: Protected by `NativeBotProtectionService` honeypot and timing check.

#### `GET /api/v1/auth/verify-email/{id}/{hash}`
- **Description**: Validates buyer email address. Mandatory gate for order placement.

---

### 3.2 Product Catalog & Merchandising

#### `GET /api/v1/products`
- **Description**: Paginated wholesale catalog list.
- **Query Parameters**: `page`, `limit`, `category`, `brand`, `search`, `sort` (`sort_order`, `price_asc`, `price_desc`, `newest`).
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": 42,
        "name": "100% Cotton Heavyweight Tee",
        "slug": "100-cotton-heavyweight-tee",
        "sku": "AYC-TSH-001",
        "base_price": 4.50,
        "moq": 50,
        "sort_order": 0,
        "is_pinned": true,
        "primary_image": "/storage/products/42/main.jpg",
        "pricing_tiers": [
          { "min_quantity": 50, "max_quantity": 499, "unit_price": 4.50 },
          { "min_quantity": 500, "max_quantity": null, "unit_price": 3.90 }
        ]
      }
    ],
    "meta": { "current_page": 1, "last_page": 4, "total": 85 }
  }
  ```

#### `GET /api/v1/homepage`
- **Description**: Consolidated homepage data payload.
- **Payload Composition**:
  - `banners`: Active hero carousel slides.
  - `featured_products`: Styles ordered strictly by catalog `sort_order ASC`.
  - `hot_sale`: Exactly 12 randomly selected eligible wholesale styles (`is_active = true`, in stock).
  - `categories`: Active categories formatted as text chips.
  - `brands`: Curated OEM partner brands.

---

## 4. Customer Authenticated API Reference (`/api/v1/customer/...`)

### 4.1 Order Placement & Checkout

#### `POST /api/v1/orders`
- **Description**: Places a wholesale commercial order. Requires verified email (`EnsureEmailIsVerified`).
- **Idempotency**: Accepts `X-Idempotency-Key` header to prevent duplicate order generation.
- **Request Body**:
  ```json
  {
    "shipping_address_id": 12,
    "billing_address_id": 12,
    "carrier": "Buyer Arranged Forwarder",
    "coupon_code": "GLOBAL10",
    "notes": "FOB Chittagong port delivery.",
    "items": [
      { "product_variant_id": 105, "quantity": 100 }
    ]
  }
  ```
- **Response (201 Created)**: Returns order summary with initial status `order_placed`. **Inventory is NOT decremented at this stage**.

#### `POST /api/v1/customer/orders/{order}/upload-receipt`
- **Description**: Uploads wire transfer bank deposit slip (PDF, JPG, PNG).
- **State Transition**: Moves order from `order_placed` to `waiting_for_approval`.

---

## 5. Administrative API Reference (`/api/v1/admin/...`)

### 5.1 Order Management, Payment Approval & Delivery Lifecycle

#### `POST /api/v1/admin/orders/{order}/payments/{payment}/approve`
- **Permission Required**: `orders.approve_payment`.
- **Description**: Approves buyer's wire transfer payment.
- **Authoritative Side Effects**:
  1. Decrements physical on-hand inventory across all line item variants.
  2. Updates order status to `payment_verified`.
  3. Pre-generates combined Commercial Invoice and Packing List PDFs.
  4. Dispatches transactional payment confirmation email with PDF attachments.
- **Idempotency**: Repeated approval calls on an already verified payment are rejected with `409 Conflict` and do not execute duplicate inventory deductions.

#### `POST /api/v1/admin/orders/{order}/deliver-stage`
- **Permission Required**: `orders.deliver`.
- **Description**: Confirms dispatch and physical delivery of partial or total order quantities.
- **Request Body**:
  ```json
  {
    "stage": "delivered",
    "delivery_type": "partial",
    "delivered_items": [
      { "order_item_id": 204, "quantity": 50 }
    ],
    "tracking_number": "DAC-EXP-88912",
    "delivery_notes": "First consignment delivered to warehouse."
  }
  ```

#### `POST /api/v1/admin/orders/{order}/cancel`
- **Permission Required**: `orders.cancel`.
- **Guard for Delivered Orders**: If order is already in `delivered` status, cancellation is **strictly restricted to Super Administrators** (`is_super_admin = true`), requires a mandatory `cancellation_reason`, and requires explicit confirmation `confirm_physical_receipt: true`.
- **Side Effects**: Automatically restores decremented inventory back to physical on-hand stock and logs an `admin_inventory_adjustments` audit entry.

---

### 5.2 Commercial Export Documents (PDF Byte Parity)

#### `GET /api/v1/admin/orders/{order}/proforma-invoice`
- **Description**: Generates dynamic Proforma Invoice (PI) PDF containing factory bank coordinates, payment terms, and net merchandise pricing.

#### `GET /api/v1/admin/orders/{order}/commercial-invoice`
- **Description**: Generates authoritative Commercial Invoice (CI) reflecting confirmed shipping settlement.
- **Accounting Invariant**: If shipping fee is entered, it is included in CI Total and CI Amount Paid. Balance Due row is strictly suppressed when `<= 0.0001`.

#### `GET /api/v1/admin/products/{product}/offer-sheet`
- **Description**: Streams pre-generated, compressed ($\le 1.5$ MB target) product specification sheet PDF.
- **Byte Parity**: SHA-256 byte parity guaranteed between browser download and transactional order attachments.

---

### 5.3 Catalog Reordering & Merchandising

#### `POST /api/v1/admin/products/reorder`
- **Permission Required**: `products.edit`.
- **Description**: Updates manual `sort_order` rank across catalog styles.
- **Pinned Hierarchy Invariant**: Products with `is_pinned = true` must precede all unpinned styles.
- **Request Body**:
  ```json
  { "ordered_ids": [42, 18, 9, 77, 102] }
  ```

---

### 5.4 Dynamic Tax & Document Settings

#### `GET /api/v1/admin/settings/documents`
- **Permission Required**: `settings.view`.
- **Response**: Emits company legal details, bank wire instructions, and tax configuration.

#### `PUT /api/v1/admin/settings/tax`
- **Permission Required**: `settings.edit`.
- **Request Body**:
  ```json
  {
    "tax_is_enabled": true,
    "tax_rate_percent": 5.00,
    "tax_display_name": "Export Tax"
  }
  ```

---

## 6. System Health & Monitoring

#### `GET /api/health`
- **Access**: Public / Load Balancer probe.
- **Response (200 OK)**:
  ```json
  {
    "status": "healthy",
    "timestamp": "2026-11-15T23:30:00Z",
    "database": { "status": "connected", "latency_ms": 1.2 },
    "redis": { "status": "connected", "latency_ms": 0.8 },
    "storage": { "shared_writable": true }
  }
  ```

---

## Source files
- `/tmp/ayc-deployed/backend/routes/api.php`
- `/tmp/ayc-deployed/backend/app/Http/Controllers/Api/ApiController.php`
- `/tmp/ayc-deployed/backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`
- `docs/openapi.yaml` (9,771-line complete OpenAPI 3.1.0 specification)

## Evidence
- Extracted and cataloged all 328 endpoints from `backend/routes/api.php`.
- Verified standard error envelopes in `bootstrap/app.php` and `ApiController.php`.
