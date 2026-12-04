# AYC — Initial Phase 0 Baseline Audit (Read-Only Telemetry & Codebase Discovery)

**Audit Date**: 2026-12-04  
**Repository**: `ayaanclproject26-max/ayaan`  
**Active Remediation Branch**: `remediation/full-platform-hardening-20261204` (branched from `development` @ `fc20df2629244c41857c2a084d7d93bae900b323`; `main` @ `0478e6e2a3b1f2fe07360fd2760b821ba61e3c89`)  
**Pre-existing Workspace State Preserved**:
- Uncommitted reconstructed `docs/` (`01`–`24`, `README.md`)
- Uncommitted user frontend UI diff in `src/app/efg27/products/page.tsx`, `src/components/admin/common/AdminPagination.tsx`, and `src/components/admin/products/form/ProductPricingSection.tsx` (diff backed up read-only to scratch)
- 19 untracked root `*_REPORT.md` verification documents

---

## 1. Local Toolchain, Build & Test Baselines

| Check | Command | Baseline Result (2026-12-04) | Notes |
| --- | --- | --- | --- |
| Node / npm | `node -v && npm -v` | Node `v20.18.0`, npm `10.8.2` | Active |
| PHP / Composer | `php -v && composer validate --strict` | PHP `8.4.23`, Composer `2.11.2`, `composer.json` valid | Local `pg_ctl` PostgreSQL `16.16` |
| TypeScript | `npx tsc --noEmit` | Exit `0` (`0` errors) | `next.config.ts` still sets `ignoreBuildErrors: true` (`SEC-11`) |
| ESLint | `npx eslint .` | Exit `1`: **2,884 problems (`9` errors, `2,875` warnings)** | 7 pre-existing on `development`; 2 errors in user's uncommitted `src/app/efg27/products/page.tsx:247,258` |
| Next.js Prod Build | `npm run build` | Exit `0` | Built `.next/` |
| Deploy Guard Suite | `node --test tests/deploy-production-script.test.mjs` | **77 / 77 passed** (`0` failed) | — |
| CI TSX Suite (21 listed files) | Loop running the 21 `npx tsx tests/*.test.ts` steps from `verify-ci.yml` | **18 passed, 3 failed** | Failures: `admin-storefront-preview-access.test.ts` (1), `delivered-cancellation-and-item-delivery.test.ts` (3), `partial-shipment-delivery-safety-and-admin-shipping.test.ts` (1) |
| Full Backend PHPUnit (`ayaan_testing`, PG 16.16) | `cd backend && ./vendor/bin/phpunit` | **Exit `2`: 2,126 tests — 1,904 passed, 194 failed, 27 errors, 1 skipped** (`11,440` assertions, `294,386 ms`) | Masked in CI because `verify-ci.yml` only runs ~28 cherry-picked PHPUnit files |
| OpenAPI Verifier (`routes.json` absent vs present) | `node scripts/verify-openapi-route-contract.mjs` | **Broken Gate**: Exit `0` claiming **`0 / 379` operations reconciled** when `/tmp/laravel-routes.json` is populated (`178 / 383` without it) | Does not parse `GET\|HEAD` / non-leading-slash `uri` and never fails on `matchedCount < total` |
| PG Schema Parity (`reconcile-postgresql-catalogs.py`) | Executed against local `ayaan_schema_verify` & `ayaan_migration_verify` | **False Pass**: Exits `0` (`[SKIP] psycopg2 not installed`) and asserts only table count (`61`), not columns/FKs/indexes/checks | `contracts/schema.sql` is missing 3 tables (`admin_permissions`, `quote_item_attachments`, `order_refunds`) & diverges across columns |
| `npm audit` | `npm audit --json` | **24 vulnerabilities (`2` critical, `15` high, `7` moderate)** | Critical: `next@16.3.2` (fix `16.5.0`), `cross-spawn`; Direct High: `dompurify` (`<=3.4.18`), `puppeteer-core` (`19.8.4–25.12.0`); transitive deps |
| `composer audit` | `composer audit --format=json` | **32 advisories across 7 packages** | `laravel/framework` (18), `symfony/http-foundation` (5), `symfony/routing` (3), `symfony/http-kernel` (2), `symfony/mailer` (2), `phpseclib/phpseclib` (1), `symfony/mime` (1) |

### ESLint Baseline Breakdown
- **9 Errors**:
  - `src/app/efg27/marketing/page.tsx:72,77,81` — `react-hooks/preserve-manual-memoization` (`Compilation Skipped: Existing memoization could not be preserved`, pre-existing)
  - `src/app/forgot-password/page.tsx:28` — `react-hooks/immutability` (`handleClose` accessed before declaration, pre-existing)
  - `src/app/login/page.tsx:30` — `react-hooks/immutability` (`handleClose` accessed before declaration, pre-existing)
  - `src/app/signup/page.tsx:34` — `react-hooks/immutability` (`handleClose` accessed before declaration, pre-existing)
  - `tests/quantity-stepper-boundary.test.ts:56` — `prefer-const` (`current` never reassigned, pre-existing)
  - `src/app/efg27/products/page.tsx:247,258` — `react-hooks/refs` (`Cannot access refs during render` — `selectedProductMetaRef.current` inside `useMemo`, introduced by uncommitted edit)
- **2,875 Warnings**: `2,260` `@typescript-eslint/no-explicit-any`, `566` `@typescript-eslint/no-unused-vars`, `24` `react-hooks/exhaustive-deps`, `22` `@next/next/no-img-element`, `2` `@next/next/no-location-assign-relative-destination`, `1` `import/no-anonymous-default-export`.

### PHPUnit Failure/Error Baseline Breakdown (194 failures, 27 errors across 65 test classes)
Primary systemic causes verified from failure output:
1. **Mandatory Packaging Fields (`carton_count`, `carton_length`, `carton_width`, `carton_height`, `shipping_weight`)**: ~120 failures (`Expected 201/200, received 422`) in legacy product creation/update tests (`ProductInitialInventoryTest`, `AdminApiTest`, `MasterProductCreationWorkflowTest`, `MinimalProductVariantTest`, etc.) that omit now-required logistics fields before publishing.
2. **Legacy Multi-Warehouse Removal (`warehouses` dropped, unique constraints on `inventories`)**: `SQLSTATE[42703] column "warehouse_id" does not exist` (`AdminPosStandardOrderIntegrationTest::test_15`), `SQLSTATE[23505]` unique violations (`inventories_variant_unique`, `inventories_product_direct_unique` in `DashboardLowStockTest`, `InventoryCountAndBrandLogoConsistencyTest`, `ProductEditInventoryAdjustmentTest`, `MasterProductDraftWarehouseCatalogTest`).
3. **NOT NULL Schema Constraints Added Without Updating Test Fixtures**:
   - `orders.shipping_name` NOT NULL violation (`InventoryConcurrencyPostgresIntegrationTest`, `InventoryTwoConnectionPostgresConcurrencyTest` — **note**: `InventoryTwoConnectionPostgresConcurrencyTest` IS included in `verify-ci.yml:715`!).
   - `quotes.company_name` NOT NULL violation (`RfqAdminTrashManagementTest`).
4. **Shipping Method Enforcement (`DOOR TO DOOR`, `SEA CARGO`, `FOB` only)**: Older tests passing legacy/generic methods throw `InvalidArgumentException` (`FullStockPricingLogicCorrectionTest`, `OptionalBulkPricingTest`, `WholesaleTierPricingConsistencyTest`).
5. **Coupon Sales RBAC / Binding Changes (`403` responses)**: `CouponSalesReportTest` (15), `CouponSalesDynamicBindingAndSuperAdminOverviewTest` (12), `CouponSalesAuditTest` (7).
6. **Signature / API Contract Evolution**: `AntiBotAndSubmissionTest` (`generateFormToken()` now requires 2 args vs 1 passed), `LandingPageManagementTest` (`410` retired endpoint), `EmailVerificationTest` (6), `RfqGuestAndCustomImageTest` (`"/api/v1/rfq/attachments/1"` vs legacy `"/storage/rfq/..."`), `AdminPasswordAndCmsRenderingTest` (`Undefined array key "headline"`).

---

## 2. GitHub Actions CI/CD Baseline

- Recent workflow runs (`deploy-production.yml` and `verify-ci.yml`) on both `development` and `main` **failed** (`run #46600169029`):
  - **Frontend job** failed at `ESLint Code Quality Gate` (`7` committed ESLint errors).
  - **Backend job** failed at `OpenAPI 3.1 & Route Contract Certification` (`Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'js-yaml'` — `validate-backend` lacks Node dependency setup, and even if `js-yaml` existed, `verify-openapi-route-contract.mjs` would rubber-stamp `0 / 379` routes).
  - **E2E job** was skipped due to upstream failures.
- Repository variables: `ENABLE_PRODUCTION_DEPLOYMENT=false`, `ENABLE_PRODUCTION_MIGRATIONS=true`.
- Note: `verify-ci.yml` executes neither `npm audit`, `composer audit`, `./vendor/bin/phpunit` full suite, nor strict PostgreSQL column/constraint assertions.

---

## 3. Read-Only Live Production VPS (`srv2010990` / `200.97.169.230`) Telemetry

| Metric / Component | Observed State | Finding / Risk |
| --- | --- | --- |
| Active Release | `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261201_074015_0478e6e` (`0478e6e`, branch `main`) | Shared-release layout active |
| Host Disk & Memory | `48G` disk: `34G` (**70% used**), `15G` free; `3.8GiB` RAM (`996Mi` used, **`0B` swap**) | Zero swap with aggressive PHP-FPM child count (`pm.max_children = 35` @ `512M` max) |
| `/var/backups/ayaan/` Disk Bloat | **`13G` in `/var/backups/ayaan/media`** (`244M` repeated daily) | `/usr/local/bin/ayaan-backup.sh:253` invokes `ayaan-retention.sh "${BACKUP_ROOT}" "${KEEP_GENERATIONS}" 1` (**hardcoded `dry_run=1`** — zero pruning in production!) |
| **CRITICAL Stale Backup Path (Local + Offsite)** | Both `/usr/local/bin/ayaan-backup.sh:146` and `/usr/local/bin/ayaan-offsite-backup.sh:277` back up **`/var/www/ayaan/backend/storage/app/public`** (frozen `Nov 25`, `244M`) instead of **`/var/www/ayaan/shared/storage/app/public`** (`297M`) and **`/var/www/ayaan/shared/storage/app/private`** (`222M` RFQs, refund proofs, offer sheets) | **Production uploads & private documents written after `2026-11-25` and `shared/backend.env` (`2401B` vs stale `2378B`) are NOT backed up** either locally or to Backblaze B2! |
| Broken Offsite Mandatory Checklist Risk | `/usr/local/bin/ayaan-offsite-backup.sh:408-418` hard-requires legacy `/etc/nginx/sites-available/ayaan-{admin,api}.conf` and uses `cd /var/www/ayaan && git rev-parse HEAD` | Offsite backups depend on unreferenced Sep-29 nginx files and record `unknown` release SHA |
| Stale Verification Script | `/usr/local/bin/ayaan-independent-verify.sh` checks deprecated `php8.3-fpm`, snapshot `1f6bf318`, `1310` media files, and `53` tables | Cannot validate current live backups |
| Cron Scheduler Target | `ayaan` crontab: `* * * * * cd /var/www/ayaan/backend && php artisan schedule:run` | Targets frozen `Nov 25` directory instead of `/var/www/ayaan/current/backend` |
| Duplicate PHP-FPM Service | Both `php8.3-fpm` (idle) and `php8.4-fpm` (serving traffic) running | Wasted RAM (`php8.3-fpm` active & enabled) |
| Failed Queue Jobs | `failed_jobs` = `178` (`137` legacy 2MB OfferSheet errors, `21` `$piNumber` undefined errors, `12` SMTP errors, `8` `ModelNotFoundException` errors between Oct 20 and Nov 24) | 8 queued `ShouldQueue` classes still lack `$deleteWhenMissingModels = true`; Redis `retry_after=90` < job `$timeout=180` |
| Network / SSH / Nginx | UFW rules `[1] 22/tcp`, `[2] 80/tcp`, `[3] 443/tcp` `ALLOW Anywhere` above Cloudflare IP rules; `sshd` `permitrootlogin yes`, `passwordauthentication yes`, `x11forwarding yes`; Nginx `/storage/` adds `Cache-Control` causing parent security headers (`nosniff`, `SAMEORIGIN`, `HSTS`) to drop and serving SVG inline | Security posture exposure (live firewall/SSH changes remain gated on operator authorization) |
| Leftover Scratch Files in Prod Storage | `shared/storage/app/test_*.pdf`, `scratch_test_*.pdf` (`280K`–`1.6M`) | Leftover test artifacts on disk |

---

## 4. Deep Codebase Audit Highlights (Phase 0 Discovery)

1. **Security & Authorization (`SEC-01`..`SEC-14+`)**:
   - **Customer Self-Discount Exploit (`OrderController.php:714-716`) [CRITICAL]**: `POST /api/v1/orders` accepts client-supplied `discount_amount` when no coupon is applied (`$discountAmount = min($subtotal, round((float) $discountAmountReq, 2))`), letting authenticated buyers arbitrarily discount orders up to 100% of merchandise value.
   - **Arbitrary Storage Read via `QuoteItemAttachment.storage_path` (`RfqController.php:427-451, 1088-1118` & `RfqAttachmentController.php:103-148`) [HIGH]**: Customer-supplied URLs/paths in `reference_images` bypassing string checks can read arbitrary files from `storage/app/private` (`refund-proofs/`, other RFQs) and `storage/app/public`.
   - **Unsanitized SVG Uploads + Nginx `/storage/` Header Drop (`BrandController`, `ProductImagePipelineService`, `HomepageManagementController`, `SvgSanitizer`, `nginx-virtual-host.conf`) [HIGH]**: Multiple bypass paths allow malicious SVGs/active HTML on `public` disk while Nginx strips `nosniff` and omits sandbox CSP. Pair with `localStorage` bearer tokens (`SEC-10`).
   - **Payment Receipts Stored on Public Disk with Client Extensions (`ReceiptImageService.php:75-109, 169-207`) [HIGH]**: Sensitive bank/transfer receipts and raw client extensions are written to `public` disk instead of `local`/`private`.
   - **Unguarded Production Artisan Commands (`ProductionDatabaseCleanupCommand`, `RbacTestAssignCommand`, etc.) [HIGH]**: Six destructive/privilege-granting commands run in `production` without environment guards and contain hardcoded demo passwords.
   - **Coupon Race Condition (`OrderController.php:697-711`) [HIGH]**: `Coupon` lookup lacks `lockForUpdate()` during checkout (unlike `AdminPosSaleService`), allowing concurrent exhaustion bypasses.
   - **Guest Cart Predictable `X-Session-Id` & Email-Match Ownership Without Verification (`CartController.php:32`, `api-client.ts:207`, `RfqController`, `QuotationController`, `OrderController`) [MEDIUM–HIGH]**: Client-supplied `X-Session-Id` and unverified email matching against `buyer_email` enable unauthorized read/mutation on `user_id = null` records.
   - **Overbroad `User::$fillable`, Weak 6-char Password Floor (`AuthController.php:56`, `UpdateProfileRequest.php:30`), Query-String Sanctum `?token=` (`RfqAttachmentController.php:50`), Dompdf Image Path Resolution (`DocumentHelper::resolvePdfImageSource`), `sanitizeHeroHtml` SSR Quote Escape Bug (`sanitize-hero-html.ts:141`) [MEDIUM]**.
   - **Vulnerable Dependencies**: `24` npm advisories + `32` Composer advisories.
2. **Backend Performance, Queues & Architecture**:
   - N+1 / loop query bursts in `RfqResource`, `OrderItemResource`, `ProductResource`, `HomepageController`, `Admin/InventoryController` (write-sync on GET), `CommercialInvoiceService`, `Order` model, `WishlistController`, `ProductController`, and `CatalogCacheService` incomplete key invalidation.
   - Queue timeout mismatch (`retry_after=90` < `120`/`180`s jobs), `60s` timeout on `SendOrderConfirmedEmailJob` (renders PDF), and 8 `ShouldQueue` classes missing `$deleteWhenMissingModels = true`.
   - Dead/dormant stubs (`Warehouse`, `HomepageHotSaleCategory`, `HealthCheckController`, 15 unused TSX components).
