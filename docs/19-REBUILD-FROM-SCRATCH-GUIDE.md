> **Document:** `19-REBUILD-FROM-SCRATCH-GUIDE.md` | **Audience:** Both | **Scope:** `Clean-room Ubuntu 24.04 VPS provisioning, DB/storage bootstrap, sanitized config templates, reconstruction blueprint & E2E parity checklist` | **Verified against:** Local (`development@fc20df26` / `main@0478e6e2`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-04`

# Rebuild-From-Scratch Guide

> **Security Notice:** Every command and template below uses `<PLACEHOLDER>` markers. Never substitute committed `.env*.example` sample secrets in production (`[CONFIRMED]`). Fix the security and backup gaps flagged in [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md) and [17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md) during fresh provisioning rather than cloning live VPS misconfigurations (`[INFERRED]`).

---

## 1. Dependency-Ordered Host Provisioning (`Ubuntu 24.04 LTS`)

```mermaid
flowchart LR
    OS["1. Ubuntu 24.04 + Deploy User\n+ Hardened SSH & UFW"] --> Data["2. PostgreSQL 16\n+ Redis 7"]
    Data --> Runtimes["3. PHP 8.4-FPM\n+ Composer + Node 20 + PM2 + Supervisor"]
    Runtimes --> Layout["4. /var/www/ayaan/shared\n+ Sanitized .env* + Media"]
    Layout --> Deploy["5. deploy-production.sh\n+ Migrate + Seed RBAC"]
    Deploy --> Edge["6. Nginx 1.24 + Certbot\n+ Cron + Verified B2 Backups"]
    Edge --> Verify["7. Release Gate\n+ Parity Smoke Tests"]
```

### Stage 1 — OS, Hardened SSH & Cloudflare-Clean UFW

1. Create non-root operator user (`ayaan`) with SSH key login and targeted `sudo` rules for `systemctl reload php8.4-fpm`, `nginx -t && systemctl reload nginx`, and `supervisorctl`.
2. Harden `/etc/ssh/sshd_config`: `PermitRootLogin no`, `PasswordAuthentication no`, `X11Forwarding no` (`[INFERRED]` remediation of SEC-06).
3. Configure UFW **strictly** so `80/tcp` and `443/tcp` allow **only Cloudflare IPv4/IPv6 ranges** (never add `ALLOW Anywhere` rules above Cloudflare rules as exists on live `srv2010990`) `[CONFIRMED]`.

### Stage 2 — Data & Cache Services (`PostgreSQL 16` + `Redis 7`)

```bash
sudo apt update && sudo apt install -y postgresql postgresql-contrib redis-server nginx supervisor certbot python3-certbot-nginx restic git unzip curl
sudo systemctl enable --now postgresql redis-server

# Bind PostgreSQL & Redis to loopback only (127.0.0.1 / ::1)
sudo -u postgres psql -c "CREATE USER <PG_USER> WITH PASSWORD '<STRONG_PG_PASSWORD>';"
sudo -u postgres createdb -O <PG_USER> ayaan_production
```

*(Note: verify `/etc/redis/redis.conf` binds `127.0.0.1 ::1` and set `requirepass <STRONG_REDIS_PASSWORD>` if shared host access is possible.)*

### Stage 3 — Runtimes (`PHP 8.4`, `Composer 2.x`, `Node 20`, `PM2`)

Install only PHP `8.4` (`php8.4-fpm`, `php8.4-cli`, `php8.4-pgsql`, `php8.4-redis`, `php8.4-mbstring`, `php8.4-xml`, `php8.4-bcmath`, `php8.4-curl`, `php8.4-gd`, `php8.4-intl`, `php8.4-zip`), Composer `2.x`, Node `20.x LTS`, and global `pm2` (`[CONFIRMED]` package set). Set `/etc/php/8.4/fpm/php.ini` minimums matching production: `memory_limit = 512M`, `upload_max_filesize = 32M`, `post_max_size = 36M` `[CONFIRMED]`.

> [!IMPORTANT] **PHP 8.4 and Node 20 require external APT repositories on Ubuntu 24.04.** Ubuntu 24.04 ships PHP 8.3 and Node 12 by default. Run these before `apt install`:
> ```bash
> # PHP 8.4 (Ondřej Surý PPA)
> sudo add-apt-repository ppa:ondrej/php -y && sudo apt update
>
> # Node 20 LTS (NodeSource)
> curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
> sudo apt install -y nodejs
>
> # Verify
> php8.4 --version && node --version && npm --version
> ```

### Stage 4 — Shared Layout & Sanitized Environment Templates (`/var/www/ayaan/shared/`)

```bash
sudo mkdir -p /var/www/ayaan/{releases,shared/storage/app/{public,private},shared/storage/logs,shared/storage/framework/{cache,sessions,views}}
sudo chown -R ayaan:ayaan /var/www/ayaan
git clone https://github.com/ayaanclproject26-max/ayaan.git /var/www/ayaan
```

> [!IMPORTANT] **The repository is PRIVATE.** HTTPS clone requires a GitHub PAT with `repo` scope (`git clone https://<PAT>@github.com/...`). For server use, SSH deploy keys are recommended:
> ```bash
> ssh-keygen -t ed25519 -C "deploy@ayaan-vps" -f ~/.ssh/deploy_key -N ""
> cat ~/.ssh/deploy_key.pub  # Add as a Deploy Key in GitHub → repo Settings → Deploy keys (read-only)
> git clone git@github.com:ayaanclproject26-max/ayaan.git /var/www/ayaan
> ```

Create the three non-Git env files inside `/var/www/ayaan/shared/` (`chmod 640`, owned `ayaan:www-data`):

**`/var/www/ayaan/shared/.env.production` & symlink `/var/www/ayaan/shared/.env.local`:**
```ini
NEXT_PUBLIC_SITE_URL=https://ayaanclothing.com
NEXT_PUBLIC_CUSTOMER_APP_URL=https://ayaanclothing.com
NEXT_PUBLIC_ADMIN_APP_URL=https://ayaanclothing.com/efg27
NEXT_PUBLIC_API_URL=https://ayaanclothing.com/api/v1
NEXT_PUBLIC_FRONTEND_ONLY=false
NEXT_PUBLIC_META_PIXEL_ENABLED=false
NEXT_PUBLIC_META_PIXEL_ID=<META_PIXEL_ID>
NEXT_PUBLIC_WHATSAPP_DISPLAY="+880 1620-853502"
NEXT_PUBLIC_WHATSAPP_NUMBER=8801620853502
INTERNAL_API_URL=http://127.0.0.1:8000/api/v1
INTERNAL_API_SECRET=<GENERATE_NEW_64_HEX_SECRET>
```

**`/var/www/ayaan/shared/backend.env`:**
```ini
APP_NAME="AYAAN CLOTHING"
APP_ENV=production
APP_KEY=<RUN_PHP_ARTISAN_KEY_GENERATE_SHOW>
APP_DEBUG=false
APP_TIMEZONE=UTC
APP_URL=https://ayaanclothing.com
FRONTEND_URL=https://ayaanclothing.com
CUSTOMER_FRONTEND_URL=https://ayaanclothing.com
ADMIN_FRONTEND_URL=https://ayaanclothing.com/efg27
CORS_ALLOWED_ORIGINS=https://ayaanclothing.com,https://www.ayaanclothing.com
SANCTUM_STATEFUL_DOMAINS=ayaanclothing.com,www.ayaanclothing.com
TRUSTED_PROXIES=127.0.0.1,::1

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=ayaan_production
DB_USERNAME=<PG_USER>
DB_PASSWORD=<STRONG_PG_PASSWORD>

CACHE_STORE=redis
QUEUE_CONNECTION=redis
SESSION_DRIVER=database
SESSION_LIFETIME=120
REDIS_CLIENT=phpredis
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_DB=0
REDIS_CACHE_DB=1
REDIS_PASSWORD=<STRONG_REDIS_PASSWORD_OR_NULL>

FILESYSTEM_DISK=local
IMAGE_DRIVER=gd
INTERNAL_API_SECRET=<MUST_MATCH_SHARED_ENV_PRODUCTION_64_HEX>
STRIPE_WEBHOOK_SECRET=<WEBHOOK_SIGNING_SECRET>
GOOGLE_CLIENT_ID=<GOOGLE_OAUTH_CLIENT_ID>
GOOGLE_CLIENT_SECRET=<GOOGLE_OAUTH_CLIENT_SECRET>
GOOGLE_REDIRECT_URI=https://ayaanclothing.com/api/v1/auth/google/callback
MAXMIND_LICENSE_KEY=<MAXMIND_LICENSE_KEY>

MAIL_MAILER=smtp
MAIL_HOST=<SMTP_HOST>
MAIL_PORT=465
MAIL_SCHEME=smtps
MAIL_USERNAME=<SMTP_USER>
MAIL_PASSWORD=<SMTP_PASS>
MAIL_FROM_ADDRESS=no-reply@ayaanclothing.com
MAIL_FROM_NAME="AYAAN CLOTHING"
ORDER_EMAILS_ENABLED=true
ORDER_MAIL_FROM_ADDRESS=export@ayaanclothing.com
ORDER_MAIL_FROM_NAME="AYAAN CLOTHING Export Division"
ORDER_MAIL_QUEUE=default
ORDER_MAIL_MAX_ATTACHMENT_SIZE_MB=20
RFQ_NOTIFICATIONS_ENABLED=true
RFQ_ADMIN_EMAILS=<ADMIN_RFQ_INBOX_CSV>
```

### Stage 5 — Database Bootstrap, First Release & Daemons

1. Bootstrap database from either `psql -d ayaan_production -f contracts/schema.sql` *(then run `php artisan migrate --force` so `migrations` stays aligned)* or directly via `php artisan migrate --force`, then seed RBAC and promote initial Super Admin:
   ```bash
   cd /var/www/ayaan/backend && php artisan migrate --force
   php artisan db:seed --class=RbacPermissionCatalogSeeder --force
   php artisan rbac:promote-super-admin <SUPER_ADMIN_EMAIL>
   php artisan geoip:update   # Downloads GeoLite2-Country.mmdb into shared storage
   ```
2. Bootstrap single-pointer layout (`bash scripts/migrate-to-shared-release.sh --execute`) and trigger initial release (`bash scripts/deploy-production.sh --execute --branch main --commit <FULL_SHA>`).
3. Start PM2 processes cleanly from `/var/www/ayaan/current`:
   - `pm2 start npx --name ayaan-customer --cwd /var/www/ayaan/current -- next start -p 3000 -H 127.0.0.1`
   - `pm2 start node --name ayaan-admin --cwd /var/www/ayaan/current -- scripts/admin-proxy.js`
   - `pm2 save && pm2 startup systemd -u ayaan --hp /home/ayaan`
4. Configure Supervisor `/etc/supervisor/conf.d/ayaan-worker.conf` (`numprocs=1`, `user=ayaan`, `command=php /var/www/ayaan/current/backend/artisan queue:work redis --sleep=3 --tries=3 --max-time=3600 --queue=default`, `stopwaitsecs=3600`) -> `sudo supervisorctl reread && sudo supervisorctl update && sudo supervisorctl start ayaan-worker` `[CONFIRMED]`.

### Stage 6 — Nginx Reverse Proxy, Cron & Backups

1. Configure `/etc/nginx/conf.d/default_block_direct_ip.conf`, `/etc/nginx/conf.d/security-limits.conf`, and `/etc/nginx/sites-available/ayaan-customer.conf` per [15-INFRASTRUCTURE-AND-VPS.md](15-INFRASTRUCTURE-AND-VPS.md) (exempting both `/admin/set-password` and `/admin/setup-account` alongside `^~ /ayc` & `^~ /admin` `404`, and restoring Cloudflare `set_real_ip_from`). Issue TLS certs via `certbot --nginx -d ayaanclothing.com -d www.ayaanclothing.com`.
2. Add user `ayaan` crontab targeting `/var/www/ayaan/current/backend`:
   ```cron
   * * * * * cd /var/www/ayaan/current/backend && php artisan schedule:run >> /dev/null 2>&1
   ```
3. Configure local & Backblaze B2 `restic` timers backing up PostgreSQL dump, Redis RDB, `/var/www/ayaan/shared/storage/app/public`, `/var/www/ayaan/shared/storage/app/private`, and `/var/www/ayaan/shared/*.env*`, then run an isolated DB + media restore drill per [24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md) and [17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md).

   > [!IMPORTANT] **Restic B2 initialization on a fresh server:** Use S3-compatible Backblaze B2 syntax (`s3:https://s3.<region>.backblazeb2.com/<bucket>`) stored under `/etc/restic/` (`chmod 600`), never inside `/usr/local/bin/*.sh`:
   > ```bash
   > # Set B2 S3 credentials and repo URI from /etc/restic/ (never commit credentials)
   > export AWS_ACCESS_KEY_ID=<B2_KEY_ID>
   > export AWS_SECRET_ACCESS_KEY=<B2_APPLICATION_KEY>
   > export RESTIC_REPOSITORY=s3:https://s3.<REGION>.backblazeb2.com/<BUCKET_NAME>
   > export RESTIC_PASSWORD_FILE=/etc/restic/password
   >
   > # Initialize repo (once only — do NOT run on existing repo, it will fail safely)
   > restic init
   >
   > # Verify connectivity
   > restic snapshots
   > ```
   > Complete step-by-step clean-room B2 disaster recovery instructions and `/etc/restic/` templates live in [24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md).

---

## 2. Clean-Room Application Reconstruction Specification

To rebuild or re-implement AYC without reading historical code, re-implement strictly from the reconstructed module specifications:
- **Database & Schema (`65` tables, `814` columns, `90` FKs, `249` indexes, `130` migrations):** [06-DATA-AND-SCHEMA.md](06-DATA-AND-SCHEMA.md) + [`contracts/schema.sql`](../contracts/schema.sql) (`[CONFIRMED]`).
- **REST API Surface (`379` Artisan / `374` API routes = `385` expanded ops, OpenAPI `3.1`, `14` FormRequests, `221` write specs, `17` Resources):** [07-API-AND-INTEGRATIONS.md](07-API-AND-INTEGRATIONS.md), [21-API-CONTRACTS-AND-SCHEMAS.md](21-API-CONTRACTS-AND-SCHEMAS.md) + [`contracts/openapi.yaml`](../contracts/openapi.yaml) (`[CONFIRMED]`).
- **Auth, Sanctum Isolation, Google OAuth, `158` RBAC Permissions / `15` Roles, Geo-Gate:** [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md) + [22-RBAC-ROLE-PERMISSION-MATRIX.md](22-RBAC-ROLE-PERMISSION-MATRIX.md) (`[CONFIRMED]`).
- **Pricing Tiers, Single-Pool Stock, Sorting Rules A–D, Three-Mode Per-Piece Shipping (`door_to_door`, `sea_cargo`, `fob`), Packaging Validation, Order Lifecycle, POS Custom Quantities, Offer Sheet/PI/CI PDFs, 8-Section CMS:** [05-FEATURES-AND-BUSINESS-LOGIC.md](05-FEATURES-AND-BUSINESS-LOGIC.md) + §2.1 below (`[CONFIRMED]`).
- **UI/UX Design System, Breakpoints, iOS Safari/`WKWebView` Gallery Lightbox & `/efg27` Table Rules:** [23-UI-UX-DESIGN-SYSTEM.md](23-UI-UX-DESIGN-SYSTEM.md) (`[CONFIRMED]`).
- **Frontend App Router (`79` `page.tsx`, `106` files in `src/app/`, `369` components) & Backend Service Layers (`53` controller files, `46` service PHP files, `49` models, `26` Artisan commands):** [10-FRONTEND-ARCHITECTURE.md](10-FRONTEND-ARCHITECTURE.md), [11-BACKEND-ARCHITECTURE.md](11-BACKEND-ARCHITECTURE.md) (`[CONFIRMED]`).

### 2.1 Authoritative Core Business Rule Specifications (Pseudocode) — `[CONFIRMED]`

#### Rule 1 — Three-Tier Pricing, Full-Stock Eligibility & Quantity Validation (`Product.php`, `OrderCalculationService.php`)
```text
FUNCTION isFullStockEligible(product):
  IF product.full_stock_price IS NULL OR product.full_stock_price <= 0: RETURN false
  avail = totalAvailableStock(product); moq = max(1, product.moq)
  hasBulk = product.bulk_pricing_enabled AND product.bulk_threshold > 0
  IF hasBulk AND avail < product.bulk_threshold: RETURN false
  IF NOT hasBulk AND avail < moq: RETURN false
  IF product.packageAllocations is non-empty:
    RETURN getCompletePackageStock(product) > 0 OR avail > 0
  RETURN avail > 0

FUNCTION getUnitPriceForQuantity(product, qty, pricingMode):
  eligibleFullQty = (avail < moq) ? 0 : (hasAllocations ? completePackageStock : avail)
  isFullQty = qty > 0 AND qty IN {eligibleFullQty, avail, completePackageStock} \ {0}
  IF isFullStockEligible(product) AND (pricingMode == 'full_stock' OR isFullQty) AND isFullQty:
    RETURN resolveFullStockPrice(product, avail)  # min(full_stock_price, applicableNormalPrice) when avail > bulk_threshold; else normalMoqPrice
  IF hasBulk AND qty >= bulk_threshold AND bulk_price > 0:
    RETURN bulk_price
  IF tier = first(pricingTiers WHERE min_quantity <= qty <= max_quantity):
    RETURN tier.unit_price
  RETURN effectiveCustomerPrice(product) ?? product.wholesale_price

FUNCTION validateLineQuantity(product, qty, pricingMode, totalStock, hasAllocations, policy):
  IF pricingMode == 'full_stock': ASSERT qty <= totalStock; RETURN
  IF product.moq > 1: ASSERT qty >= product.moq
  IF policy == 'storefront_wholesale' OR hasAllocations:
    step = hasAllocations ? max(1, getPackageUnits(product)) : product.moq
    IF step > 1: ASSERT (qty % step == 0)   # POS piece SKUs allow any int in [MOQ..totalStock]
```

#### Rule 2 — Order State Machine Transitions & Guardrails (`Admin\OrderController::updateStatus`)
```text
VALID_TRANSITIONS = {
  pending:    [confirmed, processing, shipped, cancelled, refunded],
  processing: [confirmed, shipped, cancelled, refunded],
  confirmed:  [processing, shipped, cancelled, refunded],
  shipped:    [delivered, refunded],         # direct 'shipped' -> 'cancelled' returns 422!
  delivered:  [returned, refunded, cancelled],
  cancelled:  [pending],                     # reopen only when guardrails pass
  returned:   [refunded],
  refunded:   []
}
GUARDS(oldStatus -> newStatus):
  1. Permission map: confirmed=>'order.confirm', cancelled=>'order.cancel',
     processing=>'order.mark_processing', shipped=>'order.mark_shipped', delivered=>'order.mark_delivered'
  2. Payment gate: newStatus IN {processing, confirmed, shipped} requires payment_status=='paid' OR payment_method IN {net_30, net_60, terms}
  3. Shipped/Delivered prereq: cannot jump directly from {pending, placed, order_placed} -> {shipped, delivered};
     newStatus == 'delivered' (non-POS) requires isOnShipment AND items.count > 0 AND unshippedItems.count == 0
  4. Delivered Return/Cancel: newStatus == 'returned' requires reason != '' AND confirm_physical_receipt == true;
     delivered -> cancelled additionally requires admin.isSuperAdmin() == true
  5. Reopen (cancelled -> pending): blocked (422) if payment_status=='refunded', any completed/manual_recorded refund exists,
     delivered/returned flag set, inventory_partially_restored == true, OR unreconciled shipped goods remain
```

#### Rule 3 — ACID Inventory Deduction & Partial/Quarantine Restoration (`Order.php:897-1545`)
```text
FUNCTION decrementInventory(order):
  IF order.payment_details['inventory_decremented']: RETURN false
  Pass 1 (Validation under DB lockForUpdate):
    For each item (skip is_preorder or qty<=0): lock packageBreakdown variants OR variant OR product stock; THROW if stock < qty
  Pass 2 (Mutation):
    Decrement variant/inventory stock & write AdminInventoryAdjustment rows;
    Set payment_details['inventory_decremented'] = true
    DB::afterCommit -> CatalogCacheService::invalidateProduct(...)

FUNCTION restoreInventory(order, adminId, reason, isDeliveredReturn=false, disposition='restock_sellable'):
  IF status IN {delivered, shipped} AND NOT isDeliveredReturn: RETURN false
  IF NOT payment_details['inventory_decremented'] OR payment_details['inventory_restored']: RETURN false
  alreadyIds = payment_details['restored_item_ids'] ?? []
  For each item (skip qty<=0 OR id IN alreadyIds OR is_preorder):
    IF NOT isDeliveredReturn AND item.fulfillment_status IN {shipped, delivered}:
      skippedShippedCount++; CONTINUE
    If disposition == 'restock_sellable': increment stock & write +qty AdminInventoryAdjustment
    Else ('quarantine_damaged' | 'inspection_pending'): keep sellable stock unchanged, record 0-delta adjustment + quarantine_ledger entry
  If skippedShippedCount > 0 AND NOT isDeliveredReturn:
    Set inventory_partially_restored=true; DO NOT set inventory_restored=true; KEEP inventory_decremented=true
  Else:
    Set inventory_restored=true, inventory_decremented=false, restored_item_ids=... (clear partial flag on certified return)
```

#### Rule 4 — 7-Day PI Validity & Dual-Ledger Commercial Invoice (`ProformaInvoiceService`, `CommercialInvoiceService`)
```text
PI_VALIDITY_DAYS = ProformaInvoiceService::getValidityDays()  # Strictly 7 calendar days; DB settings cannot override
PI.validUntil    = (order.created_at ?? now).addDays(7).format('Y-m-d')

FUNCTION resolvePaymentAccounting(order, ciTotal, collectibleTarget, shippingFee):
  verifiedLedgerSum = sum(unique-by-txnId payments WHERE status IN {confirmed, succeeded, paid, settled} AND amount > 0)
  actualVerifiedPaid = hasPaymentLedger ? verifiedLedgerSum
                       : fallback(paid payment_details -> order.paid_amount -> 'paid' full target -> 0.00)
  customerBalanceDue = max(0.00, round(collectibleTarget - actualVerifiedPaid, 2))   # Excludes shipping fee
  ciAmountPaid       = min(ciTotal, round(actualVerifiedPaid + shippingSettled, 2))  # Shipping treated settled on export CI
  ciBalanceDue       = max(0.00, round(ciTotal - ciAmountPaid, 2))
  isCiSettled        = (ciBalanceDue <= 0.0001) AND (collectibleTarget <= 0 OR actualVerifiedPaid >= collectibleTarget - 0.0001)
  CI Status          = isCiSettled ? 'PAID' : (actualVerifiedPaid > 0 ? 'PARTIAL' : 'PAYMENT PENDING')
```

---

## 3. End-to-End Verification Checklist & Requirement Traceability

Run cleanly after initial deploy (`[CONFIRMED]` gates):
1. **Release Gate:** `VERIFY_PM2_CWD=true DEPLOY_CURRENT_PATH=/var/www/ayaan/current node scripts/verify-deployment-release-gate.mjs` (all 7 routes, assets, `/api/v1/health`, PM2, Supervisor PIDs return OK).
2. **Geo-Gate Parity:** Request storefront `/` from Bangladesh IP -> expect `403` when `bangladesh_storefront_block_enabled=true`; login on `/efg27` -> receive `ayc_admin_preview` cookie -> storefront `/` succeeds with preview banner; test missing secret/backend down -> expect fail-closed `503`.
3. **Catalog & POS Parity:** Publish unpinned item -> lands at `pinnedCount + 1`; POS add piece SKU `>= MOQ` (non-multiple of MOQ) -> succeeds and deducts single-pool stock inside DB transaction; storefront enforces MOQ multiples.
4. **Commercial Export Parity:** Compare SHA-256 of `/api/v1/orders/{id}/documents/PROFORMA_INVOICE/pdf` against email attachment; confirm 7-day expiry; confirm unapproved checkout order hides `COMMERCIAL_INVOICE` (`403`) until payment verification; verify Dual-Ledger CI totals with shipping fee settled.

| Business Requirement | Authoritative Spec Doc | Primary Code Module(s) | Primary Verification Test(s) |
| :--- | :--- | :--- | :--- |
| **Pinned & Serial Sorting (Rules A–D)** | [05](05-FEATURES-AND-BUSINESS-LOGIC.md) | `ProductCatalogOrderingService`, `ProductController` | `product-serial-number-and-position-sorting.test.ts`, `ProductPositionSortingTest.php` |
| **Three-Tier Pricing & Full-Stock Eligibility** | [05](05-FEATURES-AND-BUSINESS-LOGIC.md) | `Product`, `product-pricing.ts` | `lowest-customer-unit-price.test.ts`, `product-pricing-engine-and-tier-consistency.test.ts` |
| **POS Custom Whole Quantities** | [05](05-FEATURES-AND-BUSINESS-LOGIC.md) | `AdminPosSaleService`, `OrderCalculationService`, `pos-quantity.ts` | `pos-custom-quantity-add-to-cart.test.ts`, `AdminPosCustomQuantityWorkflowTest.php` |
| **Zero Checkout Reservation + Concurrency Lock** | [06](06-DATA-AND-SCHEMA.md), [18](18-DECISIONS-LIMITATIONS-AND-DRIFT.md) | `Admin/OrderController`, `Order` (`lockForUpdate`) | `OrderInventoryLifecycleAndRestorationTest.php`, `inventory-concurrency-and-payment-safety.test.ts` |
| **7-Day PI, 2MB/5MB Offer Sheet & Dual-Ledger CI** | [05](05-FEATURES-AND-BUSINESS-LOGIC.md) | `ProformaInvoiceService`, `ProductOfferSheetService`, `CommercialInvoiceService` | `ProformaInvoiceConsistencyTest.php`, `CommercialInvoiceConsistencyTest.php` |
| **158-Permission RBAC & Impersonation** | [08](08-AUTHENTICATION-AND-AUTHORIZATION.md) | `AdminAuthorizationService`, `AdminImpersonationService` | `RoleAuthorizationTest.php`, `rbac-authorization-dashboard-and-security.test.ts` |
| **Fail-Closed BD Geo-Gate & Preview Grant** | [08](08-AUTHENTICATION-AND-AUTHORIZATION.md) | `src/proxy.ts`, `InternalStorefrontAccessController`, `AdminStorefrontPreviewGrantService` | `admin-storefront-preview-real-e2e.test.ts` (42 scenarios), `AdminStorefrontPreviewGrantTest.php` |
| **Single-Pointer Atomic Deploy & Rollback** | [16](16-DEPLOYMENT-AND-CICD.md) | `scripts/deploy-production.sh`, `verify-deployment-release-gate.mjs` | `tests/deploy-production-script.test.mjs` (`77` tests), `tests/release-gate-client-ip.test.mjs` |
| **Per-Piece & Sea Cargo Shipping** | [05](05-FEATURES-AND-BUSINESS-LOGIC.md), [21](21-API-CONTRACTS-AND-SCHEMAS.md) | `ProductShippingPricingService`, `ShippingController`, `ProductShippingCountryRate` | `ShippingController` & `ProductShippingPricing` PHPUnit suites |
| **UI/UX Tokens & iOS Lightbox Parity** | [23](23-UI-UX-DESIGN-SYSTEM.md), [10](10-FRONTEND-ARCHITECTURE.md) | `globals.css`, `ProductDetailView`, `CheckoutModal` | `tests/admin-efg27-route-migration.test.ts` |
| **Backblaze B2 Offsite Backup & DR** | [24](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md), [17](17-OPERATIONS-AND-TROUBLESHOOTING.md) | `/usr/local/bin/ayaan-*.sh`, `/etc/restic/`, `scripts/backup/*` | `scripts/backup/verify-isolated-db-restore.sh`, `test-retention-policy.sh` |

---

## Unverified items and open questions

1. **[UNVERIFIED: Cold rebuild execution from blank Ubuntu 24.04 VM]:** All runtime configs, schemas, and scripts were verified individually against `development@fc20df26`, `main@0478e6e2`, and live `srv2010990`, but an end-to-end clean-room spin-up onto a fresh disposable VM was not performed during this audit.
2. **[UNVERIFIED: `contracts/schema.sql` + subsequent incremental migration order]:** Executing [`contracts/schema.sql`](../contracts/schema.sql) directly requires reconciling Laravel's `migrations` tracking table before future `php artisan migrate` calls; for greenfield builds, running `php artisan migrate --force` from an empty `ayaan_production` database guarantees clean `migrations` state (`[INFERRED]`).
