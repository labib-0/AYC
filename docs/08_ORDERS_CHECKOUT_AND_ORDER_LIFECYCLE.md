# 08 — Orders, Checkout & Order Lifecycle

## 1. Wholesale Checkout & Order Processing Flow

The AYAAN CLOTHING order lifecycle manages complex international export transactions, wholesale quantity verification, minimum order quantity (MOQ) gating, and multi-currency commercial invoicing.

```mermaid
stateDiagram-v2
    [*] --> CartPreparation
    CartPreparation --> ValidationGate : Checkout Initiated
    
    state ValidationGate {
        EmailVerified : Assert email_verified_at != null
        StockAvailable : Lock & Verify Inventory (SELECT FOR UPDATE)
        MOQMet : Verify Minimum Order Quantities
        PriceTierResolved : Calculate Volume Tiers & Discounts
    }

    ValidationGate --> OrderCreation : Transaction Committed
    
    state OrderCreation {
        InsertOrder : Write orders Table (status: 'pending_payment')
        InsertItems : Write order_items Table (Snapshots)
        DeductStock : Decrement Warehouse Inventories
        SnapshotCommission : Persist Manager Commission & Pieces
    }

    OrderCreation --> PaymentPending : Proforma Invoice Generated
    PaymentPending --> ReceiptUploaded : Buyer Uploads SWIFT Wire Receipt
    ReceiptUploaded --> PaymentVerified : Admin Verifies Bank Wire
    PaymentVerified --> Processing : Factory Fulfillment & Packaging
    Processing --> Shipped : Master Cartons Dispatched (Tracking Added)
    Shipped --> Delivered : Consignment Cleared Port & Received
    
    PaymentPending --> Cancelled : Timeout / Buyer Cancellation (Stock Restored)
    ReceiptUploaded --> Cancelled : Wire Rejected / Failed
    Processing --> Refunded : Quality Discrepancy / Return
```

---

## 2. Order Calculation Engine (`OrderCalculationService`)

All financial totals are calculated centrally in `App\Services\Order\OrderCalculationService` to maintain 100% calculation parity between storefront checkout, admin order drafting, and physical POS sales.

### 2.1 Canonical Financial Formula
$$\text{Gross Subtotal} = \sum_{i=1}^{n} (\text{unit\_price}_i \times \text{quantity}_i)$$
$$\text{Customer Discount} = \text{Coupon Discount} + \text{Manual Admin Discount}$$
$$\text{Net Merchandise Subtotal} = \max(0, \text{Gross Subtotal} - \text{Customer Discount})$$
$$\text{Shipping Total} = \text{Base Freight} + (\text{Cartons} \times \text{Carton Fee}) + (\text{Total CBM} \times \text{CBM Rate})$$
$$\text{Tax Total} = \frac{\text{Net Merchandise Subtotal} \times \text{Tax Rate}}{100}$$
$$\mathbf{Total\ Amount} = \text{Net Merchandise Subtotal} + \text{Shipping Total} + \text{Tax Total}$$

### 2.2 Execution Order & Transaction Boundaries
When a buyer submits an order (`POST /api/v1/orders`):
1. **Idempotency Verification**: Checks `order_idempotency_keys` table using client-supplied UUID header `X-Idempotency-Key` to reject accidental double-submissions.
2. **Identity Verification**: Asserts that the authenticated buyer's `email_verified_at` is non-null.
3. **Database Transaction (`DB::transaction`)**:
   - Acquires pessimistic locks on inventory records (`SELECT ... FOR UPDATE`).
   - Asserts available inventory exceeds requested line quantities.
   - Calculates effective volume pricing tiers per style.
   - Computes customer discount and bounds it by `max_discount` and subtotal.
   - Invokes `CouponManagerCommissionService` to compute flat or per-piece manager commissions.
   - Creates the parent `orders` record.
   - Creates child `order_items` records with snapshots of `buying_price_at_sale` and `package_breakdown`.
   - Decrements available quantities in `inventories`.
   - Increments coupon `used_count`.
4. **Post-Commit Dispatch**: Dispatches the asynchronous email job `OrderCreatedNotification` to Redis queue `emails`.

---

## 3. Order Status State Machine & Transitions

Orders transition through rigorous commercial fulfillment states recorded in `order_status_events`:

| State | Allowed Transitions | Invariant & Actions |
|---|---|---|
| **`pending_payment`** | `receipt_uploaded`, `cancelled` | Default state for international wire orders. Stock is decremented and held. Proforma Invoice available. |
| **`receipt_uploaded`**| `payment_verified`, `cancelled` | Buyer has uploaded a SWIFT bank wire receipt image/PDF. Admin receives verification prompt. |
| **`payment_verified`**| `processing`, `cancelled` | Export finance department has confirmed receipt of funds in corporate bank account. |
| **`processing`** | `shipped`, `cancelled`, `refunded` | Factory floor is packing master export cartons, applying shipping marks, and preparing Bill of Lading. |
| **`shipped`** | `delivered`, `cancelled` | Consignment handed to freight carrier (Aramex, Akij Ocean, or DHL). Tracking number assigned. Line items can be marked Delivered individually. |
| **`delivered`** | `cancelled` *(Super Admin Only)*, `refunded` | Goods arrived at destination port or customer warehouse. Commercial export cycle completed. Can only be cancelled by Super Admin with physical return verification. |
| **`cancelled`** | *Terminal* | Order voided. Held or returned warehouse stock is atomically restored. Attributed manager commission is zeroed out. |
| **`refunded`** | *Terminal* | Formal credit note issued. Commercial accounting reversals recorded. |

---

## 4. Payment Methods & Wire Verification Lifecycle

Global B2B wholesale orders settle via three primary payment pathways:

### 4.1 SWIFT International Bank Wire (T/T)
- **Workflow**: The primary settlement method for cross-border container and air cargo shipments.
- **Coordinates**: The platform issues designated multi-currency banking coordinates (IBAN, SWIFT BIC, Beneficiary Name, Routing Number) on the Proforma Invoice.
- **Wire Slip Upload**: The buyer uploads their bank wire confirmation slip via `/dashboard/orders/[id]` or `/order-access/[reference]`. Uploads undergo automatic WebP/PNG sanitization.

### 4.2 Showroom POS Cash & Immediate Bank Transfer
- Used exclusively by showroom cashiers on the `/ayc/pos` terminal for physical walk-in wholesale buyers. Supports split tenders (e.g., partial cash + partial immediate wire).

### 4.3 Payment Receipts & WebP Compression
Customer wire receipts are uploaded via `POST /api/v1/customer/orders/{id}/payment-receipt`:
- Enforces a 5MB payload ceiling.
- Compresses JPEG/PNG files into high-density WebP format using `Intervention/Image`.
- Saves file path in `payments` table and transitions order to `receipt_uploaded`.

---

## 5. Export Commercial Document Suite

Orders trigger automated generation of canonical export commercial documentation:

```mermaid
graph TD
    OrderCreated["Order Created in Database"]
    
    subgraph DocGeneration["Document Compilation Suite"]
        GenPI["ProformaInvoiceService<br/>Compiles Dynamic PI PDF<br/>(Banking Coordinates, Item Breakdown, Seal)"]
        GenCI["CommercialInvoiceService<br/>Compiles Final CI & Packing List<br/>(HS Codes, Carton Dimensions, Gross KG)"]
        FetchOfferSheet["PdfMergerService<br/>Fetches Pre-generated Offer Sheet PDFs<br/>From Shared Disk Cache"]
    end

    subgraph OutputParity["SHA-256 Byte Parity Deliverables"]
        BrowserPDF["Browser Download Stream<br/>(/api/v1/orders/{id}/proforma-invoice)"]
        EmailPDF["Transactional Email Attachment<br/>(OrderEmailService)"]
    end

    OrderCreated --> GenPI
    OrderCreated --> GenCI
    OrderCreated --> FetchOfferSheet
    GenPI --> BrowserPDF
    GenPI --> EmailPDF
    FetchOfferSheet --> EmailPDF
```

### 5.1 Proforma Invoice (PI)
- A dynamic, legally binding pre-shipment export invoice generated via `ProformaInvoiceService` using Dompdf.
- **Validity Period**: Strictly **7 calendar days** from issuance date (`pi_expiry_at = pi_issue_at + 7 days`). Displayed dynamically as `7 Days (M d, Y)` across all view and download pipelines.
- **Consignee Representation**: Resolves authoritative full country name from ISO 3166-1 alpha-2 codes (e.g., `BD` -> `Bangladesh`) via `DocumentHelper::resolveCountryName()`, eliminating any hardcoded `US` fallback.
- **Financial Reconciliation**: Clearly delineates Goods Subtotal, Applicable Discounts, Net Merchandise Total, Shipping & Freight status (Excluded / Confirmed), Applicable Export Duties & Taxes (5%), and Total Payable Amount matching `$order->total_amount`.
- **Canonical Filename**: Uses prefix `AYC_Proforma_Invoice_{piNumber}.pdf` (e.g. `AYC_Proforma_Invoice_PI-2026-EKGUQI.pdf`), preventing duplicate `PI_PI-` tokens.
- **Features**: AYC official corporate header, buyer corporate tax registration, detailed style lines, carton breakdown, declared Incoterms (FOB Dhaka, CIF Destination), designated SWIFT banking coordinates, and an authoritative digital seal.

### 5.2 Product Offer Sheet Merging
- Canonical 2–3-page product specification sheets are pre-generated by `ProductOfferSheetService` and cached on disk.
- When an order contains multiple products, `PdfMergerService` dynamically merges the Proforma Invoice and the corresponding Product Offer Sheets into a single comprehensive commercial export bundle.

### 5.3 SHA-256 Byte Parity Invariant
> [!IMPORTANT]
> The exact PDF artifact downloaded by the buyer in their browser dashboard must be bit-for-bit identical to the PDF attached to transactional order emails and stored on disk. Byte parity is verified in CI via SHA-256 checksum assertions. Filenames across disk cache, email attachments, and dashboard downloads are strictly unified under `AYC_Proforma_Invoice_{piNumber}.pdf`.

---

## 6. Transactional Order Email Lifecycle

Transactional notifications are orchestrated by `App\Services\Mail\OrderEmailService` and tracked in `order_email_dispatches`:
- **Dispatched Triggers**:
  1. `Order Created`: Dispatches Proforma Invoice and wire payment instructions.
  2. `Payment Receipt Uploaded`: Notifies finance staff of pending wire verification.
  3. `Payment Verified`: Confirms receipt of funds and transitions order to production/packing.
  4. `Order Shipped`: Dispatches freight carrier tracking links and Commercial Invoice.
  5. `Order Cancelled`: Confirms cancellation and stock release.
- **Audit Logging**: Every email dispatch records `order_id`, `recipient_email`, `email_type`, `sent_at`, and `status` (`'sent'`, `'failed'`) to guarantee zero duplicate transactional emails.

---

## 7. Super Admin Delivered-Order Cancellation & Warehouse Restocking

> [!CRITICAL]
> **Super Admin Exclusivity & Physical Return Invariant**:
> In standard B2B commerce, delivered orders represent completed legal title transfers and off-premise physical inventory. To prevent unauthorized inventory manipulation or premature stock inflation, **ONLY a Super Administrator (`users.is_super_admin === true`)** may cancel an order that is in the `'delivered'` state.

### 7.1 Cancellation Authorization Matrix
- **Regular Admins & Operations Staff**: Strictly barred from cancelling delivered orders (`HTTP 403 Forbidden`). Cancellation action is hidden from UI.
- **Customers & Buyers**: Strictly barred from cancelling delivered orders (`HTTP 403 Forbidden`).
- **Super Administrators**: Permitted to cancel delivered orders ONLY when providing:
  1. A mandatory descriptive cancellation audit reason (`reason: string`).
  2. An explicit physical receipt certification flag (`confirm_physical_receipt: true`).

### 7.2 Physical Restocking & Audit Trail
When a Super Admin confirms cancellation:
1. `Order::restoreInventory(isDeliveredReturn: true)` atomically increments `warehouses` stock and `product_variants.stock` using historical line item breakdowns.
2. An audit adjustment is recorded in `admin_inventory_adjustments` attributed to the Super Admin.
3. Order metadata is updated with:
   - `payment_details.inventory_restored = true`
   - `payment_details.delivered_return_confirmed = true`
   - `payment_details.delivered_return_restored_at = <timestamp>`
4. **Financial Decoupling**: Order cancellation physical restock does NOT automatically issue cash or wire refund; financial accounting reversals remain independently managed via the formal Refund / Credit Note lifecycle.

---

## 8. Product Line-Item Delivery Tracking & Parent Order Aggregation

Global wholesale orders frequently ship in staggered consignments or multi-carton air/ocean batches. Authorized admins can deliver individual product lines within an order:

- **Endpoint**: `PATCH /api/v1/admin/orders/{id}/items/{itemId}/delivery`
- **Permissions**: Requires `order.update_status`, `order.update_fulfillment`, `order.mark_delivered`, or Super Admin status.

### 8.1 Parent Fulfillment Aggregation Logic
1. **0 Items Delivered**: Parent order remains `status: 'shipped'`, `fulfillment_status: 'shipped'`. Canonical customer status is `ON_SHIPMENT`.
2. **Partial Delivery (1 to $N-1$ of $N$ items delivered)**:
   - Target item updated to `fulfillment_status: 'delivered'`, `delivered_at: now()`, `delivered_by_admin_id: $admin->id`.
   - Parent order `fulfillment_status` transitions to `'partial'`.
   - Parent order `status` strictly remains `'shipped'`.
   - Customer canonical lifecycle status strictly remains `'ON_SHIPMENT'`.
   - Computed `delivery_summary` exposes:
     - `total_items`: Total distinct style lines.
     - `delivered_items`: Count of delivered lines.
     - `remaining_items`: Count of styles still in transit.
     - `is_partially_delivered: true`.
     - `all_delivered: false`.
3. **Full Delivery ($N$ of $N$ items delivered)**:
   - Final line item marked delivered.
   - Parent order status automatically transitions to `status: 'delivered'`.
   - Parent order fulfillment status automatically transitions to `fulfillment_status: 'delivered'`.
   - Customer canonical status automatically transitions to `'DELIVERED'`.
   - Customer delivery notification dispatched.
   - `delivery_summary.all_delivered: true`, `is_partially_delivered: false`.

---

## 9. Customer Canonical Lifecycle & Presentation

The customer dashboard presents an authoritative, simplified 6-stage lifecycle (`CANONICAL_TIMELINE_STAGES`):
1. **`ORDER_PLACED`**: Order recorded; awaiting payment selection.
2. **`PAYMENT_PENDING`**: Proforma Invoice generated; awaiting SWIFT wire or payment slip.
3. **`WAITING_FOR_APPROVAL`**: Payment slip submitted; under review by export finance.
4. **`ORDER_CONFIRMED`**: Payment confirmed or trade terms active; in factory production.
5. **`ON_SHIPMENT`**: Master cartons dispatched; tracking active. Displays `"Partially Delivered (X/Y styles)"` when partial items have arrived.
6. **`DELIVERED`**: All product styles delivered and accepted.
- **`CANCELLED`**: Terminal cancellation state. If inventory was restocked post-delivery, explicitly indicates *"Physical return verified: Super Admin confirmed warehouse receipt and restocked returned merchandise."*

---

## 10. Strict Separation of Consignment Dispatch from Delivery Confirmation

Under the wholesale export commerce model, creating a consignment or booking with a carrier means the goods have been packed and dispatched from the export facility—**not** that the consignee has received them.

### 10.1 Key Operational Directives
1. **Consignment Creation Advances Strictly to Stage 05**:
   - Generating carrier consignments (e.g. Aramex AWB) records tracking details and transitions order fulfillment to `shipped` and canonical customer status to `ON_SHIPMENT`.
   - Consignment creation **must never** set order or fulfillment status to `delivered`, must never set `delivered_at`, and must never complete Stage 06.
2. **Carrier Tracking Does Not Automatically Advance Canonical Status**:
   - When Aramex Tracking API reports `Delivered`, the service updates `carrier_status = 'Delivered'` and `last_carrier_update = now()`, but strictly retains canonical `status = 'shipped'`, `fulfillment_status = 'shipped'`, and customer canonical status `ON_SHIPMENT`.
   - Carrier status and administrator-confirmed delivery status remain separate concepts.
3. **Manual Delivery Confirmation Gate**:
   - Transitioning an order to `DELIVERED` requires explicit administrative action via `Mark Order as Delivered`.
   - Requires `order.mark_delivered` permission or Super Admin authority.
   - Must pass through confirmation modal with prompt: *"Are you sure this order has actually been delivered to the consignee? Confirming this action will complete the order delivery stage."*
   - Server-side transition validation strictly rejects direct transitions from `pending`, `confirmed`, or `processing` to `delivered` (HTTP 422: *"Order must be dispatched on shipment (Stage 05) before delivery can be confirmed."*).
   - Audit events record the confirming administrator's identity and timestamp.
