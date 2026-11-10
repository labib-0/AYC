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
| **`shipped`** | `delivered`, `cancelled` | Consignment handed to freight carrier (Aramex, Akij Ocean, or DHL). Tracking number assigned. |
| **`delivered`** | `refunded` | Goods arrived at destination port or customer warehouse. Commercial export cycle completed. |
| **`cancelled`** | *Terminal* | Order voided. Held warehouse stock is atomically restored. Attributed manager commission is zeroed out. |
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
