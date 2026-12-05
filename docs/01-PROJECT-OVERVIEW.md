> **Document:** `01-PROJECT-OVERVIEW.md` | **Audience:** Both | **Scope:** `Business purpose, actors & personas, core B2B/POS/export workflows, scope/non-goals, live feature status & domain glossary` | **Verified against:** Local (`development@fc20df26` / `main@0478e6e2`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-04`

# Project Overview — AYAAN CLOTHING (AYC)

## 1. Purpose & Problem Statement — `Implemented`

**AYAAN CLOTHING (AYC)** is a B2B wholesale ready-made garments (RMG) export, custom apparel manufacturing, and factory-showroom commercial platform operated from Uttara, Dhaka-1230, Bangladesh (`ayaanclothing.com`, `backend/config/business.php`) `[CONFIRMED]`. It unifies four operational capabilities into a single decoupled Next.js 16 + Laravel 13 codebase (`[CONFIRMED]`):

1. **B2B Ready-Stock Wholesale E-Commerce:** Multi-tier quantity pricing (`Standard`, `Bulk`, `Full Stock`), package-assorted pack purchasing, single-pool stock tracking, manual `Serial No.` merchandising order (`sort_order` + `is_pinned`), and approved B2B Net-30/Net-60 payment terms `[CONFIRMED]`.
2. **Custom Manufacturing RFQ & Quotation Pipeline:** Structured buyer inquiries with private design/tech-pack file attachments, threaded negotiations, and versioned commercial quotations `[CONFIRMED]`.
3. **Showroom Point-of-Sale (POS):** Counter checkout supporting identifiable buyer lookup/registration, custom integer quantities (`>= MOQ` without modulo restrictions on piece SKUs), manual discounts, and instant single-pool stock deduction `[CONFIRMED]`.
4. **Automated Export Documentation:** SHA-256 cached product Offer Sheets (one A4 page per product, first eight images at most, specifications and pricing on the same page, Dompdf packs merged in pure PHP), 7-day Proforma Invoices (PI) with Pubali Bank wire coordinates, Dual-Ledger Commercial Invoices (CI), and Sales Invoices with exact byte parity between downloads and transactional emails `[CONFIRMED]`.

---

## 2. Actors, Roles & Access Surfaces — `Implemented`

| Actor | Identity Scope & Entry Point | Key Capabilities & Safeguards |
| :--- | :--- | :--- |
| **Guest Visitor** | Unauthenticated storefront `/` (`ayaanclothing.com`) | Browse catalog, compute tier pricing, read published CMS pages, submit contact/CMS lead forms, prepare guest cart (Geo-gated if `bangladesh_storefront_block_enabled` is active) `[CONFIRMED]`. |
| **Customer / B2B Buyer** | `users.role = 'customer'` via `/login`, `/signup`, or Google OAuth | Place wholesale checkout orders, upload bank wire payment receipts, submit RFQs with private attachments, respond to quotations, access Customer Document Center; approved B2B buyers unlock Net-30/Net-60 (`11` active / `16` total rows in live prod `users` table following Nov 26 customer reset) `[CONFIRMED]`. |
| **Scoped / Modular Admin** | `users.role = 'admin'` via `/efg27` (`:3001` Gateway) | Governed by **`158` catalog permissions across `19` modules** and `15` seeded roles (`13` system + `2` custom); includes strict `sales_manager_coupon` isolation locked to `/efg27/coupon-sales` for bound coupon metrics `[CONFIRMED]`. |
| **Super Administrator** | `users.role = 'admin'`, `is_super_admin = true` | Unconditional bypass of `permission:*`, RBAC role creation/assignment, admin password resets & onboarding, coupon-admin bindings, and full-parity session impersonation of regular admins `[CONFIRMED]`. |

---

## 3. Feature Inventory & Implementation Status — `Implemented` / `Partial`

| Domain | Status | Core Routes / Modules | Operational Notes (`[CONFIRMED]`) |
| :--- | :---: | :--- | :--- |
| **Wholesale Catalog & Sorting Rules A–D** | **Implemented** | `ProductController`, `ProductCatalogOrderingService`, `/products/*`, `/efg27/products/*` | `69` active non-deleted products (`262` total `products` rows including trashed/archived) on prod, `52` categories, `141` brands. Pinning, insertion at `P+1`, strict manual `Product ID`, UI specs in [23-UI-UX-DESIGN-SYSTEM.md](23-UI-UX-DESIGN-SYSTEM.md), and storefront Featured parity active `[CONFIRMED]`. |
| **Single-Pool Inventory & Adjustments** | **Implemented** (`Partial` test cleanup) | `Admin/InventoryController`, `inventories`, `/efg27/inventory` | Unified single inventory pool (`1` live order row in `orders`); warehouse UI/APIs removed, though dormant `Warehouse` model/`permissions` DB leftovers remain `[CONFIRMED]`. |
| **Cart, B2B Checkout & Dual-Ledger Billing** | **Implemented** | `CartController`, `OrderController`, `OrderCalculationService`, `TaxCalculationService` | Zero stock deduction at checkout; deducts strictly at payment proof approval (`lockForUpdate`) or POS. Customer auth (`verified`) middleware not currently attached to `POST /orders` (`[CONFLICTING]`) `[CONFIRMED]`. |
| **Showroom POS** | **Implemented** | `Admin/PosController`, `AdminPosSaleService`, `/efg27/pos` | Requires identifiable customer (`/pos/customers/walkin` returns `410 Gone`); accepts custom whole quantities (`>= MOQ` up to stock for piece SKUs) `[CONFIRMED]`. |
| **Commercial PDFs & Byte-Parity Cache** | **Implemented** | `ProductOfferSheetService`, `ProformaInvoiceService`, `CommercialInvoiceService`, `PdfMergerService` | Pre-generated cached offer sheets (`2.0 MB` target / `5.0 MB` hard cap); 7-day fixed PI validity; CI handles both included-shipping (`per_piece_product`) and legacy dual-ledger orders `[CONFIRMED]`. |
| **RFQ & Quotations** | **Implemented** | `RfqController`, `RfqAttachmentController`, `QuotationController`, `/rfq`, `/efg27/rfq` | Private RFQ files served exclusively via authenticated PHP streams (`404` on direct `/storage/rfq/*`); button removed from PDP beside Add to Cart `[CONFIRMED]`. |
| **Coupons & Scoped Commission Reports** | **Implemented** | `CouponController`, `CouponSalesReportController`, `CouponManagerCommissionService` | Strict separation of buyer discounts vs per-piece/flat manager commissions `[CONFIRMED]`. |
| **Structured 8-Section CMS & Homepage** | **Implemented** (`[CONFLICTING]` governance) | `AdminCmsPageController`, `PublicCmsPageController`, `HomepageManagementController`, `/efg27/pages/*` | `1` active (`18` total rows) CMS page rows in prod (`hero_banner`, `rich_text`, `image_text`, `feature_grid`, `faq_accordion`, `gallery_grid`, `call_to_action`, `form`). **Note:** Live in prod despite `AGENTS.md` Rule 4 prohibition `[CONFIRMED]`. |
| **Shipping (Per-Piece / `Sea Cargo` / `FOB` / `Aramex` / `Akij`)** | **Implemented** (`Partial` Aramex creds) | `ProductShippingPricingService`, `AramexShippingService`, `AkijSeaShippingService` | Product-level `door_to_door` courier, positive `sea_cargo` (`> 0`), and always-available `fob` per-piece rates (`NUMERIC(18,8)` + `product_shipping_country_rates`); `srv2010990` lacks live `ARAMEX_*` creds so Aramex defaults to demo config `[CONFIRMED]`. |
| **Payment Webhooks** | **Hardened** (Fail-closed `503`; secret unset on VPS) | `PaymentWebhookController` (`/api/v1/payments/webhook`) | Fail-closed when `STRIPE_WEBHOOK_SECRET` / `PAYMENT_WEBHOOK_SECRET` unset (`HTTP 503`); enforces constant-time HMAC / Stripe `t=,v1=`, currency, authoritative amount, and replay checks (`SEC-01` remediated) `[CONFIRMED]`. |
| **BD Geo-Gate & Admin Preview Grant** | **Implemented** | `src/proxy.ts`, `InternalStorefrontAccessController`, `StorefrontCountryAccessService` | Fails closed (`403`/`503`) for storefront routes; admins get 30m sliding / 4h max HttpOnly `ayc_admin_preview` cookie. `MAXMIND_LICENSE_KEY` unset on `srv2010990` `[CONFIRMED]`. |
| **Automated Backups, Offsite Restic & Scheduler** | **Partial** (`SEC-03` & cron path bugs) | `/usr/local/bin/ayaan-*.sh`, systemd timers, Backblaze B2 | Local timer `02:00 UTC` + Restic Backblaze B2 offsite timer `02:30 UTC` (`259.65 MiB` latest); omits `shared/storage/app/private`, misses `327` newer public files, retention in `[DRY RUN]`, and cron targets stale `/var/www/ayaan/backend` ([24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)) `[CONFIRMED]`. |

---

## 4. Scope, Non-Goals & Operational Boundaries — `Implemented`

- **Single Currency (`USD`):** Orders, catalog prices, taxes (`0.00%` baseline), and documents operate in USD without real-time FX conversion ([18-DECISIONS-LIMITATIONS-AND-DRIFT.md §2.1](18-DECISIONS-LIMITATIONS-AND-DRIFT.md#21-client-business-decisions--options-register-decisions-16-absorbed-from-archived-aycunresolvedbusinessdecisionsmd--confirmed); legacy record [`AYC_UNRESOLVED_BUSINESS_DECISIONS.md`](../archive/legacy-docs/AYC_UNRESOLVED_BUSINESS_DECISIONS.md) Decision 3) `[CONFIRMED]`.
- **Manual Export Freight Quoting:** Small-lot LCL consolidation charges are entered manually by admins rather than dynamically rated beyond Akij fallback tables (`Decision 2`) `[CONFIRMED]`.
- **No Automated DB Rollback:** Failed deployments swap the `/var/www/ayaan/current` symlink back instantaneously while keeping forward PostgreSQL schema intact (`scripts/deploy-production.sh:1263`) `[CONFIRMED]`.
- **Policy Governance Conflict (`[CONFLICTING]`):** [`AGENTS.md`](../AGENTS.md) excludes work on "Admin Page Builder / CMS", though structured `/efg27/pages/*` CMS editing (`cms_pages`) is already deployed live (`[CONFIRMED]`). Do not extend CMS capabilities without explicit owner authorization.

---

## 5. Domain Glossary — `[CONFIRMED]`

- **MOQ (Minimum Order Quantity):** Minimum integer piece threshold required to purchase an item (`>= 1`). Storefront requires exact MOQ multiples (`qty % MOQ == 0`); piece-based POS sales accept any integer `>= MOQ` up to available stock `[CONFIRMED]`.
- **Full Stock:** Wholesale tier where buying the entire available quantity unlocks `full_stock_price` (`<= bulk_price` / `standard_price`), gated by `isFullStockEligible()` (`> bulk_threshold` when bulk enabled, else `>= moq`) `[CONFIRMED]`.
- **Package Assortment (`package_allocations`):** Pre-packed size/color breakdowns enforcing complete carton multiples on both storefront and POS `[CONFIRMED]`.
- **Single-Pool Inventory:** Architecture holding unified available stock in `inventories` without multi-warehouse selection `[CONFIRMED]`.
- **Serial No. & Pinned Hierarchy (`Rules A–D`):** Explicit `1..N` display rank backed by `sort_order`; `is_pinned = true` items always hold positions `1..P`, followed sequentially by unpinned SKUs `(P+1)..N` `[CONFIRMED]`.
- **Offer Sheet:** Pre-generated single-page product specification PDF with up to the first eight images, cached on disk by content fingerprint (`ProductOfferSheetService`), merged in pure PHP for orders (`PdfMergerService`) `[CONFIRMED]`.
- **Proforma Invoice (PI):** Order quote PDF issued with a non-overridable **7-calendar-day** export validity window (`ProformaInvoiceService::DEFAULT_VALIDITY_DAYS = 7`) `[CONFIRMED]`.
- **Commercial Invoice (CI) & Dual-Ledger Settlement:** Payment-gated export customs invoice whose `total` includes confirmed shipping fee (`amount_paid = actual_verified_paid + shipping_fee`) while buyer collectible balance excludes shipping `[CONFIRMED]`.
- **Net Terms (`net_30`, `net_60`, `terms`):** Credit terms restricted to customers with `b2b_approval_status = 'approved'` `[CONFIRMED]`.
- **CBM (Cubic Meters):** Export carton volume metric summed across `ProductShippingPackageProfile` definitions (`ProformaInvoiceService::calculateShipmentTotals`) `[CONFIRMED]`.
- **Admin Storefront Preview Grant (`ayc_admin_preview`):** 256-bit HttpOnly token (`30m` sliding / `4h` ceiling) cached as SHA-256 in Redis letting admins bypass Bangladesh storefront IP blocks `[CONFIRMED]`.
- **Single-Pointer Release (`/var/www/ayaan/current`):** Atomic symlink pointing both Next.js and Laravel runtimes to the identical immutable commit directory (`/var/www/ayaan/releases/release_<ts>_<sha>`) `[CONFIRMED]`.

---

## Unverified items and open questions

1. **[UNVERIFIED: Owner roadmap priority across client-unspecified decisions]:** `LCL freight formulas`, `EUR/GBP multi-currency billing`, `checkout email-verification gating`, and `Admin Page Builder scope` await explicit product-owner sign-off ([18-DECISIONS-LIMITATIONS-AND-DRIFT.md](18-DECISIONS-LIMITATIONS-AND-DRIFT.md)) `[CONFIRMED]`.
2. **[UNVERIFIED: Business/tax registration identifiers]:** Legal identifiers (`BUSINESS_REG_NUMBER`, `TIN`, `BIN`, `VAT`, `BGMEA_REG`) default `null` in `backend/config/business.php:29-35` unless populated in `system_settings` (`69` live settings rows exist on `ayaan-vps`; specific text values were not audited for PII/business sensitivity) `[CONFIRMED]`.
