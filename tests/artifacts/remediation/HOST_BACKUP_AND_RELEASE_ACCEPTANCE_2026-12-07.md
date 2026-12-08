# Host Rollout, Backup v2.1 & Scheduled Acceptance Report (2026-12-06 / 2026-12-07)

**Date:** `2026-12-07` (with initial cutover & manual acceptance `2026-12-06 UTC`)  
**Repository:** `https://github.com/ayaanclproject26-max/ayaan.git` (GitHub identity: `labib-0`)  
**Target Host:** Hostinger VPS `srv2010990` (`200.97.169.230`, SSH alias `ayaan-vps`)  
**Active Application Release:** `release_20261206_192056_25de1ae` (`commit_sha: 25de1aef8037795b96ba81aae5daabe8db92f94a`, `build_id: GjyE1wj_fKmfHzjaSE46m`, branch `main`)

---

## 1. Summary

Following the promotion and live deployment of `25de1aef8037795b96ba81aae5daabe8db92f94a` (fixing Offer Sheet `blob:` CSP preview framing, modal polling/UI controls, PostgreSQL session timezone alignment, and Chrome/Brave live browser E2E checks), the complete `v2.1` backup and recovery bundle (`8` runtime scripts/helpers and `4` systemd service/timer units) was installed onto `srv2010990` from committed `HEAD`, verified by SHA-256 checksum parity, accepted via manual local + Backblaze B2 offsite isolated restores on `2026-12-06`, and re-verified on `2026-12-07` after the first unattended overnight scheduled timer runs.

No application source code, database schema, or Restic repository encryption settings were altered during backup acceptance. Existing `/etc/restic/` credentials (`root:root`, `0600`), legacy backups, `.protected_files`, and rollback archives remain intact.

---

## 2. Repository, CI & Release Parity

- **Reviewed Backup Baseline Ancestor:** `75070f8266aa775451b9ea3e266afcf4b3252509` (`Backup and Recovery Safety` workflow [`47663963057`](https://github.com/ayaanclproject26-max/ayaan/actions/runs/47663963057): **passed**). Zero backup scripts or workflows changed between `75070f82` and `25de1aef`.
- **Synchronized `main` & `development` Commit:** `25de1aef8037795b96ba81aae5daabe8db92f94a` (no pending database migrations).
- **Exact-SHA GitHub Actions Validation (`25de1aef8037795b96ba81aae5daabe8db92f94a`):**
  - `development` [`47683684540`](https://github.com/ayaanclproject26-max/ayaan/actions/runs/47683684540): Frontend, Backend (PHP 8.4 + PG 16), and Full-Stack E2E Browser suites **passed**.
  - `main` [`47687087024`](https://github.com/ayaanclproject26-max/ayaan/actions/runs/47687087024): All 3 validation jobs **passed**.
  - `main` [`47687087129`](https://github.com/ayaanclproject26-max/ayaan/actions/runs/47687087129): All 3 validation jobs **passed** (`Production VPS Deployment` skipped cleanly with `ENABLE_PRODUCTION_DEPLOYMENT=false`).
- **macOS Native Bash `3.2.57` Compatibility Check:**
  - `node --test tests/deploy-production-script.test.mjs` with `PATH` scoped to `/bin:/usr/bin` (`GNU bash, version 3.2.57(1)-release`): **`88/88` passed**.
  - `/bin/bash -n` on `scripts/backup/*.sh` and `tests/backup-*.sh`, `bash scripts/backup/test-retention-policy.sh` (`12/12`), and `python3 tests/backup-offsite-restore.test.py` (`16/16`): **passed**. *(On macOS hosts lacking GNU `tar` and Linux `flock`, `tests/backup-generation.test.py` reported 3 BSD-tar AppleDouble fixture failures and `backup-restore-retention.test.py` / `backup-offsite.test.py` failed/skipped on missing `flock`; all 102+ cases passed on Ubuntu Linux CI `47663963057`.)*

---

## 3. Installed Host Bundle Checksums (`srv2010990`)

Pre-change unit files, timer states (`enabled`/`active`), and prior scripts were preserved inside private rollback directory `/root/ayc-backup-rollback-20261206_193956` (`0700 root:root`). All `12` installed runtime/systemd files match committed `25de1aef` SHA-256 digests:

| Installed Path (`root:root`) | Mode | SHA-256 Digest |
| --- | :---: | --- |
| `/usr/local/bin/ayaan-backup.sh` | `0750` | `671e724c287c85db10114ed057f29563cd9e0f0a35cdec32452648cd4548030b` |
| `/usr/local/bin/ayaan-offsite-backup.sh` | `0750` | `9c1c1823abdf61285b94d4812557952f308afa64486e6b5ece771fb7424721c3` |
| `/usr/local/bin/ayaan-retention.sh` | `0750` | `a0fb48c6a98e192df144c2f1c4982043490d50948208d7b12bbad7d4fc0e19ee` |
| `/usr/local/bin/ayaan-restore-test.sh` | `0750` | `b106faf06425caa0ee7d5e9be7aaab26a4c515c556533393a4787ee7452ad4df` |
| `/usr/local/bin/verify-isolated-db-restore.sh` | `0750` | `de6657d34836456b05f5ea9b03a6270d0d397670a4a38ee09ace742ab6945c5c` |
| `/usr/local/bin/ayaan-independent-verify.sh` | `0750` | `ce31bdba2625a80bd61d2ebe45bea080acfdd402d97f7daba681cc08cfc2524b` |
| `/usr/local/bin/verify-backup-generation.py` | `0644` | `8abbc1cb8be0b15b0b17934ed0f85932e3676adba756df650aa011520d27d8b6` |
| `/usr/local/bin/verify-restic-snapshot.py` | `0644` | `9e15d49ee3ffdc25ac730a639b1ecc81f9f1ccf53c9958ad1650f1cd217cdf12` |
| `/etc/systemd/system/ayaan-backup.service` | `0644` | `673bc5dcb783c43651c2b2d5b2b0646f1310077fd0cdd366e4c993c4b05adc4f` |
| `/etc/systemd/system/ayaan-backup.timer` | `0644` | `399e5545b0adcd3768529f6d59d472ec86ed746f9ad898300a9aa382ca37dc4a` |
| `/etc/systemd/system/ayaan-offsite-backup.service` | `0644` | `2ec8701d66bdffe08e5579e801e8b9350f8a287e0ab6c711a2352279abb0d8f5` |
| `/etc/systemd/system/ayaan-offsite-backup.timer` | `0644` | `0071e244e10cce5688503662088285083ca62559cd822fa0a24834ffa21220a2` |

`ayaan-backup.service` now logs stdout/stderr to `journal`, eliminating duplicate log lines in `/var/log/ayaan-backup.log`.

---

## 4. Acceptance Runs & Scheduled Overnight Verification

### A. Initial Manual Acceptance Run (`2026-12-06`, with `DRY_RUN_RETENTION=1` Temporary Drop-In)

1. **Local Generation:** `/var/backups/ayaan/manifests/backup_2026-12-06_19-40-28.manifest` (`MANIFEST_VERSION=2.1`, `BACKUP_STATUS=SUCCESS`, `2124` public + `333` private files = `2457` media files, DB dump `1081974` B, globals `799` B, config `428988` B). Passed `verify-backup-generation.py generation`.
2. **Local Isolated Restore (`/usr/local/bin/ayaan-restore-test.sh`):** Restored `65` base tables with `0` audited orphan rows and dropped `ayaan_restore_test_20261206_194224_3234876_1828dff0`; separate `0700` scratch extraction confirmed `2124` public files, `333` private files, byte-identical active `.env*`/`RELEASE_METADATA.json`, `4` globals role statements, and scratch removal.
3. **Offsite Snapshot (`ayaan-offsite-backup.service`):** Full snapshot ID `e53e9692a1e274452e1b1d81ffa8d7b4dd0cefd1168e7a6d2e3832128ee61c70` (`597697905` B repo raw size = `5.57%` of `10 GiB`).
4. **Independent Offsite Restore (`ayaan-independent-verify.sh`):** Verified `restic check --read-data`, `public_files=2124`, `private_files=333`, `release=release_20261206_192056_25de1ae`, SHA-256 parity across all restored objects, isolated PG16 restore of `65` base tables, and scratch DB/temp cleanup.
5. Temporary override `/etc/systemd/system/ayaan-backup.service.d/99-dry-run-acceptance.conf` was removed cleanly and live retention (`keep=7`) preserved all `83` unverified legacy manifests alongside `.protected_files`.

### B. First Unattended Overnight Scheduled Cycle (`2026-12-07`)

1. **Scheduled Local (`ayaan-backup.timer` fired `2026-12-07 02:00:24 UTC` -> `02:00:59 UTC`, `Result=success`, `ExecMainStatus=0`):**
   - Manifest: `/var/backups/ayaan/manifests/backup_2026-12-07_02-00-24.manifest` (`2124` public + `266` private files = `2390`, DB dump `1082073` B, `commit_sha=25de1aef8037795b96ba81aae5daabe8db92f94a`).
   - Passed `verify-backup-generation.py generation` and `/usr/local/bin/ayaan-restore-test.sh` (`65` base tables, `0` audited orphan rows; `ayaan_restore_test_20261207_191130_3280903_a6f63a93` dropped cleanly).
2. **Scheduled Offsite (`ayaan-offsite-backup.timer` fired `2026-12-07 02:31:34 UTC` -> `02:32:23 UTC`, `Result=success`, `ExecMainStatus=0`):**
   - Full snapshot ID: `5889e37025a5f865af367305358176fe8d31daf1755ddc56176f562d51451a9f` (all 5 `v2.1` roots indexed; raw repo size `599262999` B = `5.58%` of `10 GiB`).
3. **Timer Enablement & Live Health (`2026-12-07 19:10 UTC`):**
   - `ayaan-backup.timer`: `enabled`, `active (waiting)`, next trigger `Tue 2026-12-08 02:01:52 UTC`.
   - `ayaan-offsite-backup.timer`: `enabled`, `active (waiting)`, next trigger `Tue 2026-12-08 02:30:02 UTC`.
   - `https://ayaanclothing.com/api/v1/health`: `200 OK`, `commit_sha: 25de1aef8037795b96ba81aae5daabe8db92f94a`, `database: ok`, `redis: ok`, `queue: ok`.

---

## 5. Verified Live Host Observations Still Requiring Operator Authorization

Read-only inspection on `srv2010990` (`2026-12-07`) confirmed these open operational items documented in [`OWNER_DECISIONS_AND_LIVE_ACTIONS_REQUIRED.md`](OWNER_DECISIONS_AND_LIVE_ACTIONS_REQUIRED.md):

1. **Disk Headroom (`/dev/sda1`: `48G` total, `37G` used, `11G` available / `77%`):** With `83` preserved legacy Oct 7–Dec 6 manifests/archives occupying `~14 GiB` (`15G` total under `/var/backups/ayaan/media/`), adding the remaining `5` daily `v2.1` backups before the `7`-generation cap triggers will consume `~2.1–2.8 GiB` more (`~82–83%`). Legacy archives require explicit owner approval before manual archival or removal.
2. **PHP-FPM Memory Ceiling & Idle `php8.3-fpm`:** `/etc/php/8.4/fpm/pool.d/www.conf` still uses `pm.max_children = 35` on a `3.8 GiB` / `0B`-swap host (observed active `php-fpm` children reaching `156–205 MiB` RSS each) and `php8.3-fpm` remains active/idle (`scripts/ops/php-fpm-www.conf` & `php-opcache-ayaan.ini` not yet applied).
3. **Supervisor Worker Timeout & Memory Cap:** `/etc/supervisor/conf.d/ayaan-worker.conf` omits `--timeout=240 --memory=256` (`scripts/ops/supervisor-ayaan-worker.conf`).
4. **Nginx Static/Media Header Inheritance & Cloudflare Real-IP:** Live `/storage/`, `/efg27/storage/`, and `/_next/static/` in `/etc/nginx/sites-available/ayaan-customer.conf` contain `add_header Cache-Control ...` without repeating parent security headers or SVG CSP sandbox (`backend/security/nginx-virtual-host.conf`), and `/etc/nginx/conf.d/cloudflare-realip.conf` is absent.
5. **Redis AOF Persistence, UFW Rule Order, Fail2Ban, SSHD & Webhook Secret:** `appendonly no` in `/etc/redis/redis.conf`; UFW wide `80/443 ALLOW Anywhere` rules `[2]`, `[3]`, `[39]`, `[40]` sit above Cloudflare ranges `[8]..[58]`; `fail2ban` is `inactive`; `sshd` lacks `99-ayc-hardening.conf`; and `STRIPE_WEBHOOK_SECRET` / `PAYMENT_WEBHOOK_SECRET` is unset in `shared/backend.env`.

---

## 6. Follow-Up Safe Host Runtime & Nginx Hardening Rollout (`2026-12-07 19:43 UTC`)

With pre-change copies preserved in `/root/ayc-ops-rollback-20261207_194322` (`0700 root:root`), the safe non-lockout runtime/header items above were applied cleanly on `srv2010990` and verified live:

- **PHP 8.4 FPM & OPcache:** Applied `scripts/ops/php-fpm-www.conf` (`pm.max_children = 12`, `memory_limit = 256M`, `max_requests = 500`) and `/etc/php/8.4/fpm/conf.d/99-ayaan-opcache.ini` (`192M`, `validate_timestamps = 0`), passed `php-fpm8.4 -t`, reloaded `php8.4-fpm`, and stopped/disabled idle `php8.3-fpm` (`inactive`). *(Host Monarx PHP extension disables JIT automatically while OPcache remains active.)*
- **Supervisor Queue Worker:** Updated `/etc/supervisor/conf.d/ayaan-worker.conf` (`--timeout=240 --max-time=3600 --memory=256 --queue=default`, `directory=/var/www/ayaan/current/backend`, `stopwaitsecs=300`, keeping `process_name=%(program_name)s` matching `deploy-production.sh`), verified `ayaan-worker RUNNING pid 3282554`.
- **Redis Durability:** Enabled live `appendonly yes`, `appendfsync everysec`, `no-appendfsync-on-rewrite yes`, `maxmemory 256mb`, `maxmemory-policy noeviction` via `redis-cli CONFIG SET` + `CONFIG REWRITE` (`aof_enabled:1`, zero downtime/key loss).
- **Nginx Security Headers & Receipt Privacy:** Installed `backend/security/nginx-virtual-host.conf` -> `/etc/nginx/sites-available/ayaan-customer.conf`, passed `nginx -t`, reloaded `nginx`, and verified live HTTPS responses:
  - `/storage/brands/QPBUglJOu3d2E4mrzlJHPl8U.svg` and `/efg27/storage/brands/QPBUglJOu3d2E4mrzlJHPl8U.svg`: `200 OK` with `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Strict-Transport-Security`, and `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`.
  - `/storage/...webp` and `/_next/static/*.js`: `200 OK` repeating all parent security headers.
  - `/storage/order-receipts/nonexistent.pdf`: `404 Not Found`.
- **Full Release Gate Re-Check (`2026-12-07 19:43 UTC`):** `node /var/www/ayaan/current/scripts/verify-deployment-release-gate.mjs` **PASSED all 5 gates** (`44/44` chunks `200 OK`, Supervisor `PID 3282554`, `/api/v1/health` `200 OK`).
- **Safety Holds Preserved:**
  - `dig +short ayaanclothing.com A` returns `200.97.169.230` (Cloudflare proxy is OFF; Next.js SSR also queries `https://ayaanclothing.com`), so removing UFW `[2],[3],[39],[40]` wide `80/443` rules or installing `cloudflare-realip.conf` was intentionally withheld until Cloudflare orange-cloud proxy is enabled.
  - `ssh ayaan-vps` connects as `user root`, so `sshd-99-ayc-hardening.conf` (`PermitRootLogin no`) was intentionally withheld until operator SSH config and GitHub deploy secrets target non-root `ayaan`.
  - `fail2ban` package is not installed (`apt install` not executed unprompted), and `83` legacy local backup files (`~14 GiB`, `/dev/sda1` `77%` / `11G` free) remain preserved pending explicit operator approval.

---

## 7. Fail2Ban Rollout, Cloudflare Removal & SSH Recovery Blocker (`2026-12-07 19:57 UTC`)

- **Fail2Ban Active:** Installed `fail2ban` (`1.0.2-3ubuntu0.1`) on `srv2010990` with pre-change network state archived in `/root/ayc-ops-net-rollback-20261207_195706`. Verified `fail2ban-client -t` OK and `3` active jails (`sshd`, `nginx-limit-req`, `nginx-botsearch`) ignoring `127.0.0.1/8`, `::1`, `200.97.169.230`, and `2a02:4780:63:21bf::1`.
- **Cloudflare Retired:** Because `ayaanclothing.com` serves traffic directly through origin Nginx (`200.97.169.230`) with Let's Encrypt TLS, rate limits, Fail2Ban, and BD Geo-Gate/cookie admin access, all unused Cloudflare UFW CIDR rules were removed on `srv2010990`, and `scripts/ops/cloudflare-realip.conf` / `scripts/ops/ufw-cloudflare-hardening.sh` were replaced in the repository with `scripts/ops/ufw-origin-hardening.sh`.
- **Live Port `22/tcp` Recovery Needed Before Remaining Host Tasks:** During live UFW rule replacement, `ufw limit 22/tcp` modified the existing `22/tcp` rules (`[1]`/`[38]`) in place before deleting those indices, leaving port `22/tcp` closed (`https://ayaanclothing.com/api/v1/health` stayed `200 OK`, ports `80`/`443` open). Pending host actions queued cleanly behind restoring `ufw limit 22/tcp` in Hostinger Console:
  1. Verify non-root `ayaan` SSH (`~/.ssh/config` + `PRODUCTION_USER=ayaan` already updated; `deploy-production.sh` & `.github/workflows/deploy-production.yml` hardened for non-root lock/ledger/control ownership) and run [`scripts/ops/post-ssh-vps-reconcile.sh`](../../../scripts/ops/post-ssh-vps-reconcile.sh) (`--apply --reconcile-ownership --install-sshd`) to align `/var/www/ayaan` ownership and apply `sshd-99-ayc-hardening.conf` (`PermitRootLogin no`, `PasswordAuthentication no`, `AllowUsers ayaan`).
  2. Preview and reclaim `~13–14 GiB` of superseded pre-`v2.1` Oct 7–Dec 5 daily archives using `scripts/ops/post-ssh-vps-reconcile.sh --prune-legacy-backups` (dry-run by default; pass `--apply --yes-prune-legacy` only after verifying dry-run output) while preserving `.protected_files`, `release_pre_25de1aef_20261206_191802`, `2026-12-06_02-01-28`, and all verified `v2.1` generations.
  3. Set real `STRIPE_WEBHOOK_SECRET` in `shared/backend.env`, optionally flip `ENABLE_PRODUCTION_DEPLOYMENT=true` once SSH is restored, and confirm `DEC-BIZ-01` (`verified` middleware vs async `EmailVerificationTest`).
