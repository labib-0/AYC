# Glossary & Business Rules — AYAAN CLOTHING (AYC)

**Document Purpose**: Authoritative domain terminology glossary, commercial export definitions, and non-negotiable architectural business rules and invariants.
**Audience**: All Engineering Roles, Product Merchandisers, Quality Assurance Engineers, Business Analysts.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`), Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Domain Glossary

| Term | Domain | Authoritative Definition & Context in AYC |
| :--- | :--- | :--- |
| **RMG** | Manufacturing | **Ready-Made Garments**: Mass-produced finished apparel manufactured in Bangladesh factories for global export. |
| **Stock Lot / Overrun** | Inventory | Surplus export-quality garments produced by manufacturing facilities exceeding brand purchase orders, made available for bulk international wholesale. |
| **OEM** | Manufacturing | **Original Equipment Manufacturer**: Custom manufacturing of apparel styles according to foreign buyer specifications, branding, tech packs, and sizing curves. |
| **Tech Pack** | Sourcing | Comprehensive garment specification document detailing measurements, stitch patterns, fabric composition, trims, and artwork placements. |
| **GSM** | Textile Metric | **Grams per Square Meter**: Standard unit of fabric weight. In AYC, GSM is rendered **only** when authentic lab or mill test data exists. |
| **MOQ** | Commercial | **Minimum Order Quantity**: The lowest unit count an international buyer can purchase for a given product (typically matching 1–2 master export cartons). |
| **Quantity Step** | Logistics | The carton multiplier (e.g. 24, 48, or 72 pcs/carton). Buyer orders must be integer multiples of the package step. |
| **Size Curve / Assortment**| Logistics | The ratio of garment sizes packed within a single carton (e.g., S:6, M:12, L:8, XL:4 = 30 pcs). |
| **Offer Sheet** | Documentation | Preliminary wholesale commercial specification detailing package breakdowns, terms of sale, and validity dates. Generated server-side via Dompdf. |
| **Proforma Invoice (PI)** | Documentation | Pre-shipment legal invoice required by foreign exchange banks to authorize international wire transfers or open Letters of Credit. |
| **Commercial Invoice (CI)** | Documentation | Authoritative shipping invoice required by customs authorities at export and destination ports for clearing cargo and computing duties. Gated until payment is verified. |
| **Packing List (PL)** | Logistics | Detailed carton-by-carton breakdown showing gross weight, net weight, dimensions, and piece counts. Gated until payment is verified. |
| **T/T** | Banking | **Telegraphic Transfer**: International electronic bank wire transfer (SWIFT) sent directly between corporate commercial bank accounts. |
| **L/C at Sight** | Banking | **Letter of Credit**: Financial instrument issued by a buyer's bank guaranteeing payment upon presentation of compliant export trade documents. |
| **AWB** | Freight | **Air Waybill**: Tracking bill of lading issued by international air carriers (e.g. Aramex Express, DHL) for air shipments. |
| **FOB** | Incoterms | **Free On Board**: Trade term where the seller pays for transportation to the port of origin (DAC airport or BDCGP port); the buyer pays freight and insurance onward. |

---

## 2. Authoritative System Invariants

Every technical implementation across the Next.js frontend, Laravel API, PostgreSQL database, and background workers must adhere to these non-negotiable rules:

### Invariant 1: Product Identifier Integrity
* **Product Name (`products.name`)**: Non-unique. Multiple products may share the same human title across different production batches or colorways.
* **Master SKU (`products.sku`)**: Strictly globally unique. Identifies exact physical warehouse items.
* **Visible Product ID (`products.product_id`)**: Strictly globally unique. Commercial identifier displayed on export documents (e.g. `PRD-0042`).
* **URL Slug (`products.slug`)**: Strictly globally unique. URL routing segment for SEO. Soft-deleted products release their slugs by appending a timestamp suffix.

### Invariant 2: Two-Phase Stock Deduction & POS Immediacy
* **No Deduction at Storefront Checkout**: When an international buyer places an order via the web storefront (`OrderController::store`), physical inventory is **NOT** deducted. Stock availability is verified under pessimistic lock, but deduction is deferred because international wire transfers take 24–72 hours to clear.
* **Payment Approval Deduction**: Physical stock is decremented across `inventories.quantity`, `product_variants.stock`, and `products.total_stock` **only** when an authorized administrator confirms payment (`AdminOrderController::verifyPayment`).
* **Immediate Showroom POS Deduction**: During in-person counter checkout via `/ayc/pos`, physical stock is decremented immediately because payment is collected on the spot.
* **Safe Cancellation Restoration**: Order cancellation restores stock **only if** `orders.inventory_decremented === true`.

### Invariant 3: Mandatory Email Verification Gate
* **No Unverified Orders**: No customer account may check out without having completed AYC's cryptographic email verification challenge (`email_verified_at IS NOT NULL`).
* **Google OAuth Boundary**: Google Sign-In creates customer accounts in an unverified state (`email_verified_at = null`); Google authentication does not bypass AYC verification.
* **Non-Dispatching Checkout Modal**: The checkout modal strictly checks verification status and directs unverified customers to `/auth/verify-email`. It never dispatches verification emails directly.

### Invariant 4: Factual Commercial Documents (Zero Fabrication)
* Commercial document generators (Offer Sheet, PI, CI, PL) display **only** authentic product attributes present in the database.
* Missing attributes (e.g. absent GSM, fabric composition, or weave) are omitted cleanly rather than printing placeholder text or fabricated numbers.
* **Zero Client Fallback for Offer Sheets**: Product Offer Sheets strictly download the canonical, pre-generated backend PDF. Client-side jsPDF fallback is eliminated for Offer Sheets to guarantee 100% visual and layout parity.

### Invariant 5: Supplier Privacy & Cost Confidentiality
* Supplier identities (`supplier_id`, `supplier_name`) and internal purchase costs (`buying_price`, `buying_price_at_sale`) are strictly confidential trade secrets.
* The Laravel API strips these fields from all public and customer-facing API resources. Only authorized administrators with `catalog.manage` or `reports.view` permissions can view cost metrics.

### Invariant 6: Bangladesh Storefront Geo-Restriction
* Storefront catalog routes (`/` and `/products/*`) are restricted for visitors from Bangladesh IP addresses via an internal GeoIP check to protect international wholesale export pricing from competing with domestic retail markets.
* All operational endpoints (`/login`, `/signup`, `/dashboard`, `/order-access`, `/rfq`) and the entire Admin Portal (`/ayc`) remain globally accessible regardless of geographical location.

### Invariant 7: Catalog Position Sorting & Serial Number Continuity
* **Full Manual Ordering**: Products have an authoritative manual sequence stored in `products.sort_order`.
* **Serial Number Display**: The admin Products table renders a dedicated **Serial No.** column showing continuous natural numbers (`1, 2, 3...`) reflecting complete catalog order across searches, filters, pagination, and page refreshes.
* **Three-Dot Menu Sort Action**: Product repositioning is executed exclusively through the three-dot action menu item **"Sort"**, opening `ProductSortModal.tsx`.
* **Pinned Product Priority**: Pinned products always appear before unpinned products while strictly respecting manual ordering within each group.
* **Storefront Featured Synchronization**: The public storefront Featured Products section strictly mirrors the admin manual product sequence (`sort_order ASC`).

### Invariant 8: Single-Pointer Zero-Downtime Releases
* Production deployments build into an isolated timestamped directory in `/var/www/ayaan/releases/`, symlink persistent configurations from `/var/www/ayaan/shared/`, and swap the single root pointer `/var/www/ayaan/current` atomically using POSIX `rename()`.
* Direct builds in the active running directory while live traffic is being served are strictly forbidden.

---

## 3. Cross-Reference Index

- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
- **Product Catalog**: [docs/PRODUCTS_AND_CATALOG.md](PRODUCTS_AND_CATALOG.md)
- **Order Pipeline**: [docs/ORDERS_AND_CHECKOUT.md](ORDERS_AND_CHECKOUT.md)
- **Deployment Pipeline**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
