# AYAAN CLOTHING (AYC) — Weight-Based Shipping System Implementation & Verification Report (PROMPT 2)

**Status:** Implemented & Locally Verified (Zero Premature Deployment)  
**Scope:** End-to-End Weight-Based Per-Kilogram Shipping System across Laravel 13 Backend, PostgreSQL 16 Schema, Next.js 16.3.2 / React 19 Frontend, Commercial PDFs, RBAC, OpenAPI `3.1.0` & PostgreSQL Contracts, Flat `docs/` Documentation, and Automated QA Suites  
**Audit Blueprint:** [`SHIPPING_PER_KG_FEATURE_AUDIT.md`](SHIPPING_PER_KG_FEATURE_AUDIT.md) (`593` lines)  
**Production Boundary Respected:** Strictly local workspace & test databases (`ayaan_local`, `ayaan_testing`); zero VPS mutations, zero real SSH/deploys, zero git commits/pushes, zero Admin Page Builder / CMS work.

---

## 1. Executive Summary & Worked Reference Verification

The weight-based per-kilogram shipping system has been implemented end-to-end across backend, database, APIs, commercial documents, storefront, admin portal, OpenAPI/SQL contracts, and flat documentation:

- **Default Global Rate:** `$12.00 USD/kg` (`shipping_rate_per_kg_usd = '12.00'`, `weight_shipping_enabled = '1'` under `system_settings` group `'shipping'`), seeded idempotently via migration without overwriting existing admin-configured values.
- **Zero-Fabrication Unit Weight Resolution Priority:**
  1. `products.unit_weight_kg` (`> 0`)
  2. `products.weight_grams / 1000` (`> 0`)
  3. Active `ProductShippingPackageProfile`: `convertWeightToKg(gross_weight * carton_count, weight_unit) / package_quantity` (`kg = 1.0`, `g = 0.001`, `lbs = 0.45359237`; invalid/empty units rejected).
- **Exact Unrounded Aggregation & Safe Missing-Weight Blocking:** Line weights are summed across all ordered items without per-line `ceil()`, without a `1 kg` minimum floor, and without per-SKU fee multiplication, with single final 2-decimal USD rounding. Products missing valid weight block `door_to_door` clearly by product name (`HTTP 422` in API; inline alert and disabled Door-to-Door selector in PDP, Cart, and Checkout), while `fob` and `discuss_directly` remain selectable at `$0.00` upfront freight.
- **Worked Reference Reconciliation (`232` pcs @ `$1.40/pc`, `45 kg` total weight, `$12.00/kg`):**
  - Merchandise Subtotal: `232 × $1.40 = $324.80`
  - Door-to-Door Air Freight Shipping: `45 kg × $12.00/kg = $540.00` (`shipping_included_in_payable = true`)
  - Total Payable: `$324.80 + $540.00 = $864.80`
  - Shipping Per Piece: `$540.00 / 232 = $2.33/pc`
  - Effective Landed Unit Price: `$864.80 / 232 = $3.73/pc` (verified in PHPUnit `WeightBasedShippingSystemTest`, API `/api/v1/shipping/quote`, `/api/v1/admin/settings/shipping/preview`, and TypeScript `tests/weight-based-shipping.test.ts`).

---

## 2. Database Schema, Models & RBAC

### 2.1 Migration ([`2026_11_25_000001_add_weight_based_shipping_schema_and_settings.php`](backend/database/migrations/2026_11_25_000001_add_weight_based_shipping_schema_and_settings.php))

Applied cleanly on both `ayaan_local` and `ayaan_testing` PostgreSQL 16 databases:

| Table | Columns / Rows Added | Type & Constraints | Purpose |
|:---|:---|:---|:---|
| `products` | `unit_weight_kg` | `decimal(12, 6)->nullable()` (after `weight_grams`) | Authoritative per-piece weight in kg |
| `orders` | `shipping_delivery_mode` | `string(32)->nullable()` | Frozen delivery mode (`door_to_door`, `fob`, `discuss_directly`, `aramex`, `pos_handover`) |
| `orders` | `shipping_rate_per_kg_usd` | `decimal(10, 2)->nullable()` | Historical USD/kg snapshot at checkout time |
| `orders` | `shipping_weight_kg` | `decimal(14, 6)->nullable()` | Historical total chargeable order weight in kg |
| `orders` | `shipping_included_in_payable` | `boolean->default(false)` | Controls Customer-Payable vs Dual-Ledger accounting |
| `order_items` | `unit_weight_kg` | `decimal(12, 6)->nullable()` | Per-unit weight snapshot on order line |
| `order_items` | `line_weight_kg` | `decimal(14, 6)->nullable()` | Unrounded line total weight snapshot (`unit_weight_kg × quantity`) |
| `system_settings` | `shipping_rate_per_kg_usd` (`12.00`), `weight_shipping_enabled` (`1`) | `group='shipping'`, `float`/`boolean` | Idempotent default rate & enablement flags (only inserted when absent) |
| `permissions` & `permission_dependencies` | `shipping.rate.manage` -> requires `settings.view` | `module='Shipping'`, `action='rate.manage'`, `is_system=true` | Granular permission controlling global USD/kg shipping rate updates |

### 2.2 Models Updated

- [`backend/app/Models/Order.php`](backend/app/Models/Order.php): Added `shipping_delivery_mode`, `shipping_rate_per_kg_usd`, `shipping_weight_kg`, `shipping_included_in_payable` to `$fillable`/casts and aligned `getCommercialDocument` / logistics snapshot handling.
- [`backend/app/Models/OrderItem.php`](backend/app/Models/OrderItem.php): Added `unit_weight_kg` (`decimal:6`) and `line_weight_kg` (`decimal:6`) to `$fillable` and `$casts`.
- [`backend/app/Models/Product.php`](backend/app/Models/Product.php): Updated `unit_weight_kg` / `weight_grams` support and `calculateShipmentSpecsForQuantity()`.
- [`backend/app/Models/SystemSetting.php`](backend/app/Models/SystemSetting.php): Added `DEFAULT_SHIPPING_RATE_PER_KG_USD = 12.00` and shipping rate / toggle accessors.
- [`backend/app/Models/Permission.php`](backend/app/Models/Permission.php): Added `shipping.rate.manage` (`requires: ['settings.view']`) to `Permission::catalog()`, bringing the authoritative catalog to **`158` permissions** (`php -r ...` verified).

---

## 3. Centralized Backend Shipping Engine, Order Totals & APIs

### 3.1 Core Services

- [`backend/app/Services/Shipping/PackageCalculatorService.php`](backend/app/Services/Shipping/PackageCalculatorService.php):
  - Defines `WEIGHT_TO_KG` (`kg = 1.0`, `g = 0.001`, `lbs = 0.45359237`), `normalizeWeightUnit()`, and `convertWeightToKg()`, throwing `InvalidArgumentException` on empty or unsupported units (e.g., `oz`).
- [`backend/app/Services/Shipping/WeightBasedShippingService.php`](backend/app/Services/Shipping/WeightBasedShippingService.php):
  - Implements mode normalization (`door_to_door`, `fob`, `discuss_directly`, `aramex`, `pos_handover`), failing closed to `discuss_directly` when mode is omitted or unknown on checkout API requests.
  - Resolves single-piece weight strictly (`unit_weight_kg` -> `weight_grams / 1000` -> active `ProductShippingPackageProfile`), while separately tracking carton gross weight (`$profileGrossKg = convertWeightToKg(gross_weight * carton_count, weight_unit)`) so carton manifest `shipping_snapshot['gross_weight']` preserves physical gross weight (`24 kg` vs `20 kg` net) even when explicit unit weight (`unit_weight_kg`) drives `shipping_weight_kg`.
  - Computes `buildShippingQuoteSummary()` and `calculateOrderShipping()` without fake fallbacks (`250g/pc`, `15kg`, `0.35kg/pc + 1.2kg/ctn` eliminated).
- [`backend/app/Services/Order/OrderCalculationService.php`](backend/app/Services/Order/OrderCalculationService.php):
  - `calculate()` accepts `$shippingDeliveryMode` and `$shippingServiceType`, enforces `SystemSetting::isAramexEnabled()` before allowing Aramex, ignores client-tampered totals/weights/fees (`allowCostOverride` restricted to POS or enabled Aramex), calls `WeightBasedShippingService::calculateOrderShipping(..., throwOnInvalid: true)`, stamps `unit_weight_kg`/`line_weight_kg` per line, and ensures `TaxCalculationService::calculate()` taxes **only `net_merchandise_value` (never shipping)**.
- [`backend/app/Services/Order/AdminPosSaleService.php`](backend/app/Services/Order/AdminPosSaleService.php):
  - Persists `shipping_delivery_mode` (`pos_handover` default), `shipping_rate_per_kg_usd`, `shipping_weight_kg`, `shipping_included_in_payable`, and per-item `unit_weight_kg` / `line_weight_kg` on POS orders.

### 3.2 Controllers, Validation Requests, Resources & Routes

- [`backend/app/Http/Requests/Order/CreateOrderRequest.php`](backend/app/Http/Requests/Order/CreateOrderRequest.php): Validates `shipping_delivery_mode` (`nullable|string|max:32`), maps camelCase keys, and rejects disabled Aramex selections with validation errors guiding buyers to Door-to-Door, FOB, or Discuss Directly.
- [`backend/app/Http/Controllers/Api/V1/ShippingController.php`](backend/app/Http/Controllers/Api/V1/ShippingController.php):
  - `settings()`: returns `shipping_rate_per_kg_usd`, `weight_shipping_enabled`, and Aramex flag for both public (`/shipping/settings`) and admin (`/admin/settings/shipping`) endpoints.
  - `updateSettings()`: validates `shipping_rate_per_kg_usd` (`numeric|min:0|max:10000`) and `weight_shipping_enabled`, clears `site_settings_public` cache, and logs `shipping.settings_updated` via `ActivityLogger` (affecting future quotes/orders only; historical orders remain immutable).
  - `previewQuote()` & `quote()`: return authoritative weight-based quotes including `quantity`, `total_weight_kg`, `shipping_cost`, `total_payable`, `shipping_per_piece`, and `effective_unit_price_with_shipping`.
- [`backend/app/Http/Controllers/Api/V1/ProductController.php`](backend/app/Http/Controllers/Api/V1/ProductController.php): Accepts `unit_weight_kg` / `unitWeightKg` (`nullable|numeric|gt:0|max:10000`) on create/update and exposes `shippingSpecs()`.
- [`backend/app/Http/Controllers/Api/V1/PublicSettingsController.php`](backend/app/Http/Controllers/Api/V1/PublicSettingsController.php): Broadcasts `shipping_rate_per_kg_usd`, `weight_shipping_enabled`, and `aramex_enabled` inside cached `site_settings_public`.
- [`backend/app/Http/Controllers/Api/V1/CartController.php`](backend/app/Http/Controllers/Api/V1/CartController.php), [`backend/app/Http/Controllers/Api/V1/OrderController.php`](backend/app/Http/Controllers/Api/V1/OrderController.php), and Resources ([`CartItemResource.php`](backend/app/Http/Resources/Api/V1/CartItemResource.php), [`OrderItemResource.php`](backend/app/Http/Resources/Api/V1/OrderItemResource.php), [`OrderResource.php`](backend/app/Http/Resources/Api/V1/OrderResource.php), [`ProductResource.php`](backend/app/Http/Resources/Api/V1/ProductResource.php)): Expose `unit_weight_kg`, `unitWeightKg`, `weight_grams`, `effective_unit_weight_kg`, `line_weight_kg`, `shipping_delivery_mode`, `shipping_rate_per_kg_usd`, `shipping_weight_kg`, and `shipping_included_in_payable`.
- [`backend/routes/api.php`](backend/routes/api.php): Protects admin shipping endpoints with RBAC middleware (`permission:shipping.rate.manage|settings.view` for `GET` settings & `POST` preview; `permission:shipping.rate.manage|settings.edit` for `PATCH`/`POST` settings updates). Verified `363` `/api/*` Artisan routes via `php artisan route:list --path=api --json`.

---

## 4. Accounting Integrity, Commercial Documents & Email Byte Parity

- **No Phantom Payments & Dual-Ledger Preservation:**
  - When `shipping_included_in_payable = true` (Door-to-Door), customer collectible total is `net_merchandise_value + tax + shipping`, and `CommercialInvoiceService::generateForOrder()` keeps `commercial_invoice_shipping_settled_amount = 0.00` (unpaid Door-to-Door shipping is never auto-marked as settled; partial payment `$120` leaves exact `$150` balance on a `$270` order).
  - When `shipping_included_in_payable = false` (FOB / Discuss Directly / unpaid Dual-Ledger), customer collectible remains merchandise net + tax, preserving existing Dual-Ledger CI & PI invariants.
- **Commercial Document Services & Templates Updated:**
  - [`backend/app/Services/Documents/ProformaInvoiceService.php`](backend/app/Services/Documents/ProformaInvoiceService.php): Preserves `other_charges`, populates `shipping_snapshot` (`carton_count`, `gross_weight`, `net_weight`, `cbm`, `delivery_mode`, `rate_per_kg_usd`, `shipping_weight_kg`), and converts `gross_weight` via `PackageCalculatorService::convertWeightToKg()` in both `calculateShipmentTotals()` and `calculateShipmentTotalsForQuotation()`.
  - [`backend/app/Services/Documents/CommercialInvoiceService.php`](backend/app/Services/Documents/CommercialInvoiceService.php): Exposes `logistics` (including `Akij Logistics` for sea/akij orders, `port_of_loading`, `carrier`, `provider`) and `shipping_snapshot`.
  - [`backend/app/Services/Documents/CommercialPdfArtifactService.php`](backend/app/Services/Documents/CommercialPdfArtifactService.php): Bumps `LAYOUT_VERSION` to `'v14.0_weight_based_shipping_and_order_sheet_parity'`, guaranteeing exact SHA-256 byte parity between browser PDF downloads (`/api/v1/orders/{id}/documents/{type}/pdf`) and transactional email attachments.
  - [`backend/app/Services/Documents/ProductOfferSheetService.php`](backend/app/Services/Documents/ProductOfferSheetService.php) & [`OfferSheetService.php`](backend/app/Services/Documents/OfferSheetService.php): Incorporates `unit_weight_kg` into `ProductOfferSheetService::computeFingerprint()` (`LAYOUT_VERSION = 'v18.0_standard_moq_exact_quantity_display'`) for deterministic cache invalidation and surfaces weight metadata on order Offer Sheets.
  - **Blade Templates:** [`proforma-invoice.blade.php`](backend/resources/views/pdf/proforma-invoice.blade.php), [`commercial-invoice.blade.php`](backend/resources/views/pdf/commercial-invoice.blade.php), [`packing-list.blade.php`](backend/resources/views/pdf/packing-list.blade.php), and [`offer-sheet.blade.php`](backend/resources/views/pdf/offer-sheet.blade.php) render Door-to-Door weight/rate metadata and per-line weights cleanly.

---

## 5. Frontend Calculator, Admin Workflows, Storefront & Client PDFs

- **Shared Isomorphic Calculator ([`src/lib/shipping-calculator.ts`](src/lib/shipping-calculator.ts)):** Mirrors backend math (`DEFAULT_SHIPPING_RATE_PER_KG_USD = 12.0`, `WEIGHT_TO_KG`, `normalizeWeightUnit`, `convertWeightToKg`, `normalizeDeliveryMode`, `resolveProductUnitWeight`, `calculateWeightBasedShipping`) with strict priority, zero fake defaults, and single final 2-decimal rounding.
- **Types, Permissions & Services:**
  - Updated [`src/types/index.ts`](src/types/index.ts), [`src/types/b2b.ts`](src/types/b2b.ts), [`src/types/settings.ts`](src/types/settings.ts), [`src/lib/permissions.ts`](src/lib/permissions.ts) (`SHIPPING_RATE_MANAGE = "shipping.rate.manage"`), [`src/lib/financials/order-financials.ts`](src/lib/financials/order-financials.ts), [`src/lib/checkout/checkout-draft.ts`](src/lib/checkout/checkout-draft.ts), [`src/lib/mock-data/mock-shipping.ts`](src/lib/mock-data/mock-shipping.ts).
  - Updated [`src/services/shipping.service.ts`](src/services/shipping.service.ts) (`getAdminSettings`, `previewShippingRate`, real backend error propagation in connected mode), [`src/services/product.service.ts`](src/services/product.service.ts) (removed fabricated `|| 15`, `13.5`, and `quantity * 0.35 + cartonCount * 1.2` fallbacks), [`src/services/cart.service.ts`](src/services/cart.service.ts), [`src/services/order.service.ts`](src/services/order.service.ts), and [`src/services/site-settings.service.ts`](src/services/site-settings.service.ts).
- **Admin Rate Management & RBAC:**
  - [`src/app/ayc/settings/page.tsx`](src/app/ayc/settings/page.tsx): Grants access via `anyOf={[ADMIN_PERMISSIONS.SETTINGS_VIEW, ADMIN_PERMISSIONS.SHIPPING_RATE_MANAGE]}`.
  - [`src/components/admin/settings/preferences/SystemPreferencesSettings.tsx`](src/components/admin/settings/preferences/SystemPreferencesSettings.tsx): Database-backed USD/kg shipping rate input, Door-to-Door enable/disable toggle, view-only RBAC lock when `shipping.rate.manage` / `settings.edit` is absent, historical-order immutability banner, and interactive **Rate Simulation Sandbox** backed by `POST /api/v1/admin/settings/shipping/preview`.
- **Admin Product Weight Configuration:**
  - [`src/components/admin/products/form/ProductShippingSection.tsx`](src/components/admin/products/form/ProductShippingSection.tsx) & [`ProductForm.tsx`](src/components/admin/products/form/ProductForm.tsx): 6-decimal `Unit Shipping Weight (kg / piece)` input, live grams readout, button to derive unit weight from configured carton gross weight (`g` unit support + converted KG preview), draft persistence, and `shippingProfilesModifiedRef` reset fix.
- **Product Detail Page (PDP) Estimator:**
  - [`src/components/product/ProductShippingEstimator.tsx`](src/components/product/ProductShippingEstimator.tsx) mounted in [`src/app/products/[slug]/ProductDetailView.tsx`](src/app/products/[slug]/ProductDetailView.tsx) directly below `<ProductSelectedLogisticsRow />`. Defaults to Door-to-Door at live admin USD/kg rate, provides `FOB` (`$0.00 AYC`) and `Discuss Directly` switchers + destination country selector, syncs debounced backend quotes (`POST /api/v1/shipping/quote`), shows Est. Shipping & Landed/Piece (`$3.73/pc`), displays an actionable non-blocking warning on missing weights (never blocking Add-to-Cart, FOB, or Discuss Directly), and keeps product base wholesale unit price untouched.
- **Cart, Checkout, Orders & Client PDFs:**
  - [`src/app/cart/page.tsx`](src/app/cart/page.tsx): Displays live weight summary, Door-to-Door shipping preview at current rate, and missing-weight warning banner before checkout.
  - [`src/components/cart/CheckoutModal.tsx`](src/components/cart/CheckoutModal.tsx): 4-option global shipping selector (`Door-to-Door` | `FOB` | `Aramex` | `Discuss Directly`), automatic Door-to-Door blocking on missing-weight carts, unconditional React `useMemo` hooks (`react-hooks/rules-of-hooks` clean), `shipping_delivery_mode` submission, and confirmation breakdown.
  - [`src/app/dashboard/orders/[id]/page.tsx`](src/app/dashboard/orders/[id]/page.tsx), [`src/components/admin/orders/OrderFinancialSummary.tsx`](src/components/admin/orders/OrderFinancialSummary.tsx), [`src/components/admin/orders/ShippingInfoCard.tsx`](src/components/admin/orders/ShippingInfoCard.tsx), and [`src/lib/pdf-generator.ts`](src/lib/pdf-generator.ts): Render preserved delivery mode, historical USD/kg rate, weight metadata, and client-side PI/CI totals cleanly.

---

## 6. Contracts & Flat `docs/` Alignment

- [`contracts/schema.sql`](contracts/schema.sql): Updated `products`, `orders`, and `order_items` column definitions matching the PostgreSQL migration (`60` active `CREATE TABLE` definitions verified via `scripts/reconcile-postgresql-catalogs.py --dry-run`).
- [`contracts/openapi.yaml`](contracts/openapi.yaml): Added `/admin/settings/shipping` and `/admin/settings/shipping/preview` paths and extended `Product` & `Order` schemas (`249` paths / `329` operations; Redocly CLI `0` errors).
- [`src/lib/permissions.ts`](src/lib/permissions.ts), [`backend/app/Models/Permission.php`](backend/app/Models/Permission.php), and [`backend/database/seeders/data/rbac-feature-inventory.json`](backend/database/seeders/data/rbac-feature-inventory.json): Aligned `Shipping` module section count (`8`), added `shipping.rate.manage` & `admin.impersonate`, removed duplicate `product.view` and obsolete `inventory.view_warehouse`/`inventory.transfer` entries (`158` canonical entries matching `Permission::catalog()` 1:1).
- **Flat Documentation ([`docs/`](docs/README.md)):** Reconstructed flat structure preserved (`23` `.md` files, `0` subdirectories, `0` non-`.md` files). Updated [`README.md`](README.md), [`docs/README.md`](docs/README.md), [`docs/01-PROJECT-OVERVIEW.md`](docs/01-PROJECT-OVERVIEW.md), [`docs/05-FEATURES-AND-BUSINESS-LOGIC.md`](docs/05-FEATURES-AND-BUSINESS-LOGIC.md), [`docs/06-DATA-AND-SCHEMA.md`](docs/06-DATA-AND-SCHEMA.md), [`docs/07-API-AND-INTEGRATIONS.md`](docs/07-API-AND-INTEGRATIONS.md), [`docs/08-AUTHENTICATION-AND-AUTHORIZATION.md`](docs/08-AUTHENTICATION-AND-AUTHORIZATION.md), [`docs/09-SECURITY-AND-PRIVACY.md`](docs/09-SECURITY-AND-PRIVACY.md), [`docs/14-TESTING-AND-QUALITY.md`](docs/14-TESTING-AND-QUALITY.md), [`docs/18-DECISIONS-LIMITATIONS-AND-DRIFT.md`](docs/18-DECISIONS-LIMITATIONS-AND-DRIFT.md), [`docs/19-REBUILD-FROM-SCRATCH-GUIDE.md`](docs/19-REBUILD-FROM-SCRATCH-GUIDE.md), [`docs/20-AI-AGENT-CONTEXT.md`](docs/20-AI-AGENT-CONTEXT.md), [`docs/21-API-CONTRACTS-AND-SCHEMAS.md`](docs/21-API-CONTRACTS-AND-SCHEMAS.md), and [`docs/22-RBAC-ROLE-PERMISSION-MATRIX.md`](docs/22-RBAC-ROLE-PERMISSION-MATRIX.md) (`158` permissions, weight-based shipping rules/endpoints/columns, and reconciled RBAC matrix verification).

---

## 7. Complete Modified & Created File Inventory (`git status -uall` Verified Scope)

> Note: Pre-existing uncommitted documentation reconstruction, legacy archive moves (`archive/legacy-docs/`), and test artifact path redirects (`scripts/`, `tests/browser-*`, `.github/workflows/`, `AGENTS.md` — `476` Bucket A files) remain preserved untouched. Root audit/release reports (`SHIPPING_PER_KG_FEATURE_AUDIT.md`, `SHIPPING_PER_KG_IMPLEMENTATION_REPORT.md`, `SHIPPING_PER_KG_PRODUCTION_RELEASE_REPORT.md`) are Bucket C operational artifacts kept out of production code commits.

### 7.1 Created Pure Shipping Files (`6`)
1. `backend/database/migrations/2026_11_25_000001_add_weight_based_shipping_schema_and_settings.php`
2. `backend/app/Services/Shipping/WeightBasedShippingService.php`
3. `backend/tests/Feature/Shipping/WeightBasedShippingSystemTest.php`
4. `src/lib/shipping-calculator.ts`
5. `src/components/product/ProductShippingEstimator.tsx`
6. `tests/weight-based-shipping.test.ts`

### 7.2 Modified Pure Shipping Files (`56` = `62` Total Pure Bucket B Files)
- **Backend (`32`):** `backend/app/Http/Controllers/Api/V1/{CartController,OrderController,ProductController,PublicSettingsController,ShippingController}.php`, `backend/app/Http/Requests/Order/CreateOrderRequest.php`, `backend/app/Http/Resources/Api/V1/{CartItemResource,OrderItemResource,OrderResource,ProductResource}.php`, `backend/app/Models/{Order,OrderItem,Permission,Product,SystemSetting}.php`, `backend/app/Services/Documents/{CommercialInvoiceService,CommercialPdfArtifactService,OfferSheetService,ProductOfferSheetService,ProformaInvoiceService}.php`, `backend/app/Services/Order/{AdminPosSaleService,OrderCalculationService}.php`, `backend/app/Services/Shipping/PackageCalculatorService.php`, `backend/database/seeders/data/rbac-feature-inventory.json`, `backend/resources/views/pdf/{commercial-invoice,offer-sheet,packing-list,proforma-invoice}.blade.php`, `backend/routes/api.php`, `backend/tests/Feature/{Order/CheckoutTest,Order/OrderShippingSnapshotTest,Shipping/ShippingQuoteTest}.php`
- **Frontend & JS/TS Tests (`24`):** `src/types/{b2b,index,settings}.ts`, `src/lib/{checkout/checkout-draft,financials/order-financials,mock-data/mock-shipping,pdf-generator,permissions}.ts`, `src/services/{cart,order,product,shipping,site-settings}.service.ts`, `src/app/ayc/settings/page.tsx`, `src/components/admin/settings/preferences/SystemPreferencesSettings.tsx`, `src/components/admin/products/form/{ProductForm,ProductShippingSection}.tsx`, `src/app/products/[slug]/ProductDetailView.tsx`, `src/app/cart/page.tsx`, `src/components/cart/CheckoutModal.tsx`, `src/app/dashboard/orders/[id]/page.tsx`, `src/components/admin/orders/{OrderFinancialSummary,ShippingInfoCard}.tsx`, `tests/checkout-shipping-method-layout.test.ts`

### 7.3 Shared / Overlapping Bucket A+B Files (`17`)
- **Contracts (`2`):** `contracts/{openapi.yaml,schema.sql}`
- **Tests & Root (`2`):** `tests/rbac-pending-admin-and-matrix.test.ts`, `README.md`
- **Flat Docs (`13`):** `docs/{README,01-PROJECT-OVERVIEW,05-FEATURES-AND-BUSINESS-LOGIC,06-DATA-AND-SCHEMA,07-API-AND-INTEGRATIONS,08-AUTHENTICATION-AND-AUTHORIZATION,09-SECURITY-AND-PRIVACY,14-TESTING-AND-QUALITY,18-DECISIONS-LIMITATIONS-AND-DRIFT,19-REBUILD-FROM-SCRATCH-GUIDE,20-AI-AGENT-CONTEXT,21-API-CONTRACTS-AND-SCHEMAS,22-RBAC-ROLE-PERMISSION-MATRIX}.md`

---

## 8. Verification Summary & Test Results

All required shipping, RBAC, document, sorting, OpenAPI contract, TypeScript, ESLint, and production build checks ran locally against PostgreSQL 16 (`ayaan_testing`) **after final code/doc edits**, with every failing, skipped, or historical sweep disclosed below.

### 8.1 Passing Suites Executed After Final Code & Documentation Edits

| Suite / Command | Scope | Observed Result |
|:---|:---|:---|
| `git status -uall --porcelain=v1` PHP files `\| xargs -n1 php -l` | All `35` modified/created PHP files | **Pass (`0` syntax errors; 1 pre-existing PHP 8.4 deprecation notice at `AdminPosSaleService.php:508`)** |
| `cd backend && ./vendor/bin/phpunit` (`15`-suite focused regression) | `WeightBasedShippingSystemTest`, `ShippingQuoteTest`, `ShippingSettingsTest`, `ShippingProviderTest`, `ShippingPackageProfileTest`, `CheckoutTest`, `OrderShippingSnapshotTest`, `RbacFoundationTest`, `RbacGranularEnforcementTest`, `RbacManagementTest`, `RbacSecurityHardeningTest`, `ProformaInvoiceConsistencyTest`, `CommercialInvoiceConsistencyTest`, `TransactionalOrderEmailLifecycleTest`, `AdminPosSaleWorkflowTest` | **200/200 passed (`1,073` assertions)** |
| `cd backend && ./vendor/bin/phpunit --filter=test_05_packing_list_pdf_generation_formats_cartons` | Packing list PDF generation check (`packing-list.blade.php:66`) | **1/1 passed (`8` assertions)** |
| `npx tsx tests/proforma-invoice-final-cleanup.test.ts` | Proforma Invoice CBM, Gross Weight, Excluded shipping & FINANCIAL SUMMARY | **22/22 passed (`0` failed)** |
| `npx tsx tests/cart-default-selection.test.ts` | Cart item selection & fallback subtotal path | **10/10 scenarios + all audit checks passed** |
| `npx tsx tests/rbac-pending-admin-and-matrix.test.ts` | Reconciled `158` permissions × `19` modules (`Permission::catalog()`, `ADMIN_PERMISSIONS`, `rbac-feature-inventory.json`, `docs/22-RBAC-ROLE-PERMISSION-MATRIX.md`) | **7/7 passed (`0` failed)** |
| `npx tsx tests/weight-based-shipping.test.ts` | Client calculator parity, unit conversions, priority lookup, worked example, missing weights, mode normalization, financials, source/fallback checks | **8/8 passed** |
| `npx tsx tests/checkout-shipping-method-layout.test.ts` | Checkout 4-option shipping selector layout, Door-to-Door default, FOB/Discuss preservation, disabled Aramex, mobile stacking & modal scroll | **12/12 passed** |
| `npx tsx tests/product-detail-simplified-commerce-and-logistics.test.ts` | PDP simplified commerce + dynamic packaging logistics | **12/12 passed across `5` suites** |
| `npx tsx tests/ayc-admin-order-details-ux.test.ts` | Admin order detail financial & logistics UI | **10/10 passed** |
| `npx tsx tests/admin-product-actions-audit.test.ts` | Product management actions & RBAC safeguards | **40/40 passed** |
| `npx tsx tests/product-serial-number-and-position-sorting.test.ts` | Product Serial No. & Position Sorting (`AGENTS.md` mandatory) | **20/20 passed** |
| `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` | Admin/Storefront featured ordering reconciliation (`AGENTS.md` mandatory) | **7/7 passed** |
| `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` | Storefront featured ordering cases (`AGENTS.md` mandatory) | **10/10 passed** |
| `npx tsx tests/admin-drag-drop-reorder.test.ts` | Drag-and-drop reorder invariants (`AGENTS.md` mandatory) | **14/14 passed across `5` suites** |
| `npx tsx tests/local-development-readiness.test.ts` | Local environment templates & PostgreSQL handoff readiness | **13/13 passed** |
| `node --test tests/deploy-production-script.test.mjs` | Single-pointer release & deployment safety guards (`AGENTS.md` mandatory) | **75/75 passed** |
| `node scripts/verify-openapi-route-contract.mjs` | Redocly CLI OpenAPI `3.1.0` lint & Laravel runtime route contract check | **Pass (`0` errors, `249` paths, `329` HTTP ops, `177/372` synthesized parity)** |
| `python3 scripts/reconcile-postgresql-catalogs.py --dry-run` | Static PostgreSQL `contracts/schema.sql` integrity check | **Pass (`60` active tables verified; live PG DB parity skipped locally without `psycopg2`/CI DB CLI env)** |
| `npx tsc --noEmit` | Full TypeScript typecheck (`strict` compiler check across app & tests) | **Pass (`0` errors)** |
| `npx eslint` (`25` changed TS/TSX files) + `npm run build` | Linting & Next.js `16.3.2` Turbopack production build | **Pass (`0` ESLint errors / `607` pre-existing warnings; `npm run build` exit `0`, `71/71` static pages built in `767ms`)** |
| Bootstrapped PHP & TS direct arithmetic + PI/CI financial checks | `0.25/0.5/1/2/2.5/45 kg`, `5 × 0.6 kg = 3 kg`, `$324.80 + $540 = $864.80`, unpaid `$864.80` (`$0` paid, `$0` settled, `$864.80` balance), historical Dual-Ledger, quotation `22.046226 lbs -> 10 KG` | **Pass (100% BE/FE/PI/CI parity verified)** |

### 8.2 Pre-Existing Failures, Partial Suites & Historical Sweeps

1. **`DompdfStandardizationTest.php` Full Suite (Run After Final Edit):** **`5/7` passed (`2` pre-existing failures, `39` assertions)** — `test_05_packing_list_pdf_generation_formats_cartons` **passes** (`1/1`), whereas pre-existing `test_01` (asserting ASCII `'Ayaan Clothing Ltd.'` inside compressed Dompdf stream) and `test_03` (`'COMMERCIAL OFFER SHEET'` inside compressed Dompdf stream) remain pre-existing failures.
2. **Legacy Frontend Audit Scripts with Pre-Existing Failures (Run After Final Edit):**
   - `npx tsx tests/commercial-invoice-redesign-and-shipping-fee.test.ts`: **`26/27` passed (`1` failed)** — pre-existing Criterion `11` literal string check `@if(($balanceDue ?? 0.0) > 0.0001)`.
   - `npx tsx tests/admin-settings-responsive-recovery.test.ts`: **`15/16` passed (`1` failed)** — pre-existing `Issue #17` `SalesProfitOverview` period check; all settings & mobile layout checks passed.
3. **Historical Pre-Reconciliation PHPUnit Sweeps *(Executed Prior to Final PROMPT 3A Edits — Not Re-Run After Final Edit)*:**
   - Earlier wide sweeps ran `438` Document/Order/Shipping tests (`412` passed, `15` failed, `11` errors), `175` secondary tests (`169` passed, `5` failed, `1` error), and full `2,041`-test `./vendor/bin/phpunit` (`1,928` passed, `86` failed, `26` errors, `1` skipped) — all failures/errors traced to pre-existing `warehouse_id` test fixtures, `NOT NULL shipping_name` raw inserts, compressed PDF stream text assertions, hardcoded `'2026-11-17'` dates, and legacy receipt/coupon assertions. Post-final-edit backend coverage rests on the `15` focused suites (`200/200`) + `DompdfStandardizationTest` (`5/7`).

---

## 9. Next Phase (PROMPT 3) Production Readiness Notes

When proceeding to PROMPT 3 (GitHub synchronization & Hostinger VPS release):
1. Review all uncommitted changes via `git status` and commit cleanly once approved.
2. Ensure VPS `.env` keeps `SESSION_DRIVER`, Sanctum, Redis, and Mail settings intact; deploy through the single-pointer release pipeline so `php artisan migrate --force` applies `2026_11_25_000001_add_weight_based_shipping_schema_and_settings.php` idempotently (seeding `shipping_rate_per_kg_usd = '12.00'` and `shipping.rate.manage`), followed by `php artisan config:clear && php artisan cache:clear && php artisan route:cache`.
3. Optionally assign `shipping.rate.manage` to desired non-Super-Admin roles via `/ayc/users` / Roles UI (`super_admin` already has unrestricted bypass).
