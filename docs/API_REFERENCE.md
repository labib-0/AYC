# AYAAN CLOTHING (AYC) — REST API Reference

**Document Purpose**: Comprehensive technical reference for the public and administrative REST API endpoints, request schemas, headers, authorization gates, and status responses.
**Audience**: Frontend Developers, Integration Partners, Backend Engineers, API Clients, and QA Automation Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Global API Conventions

* **Base URLs**:
  - Customer API: `https://ayaanclothing.com/api/v1`
  - Admin API: `https://ayaanclothing.com/ayc/api/v1` (or direct `/api/v1/admin/*`)
* **Headers**:
  - `Accept: application/json` (or `application/pdf` for binary document streams)
  - `Content-Type: application/json` (or `multipart/form-data` for file uploads)
  - `Authorization: Bearer <sanctum_personal_access_token>`
  - `X-Idempotency-Key: <UUID>` (mandatory for checkout `/orders`)
* **Standard HTTP Status Codes**:
  - `200 OK`: Request succeeded.
  - `201 Created`: Resource successfully persisted.
  - `400 Bad Request`: Invalid payload or business invariant violation.
  - `401 Unauthorized`: Missing or invalid Bearer token.
  - `403 Forbidden`: Insufficient role, unauthorized access, or `EMAIL_VERIFICATION_REQUIRED`.
  - `404 Not Found`: Target resource does not exist.
  - `422 Unprocessable Entity`: Form validation failed (returns validation errors object).
  - `429 Too Many Requests`: Rate limit threshold exceeded.
  - `500 Internal Server Error`: Unhandled server exception.

---

## 2. Authentication & Verification Endpoints

### `POST /api/v1/auth/register`
* **Purpose**: Register a new customer account and trigger an email verification challenge.
* **Auth**: Public.
* **Request Payload**:
  ```json
  {
    "name": "Jane Buyer",
    "email": "jane@retailchain.com",
    "password": "SecurePassword123!",
    "password_confirmation": "SecurePassword123!"
  }
  ```
* **Success Response (201 Created)**:
  ```json
  {
    "success": true,
    "message": "Account registered successfully. Please verify your email.",
    "token": "137|Ww48AE...",
    "user": {
      "id": 55,
      "name": "Jane Buyer",
      "email": "jane@retailchain.com",
      "role": "customer",
      "email_verified_at": null
    }
  }
  ```

### `POST /api/v1/auth/login`
* **Purpose**: Authenticate user credentials and receive a Sanctum Bearer token.
* **Auth**: Public. Throttled (`throttle:auth`).
* **Request Payload**:
  ```json
  {
    "email": "jane@retailchain.com",
    "password": "SecurePassword123!"
  }
  ```
* **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "token": "138|Kz92Bq...",
    "user": {
      "id": 55,
      "name": "Jane Buyer",
      "email": "jane@retailchain.com",
      "role": "customer",
      "email_verified_at": "2026-10-25T14:20:00Z"
    }
  }
  ```

### `GET /api/v1/auth/email/verify/{id}/{hash}`
* **Purpose**: Verify email address via cryptographic link clicked by the user.
* **Auth**: Signed URL.

### `POST /api/v1/auth/email/verify-with-credentials`
* **Purpose**: Cross-device challenge response verification requiring account password.
* **Auth**: Public. Throttled (`throttle:verification-verify`).
* **Request Payload**:
  ```json
  {
    "id": 55,
    "token": "7a9e3d...",
    "password": "SecurePassword123!"
  }
  ```

---

## 3. Product Catalog & Sorting Endpoints

### `GET /api/v1/products`
* **Purpose**: Browse wholesale catalog with pagination, filters, and sorting.
* **Auth**: Public.
* **Query Parameters**:
  - `page`: Page number (default: 1).
  - `per_page`: Items per page (default: 20).
  - `category`: Category slug filter.
  - `brand`: Brand slug filter.
  - `search`: Keyword search across product name and SKU.
  - `sort`: Sort parameter (`sort=manual&isAdmin=true` returns catalog in manual sequence `sort_order ASC`).
* **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": 101,
        "product_id": "AYC-2026-0101",
        "name": "Baby Long Sleeve Cotton Romper",
        "slug": "baby-long-sleeve-cotton-romper-101",
        "sku": "AYN-ROMP-01",
        "wholesale_price": "18.50",
        "msrp_price": "29.60",
        "moq": 50,
        "stock": 1200,
        "status": "published",
        "is_pinned": false,
        "is_featured": true,
        "sort_order": 0,
        "brand": { "id": 5, "name": "Ayaan Originals" },
        "categories": [{ "id": 2, "name": "Kids" }]
      }
    ],
    "meta": { "current_page": 1, "last_page": 9, "total": 165 }
  }
  ```

### `PUT /api/v1/products/reorder`
* **Purpose**: Reorder product catalog positions persistently.
* **Auth**: Protected (Admin role required).
* **Request Payload**:
  ```json
  {
    "orders": [
      { "id": 102, "sort_order": 0 },
      { "id": 101, "sort_order": 1 }
    ]
  }
  ```
* **Validation Rules**:
  - `orders`: Required array, minimum 1 item.
  - `orders.*.id`: Required integer, must exist in `products` table.
  - `orders.*.sort_order`: Required integer $\ge 0$.
* **Business Invariant**: Enforces pinned hierarchy invariant: pinned products must never have `sort_order` greater than unpinned products. If violated, server-side fallback automatically shifts unpinned products below pinned products and assigns 1-based sequential ordering.
* **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Products reordered successfully"
  }
  ```

### `GET /api/v1/homepage/featured-products`
* **Purpose**: Fetches public storefront Featured Products strictly ordered by `sort_order ASC`.
* **Auth**: Public.
* **Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": 101,
        "name": "Baby Long Sleeve Cotton Romper",
        "slug": "baby-long-sleeve-cotton-romper-101",
        "wholesale_price": "18.50",
        "moq": 50,
        "sort_order": 0,
        "is_pinned": false,
        "is_featured": true
      }
    ]
  }
  ```

---

## 4. Order & Commercial Checkout Endpoints

### `POST /api/v1/orders`
* **Purpose**: Create a new commercial wholesale order.
* **Auth**: Protected (Customer role). Must satisfy `EnsureEmailIsVerified` middleware.
* **Headers**: `X-Idempotency-Key: <UUID>`
* **Request Payload**:
  ```json
  {
    "company_name": "Nordic Retailers AS",
    "tax_id": "NO987654321MVA",
    "shipping_address": {
      "address_line1": "Storgata 15",
      "city": "Oslo",
      "postal_code": "0155",
      "country": "Norway"
    },
    "items": [
      {
        "product_id": 101,
        "quantity": 100,
        "tier_selected": 2
      }
    ],
    "shipping_method": "sea_freight",
    "payment_method": "bank_wire"
  }
  ```
* **Success Response (201 Created)**:
  ```json
  {
    "success": true,
    "message": "Order created successfully",
    "data": {
      "id": 482,
      "order_number": "AYC-ORD-2026-0482",
      "status": "pending_payment",
      "total_amount": "1850.00",
      "currency": "USD",
      "documents": {
        "proforma_invoice_url": "/api/v1/orders/482/documents/proforma-invoice/pdf",
        "offer_sheet_url": "/api/v1/orders/482/documents/offer-sheet/pdf"
      }
    }
  }
  ```
* **Failure Responses**:
  - `403 Forbidden` (`{"error": "EMAIL_VERIFICATION_REQUIRED"}`): Email unverified.
  - `422 Unprocessable Entity`: Quantity below MOQ or invalid shipping address.

### `GET /api/v1/orders/{orderId}/documents/proforma-invoice/pdf`
* **Purpose**: Stream official Proforma Invoice (PI) PDF document.
* **Auth**: Protected (Customer owner or Admin).
* **Response Headers**: `Content-Type: application/pdf`, `Content-Disposition: inline; filename="PROFORMA_INVOICE_AYC-ORD-2026-0482.pdf"`.

### `GET /api/v1/orders/{orderId}/documents/offer-sheet/pdf`
* **Purpose**: Stream combined multi-product Offer Sheet PDF.
* **Auth**: Protected (Customer owner or Admin).
* **Response Headers**: `Content-Type: application/pdf`, `Content-Disposition: inline; filename="OFFER_SHEET_AYC-ORD-2026-0482.pdf"`.

---

## 5. Point-of-Sale (POS) Endpoints

### `GET /api/v1/admin/pos/products`
* **Purpose**: Quick product lookup for barcode scanning in factory showrooms.
* **Auth**: Protected (Admin or POS Cashier role).
* **Query Parameters**: `barcode`, `sku`, `search`.

### `POST /api/v1/admin/pos/sale`
* **Purpose**: Finalize in-person showroom wholesale transaction.
* **Auth**: Protected (Admin or POS Cashier role).
* **Request Payload**:
  ```json
  {
    "customer": {
      "name": "Walk-in Buyer",
      "phone": "+8801700000000"
    },
    "items": [
      { "product_id": 101, "quantity": 10, "unit_price": 18.50 }
    ],
    "payment_type": "cash",
    "amount_received": 200.00,
    "change_given": 15.00
  }
  ```

---

## 6. Manufacturing RFQ Endpoints

### `POST /api/v1/rfq`
* **Purpose**: Submit custom manufacturing Request for Quotation with tech-packs.
* **Auth**: Public or Customer.
* **Content-Type**: `multipart/form-data`
* **Payload Fields**: `fabric_type`, `gsm`, `target_quantity`, `target_date`, `comments`, `tech_pack_file` (up to 20 MB).

---

## 7. System Health & Observability Endpoint

### `GET /api/v1/health`
* **Purpose**: Real-time service health check and deployment release gate probe.
* **Auth**: Public (sanitized summary) or Internal loopback / `X-Internal-Secret` (full diagnostics).
* **Public Success Response (200 OK)**:
  ```json
  {
    "success": true,
    "message": "API is healthy",
    "data": {
      "status": "ok",
      "app_name": "AYAAN CLOTHING",
      "environment": "production",
      "api_version": "v1",
      "commit_sha": "5c859120a7ae4520eabc7ed0638eacd655c52e42",
      "release_id": "release_20261030_114858_5c85912",
      "services": {
        "database": "ok",
        "cache": "ok",
        "queue": "ok"
      },
      "database": "ok",
      "redis": "ok",
      "timestamp": "2026-10-30T11:51:11+00:00"
    }
  }
  ```
* **Internal Diagnostic Payload**: Includes worker PID array, heartbeat ages, and Redis queue lengths.
