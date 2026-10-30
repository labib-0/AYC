# AYAAN CLOTHING (AYC) — Payments & Inventory Architecture

**Document Purpose**: Definitive technical specification for B2B wholesale payment instruments, wire transfer proof ingestion and WebP transcoding, administrative verification workflows, commercial document gating, and atomic inventory deduction/restoration mechanics.
**Audience**: Financial Controllers, Backend Engineers, Inventory Managers, DevOps Engineers, Security Auditors.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Release on Hostinger VPS `srv2010990` (`200.97.169.230`) using Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Supported B2B Payment Methods

Because AYAAN CLOTHING deals in high-volume international garment exports with order sizes typically between $3,000 and $100,000+ USD, payment operations utilize standard commercial banking instruments:

```mermaid
graph TD
    OrderPlaced["Wholesale Order Placed"] --> PayMethod{"Payment Method Selected"}

    PayMethod -->|"Telegraphic Transfer (T/T)"| TT["International SWIFT Wire<br/>- Proforma Invoice Issued<br/>- Wire slip uploaded to portal<br/>- Verified by Finance Admin"]

    PayMethod -->|"Letter of Credit (L/C)"| LC["Irrevocable L/C at Sight<br/>- Negotiated via Advising Bank<br/>- High-volume containers ($25K+)"]

    PayMethod -->|"Showroom POS"| POS["Physical Showroom Terminal<br/>- Cash / Local Card<br/>- Instant stock decrement at counter"]
```

1. **Telegraphic Transfer (T/T / SWIFT Wire)**:
   - Primary settlement method for wholesale ready-stock orders placed via the online storefront.
   - The buyer instructs their corporate bank to transfer funds to AYC's designated export account at **The City Bank Ltd** (or authorized correspondent bank).
   - Once wired, the buyer uploads the remittance slip via their customer dashboard for administrative verification.
2. **Irrevocable Letter of Credit (L/C at Sight)**:
   - Utilized for bespoke OEM garment manufacturing runs and high-volume container exports exceeding $25,000 USD.
   - Administered offline between issuing and advising banks, with milestone updates logged in `/ayc/orders`.
3. **Showroom Cash / Local Card**:
   - Strictly restricted to in-person transactions conducted at the factory showroom/warehouse (`WH-UTTARA-01`) via the dedicated `/ayc/pos` terminal.

---

## 2. Bank Wire Remittance & Verification Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as International Buyer
    participant UI as Customer Portal (/dashboard/orders/[id])
    participant Nginx as Nginx Reverse Proxy
    participant API as Laravel OrderController
    participant Svc as ReceiptImageService
    participant Storage as Shared Storage (/var/www/ayaan/shared)
    actor Admin as Finance Merchandiser (/ayc/orders/[id])
    participant DB as PostgreSQL 16
    participant Queue as Redis Queue (ayaan-worker)

    Buyer->>UI: Views Proforma Invoice & banking coordinates
    Buyer->>Buyer: Executes SWIFT / TT transfer via corporate bank
    Buyer->>UI: Uploads scanned deposit receipt (JPEG, PNG, WebP up to 10 MB)
    UI->>Nginx: POST /api/v1/orders/{id}/payment-proof (Multipart form)
    Nginx->>API: Route request under req_api_upload rate limiter
    API->>Svc: Validate file, sanitize & transcode to WebP
    Svc->>Storage: Store in /var/www/ayaan/shared/storage/app/public/order-receipts/

    rect rgb(240, 248, 255)
        Note over API, DB: Atomic Order State Update
        API->>DB: Update order: payment_status = 'payment_submitted'
        API->>DB: Insert OrderStatusEvent ('payment_proof_uploaded')
        API->>DB: Insert payment record (status: 'pending', receipt_url)
    end

    API->>Queue: Dispatch SendPaymentProofReceivedEmailJob (afterCommit)
    API-->>UI: HTTP 200 OK (Status: Waiting for Approval)

    Admin->>API: Reviews receipt, checks bank deposit against SWIFT reference
    alt Deposit Verified OK
        Admin->>API: POST /api/v1/admin/orders/{id}/payment/verify
        API->>DB: Acquire pessimistic row locks on products, variants, inventories
        API->>DB: Execute $order->decrementInventory()
        API->>DB: Update order: payment_status = 'paid', status = 'processing', inventory_decremented = true
        API->>DB: Unlock Commercial Invoice & Packing List downloads
        API->>Queue: Dispatch SendPaymentVerifiedEmailJob
        API-->>Admin: HTTP 200 OK (Payment verified, stock decremented)
    else Deposit Invalid or Unmatched
        Admin->>API: POST /api/v1/admin/orders/{id}/payment/reject (with rejection notes)
        API->>DB: Update order: payment_status = 'failed'
        API->>Queue: Dispatch SendPaymentRejectedEmailJob
        API-->>Admin: HTTP 200 OK (Receipt rejected, buyer prompted to re-upload)
    end
```

---

## 3. Payment Proof Upload Implementation Details

The upload pipeline is hardened against malicious files, memory exhaustion, and denial of service:

### Network & Proxy Configuration
- **Nginx Ingress**: Configured with `client_max_body_size 20M;` for `/api/v1/orders/*/payment-proof`.
- **Rate Limiting**: Protected by Nginx rate limit zone `req_api_upload` (5 requests/minute with burst allowance of 3).

### Image Processing Service ([`ReceiptImageService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/ReceiptImageService.php))
- **File Size Ceiling**: Strictly capped at 10 MB (`MAX_SOURCE_BYTES = 10485760`). Submissions exceeding this are rejected with HTTP 422 before processing.
- **Strict Format Whitelist**: Only `jpg`, `jpeg`, `png`, and `webp` are accepted.
- **Strict Zero PDF Rule**: **PDFs are explicitly rejected** by `ReceiptImageService`. Scanned documents must be uploaded as photographic images.
- **GD Driver Image Validation**: The service inspects file magic bytes using PHP GD (`imagecreatefromjpeg`, `imagecreatefrompng`, `imagecreatefromwebp`). If GD fails to parse image dimensions, the file is rejected as corrupted or spoofed.
- **Dimension Bounding**: Rejects images smaller than 10x10 pixels or larger than 8000x8000 pixels.
- **Automated WebP Transcoding**: Transcodes the uploaded image to optimized WebP at quality 85 (`imagewebp($image, $path, 85)`). This standardizes file extensions and prevents embedded script attacks.
- **Filename Obfuscation**: Generates unpredictable filenames:
  ```text
  receipt_{cleanOrderNumber}_{uniqueToken}_{timestamp}.webp
  ```
- **Shared Storage Location**: Written to `/var/www/ayaan/shared/storage/app/public/order-receipts/`, which is symlinked to `public/storage/order-receipts/` across all releases.
- **Direct Nginx Static Serving**: Accessible at `https://ayaanclothing.com/storage/order-receipts/{filename}` with aggressive client caching.

---

## 4. Administrative Payment Verification Endpoints

Payment verification requires elevated administrative permissions defined in the RBAC hierarchy:

| Endpoint | HTTP Method | Required Permission | Description |
| :--- | :---: | :--- | :--- |
| `/api/v1/admin/orders/{id}/payment/verify` | `POST` | `payment.receipt.verify` | Confirms bank deposit, decrements warehouse inventory, marks order `paid`, and sets status to `processing`. |
| `/api/v1/admin/orders/{id}/payment/reject` | `POST` | `payment.receipt.reject` | Rejects receipt with reason notes, sets `payment_status = 'failed'`, and unlocks customer re-upload. |
| `/api/v1/admin/orders/{id}/payment-proof/review` | `POST` | `payment.receipt.verify` | Consolidated review controller accepting `{ "action": "verify" \| "reject", "notes": "..." }`. |

---

## 5. Commercial Document Gating Invariant

Commercial trade documents follow strict export legal compliance rules:

```mermaid
flowchart LR
    Unpaid["Order Placed<br/>(payment_status: pending / payment_submitted)"]
    Paid["Payment Verified<br/>(payment_status: paid)"]

    Unpaid --> GatedDocs["Available Documents:<br/>✔ Proforma Invoice (PI)<br/>✔ Product Offer Sheets<br/>❌ Commercial Invoice (BLOCKED)<br/>❌ Packing List (BLOCKED)"]

    Paid --> UnlockedDocs["Available Documents:<br/>✔ Proforma Invoice (PI)<br/>✔ Product Offer Sheets<br/>✔ Commercial Invoice (UNLOCKED)<br/>✔ Packing List (UNLOCKED)"]
```

- **Pre-Payment State**: If a customer or guest attempts to access `/api/v1/orders/{id}/commercial-invoice` or `/packing-list` before payment is confirmed, the API returns `HTTP 403 Forbidden`:
  ```json
  {
    "success": false,
    "is_gated": true,
    "message": "Commercial Invoice is generated exclusively upon payment confirmation."
  }
  ```
- **Post-Payment State**: Once `orders.payment_status` is updated to `'paid'`, Commercial Invoice and Packing List endpoints are fully unlocked for export customs declaration and freight forwarder handover.

---

## 6. Atomic Inventory Deduction & Restoration Mechanics

AYC implements a verified, zero-discrepancy inventory mutation engine across warehouse locations:

### A. Two-Pass Atomic Stock Deduction (`$order->decrementInventory()`)
When payment is confirmed by an administrator, the order executes `decrementInventory()` inside a database transaction:

```text
Pass 1: Validation & Locking Under Pessimistic Row Lock
------------------------------------------------------
FOR EACH item IN order_items:
    SELECT * FROM product_variants WHERE id = item.product_variant_id FOR UPDATE;
    SELECT * FROM inventories WHERE variant_id = item.variant_id AND warehouse_id = 'WH-UTTARA-01' FOR UPDATE;
    SELECT * FROM products WHERE id = item.product_id FOR UPDATE;

    ASSERT (inventories.quantity >= item.quantity)
    ELSE THROW InsufficientInventoryException

Pass 2: Atomic Decrement Execution
----------------------------------
FOR EACH item IN order_items:
    UPDATE inventories SET quantity = quantity - item.quantity, updated_at = NOW();
    UPDATE product_variants SET stock = stock - item.quantity, updated_at = NOW();
    UPDATE products SET total_stock = total_stock - item.quantity, updated_at = NOW();
    INSERT INTO inventory_logs (variant_id, warehouse_id, change_qty, reason, reference_id);

SET orders.inventory_decremented = true;
```

### B. POS Immediate Counter Deduction
When an in-person wholesale sale is processed via `/ayc/pos`, [`AdminPosSaleService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Order/AdminPosSaleService.php) immediately deducts inventory during checkout because cash or card settlement is collected on the spot.

### C. Safe Cancellation & Stock Restoration
When an order is cancelled (`AdminOrderController::cancel` or customer cancellation):
- The system evaluates: `if ($order->inventory_decremented === true)`
- **If TRUE**: The system restores stock across `inventories`, `product_variants`, and `products` using an inverse atomic transaction, then sets `inventory_decremented = false`.
- **If FALSE**: The order was never paid, so physical stock was never deducted. The system skips restoration, preventing artificial inventory inflation.

---

## 7. Cross-Reference Index

- **Checkout Pipeline**: [docs/ORDERS_AND_CHECKOUT.md](ORDERS_AND_CHECKOUT.md)
- **POS Operations**: [docs/ADMIN_POS_AND_PERMISSIONS.md](ADMIN_POS_AND_PERMISSIONS.md)
- **Document Generation**: [docs/COMMERCIAL_DOCUMENTS.md](COMMERCIAL_DOCUMENTS.md) & [docs/PROFORMA_INVOICES.md](PROFORMA_INVOICES.md)
- **Database Schema**: [docs/DATABASE.md](DATABASE.md)
