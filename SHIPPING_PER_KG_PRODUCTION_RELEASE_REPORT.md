# AYAAN CLOTHING (AYC) — Weight-Based Shipping Final Production Release Report

**Final Deployment Verdict:** **DEPLOYED TO PRODUCTION (`release_20261125_212750_09c443a`) — API, DB, Migration, `SEC-01` & Release Gate Verified (`PASS`); Live Interactive Chrome Browser Walkthrough Pending (`chrome_devtools` MCP Unavailable)**  
**Completion Timestamp:** `2026-11-26 03:34 +06:00` (`2026-11-25 21:34 UTC`)  
**Target Environment:** `https://ayaanclothing.com` (`ayaan-vps`, Ubuntu `24.04.5 LTS`)  
**Canonical GitHub Repository:** `ayaanclproject26-max/ayaan` (`main` via PR [#47](https://github.com/ayaanclproject26-max/ayaan/pull/47))

---

## 1. Full 40-Character Commit SHA & Release Parity Verification

| Environment / Endpoint | Target Pointer / Identity | Verified Full Commit SHA / Value | Status |
|:---|:---|:---|:---|
| **Local Git (`main`)** | Clean working code (only `3` Bucket C reports untracked) | `09c443a8e465fd64ca474586ab81272893340f22` | **Exact Parity** |
| **GitHub `origin/main`** | PR `#47` merged into `main` | `09c443a8e465fd64ca474586ab81272893340f22` | **Exact Parity** |
| **VPS Base Checkout (`/var/www/ayaan`)** | `HEAD` clean (`0` dirty entries; backed up prior state) | `09c443a8e465fd64ca474586ab81272893340f22` | **Exact Parity** |
| **VPS Active Pointer (`/var/www/ayaan/current`)** | `/var/www/ayaan/releases/release_20261125_212750_09c443a` | `09c443a8e465fd64ca474586ab81272893340f22` | **Exact Parity** |
| **VPS `RELEASE_METADATA.json`** | `frontend_sha`, `backend_sha`, `build_id: uIJzxEtmJrA-s0MsLg7vI` | `09c443a8e465fd64ca474586ab81272893340f22` | **Exact Parity** |
| **Live API (`GET /api/v1/health`)** | `status: ok`, `database: ok`, `cache: ok`, `queue: ok` | `09c443a8e465fd64ca474586ab81272893340f22` | **Exact Parity** |
| **Supervisor Queue Worker (`ayaan-worker`)** | `PID 2611766`, `RUNNING` (drained prior `2608843` in `3s`) | `09c443a8e465fd64ca474586ab81272893340f22` | **Exact Parity** |
| **Instant Rollback Pointer (`PREVIOUS_RELEASE`)** | Pre-shipping immutable release preserved | `release_20261125_100021_870f6a3` | **Ready** |

---

## 2. GitHub Synchronization & Clean Commit Separation

Working tree changes (`561` entries across docs, shipping/RBAC, `SEC-01`, and local reports) were cleanly separated on branch `release/weight-based-shipping-and-sec01` into three commits, pushed cleanly without force-push, and merged to `main` via PR [#47](https://github.com/ayaanclproject26-max/ayaan/pull/47) (`551` changed files, `0` Bucket C files committed):

1. `00100c10c0bd5b2d6a66b0aed75558a8dfb78a6f` — `docs: reconstruct canonical flat documentation, contracts, and test artifact paths` (`485` changed files; flat `23`-file `docs/`, `archive/legacy-docs/`, `contracts/`, CI workflow and test/script output redirects).
2. `8b707846c8abb2eafe5b267292b2a5ea2eb8a060` — `feat(shipping): implement configurable weight-based shipping system and reconcile 158 RBAC permissions` (`WeightBasedShippingService`, migration `2026_11_25_000001`, UI/PDF/document updates, `158` canonical RBAC slugs across `19` modules).
3. `b36841d2d3d2a8d6e05e33d5b17e7c6bc5fe9cbb` — `fix(security): enforce fail-closed payment webhook verification and anti-replay guards (SEC-01)`.
4. **Excluded Local-Only Reports (Never Committed/Pushed Raw):** `SHIPPING_PER_KG_FEATURE_AUDIT.md`, `SHIPPING_PER_KG_IMPLEMENTATION_REPORT.md`, `SHIPPING_PER_KG_PRODUCTION_RELEASE_REPORT.md`.
5. **CI/CD Governance Observation:** GitHub Actions runs (`Production VPS CI/CD Deployment` / `Automated Testing`) fail at runner allocation (`runner_id: 0`, `2–3s`) due to the repository account's pre-existing GitHub Actions billing/spending limit lock, and `ENABLE_PRODUCTION_DEPLOYMENT` remains `false`; deployment executed via the explicitly authorized single-pointer `scripts/deploy-production.sh --execute` pipeline.

---

## 3. `SEC-01` Fail-Closed Payment Webhook Remediation

- **Updated Files:** `backend/config/services.php` (added `stripe.webhook_secret` and `payment_webhook.secret` bindings compatible with `php artisan config:cache`), `backend/app/Http/Controllers/Api/V1/PaymentWebhookController.php`, `backend/tests/Feature/Security/SecurityAndSanitizationTest.php`, and `backend/tests/Feature/Order/CheckoutTest.php` (also stabilized random `OrderFactory` status flake in `test_payment_proof_upload` by pinning `'status' => 'pending'`).
- **Fail-Closed Controls Enforced Before DB Mutation:**
  - Unset `services.stripe.webhook_secret` / `services.payment_webhook.secret` -> logs non-sensitive error and returns `HTTP 503` without querying or mutating orders/payments.
  - Missing/malformed/expired (`> 300s`) `Stripe-Signature` (`t=...,v1=...`) or invalid `X-Webhook-Signature` -> verified with constant-time `hash_equals` (no `str_contains`), returning `HTTP 403`.
  - Allowlisted lifecycle events only, required `transaction_id`, currency equality (`422`), unambiguous minor-unit cents (`data.object.amount` / `amount_cents`) vs USD `amount` matched against `Order::calculateAuthoritativeTotal()['customer_collectible_total'] + other_charges` minus `paid_amount` (`422`), `lockForUpdate()` transaction isolation, duplicate `transaction_id` idempotent no-op, cross-order replay `422` block, and delayed `payment.failed` ignored on settled orders.
- **Live Production Verification:** `STRIPE_WEBHOOK_SECRET` and `PAYMENT_WEBHOOK_SECRET` remain intentionally unset in `/var/www/ayaan/shared/backend.env`; probing `POST https://ayaanclothing.com/api/v1/payments/webhook` with a synthetic payload targeting `AYN-20261125-59CF5V` returned `HTTP 503` (`"Payment webhook verification is not configured."`) with non-sensitive log entry and zero change to order `115` (`status = pending`, `payment_status = pending`).

---

## 4. Local Pre-Release Test, Contract & Financial Parity Verification

All post-final-edit checks executed locally against PostgreSQL 16 (`ayaan_testing`):

- **Focused Backend PHPUnit Suites (`16` suites: `15` core + `SecurityAndSanitizationTest`):** **`209 / 209` passed** (`1,109` assertions, `30,116 ms`).
- **Packing List PDF (`DompdfStandardizationTest --filter=test_05_packing_list_pdf_generation_formats_cartons`):** **`1 / 1` passed** (`8` assertions, `608 ms`).
- **Additional Shipping & Document Backend Suites (`7` suites: `DiscussDirectlyShippingOrderTest`, `PartialShipmentDeliverySafetyAndAdminShippingTest`, `ShippingCountryValidationTest`, `ProductOfferSheetLifecycleTest`, `OfferSheetGalleryTest`, `DocumentSettingsApiTest`, `DocumentMigrationUpgradeTest`):** **`55 / 55` passed** (`345` assertions, `8,214 ms`).
- **Disclosed Pre-Existing Baseline Failures (Not Caused by Shipping/SEC-01 Edits):** Unrelated document/email regression checks fail against pre-existing `main@d086636` expectations (`DompdfStandardizationTest::test_01, test_03`, `Phase3FinalDocumentQaTest::test_13`, `Phase4DocumentCoverageAuditTest::test_03..05`, `RfqWorkflowAndCommercialDocumentVerificationTest::test_shipping_fee_persistence_and_grand_total_calculation`, `OrderCommercialDocumentsTest` × `3`, `OrderConfirmationEmailTest::test_09`, `OrderDocumentTotalsAndAddressConsistencyTest` × `2` hardcoded `2026-11-17` date). Full `2,034`-test PHPUnit sweep (documented pre-existing `89` failures / `26` errors on `main@d086636`) was not re-run in full after the final SEC-01 edits.
- **Frontend & Governance Suites:**
  - `npx tsc --noEmit`: **Pass** (`0` errors)
  - `npx eslint` on all `25` changed TS/TSX files: **Pass** (`0` errors, `607` pre-existing warnings)
  - `npm run build` (Next.js `16.3.2` Turbopack): **Pass** (`71/71` routes compiled cleanly)
  - `node --test tests/deploy-production-script.test.mjs`: **`75 / 75` passed**
  - Passed `npx tsx` suites: `weight-based-shipping` (`8/8`), `checkout-shipping-method-layout`, `rbac-pending-admin-and-matrix` (`7/7`), `cart-default-selection` (`10/10`), `proforma-invoice-final-cleanup`, `ayc-admin-order-details-ux`, `admin-product-actions-audit`, `product-detail-simplified-commerce-and-logistics`, `product-serial-number-and-position-sorting`, `admin-storefront-featured-ordering-reconciliation`, `storefront-featured-products-ordering-cases`, `admin-drag-drop-reorder` (`14/14`), `local-development-readiness` (`13/13`), `proforma-invoice-7-day-validity-and-rejection` (`7/7`), `order-totals-pi-address-and-validity`, `commercial-invoice-settlement-and-hot-sale-audit`, `partial-shipment-delivery-safety-and-admin-shipping`, `order-confirmation-email` (`53/53`), `financial-precision-and-rounding` (`15/15`), and `release-gate-client-ip` (`3/3`). Pre-existing 1-assertion baseline failures observed in `commercial-invoice-redesign-and-shipping-fee` (Criterion `11`) and `commercial-offer-sheet-pricing-cleanup`.
- **Direct Backend vs. Frontend Shipping Arithmetic & Dual-Ledger Integrity:**
  - Single weights (`0.25`, `0.5`, `1.0`, `2.0`, `2.5`, `45.0 kg` at `$12.00/kg`): exact `$3.00`, `$6.00`, `$12.00`, `$24.00`, `$30.00`, `$540.00` match across `WeightBasedShippingService` and `calculateWeightBasedShipping`.
  - Multi-SKU `5 × 0.60 kg` -> `3 kg` -> `$36.00` exact match.
  - Reference `232 pcs × $1.40` / `45 kg` @ `$12.00/kg` Door-to-Door -> `$324.80` merch + `$540.00` shipping = `$864.80` (`$2.33/pc` ship, `$3.73/pc` landed); FOB & Discuss Directly -> `$0.00` ship / `$324.80` payable; weightless SKU -> Door-to-Door disabled cleanly (`isAvailable: false`, throws `InvalidArgumentException` on server when `throwOnInvalid = true`).
  - Weight conversion `PackageCalculatorService::convertWeightToKg(22.046226, 'lbs', 6)` = `10 kg`.
  - Unpaid `$864.80` Door-to-Door (`shipping_included_in_payable = true`): `customer_collectible_total = $864.80`, `pi_grandTotal = $864.80`, `ci_grand_total = $864.80`, `commercial_invoice_shipping_settled_amount = $0.00`, `amount_paid = $0.00`, `balance_due = $864.80` (`PAYMENT PENDING`).
  - Historical Dual-Ledger (`shipping_included_in_payable = false`, `$324.80` + `$540.00` shipping): `customer_collectible_total = $324.80`, `pi_grandTotal = $324.80`, `commercial_invoice_shipping_settled_amount = $540.00`, `amount_paid = $540.00`, `ci_balance_due = $324.80`, `ci_grand_total = $864.80`.
- **Contracts:** OpenAPI `3.1.0` Redocly validation `0` errors (`249` paths, `329` ops, `368` live routes loaded from `/tmp/laravel-routes.json`); `reconcile-postgresql-catalogs.py` verified `60` active tables in `contracts/schema.sql` (`ayaan_testing` PG16 has `63` active non-migration tables; `psycopg2` unavailable in local system Python).

---

## 5. VPS Reconciliation, Database Backup, Migration & Post-Deploy Gate

1. **Base Checkout Backup & Reconciliation (Phase G):**
   - Pre-reconcile state at `206f029` preserved to `/var/www/ayaan/shared/backups/phase_g_20261126/vps_base_dirty_files.tar.gz` (`15,466,804` bytes, `chmod 600`, `453` archived paths, `tar -tzf` verified), `pre_reconcile_diff.patch`, and `moved_untracked/` (`267` relocated untracked paths), protecting `current`, `releases/`, `shared/`, `storage/`, `backend/storage/`, `backend/.env`, `.env*`, `node_modules/`, and `.next*`. `/var/www/ayaan` cleanly synced to `09c443a8e465fd64ca474586ab81272893340f22`.
2. **Pre-Migration Database Backup & Isolated Test Restore (Phase H):**
   - Created `/var/www/ayaan/shared/backups/ayaan_production_pre_shipping_20261126.dump` (`677,663` bytes, `chmod 600`, SHA-256 `4cd7296a8974aafde48437c230eb8b504d452b0a6cc298a79f388bb8377c44b6`, `716` `pg_restore --list` TOC entries; `19 GB` / `62%` disk free).
   - Verified isolated restore into temporary `ayaan_restore_verify_tmp` (`249` products, `8` orders, `20` users, `119` migrations, `159` permissions, `69` settings), then dropped `ayaan_restore_verify_tmp`. `ayaan_production` remained completely untouched during backup verification.
3. **Production Deployment, Migration & Gate (Phase I–L):**
   - Executed `bash scripts/deploy-production.sh --execute --commit 09c443a8e465fd64ca474586ab81272893340f22 --branch main --run-migrations`.
   - Ran `2026_11_25_000001_add_weight_based_shipping_schema_and_settings` (`87.88 ms`, `migrations = 120`):
     - `system_settings`: `shipping_rate_per_kg_usd = 12.00` (`float`), `weight_shipping_enabled = 1` (`boolean`), existing `aramex_enabled = 0` and `default_shipping_terms` preserved.
     - `permissions`: `160` total rows (`has_shipping_rate_manage = t`).
     - Historical `orders` (`8` rows, `IDs 108–115`): untouched (`shipping_included_in_payable = false`).
   - `verify-deployment-release-gate.mjs` **PASSED Gates 0–5** (`41/41` unique static Next.js chunks HTTP `200`, `11,443` chunk assets cached across continuity merge, PM2 `ayaan-customer` `PID 2611691` & `ayaan-admin` `PID 2611716` online, Supervisor `ayaan-worker` `PID 2611766 RUNNING`).
   - Services `nginx`, `postgresql`, `redis-server`, `supervisor`, and `php8.4-fpm` all `active`. Zero Nginx errors and zero application errors since deploy (`21:27 UTC+`, aside from the intentional `21:32:19` `SEC-01` probe log line).
4. **Live API & Governance Probes Observed:**
   - `GET https://ayaanclothing.com/api/v1/health` -> `200` (`commit_sha: 09c443a8e465fd64ca474586ab81272893340f22`)
   - `GET https://ayaanclothing.com/api/v1/shipping/settings` -> `200` (`aramex_enabled: false`, `shipping_rate_per_kg_usd: 12`, `weight_shipping_enabled: true`, `currency: "USD"`, `unit: "kg"`)
   - `POST https://ayaanclothing.com/api/v1/payments/webhook` -> `503` (Order `115` untouched)
   - `GET` & `PATCH /api/v1/admin/settings/shipping` unauthenticated -> `401` (`Unauthenticated`)

---

## 6. Open Verification Items & Operational Notes

1. **Interactive Chrome Browser UI Smoke Test (`UNVERIFIED` in Live Browser):** The `browser` subagent reported that `chrome_devtools` MCP automation tools are not registered/connected in this environment, so live Chrome interaction on `https://ayaanclothing.com/products/men-s-straight-fit-denim-jeans` (weighted package profile: `150` pcs / `6` cartons / `20.00 kg` gross = `0.80 kg/pc`), `/products/ladies-two-piece-top-bottom-set` (weightless `ID 249`), `/cart`, and `/ayc` could not be executed with screenshots. Note also that `/api/v1/settings/public` currently omits shipping-rate fields by design (`ProductDetailView` & checkout fetch `/api/v1/shipping/settings`), and Bangladesh IP visitors are gated by `storefront.country.access` unless holding an admin preview grant.
2. **4 Published Production SKUs Lack Weight (`IDs 249, 235, 231, 270`):** By design, `Door-to-Door` refuses weight fabrication for these `4` published products; admins can still populate `unit_weight_kg` or package gross weight anytime in `/ayc/products`, while `FOB` and `Discuss Directly` remain available.
3. **Existing Host Operational Debt (Unchanged Scope):** `ayaan`'s cron entry still references `/var/www/ayaan/backend` rather than `/var/www/ayaan/current/backend`, GitHub Actions billing remains locked on GitHub, and `STRIPE_WEBHOOK_SECRET` / `PAYMENT_WEBHOOK_SECRET` remain unset (safely returning `503` fail-closed until configured).
4. **Instant Rollback Procedure (If Ever Needed):** Run `ssh ayaan-vps 'cd /var/www/ayaan && bash scripts/deploy-production.sh --execute --rollback'` to swap `current` back to `release_20261125_100021_870f6a3` with zero downward schema migration (`2026_11_25_000001` columns are additive/nullable).
