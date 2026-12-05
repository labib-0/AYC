> **Document:** `20-AI-AGENT-CONTEXT.md` | **Audience:** AI Agent | **Scope:** `60-second mental model, reading order, invariants, change-impact matrix, codebase landmines & post-edit checks` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# AI Agent Context & Operational Brief

> **Governance Priority:** Obey [`AGENTS.md`](../AGENTS.md) directives (`Next.js 16` breaking-change notice under `node_modules/next/dist/docs/`, no Admin Page Builder feature expansion, no secrets in docs), while accounting for live code contradictions recorded in [18-DECISIONS-LIMITATIONS-AND-DRIFT.md](18-DECISIONS-LIMITATIONS-AND-DRIFT.md). Keep **`docs/` strictly flat (zero subdirectories)** (`[CONFIRMED]`).

---

## 1. 60-Second Mental Model

- **Architecture:** **Next.js 16.5.0** (App Router, React 19, Tailwind v4) frontend (`src/`) talking over `/api/v1` and `/efg27/api/v1` to **Laravel 13.x (`v13.45.0`)** (PHP `8.4`, `backend/`), persisted in **PostgreSQL 16** (`65` total / `64` app + `migrations` tables) and **Redis 7** (`DB 0` queues, `DB 1` cache) `[CONFIRMED]`.
- **Dual Routing Surface:** Storefront serves `/`; Admin Portal serves `/efg27/*` via [`scripts/admin-proxy.js`](../scripts/admin-proxy.js) (`127.0.0.1:3001 -> :3000`, injecting `X-Admin-App: true`, `X-Is-Admin-Host: 1`). Legacy `/ayc*` and `/admin*` return `404` while both `/admin/set-password` and `/admin/setup-account` pass Nginx to Next.js internal rewrite -> `/efg27/setup-account` (`skipProxyUrlNormalize: true` + `createInternalRewriteUrl`) `[CONFIRMED]`.
- **Single-Pointer Production Release:** On `200.97.169.230` (`srv2010990`), `/var/www/ayaan/current -> releases/release_20261201_074015_0478e6e` serves frontend and backend from the same commit SHA, with persistent media & env files symlinked to `/var/www/ayaan/shared/` `[CONFIRMED]`.

---

## 2. Recommended Documentation Reading Order (Before Editing)

1. **System & Ownership:** Read [`AGENTS.md`](../AGENTS.md), [README.md](README.md), and [01-PROJECT-OVERVIEW.md](01-PROJECT-OVERVIEW.md).
2. **Task-Targeted Specs:**
   - Architecture & queues -> [03-SYSTEM-ARCHITECTURE.md](03-SYSTEM-ARCHITECTURE.md), [04-CODEBASE-MAP.md](04-CODEBASE-MAP.md)
   - DB schema edits -> [06-DATA-AND-SCHEMA.md](06-DATA-AND-SCHEMA.md) + [`contracts/schema.sql`](../contracts/schema.sql) (do not edit `contracts/schema.sql` unless updating migrations + CI parity)
   - API endpoints -> [07-API-AND-INTEGRATIONS.md](07-API-AND-INTEGRATIONS.md) + [21-API-CONTRACTS-AND-SCHEMAS.md](21-API-CONTRACTS-AND-SCHEMAS.md) + [`contracts/openapi.yaml`](../contracts/openapi.yaml)
   - Auth, RBAC, Geo-Gate -> [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md) + [22-RBAC-ROLE-PERMISSION-MATRIX.md](22-RBAC-ROLE-PERMISSION-MATRIX.md) (archived snapshot: [`archive/legacy-docs/RBAC_PERMISSION_MATRIX.md`](../archive/legacy-docs/RBAC_PERMISSION_MATRIX.md))
   - Pricing, Sorting, Shipping, POS, Orders, PDFs -> [05-FEATURES-AND-BUSINESS-LOGIC.md](05-FEATURES-AND-BUSINESS-LOGIC.md) + [18-DECISIONS-LIMITATIONS-AND-DRIFT.md §2.1](18-DECISIONS-LIMITATIONS-AND-DRIFT.md#21-client-business-decisions--options-register-decisions-16-absorbed-from-archived-aycunresolvedbusinessdecisionsmd--confirmed)
   - UI/UX, Design System, Mobile Lightbox & Admin Tables -> [23-UI-UX-DESIGN-SYSTEM.md](23-UI-UX-DESIGN-SYSTEM.md)
   - Backups, Restic B2 & Disaster Recovery -> [24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)
   - Deployment / Config / Security / Tests -> [12-CONFIGURATION-AND-ENVIRONMENT.md](12-CONFIGURATION-AND-ENVIRONMENT.md), [16-DEPLOYMENT-AND-CICD.md](16-DEPLOYMENT-AND-CICD.md), [14-TESTING-AND-QUALITY.md](14-TESTING-AND-QUALITY.md), [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md), [18-DECISIONS-LIMITATIONS-AND-DRIFT.md](18-DECISIONS-LIMITATIONS-AND-DRIFT.md).

---

## 3. Authoritative Code Entry Points — `[CONFIRMED]`

| Area | Primary Files to Inspect |
| :--- | :--- |
| **Next.js Proxy / Geo-Gate / Admin Redirects** | `src/proxy.ts`, `next.config.ts`, `scripts/admin-proxy.js`, `src/services/api-client.ts` |
| **Auth, Sessions & UI RBAC** | `src/lib/AuthContext.tsx`, `src/lib/AdminAuthContext.tsx`, `src/lib/permissions.ts`, `src/app/efg27/AdminLayoutClient.tsx`, `src/components/admin/layout/AdminSidebar.tsx`, `backend/app/Http/Controllers/Api/V1/{Auth,GoogleAuth,EmailVerification}Controller.php`, `backend/app/Services/Rbac/AdminAuthorizationService.php`, `backend/app/Services/Auth/AdminImpersonationService.php`, `backend/app/Models/Permission.php`, `backend/database/seeders/RbacPermissionCatalogSeeder.php` |
| **Catalog, Sorting, Shipping & Packaging** | `backend/app/Models/{Product,ProductShippingCountryRate}.php`, `backend/app/Http/Controllers/Api/V1/ProductController.php`, `backend/app/Services/Catalog/{ProductCatalogOrdering,ProductPackagingValidation}Service.php`, `backend/app/Services/Shipping/ProductShippingPricingService.php`, `backend/app/Support/MediaUrlNormalizer.php`, `src/lib/product-pricing.ts`, `src/components/admin/products/form/{ProductForm,ProductPricingSection,ProductShippingPricingSection}.tsx` |
| **Orders, POS & Single-Pool Inventory** | `backend/app/Services/Order/OrderCalculationService.php`, `backend/app/Services/Order/AdminPosSaleService.php`, `backend/app/Http/Controllers/Api/V1/OrderController.php`, `backend/app/Http/Controllers/Api/V1/Admin/{Order,Pos,Inventory}Controller.php`, `src/lib/pos-quantity.ts`, `src/app/efg27/pos/page.tsx` |
| **Commercial PDFs & Tax** | `backend/app/Services/Documents/{ProductOfferSheet,OfferSheet,ProformaInvoice,CommercialInvoice,CommercialPdfArtifact,Invoice,PdfMerger,DocumentPdf,DocumentHelper}Service.php`, `backend/app/Services/Tax/TaxCalculationService.php`, `src/lib/offer-sheet.ts` |
| **Deploy & CI Contracts** | `scripts/deploy-production.sh`, `scripts/verify-deployment-release-gate.mjs`, `scripts/verify-openapi-route-contract.mjs`, `.github/workflows/{verify-ci,deploy-production}.yml` |

---

## 4. Non-Negotiable Platform Invariants — `[CONFIRMED]`

1. **Sorting Rules A–D:** Pinned items (`is_pinned` / `is_featured`) hold `1..P` (`pinned_order ASC`); unpinned hold `(P+1)..N` (`sort_order ASC, id ASC`). New unpinned published SKUs insert at `P+1`; storefront Featured matches `authoritativeCatalogOrder()` (`[05]`).
2. **Three-Tier Pricing Safety:** Buyer unit price checks `Standard`, enabled `Bulk` (`bulk_threshold > moq`), and eligible `Full Stock`, **never** falling back to internal `cost_price`. Storefront requires exact MOQ/package multiples; POS (`QUANTITY_POLICY_ADMIN_POS_CUSTOM`) accepts any integer `>= MOQ` up to available stock on piece SKUs `[CONFIRMED]`.
3. **Zero Stock Reservation at Checkout:** Pending checkout orders do **not** decrement stock (`reserved_quantity` dropped); stock deducts strictly on verified payment approval or POS sale inside `DB::transaction` with `lockForUpdate()` `[CONFIRMED]`.
4. **7-Day PI & Dual-Ledger CI:** `ProformaInvoiceService::DEFAULT_VALIDITY_DAYS = 7` is non-overridable. Customer collectible balance excludes shipping fees; Commercial Invoice treats admin-confirmed `shipping_fee` as settled. `TaxCalculationService` taxes `Subtotal - Discount` only `[CONFIRMED]`.
5. **SHA-256 Byte Parity:** Browser document downloads and queued order email attachments serve identical cached PDFs via `CommercialPdfArtifactService` and `ProductOfferSheetService` `[CONFIRMED]`.
6. **Domain Isolation:** `customer` vs `admin` tokens live in separate `localStorage` keys (`ayaan_auth_token` vs `ayaan_admin_token`), Google OAuth strictly rejects admins, and Super Admin impersonation clears `is_super_admin` (`AuthController::me`) `[CONFIRMED]`.
7. **Deployment Safety:** Never edit inside `/var/www/ayaan/current/` or `releases/`; never use `migrate:rollback` in deploy automation (`[16]`).

---

### Product Invariants Added on `2026-12-06`

- A product offer sheet is exactly one A4 page, using at most the first eight product images. Specifications/pricing share that page; actual PDF page-count checks and a layout fingerprint protect cached and browser outputs.
- Manual Product IDs are reusable in drafts. Only publication or saving a published product checks the ID against other published products; database uniqueness must use the published-only partial index.
- `scheduled_deletion_date` is an inclusive **Asia/Dhaka** date. Public visibility and purchase checks enforce its next-midnight cutoff without waiting for cron. `products:expire` runs each minute; ordinary deletion retains a product in Trash for 60 days and `products:purge-trash` runs daily at 02:10 Bangladesh time. Restore clears the schedule, and permanent cleanup preserves historical audit snapshots.

## 5. Change-Impact Matrix — `[CONFIRMED]`

| If You Change... | You MUST Also Update / Verify... |
| :--- | :--- |
| **Database migrations / columns** | Keep forward-only for prod; update [`contracts/schema.sql`](../contracts/schema.sql) if schema contract changes (`verify-ci.yml` runs `scripts/reconcile-postgresql-catalogs.py` comparing `contracts/schema.sql` vs `migrate:fresh`)! Update Factories & seeders (`[14]`). |
| **Laravel API routes (`backend/routes/api.php`)** | Sync [`contracts/openapi.yaml`](../contracts/openapi.yaml) + [21-API-CONTRACTS-AND-SCHEMAS.md](21-API-CONTRACTS-AND-SCHEMAS.md), verify with `node scripts/verify-openapi-route-contract.mjs`, and update `src/services/*.ts`. Check Nginx location limits in `ayaan-customer.conf` if adding `/upload` or heavy routes (`[15]`). |
| **RBAC permissions (`Permission::catalog()` or roles)** | Sync `src/lib/permissions.ts`, `RbacPermissionCatalogSeeder.php`, `backend/database/seeders/data/rbac-feature-inventory.json`, [22-RBAC-ROLE-PERMISSION-MATRIX.md](22-RBAC-ROLE-PERMISSION-MATRIX.md) (keep [`archive/legacy-docs/RBAC_PERMISSION_MATRIX.md`](../archive/legacy-docs/RBAC_PERMISSION_MATRIX.md) untouched as historical snapshot), `AdminSidebar.tsx`, and `tests/rbac-pending-admin-and-matrix.test.ts` (`[08]`). |
| **Pricing / MOQ / Stock validation rules** | Keep exact parity across `Product.php`, `OrderCalculationService.php`, `src/lib/product-pricing.ts`, `src/lib/pos-quantity.ts`, `ProductOfferSheetService.php`, and `ProductController.php` SQL lowest-price expression (`[05]`). |
| **Env vars or `next.config.ts` rewrites** | Update `.env.example` / `.env.local.example` / `backend/.env.example`, verify `scripts/check-local.js` & `scripts/start-fullstack.js`, and coordinate `/var/www/ayaan/shared/` + full Next.js rebuild before expecting `NEXT_PUBLIC_*` changes on VPS (`[12]`). |
| **UI/UX, Lightbox, Tables & Design Tokens** | Consult [23-UI-UX-DESIGN-SYSTEM.md](23-UI-UX-DESIGN-SYSTEM.md); keep `100dvh` portal gallery (`±4` mounts, `>=44px` swipe recovery), `4:5`/`3:4` aspect ratios, and admin `AdminPagination` contracts intact. |
| **Backups & VPS Operations** | Update [24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md) & [17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md); never commit `/etc/restic/` credentials or keys. |

---

## 6. Fragile Files, Operational Landmines & Notes (`remediation/full-platform-hardening-20261204`) — `[CONFIRMED]`

- **Post-remediation local verification baseline:** On branch `remediation/full-platform-hardening-20261204`, `tsc --noEmit` (`0`), `eslint` (`0` errors), `npm run build` (`ignoreBuildErrors: false`), `npm audit --omit=dev` (`0`), `composer audit` (`0`), `80/80` Node deploy/gate tests, `21/21` CI TSX suites, `42/42` Chrome E2E, `100%` OpenAPI (`386/386`) + PG 16 schema parity (`64/64` active tables), and `2,134/2,135` PG 16 PHPUnit (`1` cross-directory path skip) pass cleanly. **Previously resolved landmines** (`order.update` slug -> `order.update_status`, `HomepageManagementController`/`BrandController`/`ProductImagePipelineService` SVG sanitization, `offer-sheet.ts:96` `7 calendar days`, `ignoreBuildErrors: false`, `dangerouslyAllowLocalIP` removal, GeoIP private-IP short-circuit) are no longer open locally, while `srv2010990` live rollout & `STRIPE_WEBHOOK_SECRET` remain `[REQUIRES_OPERATOR_AUTH]` `[CONFIRMED]`.
- **Remaining workflow / CLI gotchas:**
  - `PaymentWebhookController.php`: fail-closed (`503` when unset, `403` on invalid/expired HMAC or Stripe `t=,v1=` sig, currency/amount/replay checked); `STRIPE_WEBHOOK_SECRET` remains unset in live `srv2010990` `shared/backend.env` (`503` fail-closed until configured).
  - `NativeBotProtectionService.php`: `generateFormToken(string $action, Request $request)` always requires `2` arguments.
  - **Never run two `phpunit` processes concurrently** against PostgreSQL `ayaan_testing` (shared `RefreshDatabase` causes DDL lock/schema contention).
  - **Local PHP CLI env precedence:** Mac/Linux PHP CLI often omits `E` in `variables_order=GPCS`, letting `backend/.env` win over exported vars unless invoked with `php -d variables_order=EGPCS` (and `php artisan serve --no-reload` for daemon processes).
  - `scripts/verify-openapi-route-contract.mjs`: regex fallback parser misses fluent chains if `/tmp/laravel-routes.json` is absent; always generate `cd backend && php artisan route:list --json > /tmp/laravel-routes.json && cd .. && node scripts/verify-openapi-route-contract.mjs` before trusting static diff output.
  - `scripts/reconcile-and-update-docs.py`: hardcoded legacy map targets removed `docs/01_*`–`35_*` snake_case filenames and stale JSON catalogs (`env-catalog.json`, `permissions-catalog.json`, `routes-inventory.json`); do not invoke against flat `docs/`.

---

## 7. Mandatory Post-Change Verification Commands — `[CONFIRMED]`

Before concluding any non-trivial change, run and report actual pass/fail output:
```bash
npx tsc --noEmit
npx eslint <modified-files>                                  # plus full npm run lint
npx tsx tests/product-serial-number-and-position-sorting.test.ts
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts
npx tsx tests/storefront-featured-products-ordering-cases.test.ts
npx tsx tests/admin-drag-drop-reorder.test.ts
npx tsx tests/rbac-pending-admin-and-matrix.test.ts
npx tsx tests/admin-efg27-route-migration.test.ts
node --test tests/deploy-production-script.test.mjs          # 77 tests
node scripts/verify-openapi-route-contract.mjs               # OpenAPI contract
npm run build                                                # Production Next.js compile
cd backend && ./vendor/bin/phpunit <relevant-test-paths>     # Plus track vs baseline failures
```

---

## Unverified items and open questions

1. **[UNVERIFIED: Exact PHPUnit subset intended as pre-merge blocker until the `115` failing/errored baseline specs are fixed]:** `.github/workflows/{verify-ci,deploy-production}.yml` execute ~20 curated test batches rather than `./vendor/bin/phpunit` globally; confirm whether full PHPUnit remediation is prioritized before enabling `ENABLE_PRODUCTION_DEPLOYMENT=true` (`[INFERRED]`).
2. **[UNVERIFIED: Local Redis requirement for testing cache/lock paths locally]:** Local `phpunit.xml` mocks `CACHE_STORE=array` and `QUEUE_CONNECTION=sync`; changes touching Redis locks or Supervisor `queue:restart` should additionally be tested against local/CI Redis `7` (`[INFERRED]`).
