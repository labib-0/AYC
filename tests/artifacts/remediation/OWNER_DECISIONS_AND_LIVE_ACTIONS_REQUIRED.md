# Owner Business Decisions & Operator-Gated Live Actions Required

This register separates items that are **strictly blocked on explicit operator authorization (`[REQUIRES_OPERATOR_AUTH]`)** (live VPS `srv2010990` / `200.97.169.230` runtime mutations, production secrets, firewall/SSH edits, GitHub Actions release toggles) from **business/product policy choices** awaiting the platform owner.  
All corresponding repository code, migration files, hardened IaC templates (`scripts/ops/*`, `backend/security/nginx-virtual-host.conf`), `scripts/backup/*` v2.1 scripts, and CI/CD workflows are merged onto `development` and `main` and CI-verified.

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

1. **SSH Cutover & Hardening (`SEC-06`) — `[LOCAL/GITHUB PREPARED — QUEUED BEHIND CONSOLE PORT-22 RESTORE]`:**
   - First restore port `22/tcp` in Hostinger Browser Terminal: `ufw limit 22/tcp comment "AYC SSH rate-limited" && ufw status numbered`.
   - Verified before port `22` closed that `ssh ayaan@200.97.169.230` works with `NOPASSWD:ALL` sudo and identical `authorized_keys`. Local `~/.ssh/config` (`User ayaan`) and GitHub Secret `PRODUCTION_USER=ayaan` are already updated, and `scripts/deploy-production.sh` / `.github/workflows/deploy-production.yml` now self-heal lock/release/repo permissions for non-root `ayaan`. Once port `22` reopens, run `scripts/ops/post-ssh-vps-reconcile.sh --apply --reconcile-ownership --install-sshd` (dry-run by default without `--apply`) to align `/var/www/ayaan` ownership and install `scripts/ops/sshd-99-ayc-hardening.conf` (`PermitRootLogin no`, `PasswordAuthentication no`, `AllowUsers ayaan`), verifying a new `ssh ayaan-vps` session before closing the active shell.
2. **Fail2Ban Intrusion Prevention (`OPS-01`) — `[COMPLETED 2026-12-07]`:**
   - Installed `fail2ban` (`1.0.2-3ubuntu0.1`) on `srv2010990` and activated `/etc/fail2ban/jail.d/ayaan.local` with jails `sshd`, `nginx-limit-req`, and `nginx-botsearch` (`ignoreip` includes `127.0.0.1/8 ::1 200.97.169.230 2a02:4780:63:21bf::1`).
3. **Origin Firewall & Nginx Security Headers (`SEC-05` / `SEC-07`, Cloudflare Retired):**
   - **Nginx virtual host `[COMPLETED 2026-12-07]`:** Deployed `backend/security/nginx-virtual-host.conf` -> `/etc/nginx/sites-available/ayaan-customer.conf` (`nginx -t` + reload passed; `/storage/` SVG sandbox CSP, `/_next/static/` headers, and `/storage/order-receipts/` `404` blocks verified live).
   - **Direct Origin UFW & Cloudflare Retirement (`2026-12-07`):** Cloudflare is unnecessary (`ayaanclothing.com` runs native Let's Encrypt TLS, `security-limits.conf`, Fail2Ban, and Laravel BD Geo-Gate + `/efg27` cookie access). Removed all unused Cloudflare CIDR rules from live UFW, retired `cloudflare-realip.conf` and `ufw-cloudflare-hardening.sh`, and replaced with [`scripts/ops/ufw-origin-hardening.sh`](../../../scripts/ops/ufw-origin-hardening.sh). *(During live rule cleanup, deleting `22/tcp` indexes after in-place `ufw limit` closed port `22`; ports `80/443` remain open and healthy while `22/tcp` awaits console `ufw limit 22/tcp`.)*
4. **PHP 8.4 FPM, OPcache, Queue Worker & Redis Tuning (`PERF-01`) — `[COMPLETED 2026-12-07]`:**
   - Disabled/stopped idle `php8.3-fpm`; applied `scripts/ops/php-fpm-www.conf` (`pm.max_children = 12`, `memory_limit = 256M`, `max_requests = 500`), `/etc/php/8.4/fpm/conf.d/99-ayaan-opcache.ini`, Supervisor `--timeout=240 --memory=256` (`ayaan-worker PID 3282554`), and Redis AOF `appendonly yes` / `maxmemory 256mb` (`aof_enabled:1`), with rollback `/root/ayc-ops-rollback-20261207_194322` preserved and full release gate `5/5` passed.
5. **Fix Scheduler Crontab (`SEC-13`) — `[COMPLETED 2026-12-06]`:**
   - Reconciled cleanly via `scripts/ops/reconcile-scheduler.mjs` during `scripts/deploy-production.sh`; live `ayaan` crontab executes `* * * * * cd /var/www/ayaan/current/backend && /usr/bin/php8.4 artisan schedule:run >> /dev/null 2>&1`.
6. **Disk Headroom & Legacy Pre-v2.1 Backup Pruning (`SEC-03` / `CAPACITY`):**
   - As of `2026-12-07`, `/dev/sda1` is at `77%` (`37G` used / `11G` free out of `48G`), with `83` unverified legacy Oct 7 – Dec 6 local manifests/archives occupying `~14 GiB` (`15G` total under `/var/backups/ayaan/media/`) because `v2.1` intentionally preserves legacy archives. Once port `22` reopens, preview candidates safely via `scripts/ops/post-ssh-vps-reconcile.sh --prune-legacy-backups` (dry-run by default) and obtain operator confirmation before running with `--apply --yes-prune-legacy` (requires verified local `v2.1` + offsite Restic coverage; leaves `.protected_files`, `release_pre_25de1aef_20261206_191802`, `2026-12-06_02-01-28`, and all verified `v2.1` generations intact).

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
| **`DEC-QA-01`** | **Legacy Static-String Test Script (`npm run test:storefront`)** | *(Resolved in commits `be4cd2cc` & `e900bb46`)* Reconciled `scripts/run-storefront-regression.mjs` against the reconstructed storefront (`54/54` Storefront Unit PASS + Contract PASS, preserving superseded suites as catalogued history and running `npm test` in both GitHub workflows). Remaining local integration (`live-api-contract-verification`, `local-fullstack-integration`, `b2b-customer-capabilities`) requires running backend services / CI `e2e-browser-suite`. | Resolved (`npm test` & `npm run test:storefront` execute `scripts/run-storefront-regression.mjs` with `54/54` Storefront Unit PASS; `puppeteer-core@24.43.1` dev-only audit advisories retained until CI/runtime moves off Node 20 since `26.0.0` requires `node >= 22.12.0`). |
| **`DEC-SCOPE-01` (`AGENTS.md` §2.4)** | **Admin Page Builder / CMS Governance** | Confirm structured 8-section CMS (`/efg27/pages`) remains maintenance-only with zero new feature work, honoring `AGENTS.md` §2.4 (`Explicitly Excluded Feature Boundary`). | Frozen / zero new CMS work performed during remediation. |
