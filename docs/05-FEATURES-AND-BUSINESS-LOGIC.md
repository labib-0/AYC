> **Document:** `05-FEATURES-AND-BUSINESS-LOGIC.md` | **Audience:** Both | **Scope:** `Catalog sorting, three-tier pricing, single-pool inventory, checkout, POS custom quantities, order lifecycle, PDF documents, RFQs, coupons & CMS` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# Features & Business Logic

## 1. Wholesale Product Catalog, Pricing Tiers & Merchandising

### 1.1 Add/Edit Product Structure & Initial Stock — `Implemented`

- **Admin form layout:** The two-column `/efg27/products/new` and `/efg27/products/[id]` form places pricing above Product Media & Gallery and SEO. Products are uniquely identified by their auto-incrementing record `id`, `slug`, and `sku`. Bulk soft-delete moves products into `/efg27/products/trashed`; live catalog metrics retain their existing ordering, pricing, stock, and permission rules.
- **Single-pool initial stock creation (`ProductController::store`, `backend/app/Http/Controllers/Api/V1/ProductController.php:1230-1259`):**
  - Accepts `initial_stock` / `initialStock` / `initial_inventory.quantity` / `stock`, or sums explicit variant stocks (`variants[].stock`) when variants are provided (`>= 0`).
  - Creating a product with nonzero initial stock requires **`inventory.adjust`** permission via `AdminAuthorizationService::can()`, returning HTTP `403` otherwise `[CONFIRMED]`.
  - Under the unified single-pool inventory architecture, there is no active warehouse selection in backend inventory adjustment (`InventoryController::adjust`, `backend/app/Http/Controllers/Api/V1/Admin/InventoryController.php:231-310`), although `ProductPricingSection.tsx:5-16` still carries dormant TypeScript prop/type imports (`Warehouse`, `warehouses`, `selectedWarehouseId`, `canViewWarehouse`) `[CONFIRMED]`.

### Scheduled Deletion & Trash Retention

- The optional deletion timer accepts `scheduled_deletion_date` as `YYYY-MM-DD`. The selected day is inclusive in **Asia/Dhaka**; deletion becomes due at midnight starting the next day. For example, `2026-12-10` expires at `2026-12-10T18:00:00Z` (11 December, 00:00 Bangladesh time). Sending `null` disables it. Setting or changing the timer requires `product.delete`; an unchanged date can round-trip through ordinary edits.
- Public product queries and purchase checks enforce the cutoff immediately, even if the scheduler is late. Client cards, product detail, quick-add, and homepage caching use the same cutoff. `products:expire` runs every minute and moves due products to Trash; expired products no longer appear as active catalog entries.
- Ordinary single, bulk, and timed deletion retain products in Trash for **60 days**. `trash_expires_at` records the deadline; existing Trash receives a fresh 60-day grace period when the forward migration runs. `products:purge-trash` permanently removes expired Trash daily at **02:10 Asia/Dhaka**. The existing explicitly authorized permanent-delete operation remains available.
- Restoring within retention clears the old timer and deadline. Restoration requires publication permission and readiness to restore as published; otherwise the product returns as a draft. SKU or slug collisions still return `409`; expired retention returns `410`.
- Purging preserves order/quotation snapshots and inventory-adjustment audit rows. The inventory audit retains its actor, quantities, reason, and product snapshot even after its inventory foreign key becomes null. Shared or historically referenced media is not blindly removed from disk.

### 1.2 Three-Tier Wholesale Pricing Engine — `Implemented`

Both backend (`Product` model `backend/app/Models/Product.php:660-845` + `OrderCalculationService`) and storefront (`src/lib/product-pricing.ts`, `src/lib/pos-quantity.ts`) evaluate USD unit prices from four candidate tiers (`Standard`, `Bulk`, `Full Stock`, and optional custom `pricing_tiers`), **never** falling back to internal `cost_price` (`purchasePrice`) for buyer-facing display `[CONFIRMED]`:

1. **Default MOQ Card Price (`getDefaultEligibleMoqUnitPrice` / `Product::getEffectiveCustomerPrice`):** Resolves authoritative `moq_unit_price` / `standard_price` / `wholesale_price`, or the `pricing_tiers` bracket containing `moq`, before optional bulk/full-stock fallbacks (`src/lib/product-pricing.ts:21-84`) `[CONFIRMED]`.
2. **Lowest Eligible Unit Price (`Product::getLowestCustomerUnitPrice`, `Product.php:697-759`):** Computes `min(validPrices)` across:
   - Standard wholesale/MOQ tier price;
   - Bulk unit price **only when** `bulk_pricing_enabled = true`, `bulk_threshold > moq`, and `bulk_price > 0`;
   - Full-stock unit price **only when** `isFullStockEligible()` passes (`available_inventory >= moq`, or `> bulk_threshold` when bulk is enabled `[CONFIRMED]` in `ProductController.php:260-262` and `Product.php:776-823`).
3. **Quantity-Based Line Resolution (`Product::getUnitPriceForQuantity($quantity, $pricingMode)` & `resolvePosUnitPrice`):**
   - **Full Stock (`pricing_mode = 'full_stock'` or exact full stock quantity):** Eligible when available stock exceeds `bulk_threshold` (if bulk enabled) or `>= moq`; resolves `min(full_stock_price, applicable_normal_price)` (falling back to normal MOQ price when bulk is enabled and `availableStock <= bulk_threshold`) `[CONFIRMED]`.
   - **Bulk Tier:** Applies when `bulk_pricing_enabled = true` and `quantity >= bulk_threshold` `[CONFIRMED]`.
   - **Custom Volume Brackets (`pricing_tiers`):** First bracket where `min_quantity <= quantity <= max_quantity` (or `max_quantity IS NULL`) `[CONFIRMED]`.
   - **Standard Fallback:** Product `wholesale_price` / `standard_price` `[CONFIRMED]`.
   - **Publishing validation (`ProductController::store:919,1264-1282`):** Published products require `full_stock_price > 0` and, when bulk pricing is enabled, `bulk_threshold > moq` and `bulk_price > 0` `[CONFIRMED]`.
4. **Sanitization & visibility:** `Product::sanitizeDescription()` strips unsafe elements (`script`, `style`, `iframe`, `object`, `embed`, `applet`) and all tag attributes, keeping only `<strong>, <b>, <em>, <i>, <u>, <p>, <br>`. `Product::scopeStorefrontVisible()` requires `status = 'published'`, `is_hidden_from_storefront = false`, and at least one positive customer-facing price `[CONFIRMED]`.

### 1.3 Product Position Sorting, Pinned Hierarchy & Storefront Alignment — `Implemented`

- **Manual `sort_order` + `Serial No.`:** Catalog products carry 1-based sequential `sort_order` values displayed as `Serial No.` in admin (`ProductController::reorder`, `ProductController::updatePosition`, `ProductCatalogOrderingService`, [`backend/app/Services/Catalog/ProductCatalogOrderingService.php`](../backend/app/Services/Catalog/ProductCatalogOrderingService.php)) `[CONFIRMED]`.
- **Sorting Rules A–D (`ProductController.php:432-445` & `ProductCatalogOrderingService.php:15-235`):**
  - **Rules A & B (Admin Ordering):** Across "All Products" and filtered admin views, **pinned products (`is_pinned = true` or `is_featured = true`) always render first** ordered by `COALESCE(pinned_order, featured_sort_order, sort_order, 0) ASC, id ASC`, followed by **unpinned products** in canonical catalog sequence (`sort_order ASC, id ASC`) `[CONFIRMED]`.
  - **Rule C (Auto-Insertion of Newly Published & Edited Published Unpinned Products):** `insertAtFirstUnpinnedPosition()` places both newly created/published unpinned products and already-published unpinned products edited by an admin at `targetPosition = activePinnedCount + 1`, atomically shifting affected earlier unpinned products down by `1` while leaving drafts, pinned products (`1..P`), and trailing ranks contiguous without gaps `[CONFIRMED]`.
  - **Rule D (Pin / Unpin Normalization):** Pinning appends a product to `max(pinned_order) + 1`, syncs `homepage_featured_products`, and runs `normalizeCatalogPositions()` under `lockForUpdate()` so pinned rows occupy `1..P` and unpinned rows occupy `(P+1)..N` with zero duplicates or gaps; unpinning removes the `homepage_featured_products` row and inserts the product at slot `P + 1` (`[CONFIRMED]`).
- **Storefront Featured Endpoint (`ProductController::featured`, `ProductController.php:551-719`):**
  - `default` mode uses `Product::query()->storefrontVisible()->whereNull('deleted_at')->authoritativeCatalogOrder()`, strictly mirroring the admin catalog order (`[CONFIRMED]`).
  - `best_deals` tab filters `is_hot = true` with `hot_until IS NULL OR hot_until > now()`, ordered by `created_at DESC`.
  - `new_arrivals` tab orders storefront-visible products by `created_at DESC` `[CONFIRMED]`.
  - Storefront homepage Shop-by-Brand / Category / Ticker ordering uses `HomepageOrderingService::normalizeSequence()` to deduplicate IDs and persist 0-based `sort_order` `[CONFIRMED]`.

### 1.4 RFQ Button Removal Note — `Implemented`

On `/products/[slug]` (`src/app/products/[slug]/ProductDetailView.tsx`), the former `#add-to-rfq-button` next to Add to Cart has been removed; purchasing actions retain Add to Cart, Wishlist, Copy Product Link, and Share Product, while custom quote submission remains accessible at `/rfq` `[CONFIRMED]`.

---

## 2. Cart, Checkout, B2B Terms & POS Workflows

### 2.1 Server-Authoritative Calculation & Anti-Tampering (`OrderCalculationService`) — `Implemented`

Every storefront checkout (`POST /api/v1/checkout/validate`, `POST /api/v1/orders`) and POS calculation (`POST /api/v1/admin/pos/calculate`, `POST /api/v1/admin/pos/orders`) runs through `OrderCalculationService::calculate()` (`backend/app/Services/Order/OrderCalculationService.php:35-515`) `[CONFIRMED]`:

1. **Product availability & cart mixing checks (`OrderController::store`, `OrderController.php:237-256`):** Rejects sold-out products (`is_sold_out`) and rejects mixing **Ready Stock** (`is_preorder = false`) with **Pre-Order** (`is_preorder = true`) items in the same order `[CONFIRMED]`.
2. **Whole-number & MOQ / quantity policy enforcement (`OrderCalculationService::validateLineQuantity`, `lines 480-514`):**
   - Full-stock purchases (`pricing_mode = 'full_stock'`) only verify `quantity <= totalStock`.
   - When `product.moq > 1`, rejects `quantity < product.moq`.
   - Under `QUANTITY_POLICY_STOREFRONT_WHOLESALE` (or any product with `package_allocations`), `quantity` must be an exact multiple of `MOQ` or `packageUnits` (`quantity % requiredMultiple === 0`).
   - Under **`QUANTITY_POLICY_ADMIN_POS_CUSTOM`** (used by `AdminPosSaleService` & mirrored in [`src/lib/pos-quantity.ts`](../src/lib/pos-quantity.ts)), piece-based products (`!has_package_allocations`) accept **any integer quantity** satisfying `moq <= quantity <= availableStock` without modulo-MOQ rejection (fixing POS custom entries such as `4,000 PCS` on a `300 MOQ` / `4,200 stock` SKU) `[CONFIRMED]`.
3. **Package allocation vs variant stock checks:** Package-assorted SKUs deduct across each `product_variant_id` in `getPackageBreakdownForQuantity()`; standard/variant SKUs track cumulative requested quantities per product and per variant across all order lines (`lines 121-181`) `[CONFIRMED]`.
4. **Tamper rejection (`lines 183-192`):** Computes authoritative USD unit price on the server and rejects client payloads whose `unit_price` deviates by more than `\$0.01` `[CONFIRMED]`.
5. **Taxable base invariant (`TaxCalculationService`, `backend/app/Services/Tax/TaxCalculationService.php:1-142`):** Baseline default tax rate is `0.00%` (`tax_is_enabled` + `tax_rate_percent` system settings, validated within `[0.00, 100.00]`). Tax applies strictly to `Net Merchandise Value = max(0, Subtotal - Discount)` — **shipping and other logistics charges are excluded from the taxable base** (`lines 94-140`) `[CONFIRMED]`.

### 2.2 Customer Checkout, B2B Net Terms & Idempotency — `Implemented`

- **Customer-only & bot protection:** `OrderController::store()` (`backend/app/Http/Controllers/Api/V1/OrderController.php:185-330`) requires `role = 'customer'`, runs `NativeBotProtectionService` (`order-checkout`), supports `X-Idempotency-Key` / `idempotency_key` deduplication, requires resolvable ISO destination country (`SHIPPING_COUNTRY_REQUIRED` / `INVALID_SHIPPING_COUNTRY` using `DocumentHelper::ISO_COUNTRY_NAMES`, falling back to user's saved default address), and validates payment method `[CONFIRMED]`.
- **B2B Payment Terms (`net_30`, `net_60`, `terms`):** Allowed only when `user.b2b_approval_status === 'approved'` and `user.b2b_payment_terms` is non-empty and not `'none'` (`OrderController.php:260-266`) `[CONFIRMED]`.
- **Email verification conflict `[CONFLICTING]`:** See [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md#22-customer-registration--email-verification--implemented) — `EnsureEmailIsVerified` is not attached to `POST /api/v1/orders`.

### 2.3 Admin POS Workflow (`PosController` & `AdminPosSaleService`) — `Implemented`

- **Decommissioned walk-in endpoint:** `GET /api/v1/admin/pos/customers/walkin` returns **HTTP `410 Gone`** — generic walk-in POS customers are prohibited; every POS order must belong to an identifiable customer record (`PosController.php:27-33`) `[CONFIRMED]`.
- **Quick customer lookup/creation:** `POST /api/v1/admin/pos/customers` matches existing customers case-insensitively by `email` or normalized phone suffix (`>= 7` digits) before creating a new `customer` record (`AdminPosSaleService.php:58-100`) `[CONFIRMED]`.
- **Discounts & tax override:** Cashiers require `pos.create` to place POS orders and `pos.discount` for manual discounts; single-pool stock is atomically deducted inside a DB transaction `[CONFIRMED]`.

### 2.4 Product-Specific Per-Piece Shipping Pricing (`ProductShippingPricingService`) & Mandatory Product Packaging — `Implemented`

1. **Product-specific USD-per-piece pricing (`products` + `product_shipping_country_rates`, `NUMERIC(18,8)`):** Replaced legacy global `$12.00/kg` weight multiplication on all new customer quotes, carts, and checkouts with explicit product-level per-piece shipping rates stored at `NUMERIC(18,8)` precision (`2026_11_26_000007`): optional product defaults (`shipping_door_to_door_default_usd`, `shipping_sea_cargo_default_usd`, `shipping_fob_default_usd`, never prefilled, blank/`null` never treated as `0`), plus optional ISO-2 country overrides in `product_shipping_country_rates` (`door_to_door_price_usd`, `sea_cargo_price_usd`, `fob_price_usd`, `UNIQUE (product_id, country_code)`). Country overrides apply **strictly and independently per method** with zero cross-application (`ProductShippingPricingService.php:10-22`) `[CONFIRMED]`.
2. **Three customer shipping methods & legacy preservation (`ProductShippingPricingService`):** Product pages, Cart, and Customer Checkout expose up to **three** customer shipping options (`[CONFIRMED]`):
   - **`door_to_door`** (*AYAAN-priced courier via Aramex / UPS*): resolves Country override (`door_to_door_price_usd`) -> Product default (`shipping_door_to_door_default_usd`) -> Unavailable.
   - **`sea_cargo`** (*AYAAN-priced Door-to-Door by Sea Cargo*, added in `2026_11_28_000001`): resolves independent positive Country override (`sea_cargo_price_usd > 0`) -> positive Product default (`shipping_sea_cargo_default_usd > 0`) -> Unavailable. When `null` or `<= 0`, `sea_cargo` is hidden/unavailable rather than fabricating `$0.00` shipping, and Sea Cargo aliases (`Door-to-Door by Sea Cargo`) are normalized before `door_to_door` (`ProductShippingPricingService.php:34-60`).
   - **`fob`** (*FOB — international shipping arranged by buyer*): **ALWAYS available** for every product with `$0.00` / excluded AYAAN shipping (`PRICING_MODEL_FOB = 'fob_discuss_directly'`).
   - Paid methods (`door_to_door`, `sea_cargo`) add `SUM(applicable_rate_per_piece * quantity)` once into checkout payable totals (`shipping_included_in_payable = true`, `shipping_pricing_model = 'per_piece_product'`). Customer checkout, cart shipping selection, `/shipping/quote`, `/checkout/validate`, and `/orders` reject `discuss_directly` / `manual` / `aramex`, while preserving historical legacy order snapshots (`shipping_pricing_model === null`) untouched `[CONFIRMED]`.
3. **Cart & checkout shipping reconciliation & PDP header country sync:** Browsing and adding products to cart remain permitted without pre-selecting a country or shipping method; selecting different `(shipping_method, shipping_country_code)` combinations for the same product/variant creates distinct `cart_items` rows (`shipping_method`, `shipping_country_code`, `applied_shipping_rate_usd`). On product detail pages, `ProductShippingEstimator` (`ProductCountryCombobox`) reads and bidirectionally synchronizes destination country (`DELIVER TO`) with the single shared `PreferencesContext` (`localStorage.ayaan_user_preferences`), displays only final applicable rates (omitting rate-source labels such as `GLOBAL DEFAULT` / country override badges), supports searchable full/partial names, ISO codes, dial codes, and common aliases (`UK` -> `GB`, `USA` -> `US`, `UAE` -> `AE`), and preserves existing cart-line snapshots unmodified when browsing country changes later. At checkout, uniform valid selections preselect directly (**Case A**), whereas conflicting (**Case B**) or incomplete (**Case C**) cart items require choosing ONE consolidated `(method, country)` applied once across all items (zero double-counting), validating per-item country/method availability and snapshotting onto `orders` and `order_items` (`shipping_method`, `shipping_country_code`, `shipping_rate_per_piece_usd`, `shipping_line_total_usd`) `[CONFIRMED]`.
4. **Logistics-only packaging metadata & legacy weight settings:** `ProductShippingPackageProfile` (`Pieces per Carton`, `Carton Count`, `Gross Weight per Carton`, optional `Net Weight`, `L × W × H` defaulting to `60×40×30 cm`) and carton calculations remain strictly logistics/document metadata decoupled from shipping fees. `shipping_rate_per_kg_usd` and `weight_shipping_enabled` remain in `system_settings` solely for historical legacy order compatibility (`#product-unit-weight-kg` removed from Admin product form) `[CONFIRMED]`.
5. **Mandatory packaging validation & optional shipping rates at publish (`ProductPackagingValidationService` & `POST /api/v1/products/bulk-publish`):** No product may be published (create, edit, restore, toggle, or bulk publish) without `carton_count >= 1`, positive master carton dimensions (`L × W × H > 0`), positive packaging weight (`gross_weight > 0 kg` or legacy unit weight), and—whenever `net_weight` is supplied—positive `net_weight > 0` satisfying **`net_weight <= gross_weight`** across all active package profiles (`ProductPackagingValidationService.php:14-185`). Missing Door-to-Door or Sea Cargo shipping rates **never** block publishing because `FOB` is always available for every product (`lines 19-20`). *(Historically, migration `2026_11_26_000006` moved existing published items to `draft` during initial shipping cutover.)* `[CONFIRMED]`
6. **Taxable base separation:** `TaxCalculationService` continues taxing strictly `Net Merchandise Value`, never `shipping_cost` `[CONFIRMED]`.

---

## 3. Order Lifecycle, Fulfillment, Cancellation, Returns & Refunds — `Implemented`

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> confirmed
    pending --> processing
    pending --> shipped
    pending --> cancelled
    pending --> refunded
    processing --> confirmed
    processing --> shipped
    processing --> cancelled
    processing --> refunded
    confirmed --> processing
    confirmed --> shipped
    confirmed --> cancelled
    confirmed --> refunded
    shipped --> delivered
    shipped --> refunded
    delivered --> returned: "Require non-empty reason + confirm_physical_receipt=true"
    delivered --> refunded
    delivered --> cancelled
    cancelled --> pending: "Reopen if NOT refunded, NOT returned, NOT partially restored"
    returned --> refunded
    refunded --> [*]
```

*Sources: `Admin\OrderController::updateStatus`, `markReturned`, `reopenOrder`, `processRefund` (`backend/app/Http/Controllers/Api/V1/Admin/OrderController.php:276-360,1745-2300`) `[CONFIRMED]`.*

Key lifecycle invariants enforced in code (`[CONFIRMED]`):
1. **Shipping bypass ban:** Direct status jump from `pending`, `confirmed`, or `processing` straight to `delivered` is excluded from `$validTransitions`; orders must traverse `shipped` (shipment/handover) before delivery (`Admin\OrderController.php:310-321`) `[CONFIRMED]`.
2. **In-transit cancellation safeguard:** Transitioning `shipped` -> `cancelled` is explicitly blocked (`422`) because carrier goods cannot be auto-restored to stock without physical receipt confirmation (`Admin\OrderController.php:330-332`) `[CONFIRMED]`.
3. **Physical return & inventory quarantine disposition (`markReturned`, `lines 1745-1825` & `Order.php:1191-1530`):** Eligible only for `delivered` orders (or `cancelled` orders with partially restored/unreconciled shipped items); requires non-empty `reason` (`>= 3` chars) and `confirm_physical_receipt = true`; applies `inventory_disposition` in `{'restock_sellable', 'quarantine_damaged', 'inspection_pending'}` tracked in `payment_details.quarantine_ledger` `[CONFIRMED]`.
4. **Cancelled order reopening (`reopenOrder`, `lines 1969-2035`):** Eligible only if `status === 'cancelled'`, **no** completed/manual refund exists, **not** previously delivered/returned, and **not** holding `inventory_partially_restored` / unreconciled shipped items (`422` otherwise) `[CONFIRMED]`.
5. **Refund guardrails (`processRefund`, `lines 2131-2290`):** Requires verified payments sum or positive `order.paid_amount` (`DomainException` if zero verified payments) and supports optional stock restoration upon verified refund `[CONFIRMED]`.
6. **Payment proof & webhook notes:** Customers upload payment receipts via `POST /api/v1/orders/{id}/payment-proof`, reviewed by `payment.receipt.verify` / `reject` admins (`Admin\OrderController::reviewPaymentProof`), creating immutable audit `OrderStatusEvent` records; `POST /api/v1/payments/webhook` (`PaymentWebhookController`) enforces fail-closed (`503`) secret configuration, constant-time HMAC / Stripe `t=,v1=` signature verification (`403`), authoritative amount/currency matching (`422`), and idempotent transaction replay guards (`SEC-01` remediated) `[CONFIRMED]`.

---

## 4. Commercial Export Documents & Byte-Parity Architecture — `Implemented`

### 4.1 Supported Documents & Payment Gating

`GET /api/v1/orders/{id}/documents/{docType}` and `/pdf` (`OrderController::document`, `OrderController.php:1335-1455`) serve both JSON payloads and binary PDFs (`format=pdf`, inline or attachment):
- **Buyer-always-available:** `OFFER_SHEET` (`ORDER_SHEET`), `PROFORMA_INVOICE` (`PI`), `INVOICE` (`SALES_INVOICE`, `TAX_INVOICE`) `[CONFIRMED]`.
- **Payment-gated for buyers (`OrderController.php:1381-1400`):** `COMMERCIAL_INVOICE` and `PACKING_LIST` return HTTP `403` `{ is_gated: true }` for customers unless `payment_status === 'paid'`, `status` is in `{processing, shipped, delivered, confirmed}`, or `payment_method` is approved Net Terms (`net_30`, `net_60`, `terms`). Admins bypass payment gating when holding the corresponding `document.*` permission `[CONFIRMED]`.
- **Privacy masking:** When `!$isAdmin`, `financials.manual_discount_reason` is scrubbed from JSON document payloads (`lines 1418-1421`) `[CONFIRMED]`.

### 4.2 Product Offer Sheets, Size Caps & PDF Merging

- **Canonical pre-generated Offer Sheets (`ProductOfferSheetService`, `backend/app/Services/Documents/ProductOfferSheetService.php:14-300`):**
  - Layout version constant `LAYOUT_VERSION = 'v19.0_single_page_first_eight_images'`, SHA-256 source `computeFingerprint($product)` hashing SKU/name/specs/tier prices/resolved full-stock quantity/images/brand/exporter profile and `"fixed_validity:7_days"` (excluding variant stock ticks so stock changes don't needlessly bust PDF caches) `[CONFIRMED]`.
  - **Exactly one A4 page per product:** Select only the first eight product images in gallery order before image resolution. Keep specifications and pricing on that page. The renderer measures the actual PDF page count and compacts image space before reducing typography; it rejects unrepresentable content rather than adding pages or clipping commercial data. Browser fallback PDFs follow the same limit. The layout fingerprint invalidates older multi-page caches.
  - Stored on `local` disk at `product_offer_sheets/{product_id}/OFFER_SHEET_{fingerprint}.pdf` via atomic write + rename, pruning older revisions, tracked in `product_offer_sheets` with `filesize_bytes`, `checksum_sha256`, and `page_count` `[CONFIRMED]`.
  - **Size constants (`ProductOfferSheetService.php:16-17` & `AGENTS.md` aligned):** Code enforces **`TARGET_SIZE_BYTES = 2097152` (`2.0 MB` warning threshold)** and **`MAX_SIZE_BYTES = 5242880` (`5.0 MB` hard throw limit)**, matching the reconciled limits in [`AGENTS.md`](../AGENTS.md) §2.2 and root [`README.md`](../README.md) `[CONFIRMED]`.
  - **Multi-product / order merge (`PdfMergerService`, `backend/app/Services/Documents/PdfMergerService.php:8-100` & `ProductController::bulkOfferSheet`):** Pure-PHP binary PDF merger preserving local `/Resources` trees (excluding `/Type /Outlines` to prevent dangling pointer trees) without calling external binaries `[CONFIRMED]`. When Admin downloads a combined Offer Sheet in Select-All mode (`selectedViaSelectAll = true` / `exclude_sold_out = true`), sold-out products (`is_sold_out = true`) are excluded from readiness polling and merged output; manually selected products (even if they include sold-out items) keep all selected products intact `[CONFIRMED]`.
  - **Offer Sheet validity alignment:** Frontend `src/lib/offer-sheet.ts:7` defines `OFFER_SHEET_FIXED_VALIDITY_TEXT = "7 Days from date of issuance"`, line `96` (`CONSOLIDATED_OFFER_SHEET_COMMERCIAL_TERMS`) states `"Validity: Offer Sheet valid for order placement within 7 calendar days from the date of issuance."`, and backend `ProductOfferSheetService.php` hashes `"fixed_validity:7_days"` `[CONFIRMED]`.

### 4.3 Proforma Invoice (7-Day Rule), Dual-Ledger Commercial Invoice & Byte Parity

- **Hardcoded 7-Day PI Validity (`ProformaInvoiceService::DEFAULT_VALIDITY_DAYS = 7`, `ProformaInvoiceService.php:18-28`):** Always returns `7` calendar days regardless of database settings or admin input `[CONFIRMED]`.
- **Shipment Carton/CBM Aggregation (`ProformaInvoiceService::calculateShipmentTotals`, `lines 44-100`):** Sums CBM and gross weight across `ProductShippingPackageProfile` records scaling cartons by `ceil(qty / package_quantity)` `[CONFIRMED]`.
- **Dual-Ledger / Included-Shipping Commercial Invoice Accounting (`CommercialInvoiceService::resolvePaymentAccounting`):**
  1. Actual Verified Customer Paid (`actualVerifiedPaid`) prioritizes deduplicated `payments` ledger rows in `{confirmed, succeeded, paid, settled}`, falling back to `payment_details` / `paid_amount` / legacy `payment_status === 'paid'` *only* when zero ledger records exist `[CONFIRMED]`.
  2. **Customer Collectible Ledger:** Under `shipping_pricing_model = 'per_piece_product'` (or when `shipping_included_in_payable = true`), both `door_to_door` and `fob` include order shipping in payable totals (`collectibleTarget = netMerchandise + tax + shipping`, zero phantom payment credit toward unpaid shipping). Historical legacy orders (`shipping_included_in_payable = false`) preserve Dual-Ledger (`collectibleTarget = netMerchandise + tax`, `ciAmountPaid = min(ciTotal, actualVerifiedPaid + shippingSettled)`) `[CONFIRMED]`.
- **Offer Sheet Brochures & Order SHA-256 Byte Parity (`ProductOfferSheetService` & `CommercialPdfArtifactService`):** `ProductOfferSheetService::getOrGenerateForOrder()` merges cached per-product single-page offer sheets via `PdfMergerService`; `CommercialPdfArtifactService` hashes `shipping_delivery_mode`, `shipping_pricing_model`, per-item shipping snapshot fields (`shipping_method`, `shipping_country_code`, `shipping_rate_per_piece_usd`, `shipping_line_total_usd`), and weights in the order fingerprint so browser downloads and email attachments share identical SHA-256 hashes `[CONFIRMED]`.

---

## 5. RFQ & Commercial Quotation Lifecycle — `Implemented`

- **Customer RFQ submission (`RfqController::store`, `RfqController.php:205-295`):** Customer-only (`role = 'customer'`), gated by `NativeBotProtectionService` (`rfq-create`), normalizes snake/camelCase items, optional reference images (stored privately and served via authenticated `RfqAttachmentController` with anti-cache headers), and company/destination fields `[CONFIRMED]`.
- **Messaging, status & soft deletion (`RfqController`):** Threaded buyer/admin messages (`getMessages`, `addMessage`), status updates (`updateStatus`), and admin trash soft-delete/restore (`destroy`, `restore`, `deleted`) `[CONFIRMED]`.
- **Quotations (`QuotationController`):** Supports creating revised quotations linked to RFQs, buyer `respond` (accept/reject), admin approval, payment status updates, async document generation (`generateDocumentAsync`), and conversion toward orders `[CONFIRMED]`.

---

## 6. Coupons, Scoped Bindings & Commission Calculation — `Implemented`

- **Promo checkout validation (`POST /api/v1/coupons/validate`):** Enforces active window, usage caps, and order discount eligibility `[CONFIRMED]`.
- **Admin scoping & `sales_manager_coupon` (`CouponAdminBindingService`, `CouponSalesReportController`, `CouponSalesReportController.php:29-95`):**
  - Super Admins see global coupon analytics (`filterAdminId` supported); non-Super Admins must hold `coupon.sales.view` and only receive metrics for coupons bound in `coupon_admin_bindings` (returning zero metrics + informational message if unbound) `[CONFIRMED]`.
- **Commission piece invariant (`CouponManagerCommissionService::calculateItemPhysicalPieces`, `lines 24-90`):** Counts true physical merchandise pieces (`cartons * pieces_per_carton` when unit is carton/prepack/package; fallback to `package_breakdown` only when parent quantity is zero), **never** dividing by MOQ and strictly excluding shipping, tax, and fee lines `[CONFIRMED]`.

---

## 7. Merchandising, Structured 8-Section CMS & Trash Lifecycle

- **Structured 8-Section CMS (`CmsPage`, `backend/app/Models/CmsPage.php` & `src/lib/cms/canonical-contract.ts:422-450`):**
  - Pages hold published `sections` alongside `draft_sections`, SEO fields (`meta_title`, `meta_description`, `canonical_url`, `og_image_url`, `is_indexable`), footer visibility/ordering (`show_in_footer`, `footer_label`, `footer_sort_order`), scheduled publish/unpublish timestamps, slug history redirects (`previous_slugs`), and `RESERVED_SLUGS` protection (`admin`, `ayc`, `api`, `auth`, `cart`, `checkout`, `compliance`, `dashboard`, `faq`, `login`, `order-access`, `privacy-policy`, `products`, `profile`, `rfq`, `search`, `signup`, `terms-and-conditions`, `wishlist`, `sitemap`, `robots`, `manifest`, `favicon`, `images`, `assets`, `static`) `[CONFIRMED]`.
  - **Exactly 8 canonical section types:** `hero_banner`, `rich_text`, `image_text`, `feature_grid`, `faq_accordion`, `gallery_grid`, `call_to_action`, `form` `[CONFIRMED]`.
  - Note **Page Builder Exclusion Conflict `[CONFLICTING]`**: [`AGENTS.md`](../AGENTS.md) Section 2 Rule 4 prohibits work on an "Admin Page Builder / CMS feature," yet `/efg27/pages/*` and `/api/v1/admin/cms-pages/*` (`1` active / `18` total rows in live `ayaan_production.cms_pages`) are already implemented and live in production `[CONFIRMED]`.
- **Homepage banners & lead capture:** `HomepageManagementController` manages hero banners (including SVG/image upload), featured brands/categories, ticker items, hot-sale categories, and `PublicFormSubmissionController` handles `/api/v1/cms/forms/submit` (`website_url_hp` + rate limiting) `[CONFIRMED]`. *(Note: `LandingPageManagementTest` hits deprecated/removed legacy landing endpoints returning `410 Gone`, tracked in [14-TESTING-AND-QUALITY.md](14-TESTING-AND-QUALITY.md).)*
- **Soft-Delete Trash:** Products (`/products/trashed`, `POST /products/{id}/restore`), RFQs (`/admin/rfqs/deleted`, `POST /admin/rfqs/{id}/restore`), CMS Pages (`SoftDeletes` + restore), and Users (`withTrashed`) preserve historical integrity without hard-deleting referenced IDs `[CONFIRMED]`.

---

## Unverified items and open questions

1. **[RESOLVED: Offer Sheet size limits & commercial terms validity text]:** Reconciled at `2.0 MB` target / `5.0 MB` hard limit across `ProductOfferSheetService.php`, `AGENTS.md`, and `README.md`; `src/lib/offer-sheet.ts:7,96` aligned on `7` calendar days.
2. **[UNVERIFIED: Quotation document async job behavior under `quotation.convert_to_order`]:** `QuotationController::generateDocumentAsync` and exact conversion mapping into `orders` were inventoried at method/route level (`[CONFIRMED]`) but not traced line-by-line across every edge case.
3. **[OPEN_OWNER_DECISION: Email verification enforcement at checkout]:** `EnsureEmailIsVerified` (`verified` alias) exists in `bootstrap/app.php` but remains unattached to `POST /api/v1/orders` pending owner decision in [`OWNER_DECISIONS_AND_LIVE_ACTIONS_REQUIRED.md`](../tests/artifacts/remediation/OWNER_DECISIONS_AND_LIVE_ACTIONS_REQUIRED.md).
