# AYC Unresolved Business Decisions Register

**Document Status**: Authoritative Engineering Register  
**Pinned Production Baseline**: `38afbff0ca45f468b0f4fff685dc8175936d09cc` (`release_20261115_080647_38afbff` on VPS `200.97.169.230`)  
**Audit Branch**: `audit/pr44-pr45-final-verification-and-hardening` (`e63ef1b`)  
**Date**: 2026-11-16  
**Policy**: Strict zero-speculation mandate. Where business domain decisions cannot be safely inferred from source code without client confirmation, they are registered here with concrete technical options and impact analysis.

---

## Decision 1 — Proforma Invoice (PI) Contract Validity Duration

### Status: APPROVED — 7 DAYS (Authoritative Client Decision Confirmed in Phase 6)

### Conflicting Requirements & Historical Documentation (Superseded)
- **Superseded Configuration Default**: `AdminDocumentSettingsController.php` previously defaulted to `SystemSetting::get('pi_validity_days', 15)` and the Admin UI presented 15 days as default.
- **Rendered PDF Template**: `backend/resources/views/pdf/proforma-invoice.blade.php` explicitly rendered:
  ```blade
  $validityDate = date('M d, Y', strtotime($doc['validUntil'] ?? '+7 days'));
  <div class="meta-label">VALIDITY</div>
  <div class="meta-val meta-val-red">7 Days ({{ $validityDate }})</div>
  ```
- **Business Rule ORDER-005**: Documented Proforma Invoice validity strictly as 7 calendar days from issuance.
- **Offer Sheet Fixed Validity**: `ProductOfferSheetService.php` and `OfferSheetService.php` enforce `DEFAULT_VALIDITY_DAYS = 7` with label `"VALIDITY: 7 DAYS"`.

### Authoritative Implementation (Phase 6 Finalization)
- **Client Confirmation**: The client explicitly confirmed: **Proforma Invoice validity is 7 calendar days**.
- **Unified Architecture**:
  1. `ProformaInvoiceService::DEFAULT_VALIDITY_DAYS = 7` established as the single source of truth.
  2. `AdminDocumentSettingsController` dynamic fallback unified to `SystemSetting::get('pi_validity_days', ProformaInvoiceService::DEFAULT_VALIDITY_DAYS)`.
  3. `DocumentPreviewTab.tsx` canonical presentation default updated from 15 to 7 days.
  4. `Order::getCommercialDocument('PROFORMA_INVOICE')` calculates expiry as `now() + 7 days`.
  5. Blade template dynamically binds to `validityDays` (defaulting to 7 days) and displays `7 Days (formatted expiry date)`.
  6. Historical 15-day default is permanently superseded.

### Affected Components
- `backend/app/Services/Documents/ProformaInvoiceService.php`
- `backend/app/Http/Controllers/Api/V1/Admin/AdminDocumentSettingsController.php`
- `backend/resources/views/pdf/proforma-invoice.blade.php`
- `backend/app/Models/Order.php`
- `src/components/admin/document-management/DocumentPreviewTab.tsx`
- `docs/11_CONFIGURATION_REFERENCE.md`

### Implementation Status
**RESOLVED & IMPLEMENTED**. Approved by client in Phase 6. All application layers, controllers, models, PDF views, UI defaults, and test suites strictly enforce 7 calendar days.

---

## Decision 2 — Less than Container Load (LCL) Freight Consolidation

### Conflicting Requirements & Historical Documentation
- Client export specifications distinguish between Full Container Load (FCL: 20ft / 40ft HQ) and Less than Container Load (LCL).
- However, the repository contains no mathematical formula for volumetric cargo consolidation splits (CBM thresholds, port handling surcharges, or CFS fees) when orders fail to meet full container volumes.

### Actual Current Implementation in Deployed Code (`38afbff`)
- Freight charges for export orders are not computed via dynamic LCL algorithm.
- Instead, the administrator manually obtains freight quotes from clearing and forwarding (C&F) agents or couriers (Aramex / Akij Sea Shipping) and inputs the confirmed `shipping_fee` via `PATCH /api/v1/orders/{id}/shipping-quote` or during payment proof review.
- The system stores `shipping_fee` as a confirmed commercial settlement.

### Affected Components
- `backend/app/Services/Shipping/AkijSeaShippingService.php`
- `backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`
- `backend/app/Services/Commercial/CommercialInvoiceService.php`

### Business Consequences
- Prevents automated instant freight estimation for small-scale wholesale buyers during initial checkout, requiring manual administrative quote issuance.

### Available Options
1. **Option A (Manual Quote Workflow — Existing)**: Continue requiring administrative quote entry for all wholesale freight.
2. **Option B (Automated Volumetric LCL Matrix)**: Client provides published CBM tiers from Chattogram Port (e.g. $\$120$/CBM minimum up to 5 CBM).

### Recommended Approach
Maintain **Option A** (authoritative administrative quoting) until the client provides official carrier contract rate sheets.

### Implementation Status
**Unspecified by Client**. No speculative algorithms implemented.

---

## Decision 3 — Multi-Currency Exchange Rate & Letter of Credit (LC) Accounting

### Conflicting Requirements & Historical Documentation
- Platform configuration defines `bank_currency = 'USD'`.
- European and UK buyers frequently request billing and Proforma Invoices in EUR (€) or GBP (£).
- Historical documentation mentioned multi-currency banking and Letter of Credit (LC) payment milestones (e.g. 30% advance T/T, 70% against Bill of Lading or LC at sight).

### Actual Current Implementation in Deployed Code (`38afbff`)
- The deployed database stores all order financial figures (`subtotal`, `total_amount`, `shipping_fee`) in a single currency column per order (defaulting to `USD`).
- Payments table records `currency VARCHAR(10) DEFAULT 'USD'`.
- There is no automated central bank exchange rate API integration (e.g. European Central Bank or OpenExchangeRates) in the active production release.
- LC milestones are handled administratively via order status notes rather than automated split-payment ledgers.

### Affected Components
- `backend/app/Models/Order.php`
- `backend/app/Models/Payment.php`
- `backend/app/Services/Orders/TaxCalculationService.php`
- `backend/app/Services/Commercial/CommercialInvoiceService.php`

### Business Consequences
- Processing non-USD payments requires manual administrative conversion and entry into the payment receipt record.

### Available Options
1. **Option A (Strict USD Standard — Existing)**: All wholesale contracts and commercial invoices remain denominated in USD. International buyers bear bank conversion costs.
2. **Option B (Multi-Currency Dynamic Conversion)**: Integrate daily automated foreign exchange rate updates and store exchange rate snapshots on orders at placement.

### Recommended Approach
Maintain **Option A** for baseline export compliance until client requests multi-currency accounting.

### Implementation Status
**Unspecified by Client**.

---

## Decision 4 — Inventory Reservation Lifecycle Policy

### Conflicting Requirements & Historical Documentation
- Earlier architectural documentation described a `reserved_quantity` column on the `inventories` table, asserting that inventory is "reserved" at checkout and released if unconfirmed.
- However, migration `2026_09_29_070000_remove_reserved_quantity_from_inventories_table.php` permanently dropped the `reserved_quantity` column.

### Actual Current Implementation in Deployed Code (`38afbff`)
- Physical stock is **never decremented at checkout**.
- Stock deduction occurs strictly when:
  1. An administrator approves a payment proof via `OrderController::reviewPaymentProof` (`$order->decrementInventory(...)`).
  2. An in-person counter transaction is executed via Point of Sale (`PosController::checkout`).
- Row-level locking (`lockForUpdate()`) protects concurrent payment approvals from race conditions.
- If two buyers order 500 units when 600 are in stock:
  - Both orders are created in `pending_payment` status.
  - The first buyer who submits verified payment receives approval, reducing stock to 100.
  - When the administrator reviews the second buyer's payment, `decrementInventory()` detects that requested quantity (500) exceeds available stock (100) and throws a validation exception, preventing physical overselling.

### Affected Components
- `backend/database/migrations/2026_09_29_070000_remove_reserved_quantity_from_inventories_table.php`
- `backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`
- `backend/app/Models/Order.php`
- `backend/app/Models/Inventory.php`

### Business Consequences
- Wholesale garment buyers often take 1 to 5 business days to execute international bank wire transfers. Reserving physical inventory for days without payment risks tying up limited factory warehouse stock for abandoned carts.

### Available Options
1. **Option A (Current Production Invariant)**: No checkout reservation. Stock decrement strictly upon payment approval or POS capture. Protects factory from locked uncommitted stock.
2. **Option B (Time-Limited Soft Reservation)**: Introduce a short-lived reservation (e.g. 48-hour TTL) with automated Redis expiration.

### Recommended Approach
Maintain **Option A** as the core platform invariant. It reflects the reality of international B2B wire transfers and protects factory working capital.

### Implementation Status
**Verified Production Behavior**. Documentation updated to reflect the removal of `reserved_quantity`.

---

## Decision 5 — Dual-Ledger Settlement: Customer Collectible vs Commercial Invoice Shipping

### Conflicting Requirements & Historical Documentation
- Standard B2C e-commerce systems add shipping fees directly to the customer's cart and online checkout balance.
- Historical bug reports noted that administrators were confused because the customer's dashboard showed `$4,865.50` due, while the Commercial Invoice PDF showed `$5,045.50`.

### Actual Current Implementation in Deployed Code (`38afbff`)
- **Dual-Ledger Rule**:
  - Customer Collectible Balance = `Net Merchandise Value` (Wholesale Subtotal − Discounts + Tax). Freight is excluded from the customer's collectible debt on the storefront portal.
  - Commercial Invoice (Export Customs Document) = `Net Merchandise Value + Confirmed Shipping Fee`.
  - For Commercial Invoice settlement, when the administrator enters a shipping fee, that amount is treated as **confirmed, settled, and paid** by the clearing agent/freight forwarder.
  - Thus, `CI Total` = `$5,045.50`, `CI Amount Paid` = `$4,865.50 + $180.00 = $5,045.50`, and `Balance Due` = `$0.00`.
  - When `Balance Due <= $0.0001`, the row is completely suppressed from the PDF.

### Affected Components
- `backend/app/Services/Commercial/CommercialInvoiceService.php`
- `backend/resources/views/pdf/commercial-invoice.blade.php`
- `src/components/orders/OrderDetailsClient.tsx`
- `tests/commercial-invoice-settlement-and-hot-sale-audit.test.ts`

### Business Consequences
- Prevents double-charging customers for shipping fees that are settled through separate logistics consignments or factory-arranged CIF export terms.

### Available Options
1. **Option A (Existing Dual-Ledger Model)**: Customer pays merchandise value directly; factory settles freight with shipping line and reflects full landed cost on export CI.
2. **Option B (Unified Customer Collectible)**: Shipping fee added to customer debt on storefront; customer must wire merchandise + freight in a single transaction.

### Recommended Approach
Maintain **Option A**. It represents the verified implementation deployed in PR #44 and certified across production test suites.

### Implementation Status
**Verified Production Behavior**. Fully documented across all architecture guides.

---

## 6. Phase 3-6 Business Decisions & Approval Summary

During Phase 3–6 engineering certification, all registered business decisions were reviewed against production code and commercial contracts:
1. **Decision 1 (PI Validity Duration)**: **`APPROVED — 7 CALENDAR DAYS`**. Explicit client confirmation received in Phase 6. Implemented across `ProformaInvoiceService::DEFAULT_VALIDITY_DAYS = 7`, `AdminDocumentSettingsController`, `Order` model, `DocumentPreviewTab.tsx`, and Blade PDF view. The 15-day setting is permanently superseded.
2. **Decision 2 (LCL Freight Consolidation)**: Marked as **`UNSPECIFIED BY CLIENT`**. System maintains administrative manual quote entry (`Option A`).
3. **Decision 3 (Multi-Currency & LC Accounting)**: Marked as **`UNSPECIFIED BY CLIENT`**. Single-currency USD accounting is maintained in production database.
4. **Decision 4 (Zero Stock Reservation at Checkout)**: **`CONFIRMED INVARIANT`**. Verified in `tests/inventory-concurrency-and-payment-safety.test.ts`. Physical stock is deducted only at payment approval.
5. **Decision 5 (Dual-Ledger Settlement)**: **`CONFIRMED INVARIANT`**. Verified in `tests/financial-precision-and-rounding.test.ts`. Customer collectible excludes freight; CI export reflects landed settlement.
6. **Disaster Recovery (Off-site S3/GCS Replication)**: Marked as **`REQUIRES APPROVAL`**. Implementation-ready design completed; awaiting client bucket credentials and IAM provisioning.

