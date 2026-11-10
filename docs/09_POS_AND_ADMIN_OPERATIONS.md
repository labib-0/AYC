# 09 — POS & Admin Operations

## 1. Point of Sale (POS) Showroom Terminal

The AYAAN CLOTHING Point of Sale (POS) terminal (`src/app/ayc/pos/page.tsx`) provides high-velocity wholesale checkout for physical factory showrooms, trade fairs, and export buyer sample visits in Dhaka.

```mermaid
flowchart TD
    subgraph CashierActions["Showroom Cashier / Operator"]
        ScanBarcode["Barcode Scanner / SKU Search Input"]
        SelectBuyer["Select Existing Buyer or Create Walk-in"]
        ApplyDiscounts["Apply Manual Discount or Coupon"]
        SelectTender["Select Payment Tender (Cash / Wire / Split)"]
    end

    subgraph POSTerminal["POS Terminal Logic (AdminPosSaleService)"]
        VerifyStock["Verify Available Warehouse Inventory"]
        OrderCalculation["OrderCalculationService Parity Check"]
        CreatePOSOrder["Create orders Record (order_source: 'pos')"]
        PersistSnapshots["Write order_items, Snapshots, & Deduct Stock"]
        PrintReceipt["Generate 80mm Thermal POS Receipt"]
    end

    ScanBarcode --> VerifyStock
    SelectBuyer --> OrderCalculation
    ApplyDiscounts --> OrderCalculation
    SelectTender --> CreatePOSOrder
    VerifyStock --> OrderCalculation --> CreatePOSOrder --> PersistSnapshots --> PrintReceipt
```

---

## 2. POS Customer Resolution & Walk-in Handling

Wholesale showroom buyers differ from online buyers in that physical visits frequently require immediate spot transactions. The POS terminal supports two customer modes:

### 2.1 Registered Wholesale Buyer Lookup
- Search by company name, buyer name, phone number, or email.
- Automatically imports corporate tax IDs, established pricing tiers, and existing billing coordinates.

### 2.2 Walk-in Showroom Guest Mode
- For spot cash purchases, the cashier can create a quick walk-in customer profile requiring only a Name and Phone Number.
- Email address is optional (`orders.user_id` is set to the created guest or a designated generic showroom user).
- **Audit Tracking**: The order explicitly records `orders.operator_id` pointing to the authenticated staff member who processed the transaction.

---

## 3. Barcode Scanning & Item Addition

- **Hardware Compatibility**: Standard USB and Bluetooth HID barcode scanners (Honeywell, Zebra) stream barcode strings followed by an `Enter` key event.
- **Barcode Resolution**: Matches against `product_variants.barcode` or `product_variants.sku`.
- **Duplicate Scan Behavior**: Scanning an item already in the active register cart automatically increments its quantity by 1 pre-pack or specified unit increment.
- **Live Inventory Guard**: If the scanned quantity exceeds available warehouse inventory, the POS interface emits an audible alert and displays a visual warning (`"Insufficient stock on hand"`), preventing overselling.

---

## 4. Financial Calculations & Tender Methods

The POS terminal uses `App\Services\Order\AdminPosSaleService` which directly delegates to `OrderCalculationService`, guaranteeing mathematical calculation parity between online and offline commerce:

### 4.1 Discounts & Promotions
- **Manual Staff Discounts**: Cashiers with authorized permissions can apply an ad-hoc line-item or order-level discount (`percentage` or `flat amount`).
- **Coupon Application**: Promotional coupon codes can be entered; manager commissions are calculated and attributed identically to storefront orders.

### 4.2 Supported Tender Methods
1. **Cash**: Immediate physical currency tender. Computes tendered amount and change due.
2. **Bank Wire / Showroom TT**: Instant bank wire transfer initiated in the showroom. Allows cashiers to upload a photo of the wire receipt directly on the POS screen.
3. **Card / POS Terminal**: Point-of-sale credit/debit card swipe.
4. **Split Tenders**: Supports multi-tender transactions (e.g., $1,000 order paid via $400 cash + $600 immediate wire transfer).

---

## 5. POS Order Persistence & Receipt Generation

Upon transaction completion (`POST /api/v1/admin/pos/orders`):
1. An `orders` record is created with `order_source = 'pos'` and `payment_status = 'verified'` (for cash/card) or `'receipt_uploaded'` (for wire).
2. Physical inventory is decremented immediately.
3. The register renders a clean, printable **80mm Thermal Receipt** featuring:
   - Official AYC corporate Dhaka header and contact details.
   - Cashier name and register terminal ID.
   - Style codes, variant sizes/colors, quantities, and line totals.
   - Tender breakdown (Cash tendered, change, bank reference).
   - QR code linking to digital order verification.

---

## 6. Administrative Operations & Operational Hubs

### 6.1 Executive Admin Dashboard (`/ayc/dashboard`)
- **Real-Time Financial Metrics**: Gross sales volume, net sales, estimated gross margins, and active orders.
- **Low-Stock Alert Feed**: Highlights styles with inventories falling below 50 pieces.
- **Pending Wire Verification Feed**: Surfaced queue of wholesale buyers awaiting payment approval.

### 6.2 Order Management Hub (`/ayc/orders`)
- **Granular Filters**: Filter by date range, order source (`storefront`, `pos`), status (`pending_payment`, `processing`, etc.), and payment state.
- **Wire Slip Modal**: Inspect buyer-uploaded wire transfer receipts, view bank coordinates, and approve or reject payments with one click.
- **Fulfillment Operations**: Add freight carrier tracking numbers, generate Commercial Invoices, and trigger customer status notification emails.

### 6.3 Full-Page Inventory Hub (`/ayc/products/stock` & `/ayc/inventory`)
- Unified table displaying all published and draft styles.
- Live inline stock adjustments with mandatory audit reason logging (`admin_inventory_adjustments`).
- Visual indicators for variant-backed vs variantless stock records.
