# Owner Business Decisions & Operator-Gated Live Actions Required

This register separates items that are **strictly blocked on explicit operator authorization (`[REQUIRES_OPERATOR_AUTH]`)** (live VPS `srv2010990` / `200.97.169.230` runtime mutations, production secrets, firewall/SSH edits, GitHub Actions release toggles) from **business/product policy choices** awaiting the platform owner.  
All corresponding repository code, migration files, hardened IaC templates (`scripts/ops/*`, `backend/security/nginx-virtual-host.conf`), `scripts/backup/*` v2 scripts, and CI/CD workflows are already completed and verified locally on branch `remediation/full-platform-hardening-20261204`.

---

## Part A — Live Production VPS (`srv2010990` / `200.97.169.230`) & GitHub Operations (`[REQUIRES_OPERATOR_AUTH]`)

Execute in order after merging/pushing approved changes to `main` and obtaining explicit operator authorization:

### A.1 Secret Configuration & Rotation (`/var/www/ayaan/shared/`)
1. **Configure Stripe / Payment Webhook Secret (`SEC-01`):**
   - Generate or copy the live Stripe Webhook signing secret (`whsec_...`) into `/var/www/ayaan/shared/backend.env` (`STRIPE_WEBHOOK_SECRET` and/or `PAYMENT_WEBHOOK_SECRET`).
   - **Current runtime behavior:** Fail-closed HTTP `503` until set (`PaymentWebhookController`).
2. **Rotate Internal Loopback Secret (`SEC-04`):**
   - Because earlier repo templates committed a sample `64`-hex `INTERNAL_API_SECRET` (`SEC-04` now scrubbed from Git), generate a fresh 32-byte secret (`openssl rand -hex 32`) identically in `/var/www/ayaan/shared/backend.env`, `/var/www/ayaan/shared/.env.production`, and `/var/www/ayaan/shared/.env.local`, then restart PM2 + `php artisan config:cache`.

### A.2 Production SSH, Firewall, Nginx & System Hardening (`OPS-01` / `PERF-01`)
Repository templates live in [`scripts/ops/`](../../../scripts/ops/) and [`backend/security/nginx-virtual-host.conf`](../../../backend/security/nginx-virtual-host.conf):

1. **SSH Hardening (`SEC-06`) — `[HELD FOR NON-ROOT SSH SWITCH]`:**
   - Verified `ssh ayaan-vps` currently uses `root` (`ayaan` user already has `.ssh/authorized_keys` and `sudo` group). Before applying `scripts/ops/sshd-99-ayc-hardening.conf` (`PermitRootLogin no`, `PasswordAuthentication no`), confirm both operator SSH config and GitHub `PRODUCTION_USER` authenticate cleanly as `ayaan` without password prompts.
2. **Fail2Ban Intrusion Prevention (`OPS-01`):**
   - Package `fail2ban` is currently not installed on `srv2010990`; install `fail2ban` and deploy `scripts/ops/fail2ban-jail-ayaan.local` to `/etc/fail2ban/jail.d/ayaan.local`.
3. **Cloudflare-Only UFW & Nginx Real-IP (`SEC-05` / `SEC-07`):**
   - **Nginx virtual host `[COMPLETED 2026-12-07]`:** Deployed `backend/security/nginx-virtual-host.conf` -> `/etc/nginx/sites-available/ayaan-customer.conf` (`nginx -t` + reload passed; `/storage/` SVG sandbox CSP, `/_next/static/` headers, and `/storage/order-receipts/` `404` blocks verified live).
   - **UFW + Real-IP `[HELD: CLOUDFLARE PROXY CURRENTLY OFF]`:** `dig +short ayaanclothing.com A` resolves directly to `200.97.169.230`. Enable Cloudflare proxy ("orange cloud") for `ayaanclothing.com` and `www.ayaanclothing.com` *first*, then deploy `scripts/ops/cloudflare-realip.conf` and apply `scripts/ops/ufw-cloudflare-hardening.sh --apply` + delete wide `[2]/[3]/[39]/[40]` rules.
4. **PHP 8.4 FPM, OPcache, Queue Worker & Redis Tuning (`PERF-01`) — `[COMPLETED 2026-12-07]`:**
   - Disabled/stopped idle `php8.3-fpm`; applied `scripts/ops/php-fpm-www.conf` (`pm.max_children = 12`, `memory_limit = 256M`, `max_requests = 500`), `/etc/php/8.4/fpm/conf.d/99-ayaan-opcache.ini`, Supervisor `--timeout=240 --memory=256` (`ayaan-worker PID 3282554`), and Redis AOF `appendonly yes` / `maxmemory 256mb` (`aof_enabled:1`), with rollback `/root/ayc-ops-rollback-20261207_194322` preserved and full release gate `5/5` passed.
5. **Fix Scheduler Crontab (`SEC-13`) — `[COMPLETED 2026-12-06]`:**
   - Reconciled cleanly via `scripts/ops/reconcile-scheduler.mjs` during `scripts/deploy-production.sh`; live `ayaan` crontab executes `* * * * * cd /var/www/ayaan/current/backend && /usr/bin/php8.4 artisan schedule:run >> /dev/null 2>&1`.
6. **Disk Headroom & Legacy Pre-v2.1 Backup Pruning (`SEC-03` / `CAPACITY`):**
   - As of `2026-12-07`, `/dev/sda1` is at `77%` (`37G` used / `11G` free out of `48G`), with `83` unverified legacy Oct 7 – Dec 6 local manifests/archives occupying `~14 GiB` (`15G` total under `/var/backups/ayaan/media/`) because `v2.1` intentionally preserves legacy archives. Once `7` daily `v2.1` generations accumulate (`~2.2–2.8 GiB` additional), operator approval is needed to archive offsite or remove superseded pre-`v2.1` local files.

### A.3 Backup Script Sync & Live Isolated DR Restore Test (`SEC-03` / `REM-BKP`) — `[COMPLETED 2026-12-06 / 2026-12-07]`
1. **Completed (`2026-12-06`):** Installed all `8` `v2.1` runtime scripts/helpers (`root:root`, `0750`/`0644`) and reconciled `4` systemd units onto `srv2010990` with full SHA-256 parity and `/root/ayc-backup-rollback-20261206_193956` preserved.
2. **Completed (`2026-12-06` & `2026-12-07`):** Passed `verify-backup-generation.py`, `ayaan-restore-test.sh` (`65` base tables, `0` orphans) on both manual (`backup_2026-12-06_19-40-28.manifest`) and first unattended scheduled (`backup_2026-12-07_02-00-24.manifest`) runs, and passed `ayaan-independent-verify.sh` on B2 snapshot `e53e9692a1e274452e1b1d81ffa8d7b4dd0cefd1168e7a6d2e3832128ee61c70` (`2124` public + `333` private files, `65` base tables; overnight snapshot `5889e37025a5f865af367305358176fe8d31daf1755ddc56176f562d51451a9f` also `Result=success`). Full record: [`HOST_BACKUP_AND_RELEASE_ACCEPTANCE_2026-12-07.md`](HOST_BACKUP_AND_RELEASE_ACCEPTANCE_2026-12-07.md).

### A.4 GitHub Actions & Atomic Release Deployment (`CI-01`)
1. **Completed (`2026-12-06`):** `development` and `main` both synchronized and CI-validated at `25de1aef8037795b96ba81aae5daabe8db92f94a` (`47683684540`, `47687087024`, `47687087129`), and deployed manually via SSH (`scripts/deploy-production.sh --execute`) as `/var/www/ayaan/current -> releases/release_20261206_192056_25de1ae` (migrations up to date).
2. **Still Open:** Decide whether to flip GitHub repository variable `ENABLE_PRODUCTION_DEPLOYMENT` from `false` to `true` (currently `false`; `ENABLE_PRODUCTION_MIGRATIONS=true`), or continue manual SSH release promotions from validated `main`.
3. **Completed for `25de1aef`:** `/api/v1/health` verified `commit_sha`, DB/Redis/queue `ok`, PM2 + Supervisor worker parity, and live Brave/Chrome browser checks passed.

---

## Part B — Owner Commercial, Product & Architecture Policy Decisions

| ID | Decision Topic | Options & Concrete Tradeoffs | Current Code Behavior |
| :--- | :--- | :--- | :--- |
| **`DEC-BIZ-01` (`SEC-08`)** | **Mandatory Email Verification Before Checkout (`EnsureEmailIsVerified`)** | **Option A:** Re-attach `verified` middleware strictly to `POST /api/v1/orders` in `backend/routes/api.php` (aligns literally with `AGENTS.md` §2 Rule 3; blocks unverified accounts with `403 EMAIL_VERIFICATION_REQUIRED` and requires frontend checkout UX to prompt verification first).<br>**Option B:** Allow newly registered buyers to submit draft/pending orders and verify asynchronously via reminder emails; permanently update `AGENTS.md` §2 Rule 3 to reflect async verification. | `verified` middleware alias exists in `bootstrap/app.php` but is **not attached** to `POST /orders` (`OrderController::store`). `AGENTS.md` & `docs/08` reflect pending decision. |
| **`DEC-BIZ-02` (`SEC-10`)** | **Sanctum Token Transport (`localStorage` vs HttpOnly Cookie SPA Mode)** | **Option A *(Current + Hardened)*:** Keep segregated `localStorage` tokens (`ayaan_auth_token` / `ayaan_admin_token`) with new `7`-day expiration (`10080` min), CSP `script-src`/`frame-src`, and SVG DOM sanitization.<br>**Option B:** Plan a dedicated auth refactor migrating admin & storefront sessions onto Sanctum stateful HttpOnly `SameSite=Lax` cookies via `/efg27` BFF/CORS alignment. | Option A (`7`-day Sanctum expiration + hardened CSP + SVG sanitization). |
| **`DEC-BIZ-03` (Domain §2.1 #2)** | **LCL Ocean-Freight Volumetric Rate Matrix** | **Option A *(Current)*:** Keep per-product `sea_cargo` / `door_to_door` / `fob` rates, manual admin `/shipping-quote` entry, and `'discuss_directly'` flow (`AkijSeaShippingService` provisional `$50` / `1000 KG/CBM`).<br>**Option B:** Supply authoritative Chattogram carrier CBM tier tables for automated LCL rate calculation. | Option A active in code (`ProductShippingPricingService` + manual quote). |
| **`DEC-BIZ-04` (Domain §2.1 #3)** | **Multi-Currency Display & Automated LC Milestone Accounting** | **Option A *(Current)*:** Keep strict fixed USD ledger (`NUMERIC(18,2)` / `(18,8)`) throughout checkout, PI, and CI.<br>**Option B:** Specify FX rate feed source and Letter of Credit accounting states. | Option A active in code. |
| **`DEC-QA-01`** | **Legacy Static-String Test Script (`npm run test:storefront`)** | **Option A *(Recommended)*:** Retire/update the `21` legacy static-regex unit assertions in `tests/` (which assert pre-reconstruction text inside `CommercialInvoiceDocument.tsx`, `Footer.tsx`, `AuthModal.tsx`, `ProductForm.tsx`) and alias `npm test` to the authoritative `21` CI TSX suites + Chrome E2E (`42/42`).<br>**Option B:** Leave legacy `test:storefront` untouched alongside CI workflows (`verify-ci.yml` runs the maintained suites cleanly). | Option B currently active (`21/21` CI TSX suites & `42/42` Chrome E2E pass; legacy `test:storefront` prints `38/59` unit due to old UI string checks). |
| **`DEC-SCOPE-01` (`AGENTS.md` §2.4)** | **Admin Page Builder / CMS Governance** | Confirm structured 8-section CMS (`/efg27/pages`) remains maintenance-only with zero new feature work, honoring `AGENTS.md` §2.4 (`Explicitly Excluded Feature Boundary`). | Frozen / zero new CMS work performed during remediation. |
