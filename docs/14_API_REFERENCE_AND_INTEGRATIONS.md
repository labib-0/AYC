# 14 — API Reference & Integrations

## 1. API Architecture & Standards

The AYAAN CLOTHING backend exposes a structured, versioned RESTful JSON API under `/api/v1/*`. All endpoints adhere to consistent architectural conventions:
- **Protocol**: HTTPS strictly enforced in production.
- **Payload Format**: `application/json` for requests and responses (except multipart file uploads and binary PDF streams).
- **Authentication**: Bearer tokens via Laravel Sanctum (`Authorization: Bearer <token>`).
- **Standard Success Envelope**:
  ```json
  {
    "success": true,
    "message": "Resource retrieved successfully.",
    "data": { ... }
  }
  ```
- **Standard Error Envelope**:
  ```json
  {
    "success": false,
    "message": "Validation failed.",
    "errors": {
      "field_name": ["Specific validation error message."]
    },
    "error_code": "OPTIONAL_ERROR_CODE"
  }
  ```

---

## 2. Core API Endpoint Catalog

### 2.1 System, Health & Security

#### `GET /api/v1/health`
- **Purpose**: System health check verifying database, Redis, and worker health.
- **Auth**: Public.
- **Response**: `200 OK` (with commit SHA and release ID) or `503 Service Unavailable`.

#### `GET /api/v1/security/form-token`
- **Purpose**: Issues a cryptographic, timed anti-bot token for sensitive form submissions.
- **Auth**: Public.
- **Parameters**: `?form_type=admin-login` (or `rfq-submission`, `contact-form`).
- **Response**: `200 OK` (`{"success": true, "token": "<token_string>"}`).

#### `POST /api/v1/internal/storefront-access/validate`
- **Purpose**: Internal SSR endpoint used by Next.js proxy to validate Bangladesh access and preview grants.
- **Auth**: Protected by header `X-Internal-Secret: <INTERNAL_API_SECRET>`.
- **Body**: `{"client_ip": "string", "preview_grant": "string|null"}`.
- **Response**: `200 OK` (`{"allowed": boolean, "reason": "string", "admin_preview": boolean}`).

---

### 2.2 Authentication & User Identity

#### `POST /api/v1/auth/register`
- **Purpose**: Registers a new B2B wholesale customer.
- **Auth**: Public. Rate limit: 5 requests / min (`throttle:auth-register`).
- **Body**: `name`, `email`, `password`, `password_confirmation`, `company_name`, `phone`, `tax_id`.
- **Response**: `201 Created` (`{"success": true, "user": {...}, "message": "Verification email sent."}`).

#### `POST /api/v1/auth/customer/login`
- **Purpose**: Authenticates a wholesale customer account.
- **Auth**: Public. Rate limit: 10 requests / min (`throttle:auth-login`).
- **Body**: `email`, `password`.
- **Response**: `200 OK` (`{"success": true, "token": "<sanctum_token>", "user": {...}}`).

#### `POST /api/v1/auth/admin/login`
- **Purpose**: Authenticates an internal administrative staff member.
- **Auth**: Public. Rate limit: 5 requests / min (`throttle:admin-login`).
- **Validation**: Enforces `NativeBotProtectionService` timing and honeypot validation. User must have `role === 'admin'` and `status === 'active'`.
- **Side Effect**: Automatically issues server-side HttpOnly cookie `ayc_admin_preview` bound to the generated Sanctum token.
- **Response**: `200 OK` + `Set-Cookie: ayc_admin_preview=<grant>`.

#### `POST /api/v1/auth/logout`
- **Purpose**: Terminates the active session.
- **Auth**: Authenticated (Customer or Admin).
- **Side Effect**: Deletes current Sanctum token. For admins, instantly purges the preview grant from Redis and expires the cookie.
- **Response**: `200 OK`.

#### `GET /api/v1/auth/me`
- **Purpose**: Returns the authenticated user profile.
- **Auth**: Authenticated.
- **Side Effect**: For admins, refreshes the sliding TTL of the `ayc_admin_preview` cookie.

---

### 2.3 Products, Catalog & Inventory

#### `GET /api/v1/products`
- **Purpose**: Retrieves paginated catalog styles for storefront browsing.
- **Auth**: Public. Middleware: `storefront.country.access`.
- **Parameters**: `page`, `per_page`, `category`, `brand`, `search`, `sort` (`featured`, `price_asc`, `price_desc`, `name_asc`, `name_desc`).
- **Response**: `200 OK` (Array of products with effective wholesale prices).

#### `GET /api/v1/products/{slug}`
- **Purpose**: Retrieves comprehensive PDP style details, variants, specifications, and volume tiers.
- **Auth**: Public. Middleware: `storefront.country.access`.
- **Response**: `200 OK` (Product object with variants, images, package allocations, pricing tiers).

#### `POST /api/v1/admin/products`
- **Purpose**: Creates a new commercial product style.
- **Auth**: Admin (`permission: products.create`).
- **Body**: `name`, `brand_id`, `supplier_id`, `wholesale_price`, `moq`, `specifications`, `status` (`'draft'`, `'published'`).
- **Response**: `201 Created`.

#### `POST /api/v1/admin/products/reorder`
- **Purpose**: Atomically recalculates product `sort_order` sequence.
- **Auth**: Admin (`permission: products.edit`).
- **Body**: `{"ordered_ids": [14, 2, 88, 105, ...]}`.
- **Response**: `200 OK`.

---

### 2.4 Cart, Checkout & Orders

#### `GET /api/v1/cart` & `POST /api/v1/cart/items`
- **Purpose**: Manages wholesale cart line items.
- **Auth**: Authenticated or Guest Session.
- **Constraint**: Protected from restricted regions (Bangladesh visitors receive `HTTP 403`).

#### `POST /api/v1/orders`
- **Purpose**: Commits a wholesale commercial order.
- **Auth**: Authenticated Customer (`EnsureEmailIsVerified`).
- **Headers**: `X-Idempotency-Key: <UUID>`.
- **Body**: `items`, `shipping_address_id`, `billing_address_id`, `coupon_code` (optional), `payment_method` (`'bank_wire'`).
- **Side Effects**: Executes database transaction, decrements warehouse inventories, snapshots manager commission, generates Proforma Invoice, and dispatches notification email.
- **Response**: `201 Created` (`{"order": {...}, "proforma_invoice_url": "..."}`).

#### `POST /api/v1/admin/pos/orders`
- **Purpose**: Creates a point-of-sale showroom order.
- **Auth**: Admin (`permission: pos.operate`).
- **Body**: `items`, `user_id` (or walk-in customer data), `tender_type` (`'cash'`, `'wire'`, `'split'`), `amount_tendered`, `discount_amount`.
- **Response**: `201 Created` (`{"order": {...}, "receipt_url": "..."}`).

---

### 2.5 Coupons & Manager Commission

#### `GET /api/v1/admin/coupons`
- **Purpose**: Lists all promotional coupons with assigned managers and commission settings.
- **Auth**: Admin (`permission: coupons.manage`).

#### `POST /api/v1/admin/coupons`
- **Purpose**: Creates a promotional coupon.
- **Auth**: Admin (`permission: coupons.manage`).
- **Validation**:
  - `code`: Required, unique, uppercase alphanumeric.
  - `discount_type`: `'percentage'` or `'flat'`.
  - `manager_commission_type`: Strictly `'flat'` or `'per_piece'`. (Percentage rejected with 422).
  - `manager_commission_value`: Required numeric positive amount.
- **Response**: `201 Created`.

#### `PUT /api/v1/admin/coupons/{id}`
- **Purpose**: Updates an existing coupon.
- **Legacy Conversion Safeguard**: If converting a legacy percentage coupon, `manager_commission_type` must be `'flat'` or `'per_piece'`, and `manager_commission_value` must be explicitly provided and strictly greater than zero (`gt:0`). Missing/zero values return `HTTP 422`.

#### `GET /api/v1/admin/coupon-sales`
- **Purpose**: Generates commission reports and attributed sales metrics.
- **Auth**: Admin (`permission: coupon_sales.view`).
- **Scoping**: Sales Managers receive exclusively records attributed to their assigned coupons. Super Admins receive unredacted platform-wide summaries.

---

### 2.6 Commercial Documents

#### `GET /api/v1/orders/{id}/proforma-invoice`
- **Purpose**: Streams the canonical Proforma Invoice PDF for an order.
- **Auth**: Authenticated Buyer (owner) or Admin.
- **Response**: `application/pdf` binary stream with `Content-Disposition: inline`.

#### `GET /api/v1/products/{id}/offer-sheet`
- **Purpose**: Streams the pre-generated Product Offer Sheet PDF.
- **Auth**: Public / Authenticated.
- **Cache**: Served directly from shared storage cache `/var/www/ayaan/shared/storage/app/offer-sheets/`.

---

## 3. External Service Integrations

| Service | Provider | Integration Pattern | Operational Responsibility |
|---|---|---|---|
| **GeoIP Country Detection** | MaxMind GeoLite2 | Local MMDB reader (`GeoIpDatabaseManager`) | Zero-latency local IP-to-country resolution for Bangladesh regional access control. |
| **Outbound Email (SMTP)** | Hostinger Mail | Asynchronous queue worker (`smtp.hostinger.com:465`) | Dispatching transactional order confirmations, Proforma Invoices, and password resets. |
| **Customer Single Sign-On** | Google OAuth 2.0 | Laravel Socialite (`GoogleAuthController`) | Secure customer authentication. Strictly isolated from administrative roles. |
| **Air Express Logistics** | Aramex International | REST API / Tracking Webhook (`AramexShippingService`) | Express air freight quotes, shipping labels, and consignment tracking. |
| **Ocean Container Logistics**| Akij Shipping Lines | Electronic Booking (`AkijSeaShippingService`) | FCL / LCL container booking from Port of Chittagong. |
