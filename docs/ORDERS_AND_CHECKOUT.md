# AYAAN CLOTHING (AYC) — Orders & Checkout Pipeline

**Document Purpose**: Definitive technical specification for the wholesale order checkout pipeline, idempotency locks, multidimensional state machine, stock validation invariants, pricing calculation engine, and the Order Placed confirmation modal.
**Audience**: Backend Engineers, Frontend Developers, E-Commerce Operations, QA Automation Engineers, Solutions Architects.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Release on Hostinger VPS `srv2010990` (`200.97.169.230`) using Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. End-to-End Checkout Pipeline Architecture

AYAAN CLOTHING operates a high-value B2B garment export platform. Unlike retail B2C shopping carts where items are purchased singly and credit cards are charged immediately, wholesale apparel checkout involves carton allocations, volume pricing tiers, freight estimation (Air Express vs. Ocean Freight), strict email verification requirements, and bank wire transfer settlements.

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Verified Wholesale Buyer
    participant Modal as CheckoutModal.tsx
    participant ClientSvc as orderService.ts
    participant Nginx as Nginx Reverse Proxy
    participant API as Laravel OrderController
    participant Calc as OrderCalculationService
    participant Gate as EnsureEmailIsVerified
    participant DB as PostgreSQL 16
    participant Queue as Redis Queue (ayaan-worker)

    Buyer->>Modal: Initiates checkout from shopping cart
    Modal->>ClientSvc: Requests checkout calculation (items, address, coupon)
    ClientSvc->>Nginx: POST /api/v1/orders/calculate-checkout
    Nginx->>API: Route to OrderController::calculateCheckout
    API->>Gate: Verify customer identity & email verification
    Gate-->>API: User email_verified_at is valid
    API->>Calc: Compute line items, volume tier discounts, shipping, and tax
    Calc-->>API: Consolidated calculation payload
    API-->>Modal: HTTP 200 OK (Calculated preview with pricing breakdown)

    Buyer->>Modal: Reviews totals, selects shipping, clicks "Place Order"
    Modal->>ClientSvc: Submit order with Idempotency Key header
    ClientSvc->>Nginx: POST /api/v1/orders
    Nginx->>API: Route to OrderController::store
    API->>Gate: Re-verify customer & email verification status
    Gate-->>API: Verified OK
    API->>DB: Check OrderIdempotencyKey (prevent concurrent duplicate submits)

    rect rgb(240, 248, 255)
        Note over API, DB: Atomic PostgreSQL Transaction (DB::transaction)
        API->>DB: Acquire pessimistic row locks on selected products & variants
        API->>DB: Validate inventory sufficiency & MOQ compliance
        API->>DB: Insert Order record (status: 'pending', payment_status: 'pending')
        API->>DB: Insert OrderItem records (snapshots: unit_price, buying_price, breakdown)
        API->>DB: Insert OrderStatusEvent ('ORDER_PLACED')
        API->>DB: Insert OrderEmailDispatch record ('pending')
        API->>DB: Mark OrderIdempotencyKey as locked/resolved
    end

    API->>Queue: Dispatch SendOrderConfirmationEmailJob (afterCommit)
    API-->>Modal: HTTP 201 Created + Canonical Confirmed Order Payload
    Modal-->>Buyer: Renders Order Placed Confirmation Modal with PI Download
```

---

## 2. Mandatory Verification & Validation Gates

Before an order record can be persisted to the PostgreSQL database, five strict validation gates must pass sequentially:

### 1. Authentication & Role Gate (`auth:sanctum`, `role:customer`)
- Only authenticated users with role `customer` may submit web checkout orders.
- Administrative accounts (`role: admin`) are strictly blocked from storefront checkout (`HTTP 403 Forbidden: Administrative accounts cannot create customer orders`). Staff must use the `/ayc/pos` terminal.

### 2. Mandatory Email Verification Gate (`EnsureEmailIsVerified`)
- **The Core Business Rule**: No customer can place an order until their email address has been verified through AYC's cryptographic challenge link (`email_verified_at IS NOT NULL`).
- If unverified, the API rejects checkout with `HTTP 403 Forbidden`:
  ```json
  {
    "success": false,
    "code": "EMAIL_VERIFICATION_REQUIRED",
    "message": "Your email address must be verified before placing an order.",
    "email": "buyer@example.com"
  }
  ```
- **Checkout Modal UI Behavior**: `CheckoutModal.tsx` detects this response code and renders an alert banner with a "Check Verification Status" button. Crucially, the checkout modal **does not** automatically dispatch verification emails; email resends are strictly centralized at `/auth/verify-email` to prevent mail server abuse.

### 3. Cart Compatibility & Product Type Segregation Gate
- AYC maintains two distinct garment stock types:
  1. **Ready-Stock (Export Overruns)**: Physical garments stored at `WH-UTTARA-01` warehouse ready for immediate packing.
  2. **Pre-Order Garments**: Running factory lines requiring lead times.
- Ready-stock and pre-order products cannot be mixed in the same consignment. If a mixed payload is detected, the API rejects with `HTTP 422 Unprocessable Entity`.

### 4. Minimum Order Quantity (MOQ) & Assortment Gate
- Garments are packed in pre-assorted export cartons (typically 24, 48, or 72 pieces per carton across proportional size/color curves).
- Every line item must meet or exceed the product's `moq` constraint. Sub-MOQ submissions are rejected with `HTTP 422`.

### 5. Idempotency Lock Gate (`X-Idempotency-Key`)
- The frontend generates a unique UUID v4 idempotency token per checkout attempt and transmits it in the `X-Idempotency-Key` HTTP header.
- The backend checks `order_idempotency_keys` table. If a submission with the same key is currently processing or completed, the system prevents duplicate order creation and returns the existing order payload.

---

## 3. Order Calculation Engine (`OrderCalculationService`)

The checkout preview endpoint (`POST /api/v1/orders/calculate-checkout`) invokes [`OrderCalculationService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Order/OrderCalculationService.php) to calculate all pricing elements:

### Pricing Tiers & Volume Discounts
For each line item:
1. Base wholesale price (`unit_price`) is looked up from `products`.
2. The ordered quantity is evaluated against volume discount tiers defined in `products.volume_pricing_tiers`:
   - Tier 1: Minimum MOQ up to Threshold 1 (Base Wholesale Price).
   - Tier 2: Threshold 1 to Threshold 2 ($3\% - 5\%$ discount).
   - Tier 3: Threshold 2 and above ($7\% - 12\%$ discount).
3. The resulting effective price per piece is locked into `order_items.unit_price`.
4. The factory sourcing cost is captured into `order_items.buying_price_at_sale` for financial gross margin accounting.

### Coupon Validation & Application
- If a promo coupon code is provided, the engine queries the `coupons` table.
- Validates active date window (`starts_at` $\le$ now $\le$ `expires_at`), minimum spend threshold, usage limits, and customer assignment bindings.
- Applies percentage or fixed amount discount, capping the total at `discount_amount`.

### Freight & Shipping Cost Estimation
The system supports two international commercial shipping channels managed by [`ShippingManagerService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Shipping/ShippingManagerService.php):
1. **Aramex Air Express**:
   - High-speed international air courier for samples, small lots, and rapid replenishment.
   - Calculated using volumetric weight formula: $\text{Volumetric Weight (kg)} = \frac{L \times W \times H \text{ (cm)}}{5000}$.
   - Charged based on $\max(\text{Gross Weight}, \text{Volumetric Weight})$ against country-specific zone rate tables.
2. **Akij Sea Freight (FCL / LCL Container)**:
   - Ocean freight for high-volume container shipments dispatched via Chittagong Port (BDCGP).
   - Charged per cubic meter (CBM) or container load rates.

### Calculation Mathematical Formula
$$\text{Merchandise Subtotal} = \sum_{i=1}^{n} (\text{quantity}_i \times \text{effective\_unit\_price}_i)$$
$$\text{Taxable Amount} = \text{Merchandise Subtotal} - \text{Discount Amount}$$
$$\text{Grand Total (USD)} = \text{Taxable Amount} + \text{Shipping Estimate} + \text{Applicable VAT/Tax}$$

---

## 4. Authoritative Multidimensional State Machine

AYC decouples the order lifecycle across three database columns and one computed customer accessor:

```mermaid
stateDiagram-v2
    [*] --> Pending: Order Placed (status: pending, payment_status: pending)
    Pending --> PaymentSubmitted: Buyer Uploads TT Proof (payment_status: payment_submitted)
    PaymentSubmitted --> Processing: Admin Confirms Wire (payment_status: paid, status: processing)
    PaymentSubmitted --> PaymentFailed: Admin Rejects Wire (payment_status: failed)
    PaymentFailed --> PaymentSubmitted: Buyer Uploads Replacement Receipt
    Processing --> Shipped: Cartons Packed & Dispatched (status: shipped, fulfillment_status: shipped)
    Shipped --> Delivered: Consignment Cleared at Port (status: delivered, fulfillment_status: delivered)
    Pending --> Cancelled: Cancelled Before Payment (inventory NOT touched)
    Processing --> Cancelled: Admin Cancels Paid Order (inventory RESTORED)
```

### State Dimensions Matrix
| Dimension | Field / Location | Production Values | Description |
| :--- | :--- | :--- | :--- |
| **System Status** | `orders.status` (DB column) | `pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`, `refunded` | Primary administrative and warehouse fulfillment lifecycle. |
| **Payment Status** | `orders.payment_status` (DB column) | `pending`, `payment_submitted`, `paid`, `failed`, `refunded` | Financial settlement state against bank telegraphic transfers. |
| **Fulfillment Status** | `orders.fulfillment_status` (DB column) | `unfulfilled`, `processing`, `shipped`, `delivered`, `returned`, `partially_shipped` | Physical packaging and transport state. |
| **Customer Status** | `customer_status` (Eloquent Accessor) | `ORDER_PLACED`, `PAYMENT_PENDING`, `WAITING_FOR_APPROVAL`, `ORDER_CONFIRMED`, `ON_SHIPMENT` | Customer-facing simplified status. Note that delivery maps to `ON_SHIPMENT` in customer UI. |

### Accessor Computation Logic (`Order::getCustomerStatusAttribute`):
1. If `status === 'cancelled'`, returns `CANCELLED`.
2. If `payment_status === 'pending'`, returns `PAYMENT_PENDING` (or `ORDER_PLACED` right at checkout).
3. If `payment_status === 'payment_submitted'`, returns `WAITING_FOR_APPROVAL`.
4. If `payment_status === 'paid'` and `status` in `['confirmed', 'processing']`, returns `ORDER_CONFIRMED`.
5. If `status` in `['shipped', 'delivered']` or `fulfillment_status === 'shipped'`, returns `ON_SHIPMENT`.

---

## 5. Stock Deduction Timing & Invariants

> [!IMPORTANT]
> **Stock Deduction Timing Invariant**:
> Stock is **NOT** deducted when a buyer submits a storefront checkout order (`OrderController::store`).
> Physical inventory is deducted across `product_variants`, `inventories`, and `products` **ONLY** when an administrator verifies the wire payment receipt (`AdminOrderController::verifyPayment`) or at the physical counter during POS checkout (`AdminPosSaleService`).

### Rationale:
- B2B wire transfers take 24–72 hours to clear international banking SWIFT networks.
- Deducting stock on initial order submission would allow abandoned orders to freeze finite factory surplus lots, preventing other buyers from purchasing.
- When payment is verified, `$order->decrementInventory()` executes an atomic two-pass update inside a database transaction, acquiring `lockForUpdate` on all involved inventory rows.
- If an order is cancelled after payment verification, stock is restored **only if** `orders.inventory_decremented === true`.

---

## 6. The Order Placed Confirmation Modal (`CheckoutModal.tsx`)

Upon receiving HTTP 201 Created from `/api/v1/orders`, `CheckoutModal.tsx` transitions into the approved **Order Placed Confirmation Modal**:

```text
┌────────────────────────────────────────────────────────────────────────┐
│  ✔ Order Placed   [PAYMENT PENDING]          Ref: #AYN-20261030-WYUWFB │
├────────────────────────────────────────────────────────────────────────┤
│  Your order has been placed and is awaiting payment. Open your order   │
│  to view remittance details or upload your wire transfer proof.        │
│                                                                        │
│  Consignee: Global Garments GmbH (Hans Mueller)                        │
│  Destination: Hamburg, Germany (Destination Port: DEHAM)               │
│  Merchandise Value (3 items, 450 pcs): $3,850.00 USD                   │
│  Freight Estimate (Aramex Air Express): $297.50 USD                    │
│  Grand Total: $4,147.50 USD                                            │
│                                                                        │
│  COMMERCIAL DOCUMENTS                                                  │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ 📄 Proforma Invoice (PI)                             [Download]  │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ 📄 Product Offer Sheets                              [Download]  │  │
│  └──────────────────────────────────────────────────────────────────┘  │
├────────────────────────────────────────────────────────────────────────┤
│  [ Contact on WhatsApp ]         [ View Order & Submit Payment -> ]    │
└────────────────────────────────────────────────────────────────────────┘
```

### Document Download Invariants:
1. **Proforma Invoice (PI)**:
   - Primary action calls `orderServiceClient.downloadOrderCommercialDocumentPdf(order.id, 'PROFORMA_INVOICE')`.
   - If the backend request fails (e.g. network timeout), a client-side jsPDF fallback generates an emergency invoice preview to guarantee the buyer receives their banking instructions.
2. **Product Offer Sheets (Zero Client Fallback Rule)**:
   - Calls `orderServiceClient.downloadOrderCommercialDocumentPdf(order.id, 'OFFER_SHEET')`.
   - Strictly downloads the canonical pre-generated, compressed, merged PDF from the backend storage.
   - **Zero Client Fallback**: Client-side jsPDF re-generation for offer sheets is strictly eliminated to ensure absolute visual and layout parity with the buyer's purchase record.

---

## 7. Related Specifications & Architecture Guides

- **[docs/PAYMENTS_AND_INVENTORY.md](PAYMENTS_AND_INVENTORY.md)**: Wire transfer receipt processing, WebP transcoding, and atomic inventory decrement mechanics.
- **[docs/AUTHENTICATION_AND_VERIFICATION.md](AUTHENTICATION_AND_VERIFICATION.md)**: Email verification token lifecycle and checkout security gates.
- **[docs/PROFORMA_INVOICES.md](PROFORMA_INVOICES.md)**: Proforma Invoice generation and banking remittance details.
- **[docs/PRODUCT_OFFER_SHEETS.md](PRODUCT_OFFER_SHEETS.md)**: Pre-generation and multi-product merging pipeline.
- **[docs/DATABASE.md](DATABASE.md)**: Complete PostgreSQL schema definitions for `orders`, `order_items`, and `order_status_events`.
