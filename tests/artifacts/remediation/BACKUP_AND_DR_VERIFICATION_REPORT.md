# AYC — Backup & Disaster Recovery Verification Report (Phase 1 / SEC-03)

**Report Date**: 2026-12-04  
**Status**: Repository DR & Backup Automation **Remediated & Verified Locally**; Live VPS Deployment Awaiting Operator Authorization.

---

## 1. Root-Cause Findings Resolved

1. **Stale Pre-Release Storage & `.env` Path (`REM-BKP-01`)**:
   - **Defect**: Live `/usr/local/bin/ayaan-backup.sh` and `/usr/local/bin/ayaan-offsite-backup.sh` pointed at `/var/www/ayaan/backend/storage/app/public` (`244M`, frozen from `Nov 25 21:25`) and `/var/www/ayaan/backend/.env` (`2378B`, Oct 20), missing all new uploads in `/var/www/ayaan/shared/storage/app/public` (`297M`), **all private storage in `/var/www/ayaan/shared/storage/app/private` (`222M`: RFQs, refund proofs, cached offer sheets)**, active `/var/www/ayaan/shared/backend.env` (`2401B`), and `/var/www/ayaan/current/RELEASE_METADATA.json`.
   - **Resolution**: Rewrote `scripts/backup/ayaan-backup.sh` (`v2.0.0`) and checked in `scripts/backup/ayaan-offsite-backup.sh` (`v2.0.0`) to back up both `shared/storage/app/public` and `shared/storage/app/private`, active `shared/*.env` files, `RELEASE_METADATA.json`, `/etc/php/8.4/fpm`, `/etc/systemd/system/ayaan-*.{service,timer}`, `/usr/local/bin/ayaan-*.sh`, `/etc/nginx/{sites-available,sites-enabled,conf.d}`, `/etc/supervisor/conf.d`, and optional `redis-cli bgsave` RDB snapshot.
2. **Hardcoded Retention Dry-Run + Argument Parsing Bug (`REM-BKP-02`)**:
   - **Defect**: `ayaan-backup.sh` passed literal `1` (`dry_run=1`) to `ayaan-retention.sh`, causing `/var/backups/ayaan/media` on the VPS to bloat to **13 GB** (**70% host disk usage**). Meanwhile, the repo `ayaan-retention.sh` CLI loop treated positional `DRY_RUN` (`0`/`1`) as `GENS`, triggering the `< 3` floor abort.
   - **Resolution**: Changed `ayaan-backup.sh` to enforce real pruning (`DRY_RUN_RETENTION=0` default, keeping newest `7` verified-complete generations), updated `ayaan-retention.sh` (`v2.0.0`) to parse `--dry-run`/`-n` plus positional arguments cleanly, and added a verified-generation guard so failed partial runs never displace older verified backups from the retention quota.
3. **Missing Off-Site Templates & Broken Mandatory Checklist (`REM-BKP-03`)**:
   - **Defect**: Repo lacked `ayaan-offsite-backup.sh`, `ayaan-offsite-backup.{service,timer}`, and `ayaan-independent-verify.sh`; live `ayaan-offsite-backup.sh` required nonexistent/legacy `ayaan-admin.conf` and `ayaan-api.conf` and ran `git rev-parse HEAD` in `/var/www/ayaan`.
   - **Resolution**: Checked all scripts and systemd unit templates into `scripts/backup/`, updated mandatory files to match the active shared-release Nginx/Supervisor/PHP-FPM 8.4 topology, and read release metadata from `RELEASE_METADATA.json`.
4. **Hardcoded Obsolete Verification Scripts (`REM-BKP-04`)**:
   - **Defect**: `ayaan-restore-test.sh`, `verify-isolated-db-restore.sh`, and live `ayaan-independent-verify.sh` checked deprecated `php8.3-fpm`, `53` tables, snapshot `1f6bf318`, and `Oct 2026` counts.
   - **Resolution**: Rewrote all three scripts (`v2.0.0`) to dynamically discover the latest verified manifest / Restic snapshot, verify SHA-256 checksums, restore into disposable temporary PostgreSQL databases (enforcing an abort guard against `ayaan_production`), verify `>= 60` tables + zero FK orphans + public/private files, and check `php8.4-fpm`.

---

## 2. Verified Test & Local Isolated DR Restore Results

| Verification Check | Outcome | Observed Evidence |
| --- | --- | --- |
| `bash -n scripts/backup/*.sh` | **PASS** (7 / 7 scripts) | Zero syntax errors |
| `bash scripts/backup/test-retention-policy.sh` | **PASS** (Tests 1–5) | Floor `<3` rejected, dry-run non-destructive, real pruning preserves whitelist & orphan files, partial/failed newest run does not prune verified generations |
| CLI positional retention (`ayaan-retention.sh <root> 3 0`) | **PASS** | Pruned 2 oldest generations (`2026-12-01`, `2026-12-02`) and retained newest 3 |
| End-to-End Local Backup (`ayaan-backup.sh` v2.0.0) | **PASS** (`3s`) | Backed up local `ayaan_testing` PG 16.16 (`280,729 B`), globals (`648 B`), shared `public` (`1` file) + `private` (`2` files) storage, `shared/backend.env`, `RELEASE_METADATA.json`, `MANIFEST_VERSION=2.0` |
| Isolated DR Restore (`ayaan-restore-test.sh` v2.0.0 + `verify-isolated-db-restore.sh`) | **PASS** (`1s` RTO) | SHA-256 verified, restored **`65`** public base tables into disposable `ayaan_restore_test_*`, `0` FK orphan rows, `public` + `private` extracted & verified, scratch DB cleanly dropped |

---

## 3. Production VPS Deployment Checklist (Gated — Requires Operator Authorization)

The following safe, non-destructive VPS sync steps must only be run upon explicit operator approval:
1. Sync `scripts/backup/{ayaan-backup.sh,ayaan-offsite-backup.sh,ayaan-retention.sh,ayaan-independent-verify.sh,ayaan-restore-test.sh}` to `/usr/local/bin/` (`chmod 700`, `chown root:root`).
2. Sync systemd unit files (`ayaan-backup.{service,timer}`, `ayaan-offsite-backup.{service,timer}`) to `/etc/systemd/system/` and run `systemctl daemon-reload`.
3. Trigger one supervised local backup (`/usr/local/bin/ayaan-backup.sh`) to prune excess unpinned legacy generations (freeing ~11+ GB from `/var/backups/ayaan/media`) and verify `public` + `private` archive contents, followed by `/usr/local/bin/ayaan-restore-test.sh`.
4. Trigger one supervised Restic off-site snapshot (`/usr/local/bin/ayaan-offsite-backup.sh`) and run `/usr/local/bin/ayaan-independent-verify.sh` cleanly against Backblaze B2.
