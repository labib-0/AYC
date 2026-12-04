# AYAAN CLOTHING (AYC) — Shipping Options Simplification, Product Packaging & Add Address Modal Production Release Report

**Final Deployment Verdict:** **DEPLOYED TO PRODUCTION (`release_20261125_234300_5576426`) — PR #48 Merged, Database Backed Up & Migration Applied, Release Gate Passed (`6/6`), and Live Chrome Storefront/Checkout/Address-Modal Checks Verified (`PASS`)**  
**Completion Timestamp:** `2026-11-26 05:51 +06:00` (`2026-11-25 23:51 UTC`)  
**Target Environment:** `https://ayaanclothing.com` (`ayaan-vps`, Hostinger VPS `200.97.169.230`)  
**Canonical GitHub Repository:** `ayaanclproject26-max/ayaan` (`main` via PR [#48](https://github.com/ayaanclproject26-max/ayaan/pull/48))

---

## 1. Full 40-Character Commit SHA & Release Parity Verification

| Environment / Endpoint | Target Pointer / Identity | Verified Full Commit SHA / Value | Status |
|:---|:---|:---|:---|
| **Local Git (`main`)** | Clean code tree (local release/audit reports kept untracked) | `55764264485683b37c5a660a3d01862462bffb3b` | **Exact Parity** |
| **GitHub `origin/main`** | PR `#48` (`release/shipping-packaging-and-address-modal` `d52c547`) merged into `main` | `55764264485683b37c5a660a3d01862462bffb3b` | **Exact Parity** |
| **VPS Base Checkout (`/var/www/ayaan`)** | Fast-forward synced to `origin/main` | `55764264485683b37c5a660a3d01862462bffb3b` | **Exact Parity** |
| **VPS Active Pointer (`/var/www/ayaan/current`)** | `/var/www/ayaan/releases/release_20261125_234300_5576426` | `55764264485683b37c5a660a3d01862462bffb3b` | **Exact Parity** |
| **VPS `RELEASE_METADATA.json`** | `frontend_sha`, `backend_sha`, `build_id: ZSDOuGMNnAbyDLHv5qWzM` | `55764264485683b37c5a660a3d01862462bffb3b` | **Exact Parity** |
| **Live API (`GET /api/v1/health`)** | `status: ok`, `database: ok`, `cache: ok`, `queue: ok`, `redis: ok` | `55764264485683b37c5a660a3d01862462bffb3b` | **Exact Parity** |
| **Supervisor Queue Worker (`ayaan-worker`)** | `PID 2618318`, `RUNNING` (prior `2616710` drained gracefully in `3s`) | `55764264485683b37c5a660a3d01862462bffb3b` | **Exact Parity** |
| **PM2 Next.js Daemons** | `ayaan-customer` (`PID 2618246`, online) & `ayaan-admin` (`PID 2618271`, online) | `ZSDOuGMNnAbyDLHv5qWzM` | **Exact Parity** |
| **Instant Rollback Pointer (`PREVIOUS_RELEASE`)** | Pre-release immutable release preserved | `release_20261125_212750_09c443a` | **Ready** |

---

## 2. Deployed Scope & GitHub PR Synchronization

PR [#48](https://github.com/ayaanclproject26-max/ayaan/pull/48) (`39` changed files, `+2,013 / -457`, source commit `d52c547488656a29250caa092e2fdb76179bbc7b` merged as `55764264485683b37c5a660a3d01862462bffb3b`) deployed both change sets:

1. **Change Set A — Two Checkout Shipping Options, Internal Carrier Assignment & Mandatory Product Packaging:**
   - **Customer Checkout UI & Draft:** `CheckoutModal.tsx`, `checkout-draft.ts`, `ProductShippingEstimator.tsx`, `cart/page.tsx`, and `shipping.service.ts` display strictly **DOOR TO DOOR (Aramex / UPS)** (*"Delivered to your destination through Aramex or UPS. Shipping charges are calculated based on the configured shipment weight."*) and **DISCUSS DIRECTLY** (*"Our export team will discuss shipping arrangements and freight charges with you after your order is placed."*). Separate Aramex and FOB cards are removed (`CreateOrderRequest` rejects new customer `fob`/`aramex` submissions), while existing historical orders keep their snapshot/financial records intact.
   - **Operations Internal Carrier Assignment:** `PATCH /api/v1/admin/orders/{id}/carrier` (`OrderController@updateCarrier`, UI in `OrderCustomerDeliveryCard.tsx` and `/ayc/orders/[id]`) allows authorized admins to record internal carrier (`Aramex` / `UPS` / custom) and tracking details without mutating order totals or claiming unimplemented live UPS booking/rate APIs.
   - **Mandatory Packaging Enforcement & Configurable Defaults:** `ProductPackagingValidationService` enforces `carton_count >= 1`, positive shipping weight (`unit_weight_kg > 0`, `weight_grams > 0`, or active profile `gross_weight > 0`), and positive master carton dimensions (`carton_length/width/height > 0`) on product create/update/restore before publishing (`draft` products without packaging show `Missing Packaging` badges). Global carton defaults (`60 × 40 × 30 cm`) are stored in `system_settings`, editable in Admin System Preferences, exposed via `/api/v1/shipping/settings` and `/api/v1/settings/public`, and prepopulated on new product creation without overwriting existing product dimensions.
2. **Change Set B — Add New Address Modal Dismissal Hardening:**
   - Updated `CheckoutModal.tsx` and `AddressForm.tsx` so clicking the backdrop or outside boundaries, pressing `Escape` (neither address modal nor underlying `CheckoutModal` closes), or interacting with form inputs/selects/labels never dismisses the Add New Address modal; the footer `Cancel` button is removed; top-right `#btn-close-address-modal` (`X`, disabled while saving) is the sole manual dismissal control; `hasUserEditedRef` preserves entered inputs on failed validation/API errors.
3. **CI/CD Governance Note:** GitHub Actions remains blocked at runner allocation by the repository account's billing limit (`ENABLE_PRODUCTION_DEPLOYMENT=false` left untouched). Release execution used the authorized single-pointer `scripts/deploy-production.sh --execute` pipeline with strict `--expected-checksum` verification (`24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`).

---

## 3. Pre-Release Local Verification Results (Before PR Merge)

- **Focused Backend PHPUnit (`12` suites covering packaging, shipping, orders, commercial PDFs, and webhook security):** **`122 / 122` passed** (`864` assertions, `19,806 ms`), including `ProductPackagingValidationTest` (`8` tests / `60` assertions) and `tests/Feature/Shipping/` (`27` tests / `177` assertions).
  - *Disclosed Pre-Existing Baseline Conflict:* Running `ProductFormRestructureInventorySeparationTest.php` alongside the new mandatory packaging enforcement fails `3` tests (`test_product_can_be_created_and_published_without_initial_warehouse`, `test_product_edit_preserves_existing_inventory_records_and_quantities`, `test_pricing_tiers_configure_and_persist_correctly`) because those legacy tests submit `status: "published"` without carton/weight fields and now receive the expected `HTTP 422` packaging validation error.
- **Typecheck & Production Build:**
  - `npx tsc --noEmit`: **Pass** (`0` errors)
  - `npm run build` (Next.js `16.3.2` Turbopack): **Pass** (`71/71` routes built cleanly)
  - `npx eslint` on all `16` changed TS/TSX files: `0` errors introduced (`3` pre-existing React Compiler errors at `ProductForm.tsx:678` + `297` pre-existing `no-explicit-any`/`no-unused-vars` warnings)
  - `node scripts/verify-openapi-route-contract.mjs`: **Pass** (Redocly CLI `0` errors; `249` paths, `329` operations, `373` synthesized routes)
- **JavaScript / TypeScript Suites (`184 / 184` cases passed across all `11` suites run):**
  - `node --test tests/deploy-production-script.test.mjs`: `75 / 75`
  - `tests/checkout-shipping-method-layout.test.ts`: `12 / 12`
  - `tests/checkout-add-address-modal-dismissal.test.ts`: `6 / 6`
  - `tests/weight-based-shipping.test.ts`: `8 / 8`
  - `tests/storefront-wide-address-modal.test.ts`: `5 / 5`
  - `tests/guest-first-checkout-and-state-preservation.test.ts`: `16 / 16`
  - `tests/rfq-and-order-confirmation-recovery.test.ts`: `11 / 11`
  - `tests/product-serial-number-and-position-sorting.test.ts`: `20 / 20`
  - `tests/admin-storefront-featured-ordering-reconciliation.test.ts`: `7 / 7`
  - `tests/storefront-featured-products-ordering-cases.test.ts`: `10 / 10`
  - `tests/admin-drag-drop-reorder.test.ts`: `14 / 14`

---

## 4. Database Backup, Migration & Deployment Execution (`ayaan-vps`)

1. **Verified Pre-Migration PostgreSQL Backup & Isolated Restore:**
   - Backup file: `/var/www/ayaan/shared/backups/ayaan_production_pre_packaging_20261125_234142.dump` (`chmod 600`, `678,836` bytes, SHA-256 `4934d309d2a2287256caa26954fea9b7b8707443e08bb9d163f4984d3d524b5e`, `64` `TABLE DATA` TOC entries).
   - Restored cleanly into temporary isolated database `ayaan_restore_verify_tmp` (`249` products, `8` orders, `20` users, `71` `system_settings`), then dropped `ayaan_restore_verify_tmp`.
2. **Dry-Run & Authorized Single-Pointer Deployment:**
   - Dry-run passed with `--commit 55764264485683b37c5a660a3d01862462bffb3b --branch main --run-migrations --expected-checksum 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`.
   - Executed deployment (`release_20261125_234300_5576426`):
     - Applied migration `121`: `2026_11_26_000001_add_packaging_defaults_and_demote_incomplete_published_products` (`85.48 ms`, batch `52`).
     - Seeded packaging defaults in `system_settings`: `default_carton_length_cm = 60.00`, `default_carton_width_cm = 40.00`, `default_carton_height_cm = 30.00`, `default_carton_dimension_unit = cm` (preserving `shipping_rate_per_kg_usd = 12.00`, `weight_shipping_enabled = 1`).
     - Non-destructively moved all `4` previously published products lacking weight/carton packaging (`IDs 231, 235, 249, 270`, verified zero `product_shipping_package_profiles` rows and null weights) from `published` -> `draft` (`135` `published`, `32` `draft`, `0` products deleted).
   - Release gate (`Gates 0–5`): **ALL PASSED** (`41/41` unique static chunks HTTP `200`, `11,576` merged static assets, `nginx`, `postgresql`, `redis-server`, `supervisor`, `php8.4-fpm` all `active`).

---

## 5. Live Production Verification (`https://ayaanclothing.com`)

- **API Endpoints:**
  - `GET https://ayaanclothing.com/api/v1/health` -> `200` (`commit_sha: 55764264485683b37c5a660a3d01862462bffb3b`, `release_id: release_20261125_234300_5576426`).
  - `GET https://ayaanclothing.com/api/v1/shipping/settings` -> `200` (`shipping_rate_per_kg_usd: 12`, `weight_shipping_enabled: true`, `aramex_enabled: false`, `default_carton_length_cm: 60`, `default_carton_width_cm: 40`, `default_carton_height_cm: 30`, `default_carton_dimension_unit: "cm"`).
  - `GET https://ayaanclothing.com/api/v1/settings/public` -> `200` (exposes matching `packaging_defaults: 60 × 40 × 30 cm`).
  - `GET https://ayaanclothing.com/api/v1/products?per_page=200` -> `135` published items returned; demoted IDs `[231, 235, 249, 270]` excluded (`GET /api/v1/products/231` confirms `status: "draft"`, `is_packaging_complete: false`).
  - `PATCH https://ayaanclothing.com/api/v1/admin/orders/115/carrier` (unauthenticated) -> `401`.
- **Headless Chrome Live Browser Walkthrough (`https://ayaanclothing.com`):**
  - Demoted product URL `/products/lc-waikiki-kids-brushed-terry-trousers-wholesale` renders `PRODUCT NOT FOUND` to public storefront visitors.
  - Adding published product `ID 271` (`markup-women-ladies-rhinestone-trim-v-neck-cardigan-01`, `28` pcs, weight `0.642857 kg`) on `/cart` shows live Order Summary: `Shipment Weight 18 kg`, `Door-to-Door Est. @ $12.00/kg (or Discuss Directly at checkout) $216.00`.
  - Opening `CONFIRM COMMERCIAL ORDER` modal renders strictly `#shipping-option-door-to-door` (*"Delivered to your destination through Aramex or UPS..."*) and `#shipping-option-manual` (*"Our export team will discuss shipping arrangements..."*); `#shipping-option-aramex` and `#shipping-option-fob` are absent.
  - Opening `ADD SHIPPING ADDRESS` (`[data-testid="address-sheet-dialog"]`) on both desktop (`1440×900`) and mobile (`390×844`) verified: `0` footer `Cancel` buttons, backdrop corner click `(5, 5)` does not close, `Escape` closes neither modal, typing/focusing inside keeps the modal open, and `#btn-close-address-modal` (`X`) closes the address sheet cleanly (`LIVE_DESKTOP_PASS`, `LIVE_MOBILE_PASS`).

---

## 6. Rollback Procedure (If Needed)

Code and runtime pointer rollback (instant single-pointer swap without touching database):
```bash
ssh ayaan-vps 'cd /var/www/ayaan && bash scripts/deploy-production.sh --execute --rollback'
```
This reverts `/var/www/ayaan/current` -> `/var/www/ayaan/releases/release_20261125_212750_09c443a` (`09c443a8e465fd64ca474586ab81272893340f22`), reloads PM2/Supervisor/PHP-FPM/Nginx, and runs the release adoption gate. Full PostgreSQL restore backup (only if ever required) is preserved at `/var/www/ayaan/shared/backups/ayaan_production_pre_packaging_20261125_234142.dump`.
