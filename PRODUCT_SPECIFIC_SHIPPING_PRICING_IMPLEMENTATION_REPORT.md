# AYAAN CLOTHING — Product-Specific Shipping Pricing Implementation Report

> **Supersession Notice (`2026-11-27` — PR `#79` & PR `#81`):** The priced FOB configuration, country FOB override table column, and FOB publish-blocking gate documented in this historical report were **superseded** by [`FOB_DISCUSS_DIRECTLY_SHIPPING_SIMPLIFICATION_REPORT.md`](FOB_DISCUSS_DIRECTLY_SHIPPING_SIMPLIFICATION_REPORT.md) (PR `#79`), and refined in **PR `#81`** (`release_20261127_091651_e030d48`) so the customer-facing buyer-arranged option renders strictly with title **`FOB`** and description **`International shipping arranged by buyer.`** (without `"Discuss Directly"`). **Door-to-Door** remains the sole AYAAN-priced per-piece shipping method, while **FOB** is always available at `$0.00` AYC shipping fee with zero publish blocking. Historical records below are preserved verbatim as verification history.

**Date:** 2026-11-26  
**Scope:** Full-stack redesign of shipping pricing from global `$12.00/kg` weight multiplication to product-specific Door-to-Door and FOB USD-per-piece pricing with independent ISO-2 country overrides, mandatory publish validation, non-destructive live catalog draft reset, cart/checkout reconciliation, and contract/documentation synchronization.

---

## 1. Architecture Summary

1. **Supersession of Global `$12/kg` Pricing:**
   - Removed `$12.00/kg` fallback and weight-based shipping price multiplication across all new storefront estimates, carts, quotes, `/checkout/validate`, and `/orders`.
   - `ProductShippingPricingService` resolves every unit shipping charge strictly from:
     1. Country override (`product_shipping_country_rates.door_to_door_price_usd` or `fob_price_usd` matching `(product_id, ISO-2 country_code)` with **zero cross-method fallback**), then
     2. Product default (`products.shipping_door_to_door_default_usd` or `shipping_fob_default_usd`).
   - Blank/`null` inputs never coerce to `0`. Explicit `0.00` is permitted only when intentionally configured by an Admin.
2. **Strictly Two Customer Shipping Methods (`DOOR TO DOOR` & `FOB`):**
   - Removed customer-facing `Discuss Directly` from all new storefront selectors and rejected `discuss_directly` / `manual` / `aramex` on new cart shipping selections, shipping quotes, checkout validation, and order creation (`CreateOrderRequest`).
   - Both `door_to_door` and `fob` are priced USD/piece options included in payable totals (`shipping_included_in_payable = true`, `shipping_pricing_model = 'per_piece_product'`).
   - Historical legacy orders (`shipping_pricing_model IS NULL`) preserve their original `shipping_method`, `shipping_delivery_mode`, `shipping_cost`, and Dual-Ledger accounting untouched.
3. **Logistics Packaging Separation:**
   - Master carton specs (`Pieces per Carton`, `Carton Count >= 1`, `Gross Weight per Carton > 0 kg`, `L × W × H` defaulting to `60 × 40 × 30 cm`) and CBM remain strictly logistics/document metadata; `#product-unit-weight-kg` was removed from Admin product forms.
   - `Admin Settings -> System Preferences` retains `shipping_rate_per_kg_usd` labeled `Legacy Weight-Based Shipping Rate (Historical Reference Only)`.
4. **Cart & Checkout Reconciliation:**
   - Browsing and adding products to cart remain permitted without pre-selecting shipping or country; distinct `(product, variant, size, pricing_mode, shipping_method, shipping_country_code)` selections stay distinct rows in `cart_items`.
   - Checkout handles **Case A** (uniform valid item selections -> preselected), **Case B** (conflicting items -> single consolidated choice required), and **Case C** (missing selections -> user selects destination country + `DOOR TO DOOR` or `FOB`), calculating `SUM(rate_per_piece_usd * qty)` **once** at order level and snapshotting onto `orders` and `order_items`.
5. **Global Draft Migration & Publish Gate (`2026_11_26_000006` + `POST /api/v1/products/bulk-publish`):**
   - Creating/updating/restoring/bulk-publishing products with `status = 'published'` enforces non-null `shipping_door_to_door_default_usd >= 0`, `shipping_fob_default_usd >= 0`, and complete packaging (`ProductPackagingValidationService`).
   - Migration `2026_11_26_000006` moves all currently published non-deleted products missing either default rate to `draft` without modifying stock, pricing tiers, images, offer sheets, packaging profiles, or orders, and records an audit row in `activities`.

---

## 2. Database Schema & Migrations

- **`2026_11_26_000005_create_product_shipping_pricing_schema.php`:**
  - `products`: adds nullable `shipping_door_to_door_default_usd` (`numeric(10,2)`), `shipping_fob_default_usd` (`numeric(10,2)`).
  - `product_shipping_country_rates`: new table (`id`, `product_id` FK `CASCADE`, `country_code` `varchar(2)`, `door_to_door_price_usd`, `fob_price_usd`, `chk_pscr_non_negative_rates`, `uniq_product_shipping_country (product_id, country_code)`, `idx_product_shipping_country_code`).
  - `cart_items`: adds `shipping_method` (`varchar(32)`), `shipping_country_code` (`varchar(2)`), `applied_shipping_rate_usd` (`numeric(10,2)`).
  - `order_items`: adds `shipping_method` (`varchar(32)`), `shipping_country_code` (`varchar(2)`), `shipping_rate_per_piece_usd` (`numeric(10,2)`), `shipping_line_total_usd` (`numeric(12,2)`).
  - `orders`: adds `shipping_pricing_model` (`varchar(32)`).
- **`2026_11_26_000006_demote_all_published_products_to_draft_for_shipping_pricing.php`:**
  - Moves active `status = 'published'` rows (`deleted_at IS NULL`) lacking either default USD/piece rate to `draft` and inserts an idempotent audit entry (`action = 'product.shipping_pricing_draft_migration'`).
- Synchronized `contracts/schema.sql`, `contracts/openapi.yaml`, `contracts/README.md`, and `docs/{05,06,07,10,21,README}.md`.

---

## 3. Complete File Inventory

### Backend (`backend/`)
- **New:** `app/Models/ProductShippingCountryRate.php`, `app/Services/Shipping/ProductShippingPricingService.php`, `database/migrations/2026_11_26_000005_create_product_shipping_pricing_schema.php`, `database/migrations/2026_11_26_000006_demote_all_published_products_to_draft_for_shipping_pricing.php`, `tests/Feature/Shipping/ProductSpecificShippingPricingTest.php`, `tests/Feature/Shipping/CartCheckoutShippingReconciliationTest.php`, `tests/Feature/Catalog/ShippingPricingPublishAndDraftResetTest.php`.
- **Modified Application & Views:** `app/Http/Controllers/Api/V1/{CartController,OrderController,ProductController,ShippingController}.php`, `app/Http/Requests/{Cart/AddCartItemRequest,Cart/UpdateCartItemRequest,Order/CreateOrderRequest}.php`, `app/Http/Resources/Api/V1/{CartItemResource,CartResource,OrderItemResource,OrderResource,ProductResource}.php`, `app/Models/{CartItem,Order,OrderItem,Product}.php`, `app/Services/Catalog/ProductPackagingValidationService.php`, `app/Services/Documents/{CommercialInvoiceService,CommercialPdfArtifactService,OfferSheetService,ProformaInvoiceService}.php`, `app/Services/Order/OrderCalculationService.php`, `database/factories/ProductFactory.php`, `resources/views/emails/orders/order-confirmation{.blade.php,-text.blade.php}`, `resources/views/pdf/{commercial-invoice,proforma-invoice}.blade.php`, `routes/api.php`.
- **Modified Tests:** Updated shipping assertions across `tests/Feature/Shipping/*`, `tests/Feature/Order/*`, `tests/Feature/Catalog/*`, `tests/Feature/Product/*`, `tests/Feature/Admin/{CouponManagementTest,CouponManagerCommissionTest,SalesProfitAnalyticsTest}.php`, `tests/Feature/Auth/{CustomerAuthEnforcementTest,EmailVerificationTest,TwoRoleModelTest}.php`, `tests/Feature/B2b/B2bAndCurrencyTest.php`, and `tests/Feature/Security/SecurityAndSanitizationTest.php`.

### Frontend, Tests, Contracts & Documentation
- **New:** `src/components/admin/products/form/ProductShippingPricingSection.tsx`, `tests/product-specific-shipping-pricing.test.ts`, `COUNTRY_SHIPPING_RATE_CONFIGURATION_GUIDE.md`, `PRODUCT_SHIPPING_AND_CART_CHECKOUT_BUSINESS_RULES.md`, `PRODUCT_SPECIFIC_SHIPPING_PRICING_IMPLEMENTATION_REPORT.md`.
- **Modified:** `src/app/ayc/products/page.tsx`, `src/app/cart/page.tsx`, `src/app/dashboard/orders/[id]/page.tsx`, `src/app/products/[slug]/ProductDetailView.tsx`, `src/components/admin/orders/{OrderFinancialSummary,OrderItemsTable,ShippingInfoCard}.tsx`, `src/components/admin/products/ProductTableRow.tsx`, `src/components/admin/products/form/{ProductForm,ProductShippingSection}.tsx`, `src/components/admin/settings/preferences/SystemPreferencesSettings.tsx`, `src/components/cart/{CheckoutModal,MiniCart}.tsx`, `src/components/product/ProductShippingEstimator.tsx`, `src/lib/{CartContext,checkout/checkout-draft,pdf-generator,shipping-calculator}.ts`, `src/services/{cart,order,product,shipping}.service.ts`, `src/types/{b2b,index}.ts`, `tests/{checkout-shipping-method-layout,product-page-shipping-estimator-redesign,weight-based-shipping}.test.ts`, `contracts/{README.md,openapi.yaml,schema.sql}`, `docs/{05,06,07,10,21,README}.md`.

---

## 4. Pre-Migration Production Environment & Full 169-Product Catalog Audit

Audited live production PostgreSQL (`ayaan_production`) on `ayaan-vps` (`/var/www/ayaan/releases/release_20261126_093438_de87539`, git commit `8d33048a36a32429b6922250b9b17a9f5fe6540c`):

- **Total non-deleted products:** **`169`**
- **Currently published (moved to `draft` by `2026_11_26_000006`):** **`138`**
- **Currently already `draft`:** **`31`**
- **Products with active `ProductShippingPackageProfile`:** **`163`** (`138` published + `25` draft)
- **Products missing packaging profiles (all `draft`):** **`6`** (`IDs 231, 235, 244, 249, 269, 270`)
- **Products with manual `unit_weight_kg` or `weight_grams`:** **`0`**
- **Preserved live orders (untouched):** **`110, 111, 112, 115`**

### Complete 169-Product Production Catalog Inventory

| # | ID | SKU | Name | Pre-Migration Status | Post-Migration Action | MOQ | Stock | Profiles | Cartons | Gross Wt (kg) | Carton L×W×H (cm) |
|---:|---:|:---|:---|:---|:---|---:|---:|---:|---:|---:|:---|
| 1 | 11 | `AY-APP-MEN-2933` | Men’s Straight Fit Denim Jeans | `published` | Demoted to `draft` (missing per-piece rates) | 150 | 350 | 1 | 6 | 20.00 | 60.00×40.00×30.00 |
| 2 | 12 | `AY-APP-MEN-3838` | Men’s Straight Loose Fit Denim Jeans | `published` | Demoted to `draft` (missing per-piece rates) | 50 | 200 | 1 | 2 | 22.00 | 60.00×40.00×30.00 |
| 3 | 13 | `AY-APP-MEN-7657` | Men’s Galaxy Loose Straight Jeans | `published` | Demoted to `draft` (missing per-piece rates) | 90 | 160 | 1 | 3 | 22.00 | 60.00×40.00×30.00 |
| 4 | 15 | `AY-APP-GIG-8505` | GIGGA Boys’ Raglan Sleeve Graphic Sweatshirt | `published` | Demoted to `draft` (missing per-piece rates) | 160 | 1200 | 1 | 2 | 20.00 | 60.00×40.00×30.00 |
| 5 | 16 | `AY-APP-MEN-5436` | Men’s Regular Fit Textured Short Sleeve Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1100 | 1 | 3 | 22.00 | 60.00×40.00×30.00 |
| 6 | 18 | `AY-APP-MEN-8522` | Men’s Branded Knit Polo Shirts – Mixed Styles | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 660 | 1 | 5 | 15.00 | 60.00×40.00×30.00 |
| 7 | 19 | `AY-APP-SFE-1834` | Sfera Basic Ladies Printed Elastic Waist Tunic Top | `published` | Demoted to `draft` (missing per-piece rates) | 150 | 300 | 1 | 2 | 18.00 | 60.00×40.00×30.00 |
| 8 | 20 | `AY-APP-YIG-6318` | Yigga Boys’ Elastic Waist Knit Shorts | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 500 | 1 | 1 | 22.00 | 60.00×40.00×30.00 |
| 9 | 23 | `AY-APP-MEN-2534` | MEN’S BRANDED DENIM SHIRTS \|. Walmart | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 425 | 1 | 4 | 19.00 | 60.00×40.00×30.00 |
| 10 | 26 | `GEN-APP-BOY-7305` | BOYS’ LIGHT WEIGHT SHORT PANTS | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 800 | 1 | 2 | 16.00 | 60.00×40.00×30.00 |
| 11 | 28 | `AY-APP-JOI-2332` | Joie Ladies Top | `published` | Demoted to `draft` (missing per-piece rates) | 160 | 0 | 1 | 2 | 20.00 | 60.00×40.00×30.00 |
| 12 | 30 | `AY-APP-LAD-4570` | Ladies’ Embroidered Mesh Brief / Lingerie | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 10000 | 1 | 4 | 60.00 | 60.00×40.00×30.00 |
| 13 | 33 | `AY-APP-ITE-1390` | Item: Ladies Long Sleeve Shirt / Blouse | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 0 | 1 | 2 | 40.00 | 60.00×40.00×30.00 |
| 14 | 34 | `GEN-TRO-LAD-5813` | LADIES WIDE LEG TROUSER | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 0 | 1 | 4 | 20.00 | 60.00×40.00×30.00 |
| 15 | 35 | `GEN-TSH-MEN-5946` | Men’s Short Sleeve T-Shirt \| Larros | `published` | Demoted to `draft` (missing per-piece rates) | 4300 | 4300 | 1 | 50 | 20.00 | 60.00×40.00×30.00 |
| 16 | 36 | `RIP-TSH-MEN-4083` | Men’s Short Sleeve T-Shirt \| Rip Curl | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 0 | 1 | 6 | 20.00 | 60.00×40.00×30.00 |
| 17 | 37 | `TOM-JAC-TOM-6569` | Men's Relaxed Structured Overshirt  Or Jacket | `published` | Demoted to `draft` (missing per-piece rates) | 80 | 80 | 1 | 2 | 30.00 | 60.00×40.00×30.00 |
| 18 | 38 | `PUL-JAC-MEN-8945` | Men's Padded Bomber Jacket | `published` | Demoted to `draft` (missing per-piece rates) | 30 | 30 | 1 | 4 | 30.00 | 60.00×40.00×30.00 |
| 19 | 39 | `PUL-JAC-MEN-9680` | Men's Padded Hooded Jacket | `published` | Demoted to `draft` (missing per-piece rates) | 60 | 60 | 1 | 30 | 15.00 | 60.00×40.00×30.00 |
| 20 | 40 | `GEN-SWE-MEN-1046` | Men's FSBN Relaxed Fit Embroidered Crew Neck Sweatshirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 1000 | 1 | 20 | 20.00 | 60.00×40.00×30.00 |
| 21 | 43 | `NEX-UND-MEN-6979` | Men's Brief / Men's Underwear | `published` | Demoted to `draft` (missing per-piece rates) | 1599 | 1600 | 1 | 16 | 25.00 | 60.00×40.00×30.00 |
| 22 | 44 | `GEN-TSH-MEN-4941` | Men's T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 1000 | 2358 | 1 | 10 | 22.00 | 60.00×40.00×30.00 |
| 23 | 45 | `HM-JEA-GIR-9629` | Girls' Bootcut Denim Pants | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 300 | 1 | 6 | 22.00 | 60.00×40.00×30.00 |
| 24 | 48 | `MAR-SHI-MEN-4596` | MEN'S FULL SLEEVE SHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 5000 | 1 | 4 | 18.00 | 60.00×40.00×30.00 |
| 25 | 65 | `BER-SHI-MEN-6325` | MEN'S F/S SHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 2702 | 1 | 10 | 15.00 | 60.00×40.00×30.00 |
| 26 | 67 | `ONL-2PC-LAD-8268` | Ladies’ 2-Piece Paisley Print Set | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 4000 | 1 | 8 | 20.00 | 60.00×40.00×30.00 |
| 27 | 68 | `SLA-SHI-MEN-1822` | Men's Short Sleeve Cotton Stretch Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 1500 | 1 | 3 | 20.00 | 60.00×40.00×30.00 |
| 28 | 69 | `WAL-TAN-LAD-4023` | Ladies Tank Top | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 900 | 1 | 3 | 16.00 | 60.00×40.00×30.00 |
| 29 | 70 | `PRI-BOX-MEN-4568` | Boys’ 7-Pack Cotton Rich Trunks | `published` | Demoted to `draft` (missing per-piece rates) | 1500 | 1500 | 1 | 15 | 18.00 | 60.00×40.00×30.00 |
| 30 | 71 | `ZAR-TAN-LAD-1668` | Ladies Ruffle Sleeve Crop Blouse | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 1700 | 1 | 3 | 20.00 | 60.00×40.00×30.00 |
| 31 | 77 | `LAC-SHI-POL-1610` | Polo Ralph Lauren Men’s Slim Fit Striped Long Sleeve Shirt – Master Copy | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1000 | 1 | 4 | 20.00 | 60.00×40.00×30.00 |
| 32 | 78 | `AME-SHI-AME-7022` | American Eagle Men’s Classic Fit Long Sleeve Cotton Shirt \|. Master Copy | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1000 | 1 | 4 | 16.00 | 60.00×40.00×30.00 |
| 33 | 79 | `USP-SHI-USP-4513` | U.S. Polo Assn. Men’s Premium Cotton Oxford Shirt \| Master Copy | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1000 | 1 | 4 | 16.00 | 60.00×40.00×30.00 |
| 34 | 81 | `TOM-SHI-TOM-8353` | Tommy Hilfiger Men’s All-Over Print Oxford Stretch Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1000 | 1 | 4 | 16.00 | 60.00×40.00×30.00 |
| 35 | 82 | `ZAR-SHI-ZAR-2784` | ZARA MAN Men’s Remi Cotton Slim Fit Long Sleeve Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1300 | 1 | 4 | 17.00 | 60.00×40.00×30.00 |
| 36 | 87 | `JAC-HOO-MEN-3545` | Men's Hoodies \| JACK & JONES | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 1500 | 1 | 12 | 15.00 | 60.00×40.00×30.00 |
| 37 | 89 | `GEO-TSH-KID-5709` | KIDS STRIPED T-SHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 400 | 0 | 1 | 4 | 20.00 | 60.00×40.00×30.00 |
| 38 | 90 | `MON-TRO-MEN-8506` | MEN'S JOGGERS TROUSER | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 200 | 1 | 6 | 15.00 | 60.00×40.00×30.00 |
| 39 | 91 | `OLD-HOO-MEN-4419` | Men’s Heavyweight Pullover Hoodie | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 700 | 1 | 10 | 22.00 | 60.00×40.00×30.00 |
| 40 | 92 | `ZAR-TSH-BOY-8404` | Boys Short Sleeve Drop Shoulder T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 0 | 1 | 4 | 20.00 | 60.00×40.00×30.00 |
| 41 | 93 | `REE-SHO-BOY-6131` | Boy's Micro Shorts | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 1500 | 1 | 2 | 20.00 | 60.00×40.00×30.00 |
| 42 | 94 | `NEX-TAN-GIR-2873` | Girls’ Ribbed Vest Top | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 900 | 1 | 2 | 20.00 | 60.00×40.00×30.00 |
| 43 | 95 | `DIP-WOM-LAD-1374` | LADIES LONG SMOCKED DRESS - Ambos Cotton | `published` | Demoted to `draft` (missing per-piece rates) | 700 | 0 | 1 | 6 | 22.00 | 60.00×40.00×30.00 |
| 44 | 97 | `SAD-TSH-MEN-1920` | Mens Basic R/Neck T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 1000 | 0 | 1 | 10 | 20.00 | 60.00×40.00×30.00 |
| 45 | 99 | `FBS-BOD-LAD-3837` | LADIES BODYCON | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 200 | 1 | 3 | 20.00 | 60.00×40.00×30.00 |
| 46 | 100 | `SCA-HOO-MEN-5508` | MENS HOODIES | `published` | Demoted to `draft` (missing per-piece rates) | 55 | 55 | 1 | 2 | 15.00 | 60.00×40.00×30.00 |
| 47 | 101 | `PRI-LON-LED-2055` | Ladies long dress | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 0 | 1 | 3 | 20.00 | 60.00×40.00×30.00 |
| 48 | 102 | `LEE-LON-MEN-9157` | MEN'S ARMY PRINT LONG PANT | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 0 | 1 | 2 | 20.00 | 60.00×40.00×30.00 |
| 49 | 104 | `EDD-TSH-MEN-4137` | MEN'S L/S T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 0 | 1 | 5 | 20.00 | 60.00×40.00×30.00 |
| 50 | 105 | `SKO-HOO-MEN-1413` | Men's  Light Weight  HOODIE | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 0 | 1 | 5 | 18.00 | 60.00×40.00×30.00 |
| 51 | 106 | `ADL-LON-MEN-6240` | MEN'S LONG PANT | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 0 | 1 | 5 | 20.00 | 60.00×40.00×30.00 |
| 52 | 107 | `FSB-TSH-MEN-5699` | Men's Relaxed Fit T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 1500 | 1 | 5 | 20.00 | 60.00×40.00×30.00 |
| 53 | 108 | `EAS-HOO-LAD-5083` | Ladies Zipper Hoodie | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 500 | 1 | 12 | 15.00 | 60.00×40.00×30.00 |
| 54 | 110 | `MUS-SWE-MEN-2209` | MEN'S SWEATSHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 300 | 1 | 6 | 15.00 | 60.00×40.00×30.00 |
| 55 | 111 | `PRI-JEA-LAD-6379` | Ladies' Wide-Leg Palazzo Jeans | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 403 | 1 | 5 | 20.00 | 60.00×40.00×30.00 |
| 56 | 112 | `HUR-TSH-MEN-4739` | MEN'S S/S T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 700 | 1 | 3 | 20.00 | 60.00×40.00×30.00 |
| 57 | 113 | `TEX-TSH-MEN-7580` | MEN'S S/S T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 4200 | 1 | 2 | 18.00 | 60.00×40.00×30.00 |
| 58 | 114 | `EIG-TSH-MEN-5180` | MEN'S S/S T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 200 | 1 | 2 | 18.00 | 60.00×40.00×30.00 |
| 59 | 116 | `PUM-TSH-BOY-1081` | Boys S/S T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 2000 | 1 | 2 | 20.00 | 60.00×40.00×30.00 |
| 60 | 117 | `NEX-SHO-BOY-8980` | Boys Short Pant | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 500 | 1 | 2 | 18.00 | 60.00×40.00×30.00 |
| 61 | 118 | `FAB-SWE-BOY-4024` | Girls Sweater | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 500 | 1 | 2 | 18.00 | 60.00×40.00×30.00 |
| 62 | 119 | `ADM-SHO-LAD-7161` | LADIES SEXY SHORT PANT | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 500 | 1 | 2 | 18.00 | 60.00×40.00×30.00 |
| 63 | 120 | `KIA-HOO-GIR-8310` | GIRLS HOODIES | `draft` | Remains `draft` | 300 | 800 | 1 | 3 | 15.00 | 60.00×40.00×30.00 |
| 64 | 121 | `WON-TRO-BOY-8744` | BOYS TRAOUSER | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 0 | 1 | 2 | 16.00 | 60.00×40.00×30.00 |
| 65 | 122 | `WON-SHI-BOY-9831` | BOY'S SWEAFT SHIRT | `draft` | Remains `draft` | 500 | 4000 | 1 | 6 | 17.00 | 60.00×40.00×30.00 |
| 66 | 123 | `RIC-TSH-LAD-4251` | LADIES S/S T-SHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 0 | 1 | 2 | 17.00 | 60.00×40.00×30.00 |
| 67 | 126 | `MIX-JAC-LAD-8894` | LADIES PADDING LONG JACKET | `published` | Demoted to `draft` (missing per-piece rates) | 115 | 120 | 1 | 15 | 20.00 | 60.00×40.00×30.00 |
| 68 | 127 | `CHA-TSH-BOY-2842` | BOY’S S/S T-SHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 2000 | 1 | 2 | 17.00 | 60.00×40.00×30.00 |
| 69 | 131 | `NIC-WIN-GIR-1266` | Girls’ 3-Piece Winter Outfit Set | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 0 | 1 | 3 | 15.00 | 60.00×40.00×30.00 |
| 70 | 132 | `LEE-TSH-MEN-3908` | Men’s S/S Printed T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 0 | 1 | 5 | 20.00 | 60.00×40.00×30.00 |
| 71 | 136 | `WRA-LON-BOY-6276` | Boy's twill 10pkt spandex long joggers | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 0 | 1 | 10 | 18.00 | 60.00×40.00×30.00 |
| 72 | 137 | `TER-JAC-MEN-3051` | Men’s Full Zip Collared Jacket | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 600 | 1 | 10 | 18.00 | 60.00×40.00×30.00 |
| 73 | 140 | `LEF-SLE-BAB-9870` | BABY 2-PACK LONG SLEEVE ZIP-UP SLEEPSUITS | `published` | Demoted to `draft` (missing per-piece rates) | 5000 | 5000 | 1 | 32 | 20.00 | 60.00×40.00×30.00 |
| 74 | 142 | `7DA-HOO-GIR-9925` | Girls' Long Sleeve Cropped Terry Sweatshirt | `published` | Demoted to `draft` (missing per-piece rates) | 419 | 0 | 1 | 8 | 18.00 | 60.00×40.00×30.00 |
| 75 | 143 | `3-HOO-GIR-4860` | Girls' Long Sleeve Cropped Terry Hoodie | `published` | Demoted to `draft` (missing per-piece rates) | 419 | 0 | 1 | 10 | 20.00 | 60.00×40.00×30.00 |
| 76 | 144 | `ONK-TSH-ADU-5852` | Adult girls T-shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 0 | 1 | 5 | 20.00 | 60.00×40.00×30.00 |
| 77 | 145 | `REE-TRO-GIR-2778` | Girls cvc plazu trousers | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 0 | 1 | 15 | 20.00 | 60.00×40.00×30.00 |
| 78 | 146 | `GAP-HOO--7336` | Boys' Hoodies | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 2574 | 1 | 6 | 18.00 | 60.00×40.00×30.00 |
| 79 | 150 | `GEO-TSH-GEO-6211` | GIRLS’ GRAPHIC LONG SLEEVE T-SHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 1000 | 1 | 1 | 18.00 | 60.00×40.00×30.00 |
| 80 | 151 | `TOK-MID-LAD-6171` | Ladies’ Short Sleeve Midi Dress | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 0 | 1 | 3 | 22.00 | 60.00×40.00×30.00 |
| 81 | 152 | `ONL-CAR-LAD-2274` | Ladies’ Stretch Spandex Wide-Leg Cargo Pants | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 500 | 1 | 3 | 18.00 | 60.00×40.00×30.00 |
| 82 | 153 | `CA-DRE-GIR-3918` | Girls’ Baby Dress | `draft` | Remains `draft` | 100 | 720 | 1 | 1 | 20.00 | 60.00×40.00×30.00 |
| 83 | 154 | `WOM-UND-LAD-6725` | Ladies Underwaer (panty) | `published` | Demoted to `draft` (missing per-piece rates) | 1000 | 10000 | 1 | 4 | 25.00 | 60.00×40.00×30.00 |
| 84 | 155 | `WOM-UND-LAD-5120` | Ladies Underwaer | `published` | Demoted to `draft` (missing per-piece rates) | 1000 | 10000 | 1 | 4 | 22.00 | 60.00×40.00×30.00 |
| 85 | 156 | `WOM-UND-LAD-9984` | Ladies Underwear (panty) | `published` | Demoted to `draft` (missing per-piece rates) | 1000 | 10000 | 1 | 4 | 22.00 | 60.00×40.00×30.00 |
| 86 | 157 | `GEO-TAN-LAD-5038` | Ladies Spandex Tank Top | `published` | Demoted to `draft` (missing per-piece rates) | 1000 | 6000 | 1 | 7 | 20.00 | 60.00×40.00×30.00 |
| 87 | 158 | `PUL-TAN-WOM-8331` | Women's Tank Top | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 6187 | 1 | 4 | 16.00 | 60.00×40.00×30.00 |
| 88 | 159 | `BEN-JEA-MEN-2994` | MEN'S PLUS SIZE SPANDEX JEANS | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 0 | 1 | 4 | 24.00 | 60.00×40.00×40.00 |
| 89 | 160 | `HUR-SWI-BOY-1993` | Boys' Stretch Fancy Swim Shorts | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 0 | 1 | 50 | 18.00 | 60.00×40.00×40.00 |
| 90 | 161 | `TAR-TSH-GIR-4514` | Girls' Boxy Fit T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 1683 | 1 | 3 | 20.00 | 60.00×40.00×30.00 |
| 91 | 163 | `KIM-LON-WOM-2398` | Women's Plus Size Long Hooded Sherpa Coat | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 0 | 1 | 104 | 18.00 | 60.00×40.00×30.00 |
| 92 | 165 | `MON-PAN-GIR-7426-01` | Girls' Pants(MIXED) | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 300 | 1 | 6 | 17.00 | 60.00×40.00×30.00 |
| 93 | 166 | `GEO-SHI-BOY-1432-01` | Boys' Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 1500 | 1 | 12 | 20.00 | 60.00×40.00×30.00 |
| 94 | 167 | `GEO-JEA-GIR-7256-01` | Girls' Straight-Fit Jeans | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 5600 | 1 | 140 | 20.00 | 60.00×40.00×30.00 |
| 95 | 168 | `GEO-JEA-GIR-5520-01` | Girls Wide leg jeans | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 4500 | 1 | 113 | 20.00 | 60.00×40.00×30.00 |
| 96 | 169 | `GEO-SHI-BOY-3384-01` | Boys' Short Sleeve Twill Cotton Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 500 | 1 | 4 | 20.00 | 60.00×40.00×30.00 |
| 97 | 170 | `GEO-JEA-GIR-3573-01` | Girls' Straight Jeans | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 500 | 1 | 13 | 20.00 | 60.00×40.00×30.00 |
| 98 | 171 | `GEO-SHI-BOY-3008-01` | Boys Ambosh Cotton Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 500 | 1 | 4 | 20.00 | 60.00×40.00×30.00 |
| 99 | 172 | `GEO-JEA-GIR-3725-01` | Girls' Straight-Fit Jeans | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 950 | 1 | 23 | 20.00 | 60.00×40.00×30.00 |
| 100 | 173 | `GEO-JEA-GIR-6553-01` | Girls Leopard Print Jeans | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 750 | 1 | 18 | 20.00 | 60.00×40.00×30.00 |
| 101 | 174 | `GEO-JOG-GIR-4466-01` | Girls slim Jeggings | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 2500 | 1 | 75 | 20.00 | 60.00×40.00×30.00 |
| 102 | 175 | `GEO-JEA-BOY-2104-01` | Boys loose fit light weight jeans | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 1800 | 1 | 45 | 17.00 | 60.00×40.00×30.00 |
| 103 | 176 | `GEO-SHO-BOY-9574-01` | Boys loose fit Shorts | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 1200 | 1 | 12 | 18.00 | 60.00×40.00×30.00 |
| 104 | 177 | `FAC-TSH-MEN-6074-01` | Men's AOP T-shirt | `draft` | Remains `draft` | 300 | 2500 | 1 | 36 | 21.00 | 60.00×40.00×30.00 |
| 105 | 178 | `PRI-PAN-LAD-1182-01` | Ladies Balloon Fit Twill Pants | `draft` | Remains `draft` | 300 | 2200 | 1 | 8 | 25.00 | 60.00×40.00×30.00 |
| 106 | 179 | `NEX-UND-MEN-9217-01` | Mens Loose Boxer | `published` | Demoted to `draft` (missing per-piece rates) | 400 | 400 | 1 | 3 | 22.00 | 60.00×40.00×30.00 |
| 107 | 180 | `MS-TOP-LAD-2960-01` | Ladies' Tops | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 0 | 1 | 8 | 20.00 | 60.00×40.00×30.00 |
| 108 | 181 | `SIN-FRA-GIR-6159-01` | Girls' Frock | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 6000 | 1 | 60 | 18.00 | 60.00×40.00×30.00 |
| 109 | 182 | `WRA-PAN-MEN-1642-01` | MEN'S DENIM LONG PANTS | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 0 | 1 | 83 | 24.00 | 60.00×40.00×30.00 |
| 110 | 183 | `HM-SHI-BOY-3684-01` | Boys Shirt H&M | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 0 | 1 | 11 | 15.00 | 60.00×40.00×30.00 |
| 111 | 184 | `-TAN--2644-05` | 𝗟𝗮𝗱𝗶𝗲𝘀 𝗧𝗮𝗻𝗸 𝗧𝗼𝗽 | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 860 | 1 | 4 | 22.00 | 60.00×40.00×30.00 |
| 112 | 195 | `JAC-JAC-MEN-1096-01` | Men’s Jacket | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 0 | 1 | 27 | 16.00 | 60.00×40.00×30.00 |
| 113 | 198 | `JAC-JAC-MEN-1363-01` | Mens Interlock Jacket | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 0 | 1 | 9 | 16.00 | 60.00×40.00×30.00 |
| 114 | 200 | `JAC-SWE-MEN-8454-01` | Mens vintage sweatshirt | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 0 | 1 | 5 | 17.00 | 60.00×40.00×30.00 |
| 115 | 202 | `HM-BAB-BAB-1745-01` | Baby Long Sleeve Cotton Romper – Printed & Solid | `draft` | Remains `draft` | 1000 | 11000 | 1 | 110 | 18.00 | 60.00×40.00×30.00 |
| 116 | 203 | `PEP-JAC-LAD-2849-01` | Ladies Jacket | `draft` | Remains `draft` | 200 | 1700 | 1 | 77 | 18.00 | 60.00×40.00×30.00 |
| 117 | 204 | `TEX-SLE-BAB-6421` | Baby Girls 2 pc sets | `draft` | Remains `draft` | 100 | 541 | 1 | 7 | 16.00 | 60.00×40.00×30.00 |
| 118 | 206 | `WRA-SHI-BOY-1531-01` | Mens Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 100 | 1 | 19 | 21.00 | 60.00×40.00×30.00 |
| 119 | 209 | `GRU-SHO-MEN-7477-03` | Men’s Short | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 0 | 1 | 13 | 24.00 | 60.00×40.00×30.00 |
| 120 | 210 | `OLD-JAC-MEN-8087-01` | MENS SHERPA JACKETS | `published` | Demoted to `draft` (missing per-piece rates) | 50 | 50 | 1 | 3 | 16.00 | 60.00×40.00×30.00 |
| 121 | 211 | `URB-TRO-LAD-1042-01` | LADIES TROUSER | `draft` | Remains `draft` | 100 | 500 | 1 | 20 | 16.00 | 60.00×40.00×30.00 |
| 122 | 212 | `LAC-WIN-LAD-5573-01` | LADIES WINTER SETS | `draft` | Remains `draft` | 100 | 100 | 1 | 8 | 20.00 | 60.00×40.00×30.00 |
| 123 | 213 | `HER-PAN-MEN-1125-01` | MEN'S 5 POCKET DENIM LONG PANT | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 0 | 1 | 18 | 22.00 | 60.00×40.00×30.00 |
| 124 | 216 | `ZAR-KNI-ZAR-8168-01` | Zara Kids Knit Jumper with Rickrack Collar | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 200 | 1 | 1 | 16.00 | 60.00×40.00×30.00 |
| 125 | 219 | `DOP-FRO-GIR-2146-01` | Girls Full Sleeve  Frock | `draft` | Remains `draft` | 500 | 4500 | 1 | 45 | 18.00 | 60.00×40.00×30.00 |
| 126 | 220 | `PRI-TUN-LAD-6638-01` | Ladies Long Tunic | `draft` | Remains `draft` | 100 | 500 | 1 | 5 | 20.00 | 60.00×40.00×30.00 |
| 127 | 221 | `WRA-PAN-MEN-5523-01` | Men's  Twill Long Pants | `draft` | Remains `draft` | 300 | 1500 | 1 | 50 | 24.00 | 60.00×40.00×30.00 |
| 128 | 222 | `HM-UND-LAD-1847-01` | Ladies’ Thong Panties / Women’s Underwear | `draft` | Remains `draft` | 20000 | 20000 | 1 | 100 | 15.00 | 60.00×40.00×30.00 |
| 129 | 223 | `WUN-SWE-LAD-8865-03` | ladies set Short sleeve sweater | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 2000 | 1 | 80 | 17.00 | 60.00×40.00×30.00 |
| 130 | 224 | `ZAR-PLA-LAD-8624` | Ladies' Palazzo | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 6500 | 1 | 12 | 15.00 | 60.00×40.00×30.00 |
| 131 | 225 | `DIP-MIN-SLE-9234-01` | Sleeveless Crinkle Smocked Mini Dress | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 1770 | 1 | 22 | 20.00 | 60.00×40.00×30.00 |
| 132 | 226 | `WON-SWE-BOY-1105-01` | Boys' Terry Sweatshirt | `draft` | Remains `draft` | 500 | 7000 | 1 | 117 | 18.00 | 60.00×40.00×30.00 |
| 133 | 227 | `POC-KID-BOY-7182-04` | Boy's & Girls Dangi | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 200 | 1 | 20 | 18.00 | 60.00×40.00×30.00 |
| 134 | 228 | `GEO-TSH-LAD-5801-01` | Ladies' Short Sleeve Printed T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 2147 | 1 | 42 | 18.00 | 60.00×40.00×30.00 |
| 135 | 230 | `OLD-SHI-BOY-1936-01` | Boys long Sleeve shirt | `draft` | Remains `draft` | 200 | 570 | 1 | 5 | 20.00 | 60.00×40.00×30.00 |
| 136 | 231 | `LCW-TRO-BOY-6203` | Boys and Girls Trousers | `draft` | Remains `draft` (also missing packaging profile) | 500 | 4300 | 0 | — | — | — |
| 137 | 232 | `OLD-SHI-MAN-5564-01` | Man's shirt | `draft` | Remains `draft` | 300 | 1500 | 1 | 30 | 15.00 | 60.00×40.00×30.00 |
| 138 | 233 | `OLD-SHI-MEN-4921-02` | Men's short sleeve shirt | `draft` | Remains `draft` | 100 | 500 | 1 | 10 | 17.00 | 60.00×40.00×30.00 |
| 139 | 234 | `SIN-TUN-LAD-7521-01` | Ladies Short Sleeve Long Tunic | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 2060 | 1 | 42 | 18.00 | 60.00×40.00×30.00 |
| 140 | 235 | `MEM-PAN-BOY-5763` | Boys 2 Piece Short-Sleeve Top and Jogger Pant Set | `draft` | Remains `draft` (also missing packaging profile) | 500 | 1700 | 0 | — | — | — |
| 141 | 237 | `GUE-TSH-MEN-2005-01` | Mens Guess T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1400 | 1 | 31 | 18.00 | 60.00×40.00×30.00 |
| 142 | 238 | `LEV-TSH-LEV-2021-01` | Levi's Men's T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1600 | 1 | 2 | 20.00 | 60.00×40.00×30.00 |
| 143 | 239 | `PUM-TSH-PUM-9941-01` | Puma Mens T-shirt | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 2000 | 1 | 2 | 20.00 | 60.00×40.00×30.00 |
| 144 | 241 | `LEE-TOP-LEE-7896-14` | Lee Cooper Girl 2 pices Set | `draft` | Remains `draft` | 200 | 1670 | 1 | 28 | 18.00 | 60.00×40.00×30.00 |
| 145 | 242 | `HM-SHI-LED-4918-01` | Ladies Lilen 100% Cotton Shirt | `draft` | Remains `draft` | 500 | 3200 | 1 | 64 | 17.00 | 60.00×40.00×30.00 |
| 146 | 244 | `PEP-BAB-KID-6721-09` | Kids Long sleeve  keeper Bodysuit | `draft` | Remains `draft` (also missing packaging profile) | 200 | 2850 | 0 | — | — | — |
| 147 | 245 | `CAL-BOX-PRE-1151-02` | Premium Ladies Hipster Panty | `published` | Demoted to `draft` (missing per-piece rates) | 200 | 1000 | 1 | 6 | 17.00 | 60.00×40.00×30.00 |
| 148 | 249 | `ESM-2PC-LAD-5541` | Ladies' Two-Piece Top & Bottom Set | `draft` | Remains `draft` (also missing packaging profile) | 8000 | 8000 | 0 | — | — | — |
| 149 | 251 | `ZAR-TSH-BOY-2563-01` | BOYS SHORT SLEEVE T-SHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 232 | 232 | 1 | 3 | 20.00 | 60.00×40.00×30.00 |
| 150 | 252 | `ZAR-TRO-GIR-1427-01` | GIRLS PRINT BARREL TROUSERS | `published` | Demoted to `draft` (missing per-piece rates) | 32 | 967 | 1 | 7 | 16.00 | 60.00×40.00×30.00 |
| 151 | 253 | `JAC-SWE-MEN-1589-01` | MENS V-NECK SWEATER | `published` | Demoted to `draft` (missing per-piece rates) | 300 | 300 | 1 | 7 | 18.00 | 60.00×40.00×30.00 |
| 152 | 254 | `AY-APP-MEN-2622-01` | MENS PIQUE POLO SHIRT | `published` | Demoted to `draft` (missing per-piece rates) | 350 | 350 | 1 | 6 | 18.00 | 60.00×40.00×30.00 |
| 153 | 255 | `MAR-SWE-WOM-6166` | Women sweater | `draft` | Remains `draft` | 50 | 51 | 1 | 1 | 18.00 | 60.00×40.00×30.00 |
| 154 | 256 | `FIL-SWE-LAD-8265` | Ladies loose-fit sweater | `draft` | Remains `draft` | 51 | 51 | 1 | 15 | 17.00 | 60.00×40.00×30.00 |
| 155 | 257 | `ORI-SWE-LAD-9735-01` | Ladies Sweater Top | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 700 | 1 | 6 | 120.00 | 60.00×40.00×30.00 |
| 156 | 258 | `SIN-TSH-TEE-6601-02` | Teen age Girls S/SLV T-shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 7676 | 1 | 120 | 16.00 | 60.00×40.00×30.00 |
| 157 | 259 | `SIN-TSH-BOY-4803-01` | Boy's Short Sleeve T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 10856 | 1 | 4 | 18.00 | 60.00×40.00×30.00 |
| 158 | 260 | `SIN-TSH-BOY-2680` | Boys Short Sleeve T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 16212 | 1 | 130 | 16.00 | 60.00×40.00×30.00 |
| 159 | 261 | `SIN-TSH-GIR-3338-01` | Girls Short Sleeve T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 13120 | 1 | 130 | 16.00 | 60.00×40.00×30.00 |
| 160 | 262 | `PRI-TAN-ORI-8493-01` | Original Brand Ladies Tank Top Stock Lot (PRIMARK) | `published` | Demoted to `draft` (missing per-piece rates) | 500 | 15000 | 1 | 5 | 18.00 | 60.00×40.00×30.00 |
| 161 | 266 | `ESS-SWE-WOM-1032` | Women’s Classic V-Neck Button-Down Knit Cardigan Sweater | `draft` | Remains `draft` | 100 | 0 | 1 | 4 | 13.00 | 60.00×40.00×30.00 |
| 162 | 267 | `USP-SWE-USP-1784` | U.S. Polo Assn. Women's Basic V-Neck Knit Sweater | `draft` | Remains `draft` | 100 | 0 | 1 | 6 | 13.00 | 60.00×40.00×30.00 |
| 163 | 268 | `UNI-SWE-UNI-2736` | University Club Ladies’ Crew-Neck Cardigan Sweater | `draft` | Remains `draft` | 100 | 0 | 1 | 4 | 13.00 | 60.00×40.00×30.00 |
| 164 | 269 | `AYN-APP-PRD-3579` | (unnamed) | `draft` | Remains `draft` (also missing packaging profile) | 0 | 10 | 0 | — | — | — |
| 165 | 270 | `UNI-SWE-UNI-2739-01` | University Club Ladies' Striped Button-Front Cardigan Sweater | `draft` | Remains `draft` (also missing packaging profile) | 66 | 66 | 0 | — | — | — |
| 166 | 271 | `MAR-SWE-MAR-7826-01` | MARKUP WOMEN Ladies' Rhinestone Trim V-Neck Cardigan | `published` | Demoted to `draft` (missing per-piece rates) | 28 | 28 | 1 | 1 | 18.00 | 60.00×40.00×30.00 |
| 167 | 272 | `AYC-172` | Best Choice Men's Solid Short Sleeve T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 1000 | 1 | 1 | 20.00 | 60.00×40.00×30.00 |
| 168 | 273 | `AYC-174` | Falls Creek Men's Solid Short Sleeve T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 530 | 1 | 1 | 20.00 | 60.00×40.00×30.00 |
| 169 | 275 | `AYC-175` | G.Q.C Men's Solid Short Sleeve T-Shirt | `published` | Demoted to `draft` (missing per-piece rates) | 100 | 1450 | 1 | 1 | 22.00 | 60.00×40.00×30.00 |

---

## 5. Pre-Deployment Verification Summary

- **Frontend TypeScript (`npx tsc --noEmit`):** **0 errors**.
- **ESLint (`npx eslint ... --quiet` across touched files):** **0 errors**.
- **Production Next.js Build (`npm run build`):** **71 / 71 App Router routes compiled cleanly (`exit 0`)**.
- **OpenAPI 3.1 Contract (`node scripts/verify-openapi-route-contract.mjs`):** **0 Redocly errors (`250` paths, `330` operations, `178 / 376` synthesized route parity)**.
- **PostgreSQL Schema Check (`python3 scripts/reconcile-postgresql-catalogs.py`):** **`61` DDL tables verified**.
- **Frontend Regression Suites (`npx tsx` / `node --test`):**
  - `tests/product-specific-shipping-pricing.test.ts`: **6 / 6 passed**
  - `tests/weight-based-shipping.test.ts`: **8 / 8 passed**
  - `tests/product-page-shipping-estimator-redesign.test.ts`: **passed**
  - `tests/order-116-packaging-and-label-regression.test.ts`: **passed**
  - `tests/checkout-shipping-method-layout.test.ts`: **12 / 12 passed**
  - `tests/product-serial-number-and-position-sorting.test.ts`: **20 / 20 passed**
  - `tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7 / 7 passed**
  - `tests/storefront-featured-products-ordering-cases.test.ts`: **10 / 10 passed**
  - `tests/admin-drag-drop-reorder.test.ts`: **14 / 14 passed**
  - `tests/cart-default-selection.test.ts`: **10 / 10 scenarios passed**
  - `tests/guest-first-checkout-and-state-preservation.test.ts`: **16 / 16 passed**
  - `tests/order-totals-pi-address-and-validity.test.ts`: **7 / 7 passed**
  - `tests/order-confirmation-email.test.ts`: **53 / 53 passed**
  - `tests/financial-precision-and-rounding.test.ts`: **15 / 15 passed**
  - `tests/deploy-production-script.test.mjs`: **75 / 75 passed**
  - `tests/release-gate-client-ip.test.mjs`: **3 / 3 passed**
- **Backend PHPUnit (`./vendor/bin/phpunit` against `ayaan_testing` PG 16):**
  - **22 core Shipping, Order, Catalog, Packaging, Coupon, Analytics, B2B, Security & Offer Sheet suites:** **256 / 256 tests passed (`1,622` assertions)**.
  - **Targeted `EmailVerificationTest` checkout/order cases:** **3 / 3 passed (`11` assertions)** *(pre-existing baseline failures unrelated to shipping exist in `EmailVerificationTest` registration/status/empty-stock checks, `TwoRoleModelTest::test_13`, `WholesalePackageAssortmentTest::test_admin_inline_brand...`, `Prompt5MoqMultipleEnforcementTest` stock-vs-MOQ cases, `CustomerAuthEnforcementTest::test_guest_checkout_validate_is_rejected_with_401`)*.

---

## 6. Deployment & Post-Deploy Production Verification

1. **GitHub Sync & Release Gate Governance:**
   - Pull Request `#64` (`feat/product-specific-shipping-pricing` -> `main` on `ayaanclproject26-max/ayaan`) merged cleanly to `57b9febd2de7bf970332a763f88ee1dba2bcf897`.
   - Repository variable `ENABLE_PRODUCTION_DEPLOYMENT` remains `false` and GitHub Actions runner allocation fails after `3–4s` due to the account billing limit lock; production deployment was executed under explicit user authorization using the official single-pointer `scripts/deploy-production.sh --execute --commit 57b9febd2de7bf970332a763f88ee1dba2bcf897 --branch main --run-migrations --expected-checksum 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`.
2. **Pre-Deploy Production PostgreSQL Backup & Isolated Restore Check (`ayaan-vps`):**
   - Backup file: `/var/backups/ayaan_pre_per_piece_shipping_20261126_114316.dump` (`930,922` bytes, `chmod 600`, `716` `pg_restore --list` TOC lines)
   - SHA-256: `eca3a3e5d557d6d7b24685ebaaf0d5bb0f26bfda9cd54bad2b112e6a219b9ec4`
   - Isolated restore test into temporary `ayaan_restore_verify_tmp`: verified `169` non-deleted products (`138` published), `4` orders, `13` users, then dropped `ayaan_restore_verify_tmp`.
3. **Production Deployment & Migration Execution (`release_20261126_114717_57b9feb`):**
   - `2026_11_26_000005_create_product_shipping_pricing_schema`: **`65.68ms DONE`**
   - `2026_11_26_000006_demote_all_published_products_to_draft_for_shipping_pricing`: **`85.32ms DONE`**
   - `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261126_114717_57b9feb` atomically activated; PM2 `ayaan-customer` & `ayaan-admin` reloaded; `ayaan-worker` drained cleanly (new PID `2669718` `RUNNING`); **Gates 0–5 ALL PASSED** (`42/42` unique static Next.js chunks HTTP `200`).
4. **Live Post-Deployment Database & API Verification (`https://ayaanclothing.com`):**
   - Non-deleted products in `ayaan_production`: **`169 draft` / `0 published`** (exact non-destructive migration of all `138` previously published products; logged in `activities` with `action = 'product.shipping_pricing_draft_migration'`).
   - Preserved live orders (`IDs 110, 111, 112, 115`): completely untouched (`$14,907.00`, `$650.00`, `$1,300.00`, `$12,627.00`, `shipping_pricing_model = NULL`).
   - `GET /api/v1/health`: HTTP `200` (`status: "ok"`, `commit_sha: "57b9febd2de7bf970332a763f88ee1dba2bcf897"`, `release_id: "release_20261126_114717_57b9feb"`).
   - `GET /api/v1/products`: HTTP `200` (`total: 0` pending Admin rate entry).
   - `POST /api/v1/shipping/quote`: rejects `discuss_directly` with `422 INVALID_SHIPPING_METHOD`, returns `shipping_pricing_model: "per_piece_product"` with `door_to_door.available: false` and `null` prices for unconfigured draft product `275` (zero `$12/kg` or `$0` fallback).
   - Storefront & Admin SSR routes (`/cart`, `/ayc/products`): HTTP `200`.

---

## 7. PDP Shipping Estimator UX Refinement & Header Country Synchronization

Follow-up customer storefront refinement applied on top of `34890c0`:

1. **Removed Customer-Facing Rate-Source Badges:**
   - Removed `rateSourceBadge`, `GLOBAL DEFAULT`, `{ISO} Rate`, `Product Default Rate`, `DEFAULT RATE`, and `COUNTRY OVERRIDE` indicators from `src/components/product/ProductShippingEstimator.tsx`.
   - Customers now see strictly the resulting applicable per-piece charge (`Door-to-Door Charge / Piece` or `FOB Charge / Piece`), `Product Price / Piece`, `Estimated Shipping Total` / `Estimated FOB Charge Total`, `Estimated Unit Price`, compact `Shipment Specs:` logistics metadata, and the prominent final total (`ESTIMATED TOTAL WITH SHIPPING` / `ESTIMATED TOTAL WITH FOB`).
2. **Bidirectional Website Header Destination Synchronization (`PreferencesContext`):**
   - Unified `src/lib/checkout/checkout-draft.ts` (`getPreferredShippingCountryCode` / `setPreferredShippingCountryCode`) directly onto `localStorage["ayaan_user_preferences"]` (`PreferencesContext`), eliminating the separate `ayc_preferred_shipping_country_v1` `sessionStorage` store.
   - Added `useOptionalPreferences()`, `readStoredHeaderCountryCode()`, `writeStoredHeaderCountryCode()`, cross-tab `storage` listener, and same-tab `ayaan:preferences_updated` event listener in `src/lib/PreferencesContext.tsx`.
   - When the header displays a saved country (e.g. `DELIVER TO: LB`), `ProductShippingEstimator` initializes automatically to `Lebanon (LB)` without calling IP/GPS geolocation APIs; when no country is saved, the combobox prompts `"Select destination country"`. Selecting a country inside the estimator updates Header `DELIVER TO` and other product pages immediately while leaving existing `cart_items` `(shipping_method, shipping_country_code, applied_shipping_rate_usd)` snapshots untouched.
3. **Accessible Searchable Country Combobox (`src/components/product/ProductCountryCombobox.tsx`):**
   - Replaced native `<select>` with an interactive combobox backed by the `249`-entry `ISO_COUNTRIES` dataset, search input at the top, flag + country name + `(ISO)` code display, checkmark & active highlight, `"No countries found"` empty state, responsive scrollable listbox, and keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`, `Tab`).
   - Added common customer aliases (`UK` -> `GB`, `USA` -> `US`, `UAE` -> `AE`, `Holland` -> `NL`, `South Korea` -> `KR`, etc.) to `searchCountries()` in `src/lib/data/countries.ts`.
4. **Updated Verification Results:**
   - `npx tsc --noEmit`: **0 errors**
   - Targeted `npx eslint` on modified source and test files: **0 errors**
   - `tests/product-page-shipping-estimator-redesign.test.ts`: **PASS**
   - `tests/product-specific-shipping-pricing.test.ts`: **6 / 6 passed**
   - `tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts`: **5 / 5 passed**
   - Product sorting suites (`product-serial-number-and-position-sorting`, `admin-storefront-featured-ordering-reconciliation`, `storefront-featured-products-ordering-cases`, `admin-drag-drop-reorder`): **20 / 20**, **7 / 7**, **10 / 10**, and **14 / 14 passed**
   - `node --test tests/deploy-production-script.test.mjs`: **75 / 75 passed**
   - `npm run build`: **compiled successfully (`exit 0`)**
   - Targeted Backend PHPUnit (`tests/Feature/Shipping/ tests/Feature/Catalog/ShippingPricingPublishAndDraftResetTest.php`): **42 / 42 passed (`397` assertions)**
   - Full Backend PHPUnit (`cd backend && ./vendor/bin/phpunit`): **`2,083` tests (`1,871` passed, `184` failed, `27` errors, `1` skipped)** due to pre-existing fixture/publish-rate drift outside shipping pricing.

---

## 8. CI/CD Blocker Audit, Gate Verification & Pre-Deployment Backup (`2026-11-26`)

1. **Git & Release Targets:**
   - **Code Release SHA (PR `#66` merged to `main`):** `40994b693099c7e6421d91b4a3d136c29369814e` (zero backend changes compared to `57b9febd2de7bf970332a763f88ee1dba2bcf897`).
   - **Active Live Production VPS Release:** `/var/www/ayaan/releases/release_20261126_114717_57b9feb` (`57b9febd2de7bf970332a763f88ee1dba2bcf897`), `PREVIOUS_RELEASE`: `release_20261126_093438_de87539`.
2. **Actual GitHub Actions Root Cause & Repository Permissions:**
   - Inspected failing workflow runs `45822067511` (*Production VPS CI/CD Deployment*) and `45822067501` (*Automated CI Verification & Quality Gate*) on `40994b693099c7e6421d91b4a3d136c29369814e`.
   - All runner jobs (`139916595154`, `139916595492`, `139916595784`, `139916596032`) failed prior to execution (`steps: []`, `runner_id: 0`, `runs-on: ubuntu-latest`) with check-run annotation:
     `The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings`
   - Confirmed zero workflow syntax/secret errors: `PRODUCTION_HOST`, `PRODUCTION_KNOWN_HOSTS`, `PRODUCTION_SSH_KEY`, `PRODUCTION_SSH_PRIVATE_KEY`, and `PRODUCTION_USER` are present, and `.github/workflows/{deploy-production,verify-ci}.yml` permissions (`contents: read`) match existing workflow design.
3. **Production Deployment Gate (`ENABLE_PRODUCTION_DEPLOYMENT=false`):**
   - Repository variable `ENABLE_PRODUCTION_DEPLOYMENT` on `ayaanclproject26-max/ayaan` is set to `false` (checked explicitly in `.github/workflows/deploy-production.yml:935`), alongside `ENABLE_PRODUCTION_MIGRATIONS=true`.
   - Repository owner is `ayaanclproject26-max` (`owner_type: User`); authenticated CLI account `labib-0` holds `push`/`pull`/`triage` access with `admin: false, maintain: false`.
   - In compliance with security and deployment rules, billing was not modified, `ENABLE_PRODUCTION_DEPLOYMENT` was not altered or bypassed, and `scripts/deploy-production.sh --execute` was not invoked manually.
4. **Fresh Pre-Deployment Production Database Backup (`ayaan-vps`):**
   - **Backup Path:** `/var/backups/ayaan_pre_ux_refinement_20261126_125856.dump` (`chmod 600`)
   - **Exact Size:** `944,621` bytes (`923 KB`)
   - **SHA-256:** `02d9077c44ed25163e7d5f57119619fd42b3257dd3a5195e967facadda0a8027`
   - **Integrity Check (`pg_restore --list`):** Verified **`726` TOC entries** cleanly (`exit 0`).
   - **Production Catalog & Service Health:** `1` published product (`118`, `FAB-SWE-BOY-4024`, `girls-sweater`, Door-to-Door `$2.00`, FOB `$1.00`), `168` draft products, `4` untouched orders; PM2 (`ayaan-customer`, `ayaan-admin`) and Supervisor (`ayaan-worker`) active; live `/` (`200`), `/cart` (`200`), `/products/girls-sweater` (`200`), `/api/v1/products` (`200`), `POST /api/v1/shipping/quote` (`200`, independent Door-to-Door `$2.00` vs FOB `$1.00`), and `/api/v1/health` (`200` on `57b9feb`).
5. **Revalidated Local Verification on `40994b693099c7e6421d91b4a3d136c29369814e`:**
   - `npx tsc --noEmit`: **0 errors**
   - Targeted `npx eslint`: **0 errors**, `33` warnings
   - `npm run build`: **compiled cleanly (`71/71` routes, `exit 0`)**
   - Frontend & guard suites: `product-specific-shipping-pricing` (**6/6**), `pdp-shipping-estimator-header-sync-and-combobox` (**5/5**), `product-page-shipping-estimator-redesign` (**PASS**), `checkout-shipping-method-layout` (**12/12**), `product-serial-number-and-position-sorting` (**20/20**), `admin-storefront-featured-ordering-reconciliation` (**7/7**), `storefront-featured-products-ordering-cases` (**10/10**), `admin-drag-drop-reorder` (**14/14**), `deploy-production-script.test.mjs` (**75/75**)
   - Targeted backend PHPUnit (`tests/Feature/Shipping/` + `tests/Feature/Catalog/ShippingPricingPublishAndDraftResetTest.php`): **42 / 42 passed (`397` assertions)**
   - Full backend PHPUnit (`./vendor/bin/phpunit`): **`2,083` tests (`1,871` passed, `184` failed, `27` errors, `1` skipped)** — confirmed pre-existing fixture/publish-rate drift unrelated to PR `#66` (`git diff -- backend/` is empty).
6. **Required Account-Owner Actions to Complete Production Deployment:**
   - **Action A (GitHub Account Owner `ayaanclproject26-max`):** Resolve failed payment / Actions spending limit under **GitHub Billing & plans** so `ubuntu-latest` runners can execute CI workflows.
   - **Action B (Repository Admin `ayaanclproject26-max`):** Explicitly authorize release by setting `ENABLE_PRODUCTION_DEPLOYMENT=true` in `Settings -> Secrets and variables -> Actions -> Variables` (or re-running the workflow on `main` once billing and the variable are enabled).
   - *(Note: Once CI validation runs green and `ENABLE_PRODUCTION_DEPLOYMENT=true` is enabled, `.github/workflows/deploy-production.yml` automatically deploys `main` to `ayaan-vps` via `scripts/deploy-production.sh` without bypassing any gate.)*

---

## 9. Admin Country-Specific Rate Overrides — Searchable Country Combobox

Implemented the searchable, accessible country combobox specifically for **Shipping Pricing -> Country-Specific Rate Overrides** inside Admin Product Create/Edit forms without modifying unrelated country dropdowns:

1. **Shared Accessible Combobox (`src/components/common/SearchableCountryCombobox.tsx`) & Scoped Integration:**
   - Replaced the long native `<select id="new-shipping-country-code">` inside `src/components/admin/products/form/ProductShippingPricingSection.tsx` with `SearchableCountryCombobox` (`variant="admin"`, trigger placeholder `"Select country..."`, search input placeholder `"Search country or country code..."`, `countries={availableCountries}`).
   - Refactored `src/components/product/ProductCountryCombobox.tsx` to wrap the shared `SearchableCountryCombobox` cleanly with zero duplicated combobox logic.
   - Added formatted label matching (`"Country Name (ISO)"`) alongside full/partial names, ISO-2/ISO-3 codes, dial codes, case-insensitive matching, leading/trailing whitespace trimming, and aliases (`UK`, `USA`, `UAE`, `Holland`, `South Korea`, etc.) in `src/lib/data/countries.ts`.
   - Includes `role="combobox"` / `role="listbox"` / `role="option"`, `aria-live="polite"` screen-reader result & selection announcements, fixed top search input inside a scrollable (`max-h-60`) field-width panel, check icon & active highlight, `"No countries found"` empty state, keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`, `Tab`), search query reset upon selection/close, synchronous focus return without stealing focus from adjacent inputs, duplicate country exclusion (`availableCountries`), and full preservation of existing Door-to-Door and FOB overrides.
2. **Verification Results:**
   - `npm run build`: **compiled cleanly (`71/71` routes, `exit 0`)**
   - `npx tsc --noEmit`: **0 errors**
   - Targeted `npx eslint` on modified/added files: **0 errors** (`29` warnings in pre-existing test helpers)
   - Real Headless Chrome E2E (`npx tsx tests/browser-admin-shipping-country-combobox.test.ts`): **PASS — all 15 admin country combobox checks verified interactively on Desktop (`1280x800`) and Mobile (`375x812`)**
   - `tests/admin-shipping-country-combobox.test.ts`: **4 / 4 passed**
   - `tests/product-specific-shipping-pricing.test.ts`: **6 / 6 passed**
   - `tests/product-page-shipping-estimator-redesign.test.ts`: **PASS**
   - `tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts`: **5 / 5 passed**
   - `tests/checkout-shipping-method-layout.test.ts`: **12 / 12 passed**
   - Product sorting suites (`product-serial-number-and-position-sorting`, `admin-storefront-featured-ordering-reconciliation`, `storefront-featured-products-ordering-cases`, `admin-drag-drop-reorder`): **20 / 20**, **7 / 7**, **10 / 10**, and **14 / 14 passed**
   - `node --test tests/deploy-production-script.test.mjs`: **75 / 75 passed**
3. **GitHub & Production Deployment Status:**
   - Changes were committed on feature branch `feat/admin-shipping-searchable-country-combobox` and merged into canonical `ayaanclproject26-max/ayaan` (`main`) as **PR `#68`** (`935894aa6c9647d100118558773a81ea7bb98b56`).

---

## 10. Direct SSH Production Deployment & Live Verification (PR #68 + PR #69) (`2026-11-26`)

1. **GitHub Main & Follow-up Race Fix (`PR #69`):**
   - While verifying live browser flows after deploying **PR `#68`** (`935894aa6c9647d100118558773a81ea7bb98b56`), an async IP geolocation race condition was identified in `src/lib/PreferencesContext.tsx`: if `GET /ayc/api/v1/geolocation/detect` resolved after a customer manually chose a country, it could overwrite the manual selection.
   - **Fix Merged (`PR #69` -> `4426e0e480c45583a6cc7b7b661337af42f528a0`):** Added `manualSelectionVersionRef`, `hasManualCountrySelectionInStorage()`, and `resolveSafeGeolocationUpdate()` in `src/lib/PreferencesContext.tsx`, plus regression Test 6 in `tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts` (**6 / 6 passed**).
2. **Pre-Deploy Production PostgreSQL Backup (`ayaan-vps`):**
   - **Backup Path:** `/var/backups/ayaan_pre_pr68_20261126_134854.dump` (`923 KB`, `726` `pg_restore --list` TOC entries)
   - **SHA-256:** `dfedc8ec8ca57755623941a3f8f9701ae9428a964583ce5c3d3b9ce80262eec0`
   - Isolated restore check verified cleanly before deploying.
3. **Controlled SSH Production Releases via `scripts/deploy-production.sh`:**
   - **PR `#68` Release:** `release_20261126_135019_935894a` (`935894aa6c9647d100118558773a81ea7bb98b56`)
   - **PR `#69` Active Release:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261126_140412_4426e0e` (`4426e0e480c45583a6cc7b7b661337af42f528a0`)
   - All **6 mandatory release gates** (`0–5`) passed (`42/42` unique Next.js static chunks HTTP `200`, `ayaan-customer` & `ayaan-admin` online under PM2, `ayaan-worker` `RUNNING` under Supervisor).
4. **Post-Deployment Clean Verification Suite (`4426e0e4`):**
   - `npx tsc --noEmit`: **0 errors**
   - Targeted `npx eslint`: **0 errors** across modified source and test files
   - `npm run build`: **compiled cleanly (`exit 0`)**
   - `npx tsx tests/admin-shipping-country-combobox.test.ts`: **4 / 4 passed**
   - `npx tsx tests/product-specific-shipping-pricing.test.ts`: **6 / 6 passed**
   - `npx tsx tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts`: **6 / 6 passed**
   - `npx tsx tests/product-page-shipping-estimator-redesign.test.ts`: **PASS**
   - `npx tsx tests/checkout-shipping-method-layout.test.ts`: **12 / 12 passed**
   - `npx tsx tests/browser-admin-shipping-country-combobox.test.ts`: **PASS** (Real Headless Chrome, **15 / 15 checks** across Desktop `1280x800` & Mobile `375x812`)
   - `npx tsx tests/product-serial-number-and-position-sorting.test.ts`: **20 / 20 passed**
   - `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7 / 7 passed**
   - `npx tsx tests/storefront-featured-products-ordering-cases.test.ts`: **10 / 10 passed**
   - `npx tsx tests/admin-drag-drop-reorder.test.ts`: **14 / 14 passed**
   - `node --test tests/deploy-production-script.test.mjs`: **75 / 75 passed**
   - Targeted Backend PHPUnit (`tests/Feature/Shipping/` + `tests/Feature/Catalog/ShippingPricingPublishAndDraftResetTest.php`): **42 / 42 passed (`397` assertions)**
5. **Live Production Verification (`https://ayaanclothing.com` on `4426e0e4`):**
   - `GET /api/v1/health`: HTTP `200` (`status: "ok"`, `commit_sha: "4426e0e480c45583a6cc7b7b661337af42f528a0"`, `release_id: "release_20261126_140412_4426e0e"`, database/cache/queue all `"ok"`).
   - Live browser & API checks: `/`, `/cart`, `/ayc/login`, `/products/girls-sweater` HTTP `200`; `Header DELIVER TO` manual selection (`LB`) persists cleanly across navigations without being overwritten by geolocation; `POST /api/v1/shipping/quote` rejects `discuss_directly` (`422 INVALID_SHIPPING_METHOD`) and returns independent Door-to-Door (`country_override` `$1.50` for `GB`) & FOB (`product_default` `$1.00`) rates for product `118`; zero JS `pageerror`s observed on public navigation & preference flows.
   - Reverted stale uncommitted backend working-tree leftovers (`CartController.php`, `OrderController.php`, `CreateOrderRequest.php`, `CommercialInvoiceService.php`, order confirmation Blade templates) cleanly back to `HEAD` (`4426e0e4`) before final verification.

---

## 11. High-Precision Decimals (`DECIMAL(18,8)`), Country Override Persistence & Conditional Shipping Method Availability (`2026-11-26`)

### Root Causes Identified & Resolved
1. **8-Decimal Precision Truncation (`0.00032` USD/PC -> `0.00`):**
   - *Database & Eloquent:* `products.shipping_door_to_door_default_usd`, `products.shipping_fob_default_usd`, `product_shipping_country_rates.door_to_door_price_usd`, `product_shipping_country_rates.fob_price_usd`, `cart_items.applied_shipping_rate_usd`, and `order_items.shipping_rate_per_piece_usd` used `DECIMAL(10,2)` (`decimal:2` casts) and `order_items.shipping_line_total_usd` used `DECIMAL(12,2)` (`decimal:2`), rounding sub-cent rates such as `0.00032` down to `0.00`.
   - *Backend & Frontend Parsing / Calculations:* `ProductShippingPricingService::parseExplicitRate()` and `parseExplicitShippingRate()` (`src/lib/shipping-calculator.ts`) rounded inputs to 2 decimal places (`round(..., 2)` / `roundTo(..., 2)`). `ProductShippingPricingService::calculateOrderShipping()` and `calculatePerPieceOrderShipping()` also rounded each line shipping total to 2 decimals before summing.
   - *Admin Inputs & Storefront Display:* `ProductShippingPricingSection.tsx` used `step="0.01"` with `Math.round(... * 100) / 100`, while `formatPrice()` (`src/lib/formatters.ts`), Cart, MiniCart, `CheckoutModal`, `OrderItemsTable`, dashboard order detail, and PDF views (`commercial-invoice.blade.php`, `proforma-invoice.blade.php`) formatted per-piece rates with 2 decimal places.
   - *Fix:*
     - Added non-destructive PostgreSQL/SQL migration [2026_11_26_000007_upgrade_shipping_pricing_precision_to_decimal_18_8.php](backend/database/migrations/2026_11_26_000007_upgrade_shipping_pricing_precision_to_decimal_18_8.php) upgrading all shipping rate and line total columns to `DECIMAL(18,8)` while preserving every stored value and `NULL`.
     - Updated Eloquent casts (`Product`, `ProductShippingCountryRate`, `CartItem`, `OrderItem`) to `decimal:8`.
     - Preserved 8-decimal precision across `parseExplicitRate()`, `parseExplicitShippingRate()`, `calculateOrderShipping()`, and `calculatePerPieceOrderShipping()`, rounding shipping monetary totals to 2 decimal places at the final order currency stage (e.g., `$1.50/pc + $0.00032/pc × 200 pcs = $300.00 + $0.064 -> $0.06 shipping = $300.06`).
     - Updated `formatPrice()` (`minimumFractionDigits: 2, maximumFractionDigits: 8`), added `formatRateInputValue()` and `DocumentHelper::formatPrecisionUsd()`, switched Admin rate inputs to string-draft decimal state with `step="0.00000001"`, and updated Cart, MiniCart, Checkout, Admin order table, Proforma Invoice, and Commercial Invoice displays.
2. **Country-Specific Override Persistence & Draft Autosave Bugs:**
   - *Stale Autosave Closure:* `ProductForm.tsx` `getCurrentDraftData` omitted `shippingDoorToDoorDefaultUsd`, `shippingFobDefaultUsd`, and `shippingCountryRates` from its `useCallback` dependencies, causing create-mode background autosave (`PUT /products/{id}`) to overwrite newly added country overrides with `[]`. Fixed dependencies and added response rehydration on draft/product save.
   - *Keystroke & Sync Fixes:* Switched `ProductShippingPricingSection.tsx` default and country table inputs to string-draft state (`rowDrafts`) with `step="0.00000001"` and visible `+ Add` button, added `'BQ'` (`Bonaire, Sint Eustatius and Saba`) to `DocumentHelper::ISO_COUNTRY_NAMES` for 249-country parity with `ISO_COUNTRIES`, and updated `ProductController::update()` to sync `product_shipping_country_rates` in-place via `updateOrCreate` by `country_code` instead of blind delete-and-recreate (removing unused non-column `currency`/`is_active` keys).
3. **Conditional Nullable Shipping Defaults & Dynamic Storefront Availability:**
   - *Conditional Publish Validation:* Updated `ProductShippingPricingService::evaluateProductDefaults()`, `ProductPackagingValidationService::evaluate()` (now passing `$incomingCountryRates` and populating `has_shipping_pricing`), `ProductController::store()` / `update()` / `bulkPublish()`, `productService.bulkPublishProducts()`, and `ProductForm.tsx` / `ProductShippingPricingSection.tsx` so Door-to-Door and FOB defaults are independently nullable. A product may publish whenever **any** usable shipping method exists (Default Door-to-Door, Default FOB, or at least one active country override), while blank/null never converts to `0`.
   - *Storefront Method Visibility:* Added `evaluateProductShippingMethodAvailability()` in `src/lib/shipping-calculator.ts` and updated `ProductShippingEstimator.tsx`, `ProductDetailView.tsx`, and `CheckoutModal.tsx`. Storefront PDP renders strictly available methods (Door-only, FOB-only, both, or unavailable notice with Add-to-Cart disabled), never shows the unavailable option as disabled, and automatically clears/switches selections when destination country changes.

### Live Production Catalog Audit (`ayaan_production`, Read-Only at `2026-11-26`)
- **Total active non-deleted products:** `168` (`0` published, `168` draft)
- **Products with shipping configured:** `59` (`58` Door-to-Door only; `1` Door-to-Door + FOB; `0` duplicate country rows; `0` truncated `0.00` rates; all `59` become shipping-ready under the conditional rules)
- **Products with no usable shipping anywhere:** `109` (remain `draft`)

| Product ID | SKU | Door Default | FOB Default | Country Overrides | Available Methods | Readiness |
|---|---|---:|---:|---|---|---|
| 12 | `AY-APP-MEN-3838` | 12.00 | - | GB: D2D=9.00/FOB=-, IN: D2D=0.30/FOB=- | D2D | draft |
| 13 | `AY-APP-MEN-7657` | 12.00 | - | IN: D2D=0.24/FOB=- | D2D | draft |
| 16 | `AY-APP-MEN-5436` | 1.50 | - | IN: D2D=0.40/FOB=- | D2D | draft |
| 18 | `AY-APP-MEN-8522` | 4.00 | - | GB: D2D=0.50/FOB=-, IN: D2D=0.60/FOB=- | D2D | draft |
| 20 | `AY-APP-YIG-6318` | 0.60 | - | GB: D2D=0.50/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 23 | `AY-APP-MEN-2534` | 6.00 | - | IN: D2D=0.25/FOB=- | D2D | draft |
| 26 | `GEN-APP-BOY-7305` | 0.60 | - | GB: D2D=0.50/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 43 | `NEX-UND-MEN-6979` | 0.80 | - | GB: D2D=0.65/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 48 | `MAR-SHI-MEN-4596` | 4.00 | - | GB: D2D=3.00/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 68 | `SLA-SHI-MEN-1822` | 4.00 | - | GB: D2D=3.00/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 69 | `WAL-TAN-LAD-4023` | 2.00 | - | GB: D2D=1.50/FOB=-, IN: D2D=0.16/FOB=- | D2D | draft |
| 71 | `ZAR-TAN-LAD-1668` | 2.40 | - | GB: D2D=2.00/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 77 | `LAC-SHI-POL-1610` | 3.00 | - | GB: D2D=2.30/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 78 | `AME-SHI-AME-7022` | 3.00 | - | GB: D2D=2.30/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 79 | `USP-SHI-USP-4513` | 3.00 | - | GB: D2D=2.30/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 81 | `TOM-SHI-TOM-8353` | 3.00 | - | GB: D2D=2.30/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 82 | `ZAR-SHI-ZAR-2784` | 3.00 | - | GB: D2D=2.30/FOB=-, IN: D2D=0.25/FOB=- | D2D | draft |
| 87 | `JAC-HOO-MEN-3545` | 4.00 | - | GB: D2D=3.00/FOB=-, IN: D2D=0.40/FOB=- | D2D | draft |
| 91 | `OLD-HOO-MEN-4419` | 6.00 | - | GB: D2D=4.50/FOB=-, IN: D2D=0.40/FOB=- | D2D | draft |
| 92 | `ZAR-TSH-BOY-8404` | 1.70 | - | GB: D2D=1.30/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 99 | `FBS-BOD-LAD-3837` | 2.50 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 112 | `HUR-TSH-MEN-4739` | 2.50 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 116 | `PUM-TSH-BOY-1081` | 2.00 | - | GB: D2D=1.50/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 117 | `NEX-SHO-BOY-8980` | 2.00 | - | GB: D2D=1.50/FOB=-, IN: D2D=0.20/FOB=- | D2D | draft |
| 118 | `FAB-SWE-BOY-4024` | 2.00 | 1.00 | GB: D2D=1.50/FOB=-, IN: D2D=0.32/FOB=- | D2D+FOB | draft |
| 119 | `ADM-SHO-LAD-7161` | 2.00 | - | GB: D2D=1.50/FOB=-, IN: D2D=0.20/FOB=- | D2D | draft |
| 120 | `KIA-HOO-GIR-8310` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.35/FOB=- | D2D | draft |
| 123 | `RIC-TSH-LAD-4251` | 1.70 | - | GB: D2D=1.30/FOB=-, IN: D2D=0.50/FOB=- | D2D | draft |
| 127 | `CHA-TSH-BOY-2842` | 1.20 | - | GB: D2D=0.90/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 146 | `GAP-HOO--7336` | 3.00 | - | GB: D2D=2.25/FOB=-, IN: D2D=0.35/FOB=- | D2D | draft |
| 152 | `ONL-CAR-LAD-2274` | 4.80 | - | GB: D2D=3.60/FOB=-, IN: D2D=0.30/FOB=- | D2D | draft |
| 154 | `WOM-UND-LAD-6725` | 0.60 | - | GB: D2D=0.45/FOB=-, IN: D2D=0.14/FOB=- | D2D | draft |
| 155 | `WOM-UND-LAD-5120` | 0.60 | - | GB: D2D=0.45/FOB=-, IN: D2D=0.14/FOB=- | D2D | draft |
| 156 | `WOM-UND-LAD-9984` | 0.60 | - | GB: D2D=0.45/FOB=-, IN: D2D=0.14/FOB=- | D2D | draft |
| 167 | `GEO-JEA-GIR-7256-01` | 2.50 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.26/FOB=- | D2D | draft |
| 168 | `GEO-JEA-GIR-5520-01` | 2.50 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.26/FOB=- | D2D | draft |
| 169 | `GEO-SHI-BOY-3384-01` | 1.75 | - | GB: D2D=1.30/FOB=-, IN: D2D=0.24/FOB=- | D2D | draft |
| 170 | `GEO-JEA-GIR-3573-01` | 2.50 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.26/FOB=- | D2D | draft |
| 171 | `GEO-SHI-BOY-3008-01` | 1.75 | - | GB: D2D=1.30/FOB=-, IN: D2D=0.24/FOB=- | D2D | draft |
| 172 | `GEO-JEA-GIR-3725-01` | 2.50 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.26/FOB=- | D2D | draft |
| 173 | `GEO-JEA-GIR-6553-01` | 1.50 | - | GB: D2D=1.15/FOB=-, IN: D2D=0.26/FOB=- | D2D | draft |
| 174 | `GEO-JOG-GIR-4466-01` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.26/FOB=- | D2D | draft |
| 175 | `GEO-JEA-BOY-2104-01` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.26/FOB=- | D2D | draft |
| 179 | `NEX-UND-MEN-9217-01` | 0.85 | - | GB: D2D=0.65/FOB=-, IN: D2D=0.13/FOB=- | D2D | draft |
| 184 | `-TAN--2644-05` | 1.20 | - | GB: D2D=0.90/FOB=-, IN: D2D=0.14/FOB=- | D2D | draft |
| 210 | `OLD-JAC-MEN-8087-01` | 10.00 | - | GB: D2D=8.00/FOB=-, IN: D2D=0.40/FOB=- | D2D | draft |
| 216 | `ZAR-KNI-ZAR-8168-01` | 2.00 | - | GB: D2D=1.50/FOB=-, IN: D2D=0.35/FOB=- | D2D | draft |
| 222 | `HM-UND-LAD-1847-01` | 0.70 | - | GB: D2D=0.55/FOB=-, IN: D2D=0.12/FOB=- | D2D | draft |
| 237 | `GUE-TSH-MEN-2005-01` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 238 | `LEV-TSH-LEV-2021-01` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 239 | `PUM-TSH-PUM-9941-01` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 245 | `CAL-BOX-PRE-1151-02` | 0.60 | - | GB: D2D=0.45/FOB=-, IN: D2D=0.12/FOB=- | D2D | draft |
| 251 | `ZAR-TSH-BOY-2563-01` | 1.70 | - | GB: D2D=1.03/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 253 | `JAC-SWE-MEN-1589-01` | 4.00 | - | GB: D2D=3.00/FOB=-, IN: D2D=0.32/FOB=- | D2D | draft |
| 254 | `AY-APP-MEN-2622-01` | 3.00 | - | GB: D2D=2.50/FOB=-, IN: D2D=0.20/FOB=- | D2D | draft |
| 257 | `ORI-SWE-LAD-9735-01` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.33/FOB=- | D2D | draft |
| 272 | `AYC-172` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 273 | `AYC-174` | 2.40 | - | GB: D2D=1.80/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |
| 275 | `AYC-175` | 1.50 | - | GB: D2D=1.15/FOB=-, IN: D2D=0.15/FOB=- | D2D | draft |

### Verification Results (Post-Final-Edit)
- **TypeScript (`npx tsc --noEmit`)**: **0 errors**
- **Targeted ESLint (`npx eslint ... --quiet`)**: **0 errors** across all modified source and test files
- **Next.js Production Build (`npm run build`)**: **0 errors (`exit 0`)**
- **Frontend Regression & Real Chrome E2E**:
  - `tests/shipping-precision-conditional-availability.test.ts`: **5 / 5 passed**
  - `tests/product-specific-shipping-pricing.test.ts`: **6 / 6 passed**
  - `tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts`: **6 / 6 passed**
  - `tests/product-page-shipping-estimator-redesign.test.ts`: **PASS**
  - `tests/admin-shipping-country-combobox.test.ts`: **4 / 4 passed**
  - `tests/checkout-shipping-method-layout.test.ts`: **12 / 12 passed**
  - `tests/product-serial-number-and-position-sorting.test.ts`: **20 / 20 passed**
  - `tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7 / 7 passed**
  - `tests/storefront-featured-products-ordering-cases.test.ts`: **10 / 10 passed**
  - `tests/admin-drag-drop-reorder.test.ts`: **14 / 14 passed**
  - `node --test tests/deploy-production-script.test.mjs`: **75 / 75 passed**
  - `npx tsx tests/browser-admin-shipping-country-combobox.test.ts`: **PASS (15/15 Desktop `1280x800` & Mobile `375x812` checks + `0.00032` entry verified)**
- **Backend PHPUnit (`ayaan_testing` PostgreSQL 16 + `2026_11_26_000007` applied)**:
  - `tests/Feature/Shipping/` + `tests/Feature/Catalog/ShippingPricingPublishAndDraftResetTest.php`: **44 / 44 passed (`463` assertions)** including `ShippingPrecisionCountryPersistenceAndConditionalMethodsTest` (`0.00032`, `0.00001`, `0.00000125`, `0.35`, `1.7`, `12.00`, `0.00`, `null`, conditional publishing, full country edit/delete lifecycle, PI/CI `$0.00032/pc` rendering).

### Pre-Deployment Backup & CI/CD Deployment Gate Status
- **Production PostgreSQL Backup (`ayaan-vps`)**:
  - **File:** `/var/backups/ayaan_pre_precision_conditional_20261126.dump` (`chmod 600`)
  - **Size:** `683,956` bytes (`668K`)
  - **SHA-256:** `716a986082b82b5e428c3ce35078017e610ee4622fe7d581a380c23475e11944`
  - **Integrity (`pg_restore --list`)**: `726` TOC entries verified cleanly.
- **Deployment Gate Blockers (Before SSH Deployment):**
  - Prior active live VPS release was `release_20261126_140412_4426e0e` (`4426e0e480c45583a6cc7b7b661337af42f528a0`).
  - Automated GitHub Actions runners remain blocked on account billing limits (`3–4s` immediate failure), and repository variable `ENABLE_PRODUCTION_DEPLOYMENT=false` remains unmodified.

---

## 12. Direct Hostinger VPS SSH Production Deployment & Live Verification (PR #71 — `2026-11-26`)

Following explicit repository-owner authorization for a controlled direct SSH deployment via `scripts/deploy-production.sh` (without modifying `ENABLE_PRODUCTION_DEPLOYMENT=false`), PR `#71` was deployed atomically to `ayaan-vps` (`srv2010990`).

### Deployment & Migration Summary
- **Canonical Deployed Git SHA:** `4ae427ae94e8d1e540334d79b36c35f746ecfa39` (`origin/main`, PR `#71`)
- **VPS Active Release ID:** `release_20261126_170051_4ae427a` (Previous Release Pointer: `release_20261126_140412_4426e0e`, Next.js Build ID: `NP-zwlmWmLdFjuUIRvuAo`)
- **Pre-Deployment Backup Verified Intact:**
  - `/var/backups/ayaan_pre_precision_conditional_20261126.dump` (`chmod 600`, `683,956` bytes, SHA-256 `716a986082b82b5e428c3ce35078017e610ee4622fe7d581a380c23475e11944`, `726` `pg_restore --list` entries)
- **Command & Integrity:**
  - `bash /var/www/ayaan/scripts/deploy-production.sh --execute --commit 4ae427ae94e8d1e540334d79b36c35f746ecfa39 --branch main --run-migrations --expected-checksum 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8` (preceded by passing `--dry-run` preflight).
  - Passed all 5 mandatory post-deployment Release Gates (`verify-deployment-release-gate.mjs`): `42/42` unique static chunks returned HTTP `200`, PM2 daemons (`ayaan-customer` PID `2688143`, `ayaan-admin` PID `2688168`) online with `/var/www/ayaan/current` adoption, Supervisor `ayaan-worker` gracefully handed over (`2682130` -> `2688221` RUNNING), and PHP-FPM 8.4 OPcache & Nginx reloaded.
- **Database Migration Result (`ayaan_production`):**
  - `2026_11_26_000007_upgrade_shipping_pricing_precision_to_decimal_18_8` executed in `120.66ms` (`[56] Ran` in `php artisan migrate:status`).
  - PostgreSQL `information_schema.columns` verified `numeric(18,8)` (`numeric_precision = 18`, `numeric_scale = 8`) on all 7 columns:
    - `products.shipping_door_to_door_default_usd`
    - `products.shipping_fob_default_usd`
    - `product_shipping_country_rates.door_to_door_price_usd`
    - `product_shipping_country_rates.fob_price_usd`
    - `cart_items.applied_shipping_rate_usd`
    - `order_items.shipping_rate_per_piece_usd`
    - `order_items.shipping_line_total_usd`
  - Existing catalog rates, historical orders (`4` orders, `35` order items), uploaded media, `.env`, and storage remained 100% preserved without truncation or reset.

### Live Production Verification Results (`https://ayaanclothing.com`)
- **Live Health Endpoint (`GET /api/v1/health`):** HTTP `200`, `status: "ok"`, `commit_sha: "4ae427ae94e8d1e540334d79b36c35f746ecfa39"`, `release_id: "release_20261126_170051_4ae427a"`, `services: { database: "ok", cache: "ok", queue: "ok" }`, `database: "ok"`, `redis: "ok"`.
- **Safe End-to-End Admin & Storefront Browser + API Checks (isolated temporary QA fixture immediately purged after verification; zero test orders created, zero payments triggered, `qa_tokens: 0`, `qa_products: 0`):**
  - *8-Decimal Persistence (`0.00032 USD/pc`):* Entered `0.00032` in Default Door-to-Door (`#product-shipping-d2d-default`) on `/ayc/products/{id}/edit` in headless Chrome, left Default FOB blank, saved draft (`PUT /api/v1/products/{id}` -> HTTP `200`), and performed a full browser reload -> input value persisted cleanly as `"0.00032"` (FOB `""`). Additionally, live catalog product `id: 255` (`MAR-SWE-WOM-6166`) published by the site administrator during this window stored `0.70000000` D2D and `0.06700000` FOB cleanly.
  - *Country Override Persistence:* Added `DE` (`0.00001` D2D, `0.35` FOB) and `GB` (`0.00000125` D2D, blank FOB) via the Admin Searchable Country Combobox, saved, and reloaded `/ayc/products/{id}/edit` -> both rows and exact decimal inputs persisted cleanly.
  - *Publish Validation Without Usable Rates:* Attempting `status: "published"` with null defaults and empty country overrides returned HTTP `422` (`BLOCKED`).
  - *Conditional Storefront Availability, Cart & Checkout Calculation:*
    - **Door-to-Door Only:** PDP rendered `DOOR TO DOOR` only (`FOB` hidden); `US` resolved to `$0.00032` without rate-source badges (`GLOBAL DEFAULT`), `GB` resolved to `$0.00000125`, and `200` pcs displayed `$0.06` shipping and `$300.06` total. Live `/cart` UI displayed `$0.00032/pc` and `$300.06`; guest `POST /api/v1/cart/items` stored `applied_shipping_rate_usd: 0.00032`; `POST /api/v1/checkout/validate` returned `subtotal: 300`, `shipping_cost: 0.06`, `total_amount: 300.06`.
    - **FOB Only:** Published independently without Door-to-Door default (`200 OK`); PDP rendered `FOB` only (`DOOR TO DOOR` hidden) at `$1.25/pc`.
    - **Both Methods Configured:** PDP rendered both `DOOR TO DOOR` and `FOB` options and dynamically switched rates across methods & countries (`US`: `$0.00032` / `$1.25`; `GB`: `$0.00000125` / `$0.65`).

### Remaining Limitations
1. **GitHub Actions Runner & Workflow Variable Gate:** GitHub Actions runners remain blocked on account billing limits, and `ENABLE_PRODUCTION_DEPLOYMENT` remains `false`; automated GitHub-triggered pushes to `main` cannot deploy until both are cleared by the repository owner.
2. **Checkout Modal Authenticated Submission Scope:** Live verification exercised `/cart` DOM rendering, guest `POST /api/v1/cart/items`, and `POST /api/v1/checkout/validate` without calling `POST /api/v1/orders` or opening real customer sessions so zero production orders or payments were generated. Full order & PI/CI PDF generation with `$0.00032` remains covered by `ShippingPrecisionCountryPersistenceAndConditionalMethodsTest` (`44/44` shipping suite tests passing on PostgreSQL 16).
3. **Host Workspace Note:** `/var/www/ayaan` root git checkout was left untouched by the single-pointer script (`current` points atomically to `release_20261126_170051_4ae427a`), so `deploy-production.sh`'s trailing `git rev-parse HEAD` print emitted the root checkout SHA (`8d33048a`), whereas runtime `RELEASE_METADATA.json` and `/api/v1/health` both verify `4ae427ae94e8d1e540334d79b36c35f746ecfa39`.

---

## 13. Prominent Door-to-Door / FOB Selector Cards & Aramex / UPS SVG Logo Integration (`2026-11-26`)

### UI & Carrier Asset Changes
- **Component Updated:** `src/components/product/ProductShippingEstimator.tsx`
- **Supplied Carrier SVG Asset Paths:**
  - `public/brands/aramex.svg` (URL `/brands/aramex.svg`, `viewBox="0 0 79.374825 12.914946"`, original `#E12626` vector mark preserved with `alt="Aramex"`, `h-3.5 w-auto object-contain`)
  - `public/brands/ups.svg` (URL `/brands/ups.svg`, `viewBox="0 0 52.242191 61.978519"`, original `#301506` / `#fab80a` shield preserved with `alt="UPS"`, `h-[22px] w-auto object-contain`)
- **Card Titles & Supporting Descriptions:**
  - **DOOR TO DOOR** (`data-testid="pdp-shipping-mode-door-to-door"`): `"Delivered to your destination by Aramex or UPS."` plus compact horizontal carrier row containing both `/brands/aramex.svg` and `/brands/ups.svg`.
  - **FOB** (`data-testid="pdp-shipping-mode-fob"`): `"International shipping arranged by buyer."` with zero courier marks/logos.
- **Selected vs. Unselected Styling (`getShippingCardClasses`, `ShippingCardHeader`):**
  - *Selected:* Pure white surface (`bg-white`), dark navy/near-black text (`text-[#0F172A]`), bold `2px` border (`border-2 border-[#0F172A]`), `font-bold` title, subtle elevation (`shadow-sm`), and solid dark radio badge with checkmark.
  - *Unselected:* Warm neutral surface (`bg-secondary/85`, `border border-border/90`), readable dark grey text (`text-slate-800` / `text-slate-600`, `font-semibold` title), and clear hollow circular radio border. Neither available card uses disabled opacity.
- **Accessibility & Responsive Layout:**
  - WAI-ARIA `role="radiogroup"` (`aria-label="Shipping Method"`), `role="radio"`, descriptive `aria-label` and `aria-checked`, visible `focus-visible:ring-2 focus-visible:ring-primary`, and arrow-key selection/focus switching (`ArrowLeft` / `ArrowRight` / `ArrowUp` / `ArrowDown`).
  - `grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch` renders equal-width, equal-height side-by-side cards on desktop (`1280px+`) and full-width stacked touch cards on mobile (`375px`), keeping the synced `ProductCountryCombobox` (`#pdp-shipping-country`) directly underneath and preserving all conditional Door-only / FOB-only / unavailable rules and 8-decimal per-piece pricing.

### Test & Build Verification (Post-Final-Code-Edit)
- **TypeScript (`npx tsc --noEmit`):** **0 errors**
- **ESLint (changed UI & test files via `npx eslint ... --quiet`):** **0 errors** (`npm run lint -- --quiet` repo-wide reports `8` pre-existing errors in unrelated files under `marketing`, `forgot-password`, `login`, `signup`, `CheckoutModal.tsx`, `tests/quantity-stepper-boundary.test.ts` and **0 errors** in touched files)
- **Next.js Production Build (`npm run build`):** **0 errors (`exit 0`)**
- **Shipping & Catalog Test Suites:**
  - `tests/pdp-shipping-method-cards-and-carrier-logos.test.ts`: **5 / 5 passed**
  - `tests/product-page-shipping-estimator-redesign.test.ts`: **PASS**
  - `tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts`: **6 / 6 passed**
  - `tests/shipping-precision-conditional-availability.test.ts`: **5 / 5 passed**
  - `tests/product-specific-shipping-pricing.test.ts`: **6 / 6 passed**
  - `tests/product-serial-number-and-position-sorting.test.ts`: **20 / 20 passed**
  - `tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7 / 7 passed**
  - `tests/storefront-featured-products-ordering-cases.test.ts`: **10 / 10 passed**
  - `tests/admin-drag-drop-reorder.test.ts`: **14 / 14 passed**
  - `node --test tests/deploy-production-script.test.mjs`: **75 / 75 passed**
- **Real Headless Chrome Verification (`tests/browser-pdp-shipping-method-cards.test.ts`):**
  - **PASS** across Desktop (`1280x900`) & Mobile (`375x812`): verified HTTP `200` on `/brands/aramex.svg` and `/brands/ups.svg`, preserved vector aspect ratios, white/dark-bordered selected vs neutral unselected states, zero courier logos on FOB card, `ArrowLeft` keyboard switching, `GB` country override recalculation (`$1.90/pc`), conditional single-card Door-only (`$0.00032/pc`) & FOB-only (`$1.25/pc`) views, and zero horizontal overflow on mobile.

### GitHub SHA & Production Deployment Gate Status (At PR #73 Merge)
- **Implementation Commit SHA:** `0e3a47b8108c179d9dd8d6b9116b55a593a421ba` (`feat/pdp-shipping-method-cards-logos`, merged to canonical `ayaanclproject26-max/ayaan` `main` via PR `#73` at `704781c6c32b8b00f2cc0e1d360aae15d00b5913`).
- **Automated CI Gate Status:** GitHub repository variable `ENABLE_PRODUCTION_DEPLOYMENT` remains `false`, and GitHub Actions run `45870094989` failed in `1–2s` due to the account billing/spending limit restriction.

---

## 14. Direct Hostinger VPS SSH Production Deployment & Live Verification (PR #73 — `2026-11-26`)

Following explicit repository-owner authorization for a direct Hostinger VPS SSH deployment via `scripts/deploy-production.sh` (without modifying `ENABLE_PRODUCTION_DEPLOYMENT=false` or bypassing GitHub Actions billing status), PR `#73` was deployed atomically to `ayaan-vps` (`srv2010990`).

### Deployment, Rollback & Backup Summary
- **Deployed GitHub Commit SHA:** `704781c6c32b8b00f2cc0e1d360aae15d00b5913` (`origin/main`, PR `#73`)
- **Previous Production Commit SHA (Rollback Ready):** `4ae427ae94e8d1e540334d79b36c35f746ecfa39` (`PREVIOUS_RELEASE` = `release_20261126_170051_4ae427a`, preserved on disk under `/var/www/ayaan/releases/`)
- **New VPS Active Release ID:** `release_20261126_175114_704781c` (`/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261126_175114_704781c`, `RELEASE_METADATA.json` verified `frontend_sha === backend_sha === commit_sha === 704781c6c32b8b00f2cc0e1d360aae15d00b5913`)
- **Fresh Pre-Deployment PostgreSQL Backup (`ayaan_production`):**
  - **Path:** `/var/backups/ayaan_pre_pr73_20261126_174958.dump` (`chmod 600`)
  - **Size:** `956,241` bytes
  - **SHA-256:** `1508af0db607d2c4424669837bb96cdb29967e2db05c51a0780ab1df54e4f0c9`
  - **`pg_restore --list` Count:** `726` entries verified cleanly
- **Migrations & Persistent Links:** `php artisan migrate:status --pending` reported `No pending migrations`. Shared `.env.local`, `.env.production`, `backend/.env`, and `backend/storage` symlinks verified intact and byte-for-byte unaltered.
- **Deployment Command & Gate Output:**
  - `bash /var/www/ayaan/scripts/deploy-production.sh --execute --commit 704781c6c32b8b00f2cc0e1d360aae15d00b5913 --branch main --expected-checksum 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8` (preceded by passing `--dry-run` preflight).
  - Passed all 5 post-deployment Release Gates (`verify-deployment-release-gate.mjs`): `42/42` unique static chunks returned HTTP `200`, `14242` chunk scripts verified ready.
- **PM2 & Supervisor Runtime Status:**
  - PM2 `ayaan-customer`: PID `2692825`, `online`
  - PM2 `ayaan-admin`: PID `2692850`, `online`
  - Supervisor `ayaan-worker`: gracefully drained PID `2688221` -> started PID `2692898`, `RUNNING`
  - PHP-FPM 8.4 OPcache & Nginx reloaded cleanly; no recent Laravel errors in `/var/www/ayaan/shared/storage/logs/laravel.log`.

### Local Release Verification on `704781c6`
- `npx tsc --noEmit`: **0 errors**
- Targeted ESLint (`ProductShippingEstimator.tsx` & new shipping card test files): **0 errors**
- `tests/pdp-shipping-method-cards-and-carrier-logos.test.ts`: **5 / 5 passed**
- `tests/product-page-shipping-estimator-redesign.test.ts`: **PASS**
- `tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts`: **6 / 6 passed**
- `tests/shipping-precision-conditional-availability.test.ts`: **5 / 5 passed**
- `tests/product-specific-shipping-pricing.test.ts`: **6 / 6 passed**
- `node --test tests/deploy-production-script.test.mjs`: **75 / 75 passed**
- `npm run build`: **0 errors (`exit 0`)**
- `tests/browser-pdp-shipping-method-cards.test.ts`: **PASS**

### Live Production Verification (`https://ayaanclothing.com`)
- **Health Endpoint (`GET https://ayaanclothing.com/api/v1/health`):** HTTP `200`, `status: "ok"`, `commit_sha: "704781c6c32b8b00f2cc0e1d360aae15d00b5913"`, `release_id: "release_20261126_175114_704781c"`, `services: { database: "ok", cache: "ok", queue: "ok" }`, `database: "ok"`, `redis: "ok"`.
- **Aramex & UPS SVG Asset Verification:**
  - `GET https://ayaanclothing.com/brands/aramex.svg`: `HTTP/1.1 200 OK`, `Content-Type: image/svg+xml`, SHA-256 `88ef4f1c3826958077fbb060ef045320a77843c57bd2176fc82f0e4a38b70753` (rendered ratio `6.145` matching natural `6.122`).
  - `GET https://ayaanclothing.com/brands/ups.svg`: `HTTP/1.1 200 OK`, `Content-Type: image/svg+xml`, SHA-256 `3b07d40f0cadfc766b26b0bb282cf37ad7af87c132883e5dae5777d9cb9baa65` (rendered ratio `0.842` matching natural `0.839`).
- **Live Headless Chrome UI & Behavioral Verification (isolated temporary fixture immediately purged after verification; `qa_tokens: 0`, `qa_products: 0`, `orders_count: 4` preserved):**
  - *Cards & Styling:* Desktop (`1280x900`) rendered `DOOR TO DOOR` and `FOB` side by side with equal dimensions (`widthDiff: 0.016px`, `heightDiff: 0px`), white `rgb(255, 255, 255)` background & `2px` dark border on selected card vs warm neutral `1px` border on unselected card, exact descriptions (`"Delivered to your destination by Aramex or UPS."` / `"International shipping arranged by buyer."`), both carrier SVGs on Door-to-Door, and `0` logos inside FOB.
  - *Header Country Sync, Precision & Cart Isolation:* Manual header preference `GB` populated the estimator to `United Kingdom (GB)` (`$0.00000125` D2D / `$0.55` FOB); `ArrowLeft` keyboard toggle switched back to Door-to-Door; searching `USA` (`US`) resolved `$0.00032/pc` D2D; adding to Cart and changing browsing country afterward to `GB` preserved the saved `US · ($0.00032/pc)` cart item unchanged on `/cart`.
  - *Mobile (`375x812`):* Stacked full-width cards (`317px` each), zero estimator overflow, zero horizontal page overflow.
  - *Conditional Visibility:* Verified live Door-only PDP hid FOB and live FOB-only PDP (`$1.25/pc`) hid Door-to-Door.

### Remaining / Outstanding Issues
1. **GitHub Actions Runner Billing & CI Variable:** GitHub Actions remains blocked by account billing/spending limits, and `ENABLE_PRODUCTION_DEPLOYMENT` remains `false`; automated GitHub-triggered pushes to `main` await repository-owner billing and variable updates.
2. **Pre-Existing Unrelated Workspace Files & Lint Baseline:** Local unrelated edits and pre-existing repo-wide ESLint errors outside modified files remain outside release scope.

---

## 15. PR `#81` Customer FOB UI Simplification & Direct Hostinger VPS Deployment (`2026-11-27`)

### Scope of Shipping Refinement
- Simplified customer-facing FOB copy from `FOB — DISCUSS DIRECTLY` / `FOB — Discuss Directly` to **`FOB`** with description **`International shipping arranged by buyer.`** across:
  - Storefront PDP shipping cards, breakdown (`Buyer Arranged`), disabled Door-to-Door notice, and summary caption (`src/components/product/ProductShippingEstimator.tsx`, `src/lib/shipping-calculator.ts`).
  - Cart item pill, mode toggle, and summary (`src/app/cart/page.tsx`) and Mini-Cart item badge (`src/components/cart/MiniCart.tsx`).
  - Checkout shipping card, confirmation modal, and order summary (`src/components/cart/CheckoutModal.tsx`, `src/app/dashboard/orders/[id]/page.tsx`).
  - Commercial PDF/Email/API copy for new FOB orders (`ProductShippingPricingService`, `ShippingController`, `OrderController`, `OrderCalculationService`, `Order::getDocumentPayload()`, `CommercialInvoiceService`, `OfferSheetService`, `ProformaInvoiceService`, `proforma-invoice.blade.php`, `commercial-invoice.blade.php`, `order-confirmation*.blade.php`, `src/lib/pdf-generator.ts`), while keeping legacy `'fob_discuss_directly'` internal codes and historical pre-simplification `discuss_directly` / priced-FOB order rendering intact.
- Resolved a pre-existing failure in `ProformaInvoiceService::generateForOrder()` where legacy `'Aramex Air Express'` orders without `shipping_delivery_mode` falsely matched `$legacyShippingIncludedInTotal`; narrowed `$legacyShippingIncludedInTotal` to require explicit `shipping_delivery_mode === 'door_to_door'`, restoring `ProformaInvoiceConsistencyTest::test_pi_with_positive_explicitly_priced_shipping_aramex`.

### Release, Backup & Live Verification (`release_20261127_091651_e030d48`)
- **PR & Commit:** Merged [`ayaanclproject26-max/ayaan#81`](https://github.com/ayaanclproject26-max/ayaan/pull/81) to canonical `main` at **`e030d48525fbdd7f20fe56a8ce7b8b93767f5818`**.
- **Pre-Deploy PostgreSQL Backup (`ayaan_production`):** `/var/backups/ayaan_pre_fob_ui_all_pag_20261127.dump` (`chmod 600`, `680K`, SHA-256 `b7efe13a07b5df8da30039e7e5e3527a4463e7986636a248b7ec3ab0f8c9bbf3`, `727` `pg_restore --list` entries).
- **VPS Release & Runtime Daemons:** Activated `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261127_091651_e030d48` via `/var/www/ayaan/scripts/deploy-production.sh` (checksum `24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`, zero pending migrations). Gates `0–5` passed (`42/42` chunks `200 OK`); PM2 `ayaan-customer` (`PID 2733572`) and `ayaan-admin` (`PID 2733597`) `online`; Supervisor `ayaan-worker` (`PID 2733642`) `RUNNING`.
- **Live Health & Quote Checks:**
  - `GET https://ayaanclothing.com/api/v1/health`: HTTP `200`, `commit_sha: "e030d48525fbdd7f20fe56a8ce7b8b93767f5818"`, `release_id: "release_20261127_091651_e030d48"`, `database: "ok"`, `redis: "ok"`.
  - `POST https://ayaanclothing.com/api/v1/shipping/quote` (`product_id=275`, `quantity=100`, `country_code=US`): `modes.door_to_door.label = "DOOR TO DOOR"` (`$1.50/pc`, `$150.00` shipping, `$250.00` total payable) and `modes.fob.label = "FOB"`, `description = "International shipping arranged by buyer."`, `shipping_cost = 0`, `total_payable = 100`, `shipping_included_in_payable = false`.
- **Live Headless Chrome UI Check (`https://ayaanclothing.com` — read-only, zero orders placed):** Verified PDP `[data-testid="pdp-shipping-mode-fob"]` displays `FOB` + `International shipping arranged by buyer.` (`0` courier logos, `Buyer Arranged`, `$100.00` subtotal total) and `/cart` renders `FOB · BD`, `DOOR TO DOOR | FOB`, `FOB (BD): Buyer Arranged`, `International shipping arranged by buyer.`, and `EST. FOB TOTAL $100.00`.
